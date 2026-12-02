// Runs on a writable checkout (locally or GitHub Actions), never in a Netlify function.
const fs = require('node:fs');
const path = require('node:path');
const { createHash } = require('node:crypto');
const { feeds, fallbackImage, parseFeed, mergeNews, fetchRetry } = require('./archive-core.cjs');

const root = process.cwd();
function readJson(file, fallback) {
  const full = path.join(root, file);
  // A corrupt existing archive must fail the job, rather than be replaced with an empty one.
  return fs.existsSync(full) ? JSON.parse(fs.readFileSync(full, 'utf8')) : fallback;
}
function writeJson(file, value) {
  const full = path.join(root, file);
  fs.mkdirSync(path.dirname(full), { recursive: true });
  fs.writeFileSync(full + '.tmp', JSON.stringify(value, null, 2) + '\n');
  fs.renameSync(full + '.tmp', full);
}
async function main() {
  const errors = [];
  const existingManifest = readJson('database/media-manifest.json', {});
  const previousNews = readJson('database/news_archive.json', []);
  const knownLinks = new Set(mergeNews(previousNews).map(item => item.link));
  console.log('Fetching news feeds...');
  const results = await Promise.allSettled(feeds.map(async ([url, source, category]) => {
    const collected = [];
    const seen = new Set();
    // Follow WordPress RSS pagination until we overlap the archive. Some feeds ignore
    // paged; a repeated page terminates the walk instead of duplicating its entries.
    for (let page = 1; page <= 10; page++) {
      let response;
      try { response = await fetchRetry(page === 1 ? url : `${url}?paged=${page}`); }
      catch (error) {
        if (page > 1 && /HTTP 404/.test(error.message)) break;
        if (collected.length) { errors.push(`${source} page ${page}: ${error.message}`); break; }
        throw error;
      }
      const items = parseFeed(await response.text(), source, category, message => errors.push(message));
      const newItems = items.filter(item => !seen.has(item.link));
      if (!newItems.length) break;
      collected.push(...newItems);
      newItems.forEach(item => seen.add(item.link));
      if (newItems.every(item => knownLinks.has(item.link))) break;
      if (page === 10) errors.push(`${source}: reached 10-page catch-up limit; older history may still be missing`);
    }
    return collected;
  }));
  const fresh = results.flatMap((result, index) => {
    if (result.status === 'fulfilled') return result.value;
    errors.push(`${feeds[index][1]}: ${result.reason.message}`);
    return [];
  });
  const news = mergeNews(fresh, previousNews, readJson('src/data/fallback-news.json', []));
  for (const item of news) if (/youtube\.com|youtu\.be|vimeo\.com/.test(item.thumbnail)) item.thumbnail = fallbackImage;
  writeJson('database/news_archive.json', news);
  console.log(`Preserved ${news.length} stories. Fetching gallery assets...`);

  let gallery = [...new Map([...readJson('src/data/gallery.json', []), ...readJson('database/gallery_archive.json', [])]
    .map(item => [item.nasa_id, item])).values()];
  const categories = { Galaxies: 'galaxy', Nebulas: 'nebula', Planets: 'planet', Moons: 'moon',
    'Black Holes': 'black hole', 'Solar System': 'solar system', 'Deep Space': 'deep field', Spacecraft: 'spacecraft' };
  for (const [category, query] of Object.entries(categories)) {
    try {
      const response = await fetchRetry(`https://images-api.nasa.gov/search?q=${encodeURIComponent(query)}&media_type=image&page_size=10`);
      const data = await response.json();
      const items = [];
      for (const item of data.collection?.items ?? []) {
        const info = item.data?.[0];
        const preview = item.links?.find(link => link.rel === 'preview')?.href;
        if (!info?.nasa_id || !preview) continue;
        // Resolve the actual asset list; replacing a thumbnail suffix can create a nonexistent URL.
        let highResUrl = preview;
        try {
          if (item.href) {
            const assets = await (await fetchRetry(item.href, {}, 2)).json();
            const original = assets.find(url => /~orig\.(jpg|jpeg|png|webp)(\?|$)/i.test(url));
            // Large display copies preserve the image without unbounded original TIFF/PNG downloads.
            highResUrl = (original && existingManifest[original] ? original : undefined)
              ?? assets.find(url => /~large\.(jpg|jpeg|png|webp)(\?|$)/i.test(url))
              ?? assets.find(url => /~medium\.(jpg|jpeg|png|webp)(\?|$)/i.test(url)) ?? original ?? preview;
          }
        } catch (error) { errors.push(`Asset list ${info.nasa_id}: ${error.message}`); }
        items.push({ nasa_id: info.nasa_id, title: info.title, description: info.description ?? '',
          date_created: info.date_created?.split('T')[0] ?? '', center: info.center ?? 'NASA',
          photographer: info.photographer ?? info.secondary_creator ?? 'NASA', keywords: info.keywords ?? [],
          thumbUrl: preview, highResUrl, category });
      }
      const byId = new Map(gallery.map(item => [item.nasa_id, item]));
      for (const item of items) byId.set(item.nasa_id, { ...item, category: byId.get(item.nasa_id)?.category ?? item.category });
      gallery = [...byId.values()];
    } catch (error) { errors.push(`Gallery ${category}: ${error.message}`); }
  }
  writeJson('database/gallery_archive.json', gallery);
  console.log(`Preserved ${gallery.length} gallery entries. Catching up APOD dates...`);

  const apods = readJson('database/apod_archive.json', []);
  // Revisit the last week, plus every day since the last successful APOD capture (up to 30 per run).
  // Failed dates are persisted and retried even after they leave the catch-up window.
  const pending = new Set(readJson('database/apod-pending.json', []));
  const today = new Date().toISOString().slice(0, 10);
  const newest = apods.map(item => item.date).sort().at(-1);
  const first = newest ? Math.min(Date.parse(newest), Date.parse(today) - 6 * 86400000) : Date.parse(today) - 6 * 86400000;
  for (let time = first; time <= Date.parse(today); time += 86400000) pending.add(new Date(time).toISOString().slice(0, 10));
  const knownDates = new Set(apods.map(item => item.date));
  for (const date of knownDates) pending.delete(date);
  for (const date of [...pending].sort().slice(0, 30)) {
    try {
      const url = `https://api.nasa.gov/planetary/apod?api_key=${encodeURIComponent(process.env.NASA_API_KEY || 'DEMO_KEY')}&date=${date}`;
      const item = await (await fetchRetry(url, {}, 2)).json();
      if (!item.url || item.date !== date) throw new Error('Invalid APOD response');
      apods.push(item);
      pending.delete(date);
    } catch (error) { errors.push(`APOD ${date}: ${error.message}`); }
  }
  apods.sort((a, b) => b.date.localeCompare(a.date));
  writeJson('database/apod_archive.json', apods);
  writeJson('database/apod-pending.json', [...pending].sort());

  const manifest = readJson('database/media-manifest.json', {});
  const urls = new Set();
  const add = value => { if (typeof value === 'string' && /^https?:\/\//.test(value)) urls.add(value.replace(/&amp;/g, '&')); };
  for (const item of news) add(item.thumbnail);
  for (const item of gallery) { add(item.thumbUrl); add(item.highResUrl); }
  for (const item of apods) if (item.media_type === 'image') { add(item.url); add(item.hdurl); }
  for (const item of [...readJson('src/data/articles.json', []), ...readJson('database/articles.json', [])]) {
    add(item.coverImage); add(item.author?.avatar);
  }
  for (const item of readJson('src/data/discoveries.json', [])) add(item.imageUrl);
  const imageErrors = [];
  const mediaDir = path.join(root, 'public', 'archive');
  fs.mkdirSync(mediaDir, { recursive: true });
  const queue = [...urls];
  console.log(`Checking ${queue.length} image URLs; ${Object.keys(manifest).length} already archived...`);
  let downloaded = 0;
  // Bound concurrency, time and size; failed downloads retain their source URL and retry next run.
  await Promise.all(Array.from({ length: 4 }, async () => {
    while (queue.length) {
      const url = queue.shift();
      const prior = manifest[url];
      if (prior && fs.existsSync(path.join(root, 'public', prior.path.replace(/^\//, '')))) continue;
      try {
        const response = await fetchRetry(url, {}, 2);
        const type = response.headers.get('content-type')?.split(';')[0].trim();
        const extension = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/gif': 'gif', 'image/avif': 'avif' }[type];
        if (!extension) { await response.body?.cancel(); throw new Error(`Unsupported image type: ${type}`); }
        const maxBytes = 20 * 1024 * 1024;
        const reader = response.body.getReader();
        let size = 0;
        const chunks = [];
        while (true) {
          const { value, done } = await reader.read();
          if (done) break;
          size += value.length;
          if (size > maxBytes) { await reader.cancel(); throw new Error('Image exceeds 20 MB limit'); }
          chunks.push(value);
        }
        if (!size) throw new Error('Empty image');
        const bytes = Buffer.concat(chunks);
        const name = createHash('sha256').update(bytes).digest('hex') + '.' + extension;
        fs.writeFileSync(path.join(mediaDir, name + '.tmp'), bytes);
        fs.renameSync(path.join(mediaDir, name + '.tmp'), path.join(mediaDir, name));
        manifest[url] = { path: '/archive/' + name, bytes: size, contentType: type, archivedAt: new Date().toISOString() };
        downloaded++;
      } catch (error) { imageErrors.push({ url, error: error.message }); }
    }
  }));
  writeJson('database/media-manifest.json', manifest);
  const report = { completedAt: new Date().toISOString(), news: news.length, gallery: gallery.length, apods: apods.length,
    archivedImages: Object.keys(manifest).length, downloaded, pendingApodDates: pending.size, errors, imageErrors };
  writeJson('database/archive-status.json', report);
  console.log(JSON.stringify(report, null, 2));
  if (process.env.GITHUB_STEP_SUMMARY) fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY,
    `## Archive results\n${news.length} news entries, ${gallery.length} gallery entries, ${apods.length} APODs, ${Object.keys(manifest).length} image URLs saved.\n\n${errors.length} feed/API errors; ${imageErrors.length} images pending retry. See database/archive-status.json.\n`);
  // Persist partial successes before failing visibly, so feed problems never erase prior captures.
  if (errors.length || imageErrors.length) process.exitCode = 1;
}
if (require.main === module) main().catch(error => { console.error(error); process.exitCode = 1; });
module.exports = { readJson, writeJson };

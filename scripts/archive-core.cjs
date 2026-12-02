const { XMLParser } = require('fast-xml-parser');
const { createHash } = require('node:crypto');

const feeds = [
  ['https://www.nasa.gov/news-release/feed/', 'NASA News Release', 'NASA'],
  ['https://www.nasa.gov/feed/', 'NASA Missions & Science', 'Space Exploration'],
  ['https://science.nasa.gov/feed/', 'NASA Science Directorate', 'Discoveries'],
  ['https://spacenews.com/feed/', 'SpaceNews Global', 'Space Exploration'],
];
const fallbackImage = 'https://images-assets.nasa.gov/image/PIA25328/PIA25328~orig.jpg';
const text = value => String(value?.['#text'] ?? value ?? '');
function canonicalUrl(value) {
  const url = new URL(String(value).replace(/&amp;/g, '&'));
  if (!['http:', 'https:'].includes(url.protocol)) throw new Error('Unsupported URL');
  url.hash = '';
  if (url.hostname.endsWith('.nasa.gov')) url.protocol = 'https:';
  for (const key of [...url.searchParams.keys()]) {
    if (/^(utm_|fbclid$|gclid$)/i.test(key)) url.searchParams.delete(key);
  }
  url.searchParams.sort();
  return url.href;
}
const idFor = value => 'news-' + createHash('sha256').update(value).digest('hex').slice(0, 20);
function categorize(title, summary, fallback) {
  const value = `${title} ${summary}`.toLowerCase();
  const rules = [
    ['SpaceX', /spacex|falcon|starship|starlink|super heavy/],
    ['Discoveries', /discover|confirms|unveils|detects|breakthrough|first time/],
    ['Galaxies', /galax|andromeda|milky way|deep field|smacs/],
    ['Missions', /mission|voyager|clipper|perseverance|curiosity|osiris|dragonfly/],
    ['NASA', /nasa|goddard|jpl|kennedy|langley/],
    ['Astronomy', /telescope|hubble|webb|stellar|supernova|pulsar|nebula|cosmic/],
    ['Space Exploration', /rover|astronaut|spacecraft|orbit|artemis|lunar|moon|mars/],
  ];
  return rules.find(([, pattern]) => pattern.test(value))?.[0] ?? fallback;
}
function parseFeed(xml, source, category, onError = console.warn) {
  const parsed = new XMLParser({ ignoreAttributes: false }).parse(xml);
  const raw = parsed?.rss?.channel?.item ?? parsed?.feed?.entry ?? [];
  const result = [];
  for (const item of Array.isArray(raw) ? raw : [raw]) {
    try {
      const title = text(item.title).trim();
      const links = Array.isArray(item.link) ? item.link : [item.link];
      const linkValue = links.find(link => link?.['@_rel'] === 'alternate') ?? links[0];
      const link = canonicalUrl(linkValue?.['@_href'] ?? text(linkValue));
      if (!title) continue;
      const date = new Date(text(item.pubDate ?? item.published ?? item.updated ?? item['dc:date']));
      // One invalid date must not discard the rest of the feed, or invent a new date on every run.
      const pubDate = Number.isFinite(date.getTime()) ? date.toISOString() : '1970-01-01T00:00:00.000Z';
      const rawContent = text(item['content:encoded'] ?? item.content ?? item.description ?? item.summary);
      const summary = text(item.description ?? item.summary ?? rawContent)
        .replace(/<[^>]*>/g, '').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim().slice(0, 280);
      const media = [item['media:content'], item['media:thumbnail'], item.enclosure].flat().filter(Boolean);
      const image = media.find(m => m['@_url'] && m['@_medium'] !== 'video' && (!m['@_type'] || String(m['@_type']).startsWith('image/')) && !/youtube\.com|youtu\.be|vimeo\.com/.test(m['@_url']))?.['@_url']
        ?? rawContent.match(/<img[^>]+src=["']([^"']+)/i)?.[1] ?? fallbackImage;
      result.push({ id: idFor(link), title, link, pubDate, source, author: text(item['dc:creator'] ?? item.author?.name ?? source),
        summary, content: rawContent.replace(/<[^>]*>/g, '').replace(/&amp;/g, '&').trim(),
        thumbnail: canonicalUrl(image), category: categorize(title, summary, category),
        tags: [category, source] });
    } catch (error) { onError(`Skipped invalid entry from ${source}: ${error.message}`); }
  }
  return result;
}
function mergeNews(...collections) {
  const byUrl = new Map();
  for (const item of collections.flat()) {
    try {
      const link = canonicalUrl(item.link);
      const existing = byUrl.get(link);
      // Older snapshots fill missing fields, but cannot replace newer/live data.
      byUrl.set(link, { ...item, ...existing, link, id: idFor(link),
        content: existing?.content || item.content || '', thumbnail: existing?.thumbnail || item.thumbnail });
    } catch { /* Keep malformed records out of the index without losing valid ones. */ }
  }
  return [...byUrl.values()].sort((a, b) => (Date.parse(b.pubDate) || 0) - (Date.parse(a.pubDate) || 0));
}
async function fetchRetry(url, options = {}, attempts = 3) {
  for (let attempt = 0; attempt < attempts; attempt++) {
    try {
      const response = await fetch(url, { ...options, signal: AbortSignal.timeout(20000) });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      return response;
    } catch (error) {
      if (attempt === attempts - 1) throw error;
      await new Promise(resolve => setTimeout(resolve, 500 * (attempt + 1)));
    }
  }
}
module.exports = { feeds, fallbackImage, canonicalUrl, parseFeed, mergeNews, fetchRetry };

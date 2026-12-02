const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { canonicalUrl, parseFeed, mergeNews } = require('../scripts/archive-core.cjs');

test('deduplication removes tracking but preserves query-based article identities', () => {
  assert.equal(canonicalUrl('https://example.com/story?id=1&utm_source=rss#top'), 'https://example.com/story?id=1');
  const records = mergeNews([{ link: 'https://example.com/?p=1', pubDate: '2026-01-01', title: 'One' },
    { link: 'https://example.com/?p=2', pubDate: '2026-01-02', title: 'Two' }]);
  assert.equal(records.length, 2);
  assert.equal(records[0].title, 'Two');
});

test('a malformed entry or date does not discard the rest of a feed', () => {
  const xml = `<rss><channel>
    <item><title>Bad URL</title><link>broken</link></item>
    <item><title>Bad date</title><link>https://example.com/one</link><pubDate>invalid</pubDate></item>
    <item><title>Valid</title><link>https://example.com/two</link><pubDate>2026-01-02</pubDate>
    <description><![CDATA[<p>Full feed body</p><img src="https://example.com/image.jpg?a=1&amp;b=2">]]></description></item>
    </channel></rss>`;
  const result = parseFeed(xml, 'NASA', 'NASA', () => {});
  assert.equal(result.length, 2);
  assert.equal(result[0].pubDate, '1970-01-01T00:00:00.000Z');
  assert.equal(result[1].thumbnail, 'https://example.com/image.jpg?a=1&b=2');
  assert.match(result[1].content, /Full feed body/);
});

test('Atom alternate links and single entries are supported', () => {
  const result = parseFeed(`<feed><entry><title>Atom</title><link rel="self" href="https://example.com/self"/>
    <link rel="alternate" href="https://example.com/article"/><updated>2026-02-01</updated></entry></feed>`, 'NASA', 'NASA');
  assert.equal(result[0].link, 'https://example.com/article');
});

test('new captures retain archived stories and missing full content; repeat merges are stable', () => {
  const old = [{ id: 'old', link: 'https://example.com/a', title: 'Old title', content: 'Saved body', pubDate: '2026-01-01' },
    { id: 'gone', link: 'https://example.com/gone', title: 'No longer in RSS', pubDate: '2025-01-01' }];
  const fresh = [{ link: 'https://example.com/a?utm_source=rss', title: 'Updated', pubDate: '2026-01-01' }];
  const merged = mergeNews(fresh, old);
  assert.equal(merged.length, 2);
  assert.equal(merged[0].title, 'Updated');
  assert.equal(merged[0].content, 'Saved body');
  assert.deepEqual(mergeNews(merged, old), merged);
});

test('archive job preserves old records, saves real image bytes, retries failures and is repeatable', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'astronomia-test-'));
  try {
    fs.mkdirSync(path.join(dir, 'database'));
    fs.writeFileSync(path.join(dir, 'database/news_archive.json'), JSON.stringify([
      { id: 'old', title: 'Archived', link: 'https://example.com/old', pubDate: '2020-01-01', thumbnail: 'https://example.com/good.jpg' },
      { id: 'retry', title: 'Retry', link: 'https://example.com/retry', pubDate: '2020-01-01', thumbnail: 'https://example.com/retry.jpg' },
    ]));
    const preload = path.join(dir, 'mock.cjs');
    fs.writeFileSync(preload, `global.fetch = async input => {
      const url = new URL(input);
      if (url.pathname.endsWith('.jpg')) {
        if (url.pathname.includes('retry') && !process.env.RETRY_OK) return new Response('', {status: 503});
        return new Response(Buffer.from([255,216,255,224,0,16,74,70,73,70,255,217]), {headers: {'content-type': 'image/jpeg'}});
      }
      if (url.hostname === 'api.nasa.gov') return Response.json({date: url.searchParams.get('date'), title: 'APOD', media_type: 'image', url: 'https://example.com/good.jpg'});
      if (url.hostname === 'images-api.nasa.gov') return Response.json({collection: {items: []}});
      return new Response('<rss><channel><item><title>Fresh</title><link>https://example.com/fresh</link><pubDate>invalid</pubDate><description>Captured body</description><media:content url="https://example.com/good.jpg" type="image/jpeg" /></item></channel></rss>');
    };`);
    const script = path.resolve(__dirname, '../scripts/archive.cjs');
    const run = env => spawnSync(process.execPath, ['--require', preload, script], { cwd: dir, env: { ...process.env, GITHUB_STEP_SUMMARY: '', ...env }, encoding: 'utf8', timeout: 30000 });
    const first = run({ RETRY_OK: '' });
    assert.equal(first.status, 1, first.stderr);
    const read = name => JSON.parse(fs.readFileSync(path.join(dir, 'database', name), 'utf8'));
    assert.equal(read('news_archive.json').length, 3);
    const manifest = read('media-manifest.json');
    assert.ok(manifest['https://example.com/good.jpg']);
    assert.equal(manifest['https://example.com/retry.jpg'], undefined);
    const local = path.join(dir, 'public', manifest['https://example.com/good.jpg'].path);
    assert.equal(fs.readFileSync(local)[0], 255);
    assert.equal(read('archive-status.json').imageErrors.length, 1);
    const second = run({ RETRY_OK: '1' });
    assert.equal(second.status, 0, second.stderr);
    assert.equal(read('news_archive.json').length, 3);
    assert.ok(read('media-manifest.json')['https://example.com/retry.jpg']);
    assert.equal(read('archive-status.json').imageErrors.length, 0);
    assert.equal(fs.readdirSync(path.join(dir, 'public/archive')).length, 1, 'identical bytes share a file');
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

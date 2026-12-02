const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');

function load(file, mocks, context = {}) {
  const source = ts.transpileModule(fs.readFileSync(path.resolve(__dirname, '../src/lib', file), 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const exports = {};
  vm.runInNewContext(source, { exports, require: name => mocks[name] ?? require(name), process: { env: { NETLIFY: 'true' } },
    Buffer, Blob, Uint8Array, URL, AbortSignal, ...context });
  return exports;
}

test('Netlify article and image saves survive new instances; separate article keys prevent lost saves', async () => {
  const stores = new Map();
  const getStore = ({ name, consistency }) => {
    assert.equal(consistency, 'strong');
    if (!stores.has(name)) stores.set(name, new Map());
    const data = stores.get(name);
    return {
      async set(key, value, options) { data.set(key, { value, ...options }); },
      async setJSON(key, value) { data.set(key, value); },
      async get(key) { return data.get(key) ?? null; },
      async *list({ prefix }) { yield { blobs: [...data.keys()].filter(key => key.startsWith(prefix)).map(key => ({ key })) }; },
    };
  };
  const seed = { slug: 'seed', title: 'Bundled custom article' };
  const mocks = { '@netlify/blobs': { getStore }, './db': { getDbArticles: () => [seed], saveDbArticles: () => assert.fail('Must not write ephemeral disk') } };
  const create = () => load('article-storage.ts', mocks, { fetch: async () => new Response(new Uint8Array([255, 216, 255]), { headers: { 'content-type': 'image/jpeg' } }) });
  const article = slug => ({ slug, title: slug, content: 'Body', coverImage: 'https://example.com/cover.jpg', author: { name: 'Editor', avatar: 'https://example.com/avatar.jpg' } });
  await Promise.all([create().writeStoredArticle(article('one')), create().writeStoredArticle(article('two'))]);
  const records = await create().readStoredArticles();
  assert.equal(records.length, 3);
  assert.match(records.find(item => item.slug === 'one').coverImage, /^\/api\/archive-images\/[a-f0-9]{64}$/);
  assert.equal(stores.get('astronomia-editorial-images').size, 1);
  await create().deleteStoredArticle('seed');
  assert.equal((await create().readStoredArticles()).length, 2, 'tombstones survive fresh instances');
  const broken = load('article-storage.ts', mocks, { fetch: async () => new Response('No', { status: 503 }) });
  await assert.rejects(broken.writeStoredArticle(article('failed')), /Image download failed/);
  assert.equal((await create().readStoredArticles()).length, 2, 'never publish an article with failed image storage');
});

test('admin sessions require a valid signature and expire', () => {
  const session = load('admin-session.ts', {}, { process: { env: { ADMIN_PANEL: 'test-password' } } });
  const token = session.createSession();
  const request = value => new Request('https://example.com/api/admin/articles', { headers: { cookie: `${session.sessionCookie}=${value}` } });
  assert.equal(session.isAdmin(request(token)), true);
  assert.equal(session.isAdmin(request(token + 'x')), false);
  assert.equal(session.isAdmin(request('1.bad')), false);
  assert.equal(session.isAdmin(new Request('https://example.com')), false);
  const other = load('admin-session.ts', {}, { process: { env: { ADMIN_PANEL: 'changed' } } });
  assert.equal(other.isAdmin(request(token)), false);
});

test('admin access fails closed without ADMIN_PANEL, even if the old variable exists', () => {
  const session = load('admin-session.ts', {}, { process: { env: { ADMIN_PASSWORD: 'obsolete' } } });
  assert.equal(session.adminPassword(), '');
  assert.equal(session.isAdmin(new Request('https://example.com')), false);
  assert.throws(() => session.createSession(), /ADMIN_PANEL is not configured/);
});

test('local database migration merges content, preserves settings and leaves sources intact', () => {
  const os = require('node:os');
  const { databaseDirectory, prepareDatabase } = require('../scripts/local-db.cjs');
  assert.equal(databaseDirectory({ platform: 'win32', env: {} }), 'D:\\Astronomia\\database');
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'astronomia-migration-'));
  try {
    const cwd = path.join(root, 'project');
    const legacyDir = path.join(root, 'old-temp');
    const target = path.join(root, 'destination');
    fs.mkdirSync(path.join(cwd, 'database'), { recursive: true });
    fs.mkdirSync(legacyDir);
    const write = (dir, name, value) => fs.writeFileSync(path.join(dir, name), JSON.stringify(value));
    const read = name => JSON.parse(fs.readFileSync(path.join(target, name), 'utf8'));
    write(legacyDir, 'config.json', { maintenanceMode: true, adminPassword: 'obsolete' });
    write(path.join(cwd, 'database'), 'config.json', { maintenanceMode: false });
    write(legacyDir, 'articles.json', [{ slug: 'local', title: 'Local version' }]);
    write(path.join(cwd, 'database'), 'articles.json', [{ slug: 'seed', title: 'Bundled' }, { slug: 'local', title: 'Older' }]);
    write(legacyDir, 'news_archive.json', [{ link: 'https://example.com/a', title: 'A', pubDate: '2026-01-01' }]);
    write(path.join(cwd, 'database'), 'news_archive.json', [{ link: 'https://example.com/b', title: 'B', pubDate: '2026-01-02' }]);
    prepareDatabase(target, { cwd, legacyDir });
    assert.equal(read('config.json').maintenanceMode, true);
    assert.equal('adminPassword' in read('config.json'), false);
    assert.equal(read('articles.json').length, 2);
    assert.equal(read('articles.json').find(item => item.slug === 'local').title, 'Local version');
    assert.equal(read('news_archive.json').length, 2);
    assert.ok(fs.existsSync(path.join(legacyDir, 'config.json')));
    write(target, 'config.json', { maintenanceMode: false });
    prepareDatabase(target, { cwd, legacyDir });
    assert.equal(read('config.json').maintenanceMode, false);
    assert.equal(read('articles.json').length, 2);
    assert.equal(read('news_archive.json').length, 2);
    assert.equal(fs.readdirSync(target).some(name => name.endsWith('.tmp')), false);
  } finally { fs.rmSync(root, { recursive: true, force: true }); }
});

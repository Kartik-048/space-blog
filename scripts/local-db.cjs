const fs = require('node:fs');
const path = require('node:path');
const { randomUUID } = require('node:crypto');
const { mergeNews } = require('./archive-core.cjs');

function databaseDirectory({ platform = process.platform, cwd = process.cwd(), env = process.env } = {}) {
  if (env.ASTRONOMIA_DB_DIR) {
    if (!path.isAbsolute(env.ASTRONOMIA_DB_DIR)) throw new Error('ASTRONOMIA_DB_DIR must be an absolute path');
    return path.resolve(env.ASTRONOMIA_DB_DIR);
  }
  return platform === 'win32' ? 'D:\\Astronomia\\database' : path.join(cwd, 'database');
}

function writeJson(file, value) {
  const temporary = `${file}.${randomUUID()}.tmp`;
  try {
    fs.writeFileSync(temporary, JSON.stringify(value, null, 2) + '\n', 'utf8');
    fs.renameSync(temporary, file);
  } finally {
    if (fs.existsSync(temporary)) fs.unlinkSync(temporary);
  }
}

function withoutPassword(config) {
  const { adminPassword: _obsolete, ...settings } = config;
  return settings;
}

function prepareDatabase(directory, { cwd = process.cwd(), legacyDir = path.join(process.env.TEMP || '/tmp', 'astronomia_db') } = {}) {
  fs.mkdirSync(directory, { recursive: true });
  const probe = path.join(directory, `.write-test-${randomUUID()}`);
  fs.writeFileSync(probe, 'ok');
  fs.unlinkSync(probe);
  // The destination wins conflicts; legacy runtime data wins over bundled seeds.
  // Copy/merge only: never delete the old database or overwrite existing settings.
  const sources = [legacyDir, path.join(cwd, 'database')].filter(source => path.resolve(source) !== path.resolve(directory));
  for (const source of sources) {
    if (!fs.existsSync(source)) continue;
    for (const name of fs.readdirSync(source).filter(name => name.endsWith('.json'))) {
      const sourceFile = path.join(source, name);
      if (!fs.statSync(sourceFile).isFile()) continue;
      const target = path.join(directory, name);
      const incoming = JSON.parse(fs.readFileSync(sourceFile, 'utf8'));
      if (!fs.existsSync(target)) {
        writeJson(target, name === 'config.json' ? withoutPassword(incoming) : incoming);
      } else if (name === 'news_archive.json') {
        const current = JSON.parse(fs.readFileSync(target, 'utf8'));
        writeJson(target, mergeNews(current, incoming));
      } else if (name === 'articles.json') {
        const current = JSON.parse(fs.readFileSync(target, 'utf8'));
        const bySlug = new Map([...incoming, ...current].map(article => [article.slug, article]));
        writeJson(target, [...bySlug.values()]);
      }
    }
  }
  const configFile = path.join(directory, 'config.json');
  if (fs.existsSync(configFile)) {
    const config = JSON.parse(fs.readFileSync(configFile, 'utf8'));
    if ('adminPassword' in config) writeJson(configFile, withoutPassword(config));
  }
  return directory;
}

if (require.main === module) console.log(prepareDatabase(databaseDirectory()));
module.exports = { databaseDirectory, prepareDatabase, withoutPassword };

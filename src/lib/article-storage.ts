import { getStore } from '@netlify/blobs';
import { createHash } from 'crypto';
import { Article } from './types';
import { getDbArticles, saveDbArticles } from './db';

export const usesNetlifyStorage = () => Boolean(process.env.NETLIFY || process.env.NETLIFY_BLOBS_CONTEXT || globalThis.netlifyBlobsContext);
export const articleStore = () => getStore({ name: 'astronomia-editorial', consistency: 'strong' });
export const imageStore = () => getStore({ name: 'astronomia-editorial-images', consistency: 'strong' });

// A key per article prevents simultaneous saves of different articles from overwriting one another.
export async function readStoredArticles(): Promise<Article[]> {
  const local = getDbArticles();
  if (!usesNetlifyStorage()) return local;
  const store = articleStore();
  const records = new Map(local.map(article => [article.slug, article]));
  for await (const page of store.list({ prefix: 'articles/', paginate: true })) {
    for (const blob of page.blobs) {
      const record = await store.get(blob.key, { type: 'json' }) as { article?: Article; slug: string; deleted?: boolean } | null;
      if (!record) continue;
      if (record.deleted) records.delete(record.slug);
      else if (record.article) records.set(record.slug, record.article);
    }
  }
  return Array.from(records.values());
}

async function saveImage(url: string): Promise<string> {
  if (url.startsWith('/')) return url;
  const parsed = new URL(url);
  if (parsed.protocol !== 'https:') throw new Error('Article images must use HTTPS');
  const response = await fetch(url, { signal: AbortSignal.timeout(20000) });
  if (!response.ok) throw new Error(`Image download failed: HTTP ${response.status}`);
  const type = response.headers.get('content-type')?.split(';')[0];
  if (!type || !['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/avif'].includes(type)) {
    await response.body?.cancel();
    throw new Error('Unsupported article image type');
  }
  const reader = response.body!.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.length;
    if (size > 20 * 1024 * 1024) { await reader.cancel(); throw new Error('Article image exceeds 20 MB'); }
    chunks.push(value);
  }
  if (!size) throw new Error('Article image is empty');
  const bytes = Buffer.concat(chunks);
  const key = createHash('sha256').update(bytes).digest('hex');
  await imageStore().set(key, new Blob([new Uint8Array(bytes)], { type }), { metadata: { contentType: type } });
  return `/api/archive-images/${key}`;
}

export async function writeStoredArticle(article: Article): Promise<Article> {
  let saved = article;
  if (usesNetlifyStorage()) {
    // Persist images before publishing the article. A failed image save is reported, never a false success.
    saved = { ...article, coverImage: await saveImage(article.coverImage),
      author: { ...article.author, avatar: await saveImage(article.author.avatar) } };
    await articleStore().setJSON(`articles/${article.slug}`, { slug: article.slug, article: saved });
  } else {
    const current = getDbArticles();
    saveDbArticles([article, ...current.filter(item => item.slug !== article.slug)]);
  }
  return saved;
}

export async function deleteStoredArticle(slug: string): Promise<void> {
  if (usesNetlifyStorage()) {
    // Tombstones prevent a deleted bundled custom article from reappearing on redeployment.
    await articleStore().setJSON(`articles/${slug}`, { slug, deleted: true });
  } else saveDbArticles(getDbArticles().filter(item => item.slug !== slug));
}

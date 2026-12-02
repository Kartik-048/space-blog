import { NewsItem } from './types';
import fallbackNews from '@/data/fallback-news.json';
import { getDbNews } from './db';
import { archivedMedia } from './archived-media';
import { feeds, parseFeed, mergeNews } from '../../scripts/archive-core.cjs';

let cache: { items: NewsItem[]; timestamp: number } | null = null;
let pending: Promise<NewsItem[]> | null = null;
const TTL = 30 * 60 * 1000;

async function refresh(force: boolean): Promise<NewsItem[]> {
  const results = await Promise.allSettled(feeds.map(async ([url, source, category]: string[]) => {
    const response = await fetch(url, {
      headers: { Accept: 'application/rss+xml, application/xml, text/xml', 'User-Agent': 'Astronomia/1.0' },
      signal: AbortSignal.timeout(15000),
      ...(force ? { cache: 'no-store' as const } : { next: { revalidate: 1800 } }),
    });
    if (!response.ok) throw new Error(`${source}: HTTP ${response.status}`);
    return parseFeed(await response.text(), source, category);
  }));
  const fresh = results.flatMap(result => {
    if (result.status === 'fulfilled') return result.value;
    console.warn('News feed unavailable:', result.reason);
    return [];
  });
  // Durable captures are made by the archive job, not by ephemeral Netlify functions.
  const items = (mergeNews(fresh, getDbNews(), fallbackNews) as NewsItem[])
    .map(item => ({ ...item, thumbnail: archivedMedia(item.thumbnail) }));
  cache = { items, timestamp: Date.now() };
  return items;
}

export async function fetchSpaceNews(forceRefresh = false): Promise<NewsItem[]> {
  if (!forceRefresh && cache && Date.now() - cache.timestamp < TTL) return cache.items;
  if (!pending) pending = refresh(forceRefresh).finally(() => { pending = null; });
  return pending;
}

export async function syncNewsCatchup(sinceDateIso?: string | null) {
  const before = new Set(getDbNews().map(item => item.link));
  const allNews = await fetchSpaceNews(true);
  const cutoff = sinceDateIso ? Date.parse(sinceDateIso) : 0;
  const newArticles = allNews.filter(item => !before.has(item.link) && Date.parse(item.pubDate) > cutoff);
  return { allNews, newArticles, newArticlesCount: newArticles.length, cutoffDate: sinceDateIso || new Date().toISOString() };
}

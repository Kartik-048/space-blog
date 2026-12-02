import { Article } from './types';
import articlesData from '@/data/articles.json';
import { readStoredArticles } from './article-storage';
import { archivedMedia } from './archived-media';

export async function getAllArticles(): Promise<Article[]> {
  const dbArticles = await readStoredArticles();
  const baseArticles = articlesData as Article[];
  const seenSlugs = new Set<string>();
  const combined: Article[] = [];

  for (const art of dbArticles) {
    if (!seenSlugs.has(art.slug)) {
      seenSlugs.add(art.slug);
      combined.push(art);
    }
  }

  for (const art of baseArticles) {
    if (!seenSlugs.has(art.slug)) {
      seenSlugs.add(art.slug);
      combined.push(art);
    }
  }

  return combined.sort((a, b) => new Date(b.publishedAt).getTime() - new Date(a.publishedAt).getTime())
    .map(article => ({ ...article, coverImage: archivedMedia(article.coverImage), author: { ...article.author, avatar: archivedMedia(article.author.avatar) } }));
}

export async function getFeaturedArticles(): Promise<Article[]> {
  const all = await getAllArticles();
  return all.filter(a => a.featured);
}

export async function getArticleBySlug(slug: string): Promise<Article | undefined> {
  const all = await getAllArticles();
  return all.find(a => a.slug === slug);
}

export async function getRelatedArticles(currentSlug: string, category: string, limit = 2): Promise<Article[]> {
  const all = await getAllArticles();
  return all
    .filter(a => a.slug !== currentSlug)
    .sort((a, b) => (a.category === category ? -1 : 1))
    .slice(0, limit);
}

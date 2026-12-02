import ArticleList from '@/components/ArticleList';
import { getAllArticles } from '@/lib/articles';

export const dynamic = 'force-dynamic';

export default async function ArticlesPage() {
  return <ArticleList articles={await getAllArticles()} />;
}

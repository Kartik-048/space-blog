import { NextResponse } from 'next/server';
import { readStoredArticles, writeStoredArticle, deleteStoredArticle } from '@/lib/article-storage';
import { isAdmin } from '@/lib/admin-session';
import { revalidatePath } from 'next/cache';
import { Article } from '@/lib/types';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  if (!isAdmin(request)) return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
  const articles = await readStoredArticles();
  return NextResponse.json({ success: true, articles });
}

export async function POST(request: Request) {
  if (!isAdmin(request)) return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
  try {
    const article: Article = await request.json();
    if (!article.slug || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(article.slug) || !article.title || !article.content || !article.author?.avatar || !article.coverImage) {
      return NextResponse.json({ success: false, error: 'A valid slug, title, content, author and cover image are required.' }, { status: 400 });
    }
    const saved = await writeStoredArticle(article);
    revalidatePath('/');
    revalidatePath('/articles');
    revalidatePath(`/articles/${article.slug}`);
    return NextResponse.json({ success: true, article: saved });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err.message }, { status: 500 });
  }
}

export async function DELETE(request: Request) {
  if (!isAdmin(request)) return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
  try {
    const { slug } = await request.json();
    if (typeof slug !== 'string' || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) return NextResponse.json({ success: false, error: 'Invalid slug' }, { status: 400 });
    await deleteStoredArticle(slug);
    revalidatePath('/');
    revalidatePath('/articles');
    revalidatePath(`/articles/${slug}`);
    return NextResponse.json({ success: true, message: 'Article removed' });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err.message }, { status: 500 });
  }
}

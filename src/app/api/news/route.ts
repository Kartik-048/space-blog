import { NextResponse } from 'next/server';
import { fetchSpaceNews } from '@/lib/rss';
import { getDbConfig } from '@/lib/db';
import { NewsCategory } from '@/lib/types';

export const dynamic = 'force-dynamic';
export const revalidate = 1800; // 30 minutes

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const category = searchParams.get('category') as NewsCategory | null;
    const query = searchParams.get('q')?.toLowerCase() || '';
    const positiveInt = (value: string | null, fallback: number, max: number) => {
      const number = Number(value);
      return Number.isSafeInteger(number) && number > 0 ? Math.min(number, max) : fallback;
    };
    const page = positiveInt(searchParams.get('page'), 1, 1000000);
    const limit = positiveInt(searchParams.get('limit'), 12, 100);
    const forceRefresh = searchParams.get('refresh') === 'true';

    let news = await fetchSpaceNews(forceRefresh);
    const dbConfig = getDbConfig();

    // Filter by category
    if (category && category !== 'All') {
      news = news.filter(item => item.category === category);
    }

    // Filter by search query
    if (query) {
      news = news.filter(
        item =>
          item.title.toLowerCase().includes(query) ||
          item.summary.toLowerCase().includes(query) ||
          item.source.toLowerCase().includes(query)
      );
    }

    if (searchParams.get('sort') === 'oldest') news = [...news].reverse();

    const total = news.length;
    const startIndex = (page - 1) * limit;
    const paginatedItems = news.slice(startIndex, startIndex + limit);

    return NextResponse.json({
      success: true,
      data: paginatedItems,
      reconnectionReport: dbConfig.lastReconnectionReport,
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
        hasMore: startIndex + limit < total,
      },
    });
  } catch (error) {
    console.error('API News Error:', error);
    return NextResponse.json(
      { success: false, error: 'Failed to aggregate space news' },
      { status: 500 }
    );
  }
}

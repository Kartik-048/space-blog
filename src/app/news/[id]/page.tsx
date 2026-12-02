import Image from 'next/image';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { fetchSpaceNews } from '@/lib/rss';
import { formatDate } from '@/lib/utils';

export const dynamic = 'force-dynamic';

export default async function NewsArchiveEntry({ params }: { params: { id: string } }) {
  const item = (await fetchSpaceNews()).find(entry => entry.id === params.id);
  if (!item) notFound();
  return (
    <article className="max-w-4xl mx-auto px-4 py-12 space-y-6">
      <Link href="/news" className="text-cosmic-cyan">← News archive</Link>
      <p className="text-sm text-slate-400">{item.source} · {formatDate(item.pubDate)}</p>
      <h1 className="text-4xl font-serif font-bold">{item.title}</h1>
      <div className="relative h-80 rounded-2xl overflow-hidden">
        <Image src={item.thumbnail} alt={item.title} fill sizes="(max-width: 900px) 100vw, 900px" className="object-cover" unoptimized={!item.thumbnail.startsWith('/')} />
      </div>
      <div className="text-slate-200 leading-relaxed whitespace-pre-line">{item.content || item.summary}</div>
      <p className="text-sm text-slate-400">Saved from the publisher’s feed. Some publishers supply only an excerpt.</p>
      <a href={item.link} target="_blank" rel="noopener noreferrer" className="inline-block text-cosmic-cyan">Read original source →</a>
    </article>
  );
}

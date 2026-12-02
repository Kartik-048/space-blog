import Image from 'next/image';
import Link from 'next/link';
import apods from '../../../database/apod_archive.json';
import status from '../../../database/archive-status.json';
import { ApodData } from '@/lib/types';
import { archivedMedia } from '@/lib/archived-media';

export const metadata = { title: 'Content Archive — Astronomia' };

export default function ArchivePage() {
  return (
    <div className="max-w-7xl mx-auto px-4 py-12 space-y-8">
      <header className="space-y-3">
        <h1 className="text-4xl font-serif font-bold">Content Archive</h1>
        <p className="text-slate-300">Saved stories, photography and daily astronomy pictures remain available after they leave the live feeds.</p>
        <p className="text-sm text-slate-400">Last capture: {status.completedAt || 'Awaiting first archive run'}. {status.archivedImages} image URLs saved.</p>
        <div className="flex gap-6 text-cosmic-cyan">
          <Link href="/news">Browse and search all news →</Link>
          <Link href="/gallery">Browse saved photography →</Link>
          <Link href="/articles">Editorial articles →</Link>
        </div>
      </header>
      <h2 className="text-2xl font-serif">Astronomy Picture of the Day history</h2>
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
        {(apods as ApodData[]).map(item => (
          <article key={item.date} className="bg-space-900 border border-white/10 rounded-2xl overflow-hidden">
            {item.media_type === 'image' && (
              <a href={archivedMedia(item.hdurl || item.url)} target="_blank" rel="noopener noreferrer" className="relative block h-56">
                <Image src={archivedMedia(item.url)} alt={item.title} fill sizes="(max-width: 768px) 100vw, 33vw" className="object-cover" unoptimized={!archivedMedia(item.url).startsWith('/')} />
              </a>
            )}
            <div className="p-5 space-y-3">
              <p className="text-xs text-cosmic-cyan">{item.date}</p>
              <h3 className="font-serif text-xl">{item.title}</h3>
              <p className="text-sm text-slate-300">{item.explanation}</p>
              <p className="text-xs text-slate-400">{item.copyright || 'NASA APOD'}</p>
              <a className="text-sm text-cosmic-cyan" href={`https://apod.nasa.gov/apod/ap${item.date.slice(2).replace(/-/g, '')}.html`} target="_blank" rel="noopener noreferrer">Original source{item.media_type === 'video' ? ' / video' : ''} →</a>
            </div>
          </article>
        ))}
      </div>
    </div>
  );
}

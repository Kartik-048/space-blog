import curatedGallery from '@/data/gallery.json';
import { GalleryCategory, GalleryItem } from './types';
import savedGallery from '../../database/gallery_archive.json';
import { archivedMedia } from './archived-media';

function archivedGallery(items: GalleryItem[]): GalleryItem[] {
  return items.map(item => {
    const thumbUrl = archivedMedia(item.thumbUrl);
    const highResUrl = archivedMedia(item.highResUrl);
    return { ...item, thumbUrl, highResUrl: highResUrl.startsWith('/') ? highResUrl : thumbUrl.startsWith('/') ? thumbUrl : highResUrl };
  });
}

const CATEGORY_SEARCH_TERMS: Record<Exclude<GalleryCategory, 'All'>, string> = {
  Galaxies: 'spiral galaxy hubble webb',
  Nebulas: 'nebula carina orion tarantula',
  Planets: 'jupiter saturn mars jpl',
  Moons: 'europa titan enceladus callisto',
  'Black Holes': 'black hole event horizon accretion disk',
  'Solar System': 'sun solar flare coronal mass ejection comet',
  'Deep Space': 'deep field smacs cosmic web hubble',
  Spacecraft: 'james webb space telescope voyager rover artemis',
};

const CURATED_GALLERY_ITEMS: GalleryItem[] = curatedGallery as GalleryItem[];

export async function fetchGalleryItems(category: GalleryCategory = 'All', search?: string): Promise<GalleryItem[]> {
  const query = search?.trim().toLowerCase();
  const saved = [...CURATED_GALLERY_ITEMS, ...savedGallery as GalleryItem[]].filter(item =>
    (category === 'All' || item.category === category) &&
    (!query || `${item.title} ${item.description} ${item.keywords?.join(' ')}`.toLowerCase().includes(query)));
  const combine = (live: GalleryItem[]) => archivedGallery(Array.from(new Map([...saved, ...live].map(item => [item.nasa_id, item])).values()));
  const searchTerm = search
    ? search
    : category !== 'All'
    ? CATEGORY_SEARCH_TERMS[category] || category
    : 'space telescope hubble webb';

  const url = `https://images-api.nasa.gov/search?q=${encodeURIComponent(searchTerm)}&media_type=image&page_size=20`;

  try {
    const res = await fetch(url, {
      next: { revalidate: 3600 },
      headers: {
        Accept: 'application/json',
      },
      signal: AbortSignal.timeout(15000),
    });

    if (res.ok) {
      const data = await res.json();
      const items = data?.collection?.items || [];

      if (Array.isArray(items) && items.length > 0) {
        const mappedItems: GalleryItem[] = [];

        for (const item of items) {
          const itemData = item.data?.[0];
          const links = item.links || [];
          if (!itemData) continue;

          // Find thumbnail link
          const thumbLink = links.find((l: any) => l.rel === 'preview' || l.render === 'image')?.href;
          if (!thumbLink) continue;

          // High res replacement if possible
          const highResUrl = saved.find(savedItem => savedItem.nasa_id === itemData.nasa_id)?.highResUrl || thumbLink;

          mappedItems.push({
            nasa_id: itemData.nasa_id || 'nasa-' + Math.random().toString(36).substring(2, 8),
            title: itemData.title || 'Cosmic Observation',
            description: itemData.description || 'Scientific observation recorded by NASA space telescopes and planetary exploration probes.',
            date_created: itemData.date_created ? itemData.date_created.split('T')[0] : 'Recent',
            center: itemData.center || 'NASA',
            photographer: itemData.photographer || itemData.secondary_creator || 'NASA Science Mission',
            keywords: itemData.keywords || ['Space', 'Astronomy'],
            thumbUrl: thumbLink,
            highResUrl: highResUrl,
            category: saved.find(savedItem => savedItem.nasa_id === itemData.nasa_id)?.category || (category === 'All' ? 'Deep Space' : category),
          });
        }

        if (mappedItems.length > 0) {
          return combine(mappedItems);
        }
      }
    }
  } catch (err) {
    console.warn('NASA Images API fetch failed, falling back to curated collection:', err);
  }

  // Fallback to curated collection
  return combine([]);
}

export function getCuratedGallery(): GalleryItem[] {
  return CURATED_GALLERY_ITEMS;
}

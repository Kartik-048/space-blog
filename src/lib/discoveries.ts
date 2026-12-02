import { Discovery } from './types';
import { archivedMedia } from './archived-media';
import discoveriesData from '@/data/discoveries.json';

const DISCOVERIES: Discovery[] = (discoveriesData as Discovery[]).map(item => ({ ...item, imageUrl: archivedMedia(item.imageUrl) }));

export function getAllDiscoveries(): Discovery[] {
  return DISCOVERIES;
}

export function getDiscoveryBySlug(slug: string): Discovery | undefined {
  return DISCOVERIES.find(d => d.slug === slug);
}

import manifest from '../../database/media-manifest.json';

// This index is bundled with each deployment; no writable server disk is required.
export function archivedMedia(url: string): string {
  const entry = (manifest as Record<string, { path: string }>)[url?.replace(/&amp;/g, '&')];
  return entry?.path || url;
}

import { imageStore, usesNetlifyStorage } from '@/lib/article-storage';

export const dynamic = 'force-dynamic';

export async function GET(_request: Request, { params }: { params: { id: string } }) {
  if (!/^[a-f0-9]{64}$/.test(params.id) || !usesNetlifyStorage()) return new Response('Not found', { status: 404 });
  const image = await imageStore().getWithMetadata(params.id, { type: 'arrayBuffer' });
  if (!image) return new Response('Not found', { status: 404 });
  return new Response(image.data, { headers: {
    'Content-Type': String(image.metadata.contentType || 'application/octet-stream'),
    'Cache-Control': 'public, max-age=31536000, immutable',
    'X-Content-Type-Options': 'nosniff',
  } });
}

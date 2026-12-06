import { system } from '@/lib/db';

/** An institute's logo as a picture file, for emails (email programs do not show pictures written into the page). */
export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const id = Number((await params).id) || 0;
  const [i] = await system((q) => q('SELECT logo, logo_type FROM institute WHERE id=$1 AND logo IS NOT NULL', [id]));
  if (!i) return new Response('Not found', { status: 404 });
  return new Response(new Uint8Array(i.logo), { headers: { 'content-type': i.logo_type, 'cache-control': 'public, max-age=86400', 'x-content-type-options': 'nosniff' } });
}

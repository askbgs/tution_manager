import { requireUser } from '@/lib/auth';
import { tenant } from '@/lib/db';

/** Shows a saved bill photo or PDF to staff who may see expenses. */
export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const u = await requireUser({ perm: 'expenses' }), id = Number((await params).id) || 0;
  const [f] = await tenant(u.institute_id, (q) => q('SELECT data, type FROM expense_file WHERE expense_id=$1', [id]));
  if (!f) return new Response('Not found', { status: 404 });
  return new Response(new Uint8Array(f.data), { headers: { 'content-type': f.type, 'content-disposition': 'inline', 'x-content-type-options': 'nosniff',
    'content-security-policy': "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; sandbox", 'cache-control': 'private, max-age=3600' } });
}

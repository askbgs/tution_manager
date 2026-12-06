import { requireUser } from '@/lib/auth';
import { tenant } from '@/lib/db';
import { invoicePdf } from '@/lib/invoice-pdf';

/** Download the PDF invoice of a payment, in the institute's invoice design. */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const u = await requireUser({ perm: 'fees' }), id = Number((await params).id) || 0;
  let r;
  try { r = await tenant(u.institute_id, async (q) => (await q('SELECT 1 FROM payment WHERE id=$1', [id])).length ? invoicePdf(q, [id]) : null); }
  catch (e: any) { console.error('[pdf] receipt', id, e?.stack ?? e); return new Response(`The PDF could not be made: ${e?.message ?? e}`, { status: 503 }); }
  if (!r) return new Response('Not found', { status: 404 });
  const dl = new URL(req.url).searchParams.has('download');
  return new Response(new Uint8Array(r.pdf), { headers: { 'content-type': 'application/pdf', 'content-disposition': `${dl ? 'attachment' : 'inline'}; filename="${r.name}"`, 'cache-control': 'private, no-store' } });
}

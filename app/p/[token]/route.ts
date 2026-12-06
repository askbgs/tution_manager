import { system } from '@/lib/db';
import { invoicePdf } from '@/lib/invoice-pdf';
import { readInvoiceToken } from '@/lib/receipt-link';

/** The PDF invoice from a signed link (attached to the receipt email, and opened by n8n to attach it). */
export async function GET(_: Request, { params }: { params: Promise<{ token: string }> }) {
  const ids = readInvoiceToken((await params).token);
  if (!ids) return new Response('Not found', { status: 404 });
  let r;
  try { r = await system((q) => invoicePdf(q, ids)); }
  catch (e: any) { console.error('[pdf] invoice', ids.join('-'), e?.stack ?? e); return new Response('The PDF could not be made right now. Please try again later.', { status: 503, headers: { 'retry-after': '60' } }); }
  if (!r) return new Response('Not found', { status: 404 });
  return new Response(new Uint8Array(r.pdf), { headers: { 'content-type': 'application/pdf', 'content-disposition': `inline; filename="${r.name}"`, 'cache-control': 'private, max-age=300', 'x-robots-tag': 'noindex' } });
}

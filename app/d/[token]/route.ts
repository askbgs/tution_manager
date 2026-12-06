import { system } from '@/lib/db';
import { dayCloseData, dayCloseHtml, readDayToken } from '@/lib/day-close';
import { htmlToPdf } from '@/lib/invoice-pdf';

/** The day-end summary PDF from the signed link sent to the owner (also fetched by n8n to attach it). */
export async function GET(_: Request, { params }: { params: Promise<{ token: string }> }) {
  const id = readDayToken((await params).token);
  if (!id) return new Response('Not found', { status: 404 });
  try {
    const d = await system((q) => dayCloseData(q, id));
    if (!d) return new Response('Not found', { status: 404 });
    const pdf = await htmlToPdf([dayCloseHtml(d)]);
    return new Response(new Uint8Array(pdf), { headers: { 'content-type': 'application/pdf', 'content-disposition': `inline; filename="Day-end-${d.c.day}.pdf"`, 'cache-control': 'private, no-store', 'x-robots-tag': 'noindex' } });
  } catch (e: any) {
    console.error('[pdf] day close', id, e?.stack ?? e);
    return new Response('The PDF could not be made right now. Please try again later.', { status: 503, headers: { 'retry-after': '60' } });
  }
}

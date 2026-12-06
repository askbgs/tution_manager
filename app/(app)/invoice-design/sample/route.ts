import { requireUser } from '@/lib/auth';
import { tenant } from '@/lib/db';
import { renderInvoice, sampleInvoice } from '@/lib/invoice';
import { htmlToPdf, invoiceTemplate } from '@/lib/invoice-pdf';
import { logoSrc } from '@/lib/logo';

/** A sample PDF in one design (?design=sample:classic or custom:<id>), to see how it prints. */
export async function GET(req: Request) {
  const u = await requireUser({ perm: 'fees' }), design = new URL(req.url).searchParams.get('design') ?? 'sample:classic';
  const pdf = await tenant(u.institute_id, async (q) => {
    const [i] = await q('SELECT name, tagline, address, district, phone, logo, logo_type FROM institute WHERE id=$1', [u.institute_id]);
    return htmlToPdf([renderInvoice(await invoiceTemplate(q, design), sampleInvoice({ institute: i.name, logoUrl: logoSrc(i), tagline: i.tagline, address: i.address ?? i.district, phone: i.phone }))]);
  });
  return new Response(new Uint8Array(pdf), { headers: { 'content-type': 'application/pdf', 'content-disposition': 'inline; filename="Sample-receipt.pdf"', 'cache-control': 'private, no-store' } });
}

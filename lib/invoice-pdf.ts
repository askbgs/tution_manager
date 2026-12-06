import fs from 'fs';
import os from 'os';
import path from 'path';
import type { Q } from './db';
import { billLabel } from './courses';
import { INVOICE_SAMPLES, renderInvoice, type InvoiceData } from './invoice';
import { logoSrc } from './logo';
import { PLANS, type PlanKey } from './plans';

/** The invoice design an institute chose ('sample:<key>' or 'custom:<id>') as template HTML. */
export async function invoiceTemplate(q: Q, design: string) {
  if (design.startsWith('custom:')) {
    const [t] = await q('SELECT html FROM invoice_template WHERE id=$1', [Number(design.slice(7)) || 0]);
    if (t) return t.html as string;
  }
  return (INVOICE_SAMPLES.find((s) => `sample:${s.key}` === design) ?? INVOICE_SAMPLES[0]).html;
}

/** Everything an invoice shows for some payments, oldest first. */
export async function invoiceData(q: Q, paymentIds: number[]) {
  const rows = await q(`SELECT p.id, p.receipt_no, p.amount_cents, p.method, p.paid_on, p.voided, i.kind, i.seq, i.of_months, i.period, i.due_date, i.amount_cents AS fee,
      (SELECT COALESCE(sum(x.amount_cents),0) FROM payment x WHERE x.invoice_id=p.invoice_id AND NOT x.voided AND x.id < p.id)::bigint AS before,
      s.name, s.code, s.parent_name, c.name AS cls, n.name AS inst, n.tagline, n.address, n.district, n.phone, n.logo, n.logo_type, n.invoice_design, n.plan, p.institute_id
    FROM payment p JOIN invoice i ON i.id=p.invoice_id JOIN student s ON s.id=i.student_id JOIN class c ON c.id=i.class_id JOIN institute n ON n.id=p.institute_id
    WHERE p.id = ANY($1::int[]) ORDER BY p.id`, [paymentIds]);
  return rows.map((r) => ({
    design: r.invoice_design as string, allowed: !!PLANS[r.plan as PlanKey]?.invoiceDesign,
    data: {
      logoUrl: logoSrc(r), institute: r.inst, tagline: r.tagline, address: r.address ?? r.district, phone: r.phone, receiptNo: r.receipt_no, date: r.paid_on,
      student: r.name, studentId: r.code, parent: r.parent_name, cls: r.cls, forWhat: billLabel(r), fee: Number(r.fee), paid: Number(r.amount_cents),
      paidBefore: Number(r.before), balance: Number(r.fee) - Number(r.before) - (r.voided ? 0 : Number(r.amount_cents)), dueDate: r.due_date, method: r.method, voided: r.voided,
    } satisfies InvoiceData,
  }));
}

// Fonts are put into the page so Tamil names print correctly on any server.
let fontCss: string | null = null;
function fonts() {
  if (fontCss !== null) return fontCss;
  const f = (pkg: string, file: string) => { try { return fs.readFileSync(path.join(process.cwd(), 'node_modules', '@fontsource', pkg, 'files', file)).toString('base64'); } catch { return null; } };
  const face = (family: string, pkg: string, file: string, weight: number) => { const b = f(pkg, file); return b ? `@font-face{font-family:'${family}';font-weight:${weight};src:url(data:font/woff2;base64,${b}) format('woff2')}` : ''; };
  fontCss = [face('Noto Sans', 'noto-sans', 'noto-sans-latin-400-normal.woff2', 400), face('Noto Sans', 'noto-sans', 'noto-sans-latin-700-normal.woff2', 700),
    face('Noto Sans Tamil', 'noto-sans-tamil', 'noto-sans-tamil-tamil-400-normal.woff2', 400), face('Noto Sans Tamil', 'noto-sans-tamil', 'noto-sans-tamil-tamil-700-normal.woff2', 700)].join('');
  // Tamil letters in any common font name (a design may ask for Arial or Georgia) are drawn with Noto Sans Tamil,
  // and pages that name no font use Noto Sans: the server has no Tamil font of its own.
  const ta4 = f('noto-sans-tamil', 'noto-sans-tamil-tamil-400-normal.woff2'), ta7 = f('noto-sans-tamil', 'noto-sans-tamil-tamil-700-normal.woff2');
  if (ta4 && ta7) for (const fam of ['Arial', 'Helvetica', 'Georgia', 'Times New Roman', 'Verdana', 'Tahoma', 'Segoe UI', 'Roboto'])
    fontCss += `@font-face{font-family:'${fam}';font-weight:400;unicode-range:U+0B80-0BFF,U+200C-200D;src:url(data:font/woff2;base64,${ta4}) format('woff2')}@font-face{font-family:'${fam}';font-weight:700;unicode-range:U+0B80-0BFF,U+200C-200D;src:url(data:font/woff2;base64,${ta7}) format('woff2')}`;
  fontCss += `html{font-family:'Noto Sans','Noto Sans Tamil',sans-serif}`;
  return fontCss;
}
const withFonts = (html: string) => (/<\/head>/i.test(html) ? html.replace(/<\/head>/i, `<style>${fonts()}</style></head>`) : `<style>${fonts()}</style>${html}`);

// One browser is kept open between PDFs; it starts on first use.
let browser: Promise<any> | null = null;
async function getBrowser() {
  if (browser) { const b = await browser.catch(() => null); if (b?.connected) return b; }
  browser = (async () => {
    const puppeteer = (await import('puppeteer-core')).default;
    const exe = process.env.CHROME_PATH;
    if (exe) return puppeteer.launch({ executablePath: exe, headless: true, args: ['--no-sandbox', '--disable-dev-shm-usage'] });
    // The packaged Chromium needs its own system libraries (libnss3 and others), which most servers such as
    // Railway do not have. They are only unpacked on "Amazon Linux" hosts, so say we are one: it then unpacks
    // them to /tmp/al2023/lib and points LD_LIBRARY_PATH there. Must be set before the module is loaded.
    process.env.AWS_LAMBDA_JS_RUNTIME ??= 'nodejs22.x';
    const chromium = (await import('@sparticuz/chromium')).default;
    const executablePath = await chromium.executablePath(), lib = path.join(os.tmpdir(), 'al2023', 'lib');
    const ld = [lib, ...(process.env.LD_LIBRARY_PATH ?? '').split(':').filter((x) => x && x !== lib)].join(':');
    return puppeteer.launch({ executablePath, headless: true, args: chromium.args, env: { ...process.env, LD_LIBRARY_PATH: ld } });
  })();
  browser.catch((e) => { console.error('[pdf] Chromium did not start:', e?.message ?? e); browser = null; });
  return browser;
}

/** A4 PDF of one or more invoice pages. Pages with no network access: only the page's own content is used. */
export async function htmlToPdf(pages: string[]) {
  const b = await getBrowser(), { PDFDocument } = await import('pdf-lib'), out = await PDFDocument.create();
  for (const html of pages) {
    const p = await b.newPage();
    try {
      await p.setJavaScriptEnabled(false);
      await p.setRequestInterception(true);
      p.on('request', (r: any) => (r.url().startsWith('data:') || r.url() === 'about:blank' ? r.continue() : r.abort()));
      await p.setContent(withFonts(html), { waitUntil: 'load', timeout: 15000 });
      const doc = await PDFDocument.load(await p.pdf({ format: 'A4', printBackground: true, preferCSSPageSize: true }));
      for (const pg of await out.copyPages(doc, doc.getPageIndices())) out.addPage(pg);
    } finally { await p.close().catch(() => {}); }
  }
  return Buffer.from(await out.save());
}

/** The PDF invoice for some payments (one page per receipt), in the institute's design. */
export async function invoicePdf(q: Q, paymentIds: number[]) {
  const items = await invoiceData(q, paymentIds);
  if (!items.length || !items[0].allowed) return null;
  const pages: string[] = [];
  for (const it of items) pages.push(renderInvoice(await invoiceTemplate(q, it.design), it.data));
  return { pdf: await htmlToPdf(pages), name: `Receipt-${String(items[0].data.receiptNo).padStart(5, '0')}${items.length > 1 ? `-${String(items[items.length - 1].data.receiptNo).padStart(5, '0')}` : ''}.pdf` };
}

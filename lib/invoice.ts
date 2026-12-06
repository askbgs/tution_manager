/**
 * Invoice (payment receipt) designs: A4 HTML pages turned into the PDF that is emailed to parents.
 * Pure functions, so the editor previews a template in the browser exactly as it will be printed.
 * Words in double curly brackets are filled in for each payment (see INVOICE_WORDS).
 */
export const INVOICE_WORDS = ['logo', 'institute', 'tagline', 'address', 'phone', 'receipt_no', 'date', 'student', 'student_id', 'parent', 'class', 'for',
  'fee', 'paid', 'paid_before', 'total_paid', 'balance', 'due_date', 'method', 'status', 'balance_note', 'seal', 'year'] as const;
export const INVOICE_MAX = 120_000;

export type InvoiceData = {
  logoUrl?: string | null; institute: string; tagline?: string | null; address?: string | null; phone?: string | null;
  receiptNo: number; date: string; student: string; studentId?: string | null; parent?: string | null; cls: string; forWhat: string;
  fee: number; paid: number; paidBefore: number; balance: number; dueDate: string; method: string; voided?: boolean;
};

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const lkr = (c: number) => `LKR ${(c / 100).toLocaleString('en-LK', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

/** Round rubber-stamp seal (PAID / PART PAID / VOID) as an SVG, with the institute name around the ring and the date below. */
export function sealSvg(label: string, name: string, date: string, color: string, size = 170) {
  const ring = esc(name.toUpperCase().replace(/\s+/g, ' ').trim().slice(0, 30)), big = label.length > 5 ? 25 : 44, sp = label.length > 5 ? 2 : 5;
  const id = `s${Math.random().toString(36).slice(2, 8)}`;
  return `<svg width="${size}" height="${size}" viewBox="0 0 240 240" xmlns="http://www.w3.org/2000/svg" style="color:${color}">
<defs><path id="${id}t" d="M 36 120 A 84 84 0 0 1 204 120"/><path id="${id}b" d="M 30 120 A 90 90 0 0 0 210 120"/></defs>
<g fill="none" stroke="${color}"><circle cx="120" cy="120" r="114" stroke-width="5"/><circle cx="120" cy="120" r="100" stroke-width="2"/><circle cx="120" cy="120" r="64" stroke-width="1.5" stroke-dasharray="3 4"/></g>
<g fill="${color}" font-family="Arial,Helvetica,sans-serif" font-weight="700"><text font-size="15" letter-spacing="2.5" text-anchor="middle"><textPath href="#${id}t" startOffset="50%">${ring}</textPath></text>
<text font-size="13" letter-spacing="3" text-anchor="middle"><textPath href="#${id}b" startOffset="50%">★ ${esc(date)} ★</textPath></text></g>
<rect x="18" y="${120 - big * 0.62}" width="204" height="${big * 1.24}" rx="6" fill="#ffffff" stroke="${color}" stroke-width="3"/>
<text x="120" y="${120 + big * 0.36}" text-anchor="middle" font-family="Arial,Helvetica,sans-serif" font-size="${big}" font-weight="900" letter-spacing="${sp}" fill="${color}">${esc(label)}</text></svg>`;
}

export function invoiceValues(d: InvoiceData) {
  const full = !d.voided && d.balance <= 0, status = d.voided ? 'VOID' : full ? 'PAID' : 'PART PAID';
  const color = d.voided ? '#6b7280' : full ? '#15803d' : '#c2410c';
  const sealDate = new Date(d.date + 'T00:00:00').toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }).toUpperCase();
  return {
    logo: d.logoUrl ? `<img src="${esc(d.logoUrl)}" alt="" style="max-height:64px;max-width:200px;display:block">` : '',
    institute: esc(d.institute), tagline: esc(d.tagline ?? ''), address: esc(d.address ?? ''), phone: esc(d.phone ?? ''),
    receipt_no: `#${String(d.receiptNo).padStart(5, '0')}`, date: esc(d.date), student: esc(d.student), student_id: esc(d.studentId ?? ''), parent: esc(d.parent ?? ''),
    class: esc(d.cls), for: esc(d.forWhat), fee: lkr(d.fee), paid: lkr(d.paid), paid_before: lkr(d.paidBefore), total_paid: lkr(d.paidBefore + d.paid),
    balance: lkr(Math.max(0, d.balance)), due_date: !d.voided && d.balance > 0 ? esc(d.dueDate) : '', method: esc(d.method[0]?.toUpperCase() + d.method.slice(1)), status,
    balance_note: d.voided ? 'This payment was cancelled.' : full ? 'Paid in full. Thank you!' : `Balance ${lkr(d.balance)} to be paid by ${esc(d.dueDate)}`,
    seal: sealSvg(status, d.institute, sealDate, color), year: String(new Date().getFullYear()),
  } as Record<string, string>;
}

/** Removes anything that could run code or load other pages from a template. */
export function cleanInvoice(html: string) {
  return html
    .replace(/<\s*(script|iframe|object|embed|form)[^>]*>[\s\S]*?<\s*\/\s*\1\s*>/gi, '')
    .replace(/<\s*(script|iframe|object|embed|form|input|button|base|link|meta)\b[^>]*\/?>/gi, (m) => (/^<\s*meta\s+charset/i.test(m) ? m : ''))
    .replace(/\son\w+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, '')
    .replace(/(href|src)\s*=\s*(["'])\s*javascript:[^"']*\2/gi, '$1="#"');
}
/**
 * Parts shown only sometimes: {{#if_balance}}…{{/if_balance}} only when something is still owed (e.g. the next due date),
 * {{#if_paid}}…{{/if_paid}} only when the fee is paid in full.
 */
export const INVOICE_SECTIONS = ['if_balance', 'if_paid'] as const;
export const renderInvoice = (template: string, d: InvoiceData) => {
  const v = invoiceValues(d), owed = !d.voided && d.balance > 0;
  const show: Record<string, boolean> = { if_balance: owed, if_paid: !d.voided && !owed };
  return cleanInvoice(template)
    .replace(/\{\{\s*#(\w+)\s*\}\}([\s\S]*?)\{\{\s*\/\1\s*\}\}/g, (m, k, inner) => (k in show ? (show[k] ? inner : '') : m))
    .replace(/\{\{\s*(\w+)\s*\}\}/g, (m, k) => (k in v ? v[k] : m));
};
export const unknownInvoiceWords = (html: string) => [...html.matchAll(/\{\{\s*(\w+)\s*\}\}/g)].map((m) => m[1]).filter((k) => !(INVOICE_WORDS as readonly string[]).includes(k));

/** A part payment used for previews. */
export const sampleInvoice = (b: Pick<InvoiceData, 'institute' | 'logoUrl' | 'tagline' | 'address' | 'phone'>): InvoiceData => ({
  ...b, receiptNo: 12, date: new Date().toISOString().slice(0, 10), student: 'Kavin Raj', studentId: 'TSDM0001', parent: 'Mrs. Raj',
  cls: 'A/L Chemistry 2027', forWhat: 'January 2027', fee: 300000, paid: 200000, paidBefore: 0, balance: 100000, dueDate: '2027-01-20', method: 'cash',
});

const page = (css: string, body: string) => `<!DOCTYPE html><html><head><meta charset="utf-8"><title>Receipt {{receipt_no}}</title><style>
@page{size:A4;margin:0}*{box-sizing:border-box}html,body{margin:0}body{width:210mm;min-height:297mm;font-family:'Noto Sans','Noto Sans Tamil',Arial,Helvetica,sans-serif;color:#1f2937;font-size:13px;-webkit-print-color-adjust:exact;print-color-adjust:exact}
table{border-collapse:collapse;width:100%}${css}</style></head><body>${body}</body></html>`;

const rows = `<tr><td>{{class}}<div class="sub">{{for}}</div></td><td class="r">{{fee}}</td><td class="r">{{paid_before}}</td><td class="r b">{{paid}}</td></tr>`;

export const INVOICE_SAMPLES: { key: string; name: string; note: string; html: string }[] = [
  { key: 'classic', name: 'Classic', note: 'Logo and details at the top, a clear table and the seal', html: page(`
.wrap{padding:18mm 18mm 14mm}.head{display:flex;justify-content:space-between;align-items:flex-start;border-bottom:3px solid #0f766e;padding-bottom:14px}
.inst{text-align:right}.inst h1{margin:0;font-size:22px;color:#0f766e}.inst p{margin:2px 0;color:#4b5563;font-size:12px}
.title{display:flex;justify-content:space-between;align-items:center;margin:22px 0 14px}.title h2{margin:0;font-size:20px;letter-spacing:.12em}.no{font-size:15px;font-weight:700;color:#0f766e}
.info{display:grid;grid-template-columns:1fr 1fr;gap:6px 24px;margin-bottom:18px}.info div{display:flex;justify-content:space-between;border-bottom:1px dotted #d1d5db;padding:5px 0}.info span{color:#6b7280}
th{background:#f0fdfa;color:#0f766e;text-align:left;padding:10px;font-size:12px;text-transform:uppercase;letter-spacing:.05em}td{padding:12px 10px;border-bottom:1px solid #e5e7eb}.r{text-align:right}.b{font-weight:700}.sub{color:#6b7280;font-size:12px;margin-top:2px}
.bottom{display:flex;justify-content:space-between;align-items:center;margin-top:22px}.tot{width:300px}.tot div{display:flex;justify-content:space-between;padding:7px 0}.tot .big{border-top:2px solid #1f2937;font-size:16px;font-weight:700}
.note{margin-top:20px;padding:12px 14px;border-radius:8px;background:#f9fafb;border-left:4px solid #0f766e;font-weight:600}.foot{margin-top:40px;text-align:center;color:#6b7280;font-size:11px}`,
  `<div class="wrap"><div class="head"><div>{{logo}}</div><div class="inst"><h1>{{institute}}</h1><p>{{tagline}}</p><p>{{address}}</p><p>{{phone}}</p></div></div>
<div class="title"><h2>PAYMENT RECEIPT</h2><div class="no">{{receipt_no}}</div></div>
<div class="info"><div><span>Student</span><b>{{student}}</b></div><div><span>Date</span><b>{{date}}</b></div><div><span>Student ID</span><b>{{student_id}}</b></div><div><span>Paid by</span><b>{{method}}</b></div>
<div><span>Parent</span><b>{{parent}}</b></div>{{#if_balance}}<div><span>Balance due by</span><b>{{due_date}}</b></div>{{/if_balance}}</div>
<table><thead><tr><th>Description</th><th class="r">Fee</th><th class="r">Paid before</th><th class="r">Paid now</th></tr></thead><tbody>${rows}</tbody></table>
<div class="bottom"><div>{{seal}}</div><div class="tot"><div><span>Fee</span><b>{{fee}}</b></div><div><span>Total paid</span><b>{{total_paid}}</b></div><div class="big"><span>Balance</span><span>{{balance}}</span></div>{{#if_balance}}<div><span>Next due date</span><b>{{due_date}}</b></div>{{/if_balance}}</div></div>
<div class="note">{{balance_note}}</div><div class="foot">This is a computer generated receipt from {{institute}}. Thank you.</div></div>`) },
  { key: 'modern', name: 'Modern', note: 'Colour side band and a big amount', html: page(`
body{display:flex}.band{width:16mm;background:linear-gradient(180deg,#0f766e,#14b8a6)}.main{flex:1;padding:16mm 16mm 12mm}
.top{display:flex;justify-content:space-between;align-items:center}.top h1{margin:6px 0 0;font-size:20px}.top p{margin:2px 0;color:#6b7280;font-size:12px}
.amount{margin:26px 0 8px;padding:22px 24px;border-radius:16px;background:#f0fdfa;display:flex;justify-content:space-between;align-items:center}
.amount small{display:block;color:#0f766e;font-weight:700;letter-spacing:.1em;font-size:11px}.amount b{font-size:30px;color:#0f766e}
.grid{display:grid;grid-template-columns:repeat(3,1fr);gap:14px;margin:20px 0}.grid div{padding:12px 14px;border:1px solid #e5e7eb;border-radius:12px}.grid span{display:block;color:#6b7280;font-size:11px;text-transform:uppercase;letter-spacing:.06em}.grid b{font-size:14px}
th{text-align:left;color:#6b7280;font-size:11px;text-transform:uppercase;letter-spacing:.06em;padding:8px 6px;border-bottom:2px solid #0f766e}td{padding:12px 6px;border-bottom:1px solid #eef2f2}.r{text-align:right}.b{font-weight:700}.sub{color:#6b7280;font-size:12px}
.end{display:flex;justify-content:space-between;align-items:flex-end;margin-top:26px}.bal{font-size:15px}.bal b{font-size:22px;display:block;color:#c2410c}.foot{margin-top:30px;color:#9ca3af;font-size:11px}`,
  `<div class="band"></div><div class="main"><div class="top"><div>{{logo}}<h1>{{institute}}</h1><p>{{tagline}}</p></div><div style="text-align:right"><p>RECEIPT</p><h1>{{receipt_no}}</h1><p>{{date}}</p></div></div>
<div class="amount"><div><small>AMOUNT PAID</small><b>{{paid}}</b></div><div style="text-align:right"><small>STATUS</small><b style="font-size:18px">{{status}}</b></div></div>
<div class="grid"><div><span>Student</span><b>{{student}}</b><br><small>{{student_id}}</small></div><div><span>Class</span><b>{{class}}</b><br><small>{{for}}</small></div><div><span>Paid by</span><b>{{method}}</b></div></div>
<table><thead><tr><th>Item</th><th class="r">Fee</th><th class="r">Paid before</th><th class="r">Paid now</th></tr></thead><tbody>${rows}</tbody></table>
<div class="end"><div class="bal">Balance<b>{{balance}}</b>{{#if_balance}}Next due date: <b style="display:inline;font-size:15px;color:#1f2937">{{due_date}}</b>{{/if_balance}}<p>{{balance_note}}</p></div><div>{{seal}}</div></div>
<div class="foot">{{institute}} · {{address}} · {{phone}}</div></div>`) },
  { key: 'minimal', name: 'Minimal', note: 'Black and white, prints well anywhere', html: page(`
.wrap{padding:22mm}.h{display:flex;justify-content:space-between;align-items:flex-end;margin-bottom:30px}.h h1{margin:0;font-size:26px;font-weight:300;letter-spacing:.2em}
.meta{color:#4b5563;font-size:12px;line-height:1.7}.inst{font-weight:700;font-size:15px}
.two{display:flex;justify-content:space-between;margin:26px 0}.two div{line-height:1.7}.lbl{color:#9ca3af;font-size:10px;letter-spacing:.15em;text-transform:uppercase}
th{text-align:left;font-size:10px;letter-spacing:.15em;text-transform:uppercase;color:#6b7280;padding:8px 0;border-bottom:1px solid #111}td{padding:14px 0;border-bottom:1px solid #e5e7eb}.r{text-align:right}.b{font-weight:700}.sub{color:#6b7280;font-size:12px}
.sum{margin-left:auto;width:280px;margin-top:18px}.sum div{display:flex;justify-content:space-between;padding:6px 0}.sum .t{border-top:1px solid #111;font-weight:700;font-size:15px}
.seal{margin-top:-30px;transform:rotate(-14deg);opacity:.9;width:170px}.foot{margin-top:50px;font-size:11px;color:#6b7280}`,
  `<div class="wrap" style="position:relative"><div class="h"><div>{{logo}}<div class="inst">{{institute}}</div><div class="meta">{{address}}<br>{{phone}}</div></div><h1>RECEIPT</h1></div>
<div class="two"><div><div class="lbl">Received from</div><b>{{student}}</b> {{student_id}}<br>{{parent}}</div><div style="text-align:right"><div class="lbl">Receipt</div><b>{{receipt_no}}</b><br>{{date}}<br>{{method}}</div></div>
<table><thead><tr><th>Description</th><th class="r">Fee</th><th class="r">Paid before</th><th class="r">Paid now</th></tr></thead><tbody>${rows}</tbody></table>
<div class="sum"><div><span>Total paid</span><span>{{total_paid}}</span></div><div class="t"><span>Balance</span><span>{{balance}}</span></div>{{#if_balance}}<div><span>Next due date</span><span>{{due_date}}</span></div>{{/if_balance}}</div>
<div class="seal">{{seal}}</div><div class="foot">{{balance_note}}<br>{{institute}} — {{tagline}}</div></div>`) },
  { key: 'bold', name: 'Bold banner', note: 'Colourful banner with a large seal', html: page(`
.banner{background:#1e3a8a;background-image:linear-gradient(120deg,#1e3a8a,#7c3aed);color:#fff;padding:14mm 18mm 18mm;display:flex;justify-content:space-between;align-items:center}
.banner h1{margin:0;font-size:24px}.logo:empty{display:none}.banner p{margin:3px 0;opacity:.85;font-size:12px}.logo{background:#fff;border-radius:12px;padding:6px;display:inline-block}
.card{margin:-10mm 14mm 0;background:#fff;border-radius:16px;box-shadow:0 8px 30px rgba(30,58,138,.15);padding:10mm 12mm}
.row{display:flex;justify-content:space-between;gap:20px}.k{color:#6b7280;font-size:11px;text-transform:uppercase;letter-spacing:.08em}.v{font-weight:700;font-size:15px;margin-top:2px}
th{text-align:left;padding:10px;background:#eef2ff;color:#3730a3;font-size:11px;text-transform:uppercase}td{padding:12px 10px;border-bottom:1px solid #eef2ff}.r{text-align:right}.b{font-weight:700}.sub{color:#6b7280;font-size:12px}
.bot{display:flex;justify-content:space-between;align-items:center;margin:16px 14mm 0}.box{padding:16px 20px;border-radius:14px;background:#f5f3ff;min-width:270px}.box div{display:flex;justify-content:space-between;padding:4px 0}.box .big{font-size:17px;font-weight:800;color:#3730a3}
.note{margin:14px 14mm 0;color:#4b5563}.foot{margin:24px 14mm;color:#9ca3af;font-size:11px;text-align:center}`,
  `<div class="banner"><div><span class="logo">{{logo}}</span><h1>{{institute}}</h1><p>{{tagline}}</p></div><div style="text-align:right"><p>PAYMENT RECEIPT</p><h1>{{receipt_no}}</h1><p>{{date}}</p></div></div>
<div class="card"><div class="row"><div><div class="k">Student</div><div class="v">{{student}}</div><div class="sub">{{student_id}} · {{parent}}</div></div><div><div class="k">Paid by</div><div class="v">{{method}}</div></div>{{#if_balance}}<div><div class="k">Next due date</div><div class="v">{{due_date}}</div></div>{{/if_balance}}</div>
<table style="margin-top:18px"><thead><tr><th>For</th><th class="r">Fee</th><th class="r">Paid before</th><th class="r">Paid now</th></tr></thead><tbody>${rows}</tbody></table></div>
<div class="bot"><div>{{seal}}</div><div class="box"><div><span>Paid now</span><b>{{paid}}</b></div><div><span>Total paid</span><b>{{total_paid}}</b></div><div class="big"><span>Balance</span><span>{{balance}}</span></div></div></div>
<div class="note">{{balance_note}}</div><div class="foot">{{address}} · {{phone}}</div>`) },
];

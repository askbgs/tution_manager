/**
 * HTML email designs. Pure functions (no database), so the editor can preview a template in the browser exactly
 * as it will be sent. A template is a full HTML page with words in double curly brackets:
 * {{body}} the message, {{subject}}, {{institute}}, {{logo}} (the logo picture, or nothing), {{logo_url}},
 * {{tagline}}, {{phone}}, {{address}}, {{year}}.
 */
export const TEMPLATE_WORDS = ['body', 'subject', 'institute', 'logo', 'logo_url', 'tagline', 'phone', 'address', 'year'] as const;
export const HTML_MAX = 100_000;

export type Brand = { institute: string; logoUrl?: string | null; tagline?: string | null; phone?: string | null; address?: string | null };

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** Plain message text as email HTML: blank lines become paragraphs, line breaks stay, web links can be clicked. */
export function textToHtml(text: string) {
  return text.replace(/\r/g, '').trim().split(/\n{2,}/).map((p) =>
    `<p style="margin:0 0 14px">${esc(p).replace(/(https?:\/\/[^\s<]+)/g, '<a href="$1" style="color:inherit;text-decoration:underline">$1</a>').replace(/\n/g, '<br>')}</p>`).join('\n');
}

/** Removes anything that could run code or load other pages; email programs block these anyway. */
export function cleanHtml(html: string) {
  return html
    .replace(/<\s*(script|iframe|object|embed|form|base|meta[^>]*http-equiv)[^>]*>[\s\S]*?<\s*\/\s*\1\s*>/gi, '')
    .replace(/<\s*(script|iframe|object|embed|form|input|button|base|link)\b[^>]*\/?>/gi, '')
    .replace(/\son\w+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, '')
    .replace(/(href|src)\s*=\s*(["'])\s*javascript:[^"']*\2/gi, '$1="#"');
}

export function renderEmail(template: string, b: Brand, subject: string, body: string) {
  const v: Record<string, string> = {
    body: textToHtml(body), subject: esc(subject), institute: esc(b.institute), logo_url: esc(b.logoUrl ?? ''),
    logo: b.logoUrl ? `<img src="${esc(b.logoUrl)}" alt="${esc(b.institute)}" style="max-height:56px;max-width:180px;display:inline-block;border:0;background:#ffffff;padding:4px;border-radius:8px">` : '',
    tagline: esc(b.tagline ?? ''), phone: esc(b.phone ?? ''), address: esc(b.address ?? ''), year: String(new Date().getFullYear()),
  };
  return cleanHtml(template).replace(/\{\{\s*(\w+)\s*\}\}/g, (m, k) => (k in v ? v[k] : m));
}

/** Words in a template that are not known, e.g. {{name}} typed by mistake. */
export const unknownWords = (html: string) => [...html.matchAll(/\{\{\s*(\w+)\s*\}\}/g)].map((m) => m[1]).filter((k) => !(TEMPLATE_WORDS as readonly string[]).includes(k));

const shell = (inner: string, bg: string) => `<!DOCTYPE html>
<html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>{{subject}}</title></head>
<body style="margin:0;padding:0;background:${bg};font-family:Arial,Helvetica,sans-serif;color:#1f2937">
${inner}
</body></html>`;

export const SAMPLES: { key: string; name: string; note: string; html: string }[] = [
  { key: 'clean', name: 'Clean', note: 'Simple and light, works everywhere', html: shell(`<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f4f6f8;padding:24px 12px"><tr><td align="center">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#ffffff;border-radius:12px;border:1px solid #e5e7eb">
    <tr><td style="padding:24px 28px 8px">{{logo}}<div style="font-size:18px;font-weight:bold;color:#0f766e;margin-top:6px">{{institute}}</div></td></tr>
    <tr><td style="padding:12px 28px 8px;font-size:15px;line-height:1.6">{{body}}</td></tr>
    <tr><td style="padding:16px 28px 24px;border-top:1px solid #f0f2f4;font-size:12px;color:#6b7280">{{institute}} · {{phone}}<br>{{address}}</td></tr>
  </table></td></tr></table>`, '#f4f6f8') },
  { key: 'banner', name: 'Colour banner', note: 'Teal header with your logo and name', html: shell(`<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#eef6f5;padding:24px 12px"><tr><td align="center">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:580px;background:#ffffff;border-radius:14px;overflow:hidden">
    <tr><td style="background:#0f766e;background-image:linear-gradient(135deg,#0f766e,#14b8a6);padding:26px 28px;color:#ffffff">
      <table role="presentation" cellpadding="0" cellspacing="0"><tr><td style="padding-right:14px">{{logo}}</td><td>
      <div style="font-size:20px;font-weight:bold">{{institute}}</div><div style="font-size:13px;opacity:.9">{{tagline}}</div></td></tr></table></td></tr>
    <tr><td style="padding:22px 28px 6px;font-size:13px;color:#0f766e;font-weight:bold;text-transform:uppercase;letter-spacing:.06em">{{subject}}</td></tr>
    <tr><td style="padding:6px 28px 14px;font-size:15px;line-height:1.65">{{body}}</td></tr>
    <tr><td style="padding:16px 28px;background:#f7faf9;font-size:12px;color:#5b6b69">📞 {{phone}} · {{address}}<br>© {{year}} {{institute}}</td></tr>
  </table></td></tr></table>`, '#eef6f5') },
  { key: 'card', name: 'Friendly card', note: 'Rounded card with a soft colourful top', html: shell(`<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#faf5ff;padding:28px 12px"><tr><td align="center">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:540px;background:#ffffff;border-radius:20px;box-shadow:0 6px 24px rgba(91,33,182,.08)">
    <tr><td style="height:8px;border-radius:20px 20px 0 0;background:#8b5cf6;background-image:linear-gradient(90deg,#f59e0b,#ec4899,#8b5cf6)"></td></tr>
    <tr><td align="center" style="padding:26px 28px 4px">{{logo}}<div style="font-size:19px;font-weight:bold;color:#4c1d95;margin-top:8px">{{institute}}</div><div style="font-size:13px;color:#7c6f9b">{{tagline}}</div></td></tr>
    <tr><td style="padding:18px 30px 10px;font-size:15px;line-height:1.65">{{body}}</td></tr>
    <tr><td align="center" style="padding:14px 28px 26px;font-size:12px;color:#8b8398">{{phone}} · {{address}}</td></tr>
  </table></td></tr></table>`, '#faf5ff') },
  { key: 'letter', name: 'Formal letter', note: 'Letterhead style, good for notices and receipts', html: shell(`<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f3f1ec;padding:28px 12px"><tr><td align="center">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:600px;background:#fffdf8;border:1px solid #e7e1d4">
    <tr><td style="padding:26px 34px 16px;border-bottom:3px double #1e3a5f">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td>{{logo}}</td><td align="right" style="font-family:Georgia,serif">
      <div style="font-size:21px;color:#1e3a5f;font-weight:bold">{{institute}}</div><div style="font-size:12px;color:#6b6457">{{address}}<br>{{phone}}</div></td></tr></table></td></tr>
    <tr><td style="padding:22px 34px 4px;font-family:Georgia,serif;font-size:16px;color:#1e3a5f;font-weight:bold">{{subject}}</td></tr>
    <tr><td style="padding:10px 34px 18px;font-family:Georgia,serif;font-size:15px;line-height:1.7;color:#2b2a27">{{body}}</td></tr>
    <tr><td style="padding:14px 34px 24px;font-size:11px;color:#8a8273;border-top:1px solid #eee7d8">{{institute}} · {{tagline}}</td></tr>
  </table></td></tr></table>`, '#f3f1ec') },
];

export const sampleBody = (institute: string) => `Dear parent,\n\nThis is a reminder that the January fee of LKR 3,000.00 for Kavin (TSDM0001) is due on 10 January.\n\nYou can pay at the office or by bank transfer. Thank you.\n\n- ${institute}`;

import crypto from 'crypto';

const sign = (id: number | string) => crypto.createHmac('sha256', process.env.SESSION_SECRET ?? '').update(`receipt:${id}`).digest('base64url').slice(0, 22);
/** A link a parent can open without signing in, for one payment only. */
export const receiptToken = (paymentId: number) => `${paymentId}.${sign(paymentId)}`;
export function readReceiptToken(token: string) {
  const m = /^(\d{1,10})\.([\w-]{22})$/.exec(token ?? '');
  if (!m) return null;
  const id = Number(m[1]), want = sign(id);
  return crypto.timingSafeEqual(Buffer.from(m[2]), Buffer.from(want)) ? id : null;
}
export const appUrl = () => (process.env.APP_URL || process.env.NEXT_PUBLIC_APP_URL || '').replace(/\/$/, '');
/** The app's public address: APP_URL, or the address this request came in on. */
export async function baseUrl() {
  if (appUrl()) return appUrl();
  const { headers } = await import('next/headers'), h = await headers();
  const host = h.get('x-forwarded-host') ?? h.get('host');
  return host ? `${h.get('x-forwarded-proto') ?? (host.startsWith('localhost') || host.startsWith('127.') ? 'http' : 'https')}://${host}` : '';
}

/** A link to the PDF invoice of one or more payments, e.g. "12-13.<signature>". */
export const invoiceToken = (ids: number[]) => `${ids.join('-')}.${sign(`pdf:${ids.join('-')}`)}`;
export function readInvoiceToken(token: string) {
  const m = /^(\d{1,10}(?:-\d{1,10}){0,19})\.([\w-]{22})$/.exec(token ?? '');
  if (!m) return null;
  const want = sign(`pdf:${m[1]}`);
  return crypto.timingSafeEqual(Buffer.from(m[2]), Buffer.from(want)) ? m[1].split('-').map(Number) : null;
}

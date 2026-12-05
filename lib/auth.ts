import crypto from 'node:crypto';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { system, tenant } from './db';
import { loadStatus } from './plans';

const secret = () => {
  const s = process.env.SESSION_SECRET;
  if (!s || s.length < 32) throw new Error('SESSION_SECRET must be at least 32 characters');
  return s;
};
const sign = (v: string) => crypto.createHmac('sha256', secret()).update(v).digest('base64url');
export const safeEqual = (a: string, b: string) => a.length === b.length && crypto.timingSafeEqual(Buffer.from(a), Buffer.from(b));

export function hashPassword(pw: string, salt = crypto.randomBytes(16).toString('hex')) {
  return `${salt}:${crypto.scryptSync(pw, salt, 64).toString('hex')}`;
}
export const checkPassword = (pw: string, stored: string) => safeEqual(hashPassword(pw, stored.split(':')[0]), stored);

export async function startSession(userId: number) {
  const body = `${userId}.${Date.now() + 7 * 864e5}`;
  (await cookies()).set('session', `${body}.${sign(body)}`, {
    httpOnly: true, sameSite: 'lax', path: '/', maxAge: 7 * 86400,
    secure: process.env.COOKIE_SECURE !== 'false' && process.env.NODE_ENV === 'production',
  });
}
export type User = { id: number; institute_id: number; name: string; email: string; role: 'owner' | 'staff'; institute: string; activated: boolean };
export async function currentUser(): Promise<User | null> {
  const [id, exp, mac] = ((await cookies()).get('session')?.value ?? '').split('.');
  if (!mac || !safeEqual(mac, sign(`${id}.${exp}`)) || Number(exp) < Date.now()) return null;
  const rows = await system((q) => q<User>(
    'SELECT u.id,u.institute_id,u.name,u.email,u.role,i.name AS institute,(i.activated_at IS NOT NULL) AS activated FROM app_user u JOIN institute i ON i.id=u.institute_id WHERE u.id=$1 AND u.active', [Number(id)]));
  return rows[0] ?? null;
}
/** Signed-in user. Unless allowEnded, an institute whose trial or plan has ended is sent to Plan & billing (checked on the server clock). */
export async function requireUser(opts: { allowEnded?: boolean } = {}) {
  const u = (await currentUser()) ?? redirect('/login');
  if (!u.activated) redirect('/activate');
  if (!opts.allowEnded && !(await tenant(u.institute_id, (q) => loadStatus(q, u.institute_id))).active) redirect('/billing?ended=1');
  return u;
}

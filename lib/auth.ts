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

/** Signs the user in on this browser. The cookie carries the user's session version: raising it (two-step sign-in or
 *  password changes) signs out every other browser. Old cookies without a version count as version 0. */
export async function startSession(userId: number) {
  const [r] = await system((q) => q('SELECT session_version FROM app_user WHERE id=$1', [userId]));
  const body = `${userId}.v${r?.session_version ?? 0}.${Date.now() + 7 * 864e5}`;
  (await cookies()).set('session', `${body}.${sign(body)}`, {
    httpOnly: true, sameSite: 'lax', path: '/', maxAge: 7 * 86400,
    secure: process.env.COOKIE_SECURE !== 'false' && process.env.NODE_ENV === 'production',
  });
}
export type User = { id: number; institute_id: number; name: string; email: string; role: 'owner' | 'staff'; institute: string; activated: boolean };
export async function currentUser(): Promise<User | null> {
  const parts = ((await cookies()).get('session')?.value ?? '').split('.');
  const [id, ver, exp, mac] = parts.length === 4 ? parts : [parts[0], 'v0', parts[1], parts[2]];
  const body = parts.length === 4 ? `${id}.${ver}.${exp}` : `${id}.${exp}`;
  if (!mac || !safeEqual(mac, sign(body)) || Number(exp) < Date.now()) return null;
  const rows = await system((q) => q<User & { session_version: number }>(
    'SELECT u.id,u.institute_id,u.name,u.email,u.role,u.session_version,i.name AS institute,(i.activated_at IS NOT NULL) AS activated FROM app_user u JOIN institute i ON i.id=u.institute_id WHERE u.id=$1 AND u.active', [Number(id)]));
  const u = rows[0];
  if (!u || `v${u.session_version}` !== ver) return null;
  const { session_version: _, ...user } = u;
  return user;
}
/** Signs out every other browser of this user (and re-signs this one in). */
export async function endOtherSessions(userId: number) {
  await system((q) => q('UPDATE app_user SET session_version=session_version+1 WHERE id=$1', [userId]));
  await startSession(userId);
}
/** Signed-in user. Unless allowEnded, an institute whose trial or plan has ended is sent to Plan & billing (checked on the server clock). */
export async function requireUser(opts: { allowEnded?: boolean } = {}) {
  const u = (await currentUser()) ?? redirect('/login');
  if (!u.activated) redirect('/activate');
  if (!opts.allowEnded && !(await tenant(u.institute_id, (q) => loadStatus(q, u.institute_id))).active) redirect('/billing?ended=1');
  return u;
}

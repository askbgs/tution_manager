import crypto from 'node:crypto';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { safeEqual } from './auth';
import { system } from './db';

// Separate cookie and signing key from client sessions, so a client session can never open the admin area.
const key = () => `admin:${process.env.SESSION_SECRET ?? ''}`;
const sign = (v: string) => crypto.createHmac('sha256', key()).update(v).digest('base64url');
export async function startAdminSession(id: number) {
  const body = `${id}.${Date.now() + 12 * 36e5}`;
  (await cookies()).set('admin_session', `${body}.${sign(body)}`, {
    httpOnly: true, sameSite: 'strict', path: '/', maxAge: 12 * 3600,
    secure: process.env.COOKIE_SECURE !== 'false' && process.env.NODE_ENV === 'production',
  });
}
export type Admin = { id: number; name: string; email: string };
export async function currentAdmin(): Promise<Admin | null> {
  if ((process.env.SESSION_SECRET ?? '').length < 32) return null;
  const [id, exp, mac] = ((await cookies()).get('admin_session')?.value ?? '').split('.');
  if (!mac || !safeEqual(mac, sign(`${id}.${exp}`)) || Number(exp) < Date.now()) return null;
  const [a] = await system((q) => q<Admin>('SELECT id, name, email FROM platform_admin WHERE id=$1 AND active', [Number(id)]));
  return a ?? null;
}
export async function requireAdmin() { return (await currentAdmin()) ?? redirect('/admin/login'); }

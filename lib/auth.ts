import crypto from 'node:crypto';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { system, tenant } from './db';
import { FINANCE_PERMS, FINANCE_PLAN, loadStatus, PLANS, type PlanKey } from './plans';
import { ALL, LEGACY, normalize, type Perm } from './permissions';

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
export type User = { id: number; institute_id: number; name: string; email: string; role: 'owner' | 'staff'; institute: string; activated: boolean; roleName: string | null; perms: Perm[]; plan: PlanKey; finance: boolean; teacherId: number | null; ownClasses: number[] | null };
/** Can this user do it? The owner can do everything. */
/** The owner can do everything their plan includes; staff what their role allows (also within the plan). */
export const can = (u: Pick<User, 'role' | 'perms'>, p: Perm | 'owner') => p === 'owner' ? u.role === 'owner' : u.perms.includes(p);
export async function currentUser(): Promise<User | null> {
  const parts = ((await cookies()).get('session')?.value ?? '').split('.');
  const [id, ver, exp, mac] = parts.length === 4 ? parts : [parts[0], 'v0', parts[1], parts[2]];
  const body = parts.length === 4 ? `${id}.${ver}.${exp}` : `${id}.${exp}`;
  if (!mac || !safeEqual(mac, sign(body)) || Number(exp) < Date.now()) return null;
  const rows = await system((q) => q(
    `SELECT u.id,u.institute_id,u.name,u.email,u.role,u.session_version,u.role_id,r.name AS role_name,r.permissions,i.name AS institute,i.plan,(i.activated_at IS NOT NULL) AS activated,
       t.id AS teacher_id, t.own_only, (SELECT COALESCE(array_agg(ct.class_id),'{}') FROM class_teacher ct WHERE ct.teacher_id=t.id) AS teacher_classes
     FROM app_user u JOIN institute i ON i.id=u.institute_id LEFT JOIN staff_role r ON r.id=u.role_id AND r.institute_id=u.institute_id
     LEFT JOIN teacher t ON t.user_id=u.id AND t.institute_id=u.institute_id AND t.active WHERE u.id=$1 AND u.active`, [Number(id)]));
  const u = rows[0];
  if (!u || `v${u.session_version}` !== ver) return null;
  const finance = !!PLANS[u.plan as PlanKey]?.finance;
  const perms = (u.role === 'owner' ? ALL : u.role_id ? normalize(u.permissions ?? []) : LEGACY).filter((p) => finance || !(FINANCE_PERMS as readonly string[]).includes(p));
  return { plan: u.plan, finance, id: u.id, institute_id: u.institute_id, name: u.name, email: u.email, role: u.role, institute: u.institute, activated: u.activated,
    roleName: u.role === 'owner' ? null : u.role_name ?? null, perms,
    // A teacher's own login sees only the classes they take (unless the institute lets them see all).
    teacherId: u.teacher_id ?? null, ownClasses: u.teacher_id && u.own_only && u.role !== 'owner' ? (u.teacher_classes as number[]).map(Number) : null };
}
/** Signs out every other browser of this user (and re-signs this one in). */
export async function endOtherSessions(userId: number) {
  await system((q) => q('UPDATE app_user SET session_version=session_version+1 WHERE id=$1', [userId]));
  await startSession(userId);
}
/** Signed-in user. Unless allowEnded, an institute whose trial or plan has ended is sent to Plan & billing (checked on the server clock). */
/** perm: the page or action needs that permission; without it the user goes to the dashboard with a message. */
export async function requireUser(opts: { allowEnded?: boolean; perm?: Perm | 'owner' } = {}) {
  const u = (await currentUser()) ?? redirect('/login');
  if (!u.activated) redirect('/activate');
  if (opts.perm && !u.finance && (FINANCE_PERMS as readonly string[]).includes(opts.perm))
    redirect(u.role === 'owner' ? '/billing?err=' + encodeURIComponent(FINANCE_PLAN) : '/?err=' + encodeURIComponent(FINANCE_PLAN + ' Ask the owner.'));
  if (opts.perm && !can(u, opts.perm)) redirect('/?err=' + encodeURIComponent(opts.perm === 'owner' ? 'Only the owner can open that.' : 'Your role does not allow that. Ask the owner if you need it.'));
  if (!opts.allowEnded && !(await tenant(u.institute_id, (q) => loadStatus(q, u.institute_id))).active) redirect('/billing?ended=1');
  return u;
}

/** Whether this user may work with a class: everyone, except a teacher limited to their own classes. */
export const mayClass = (u: Pick<User, 'ownClasses'>, classId: number) => !u.ownClasses || u.ownClasses.includes(classId);

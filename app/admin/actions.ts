'use server';
import crypto from 'node:crypto';
import { cookies, headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { done, need, str } from '@/lib/action';
import { currentAdmin, requireAdmin, startAdminSession } from '@/lib/admin-auth';
import { checkPassword, hashPassword } from '@/lib/auth';
import { system, tenant } from '@/lib/db';
import { activatePlan, log } from '@/lib/plan-admin';
import { activeSql, PLANS, SMS_OVER, type PlanKey } from '@/lib/plans';
import { queueFeeReminders } from '@/lib/reminders';
import { DEFAULTS } from '@/lib/settings';
import { cents, isDate, today, UserError } from '@/lib/util';

const tries = new Map<string, { n: number; until: number }>();
const ip = async () => { const h = await headers(); return (h.get('x-forwarded-for') ?? '').split(',').map((x) => x.trim()).filter(Boolean).pop() || 'local'; };
const opts = { allowEnded: true };

export async function adminLogin(f: FormData) {
  const mail = str(f, 'email').toLowerCase(), k = `${await ip()}|${mail}`, a = tries.get(k);
  if (a && a.n >= 5 && a.until > Date.now()) redirect('/admin/login?err=' + encodeURIComponent('Too many attempts. Wait 15 minutes.'));
  const [u] = await system((q) => q('SELECT id, password_hash FROM platform_admin WHERE email=$1 AND active', [mail]));
  if (!u || !checkPassword(String(f.get('password') ?? '').slice(0, 200), u.password_hash)) {
    tries.set(k, { n: a && a.until > Date.now() ? a.n + 1 : 1, until: Date.now() + 9e5 });
    redirect('/admin/login?err=' + encodeURIComponent('Wrong email or password'));
  }
  tries.delete(k);
  await system((q) => q('UPDATE platform_admin SET last_login_at=now() WHERE id=$1', [u.id]));
  await startAdminSession(u.id); redirect('/admin');
}
export async function adminLogout() { (await cookies()).delete('admin_session'); redirect('/admin/login'); }

const idOf = (f: FormData) => { const id = Number(str(f, 'id')); if (!Number.isInteger(id) || id < 1) throw new UserError('Client not found'); return id; };

export async function adminActivate(f: FormData) {
  const a = await requireAdmin(), id = Number(str(f, 'id'));
  await done(`/admin/clients/${id}`, async () => {
    const plan = str(f, 'plan') as PlanKey, months = Number(str(f, 'months')), amount = str(f, 'amount') ? cents(str(f, 'amount')) : 0;
    const method = ['bank', 'cash', 'online', 'free'].includes(str(f, 'method')) ? str(f, 'method') : 'bank';
    const until = await system((q) => activatePlan(q, a.id, idOf(f), plan, months, { amountCents: amount, method, reference: str(f, 'reference').slice(0, 120) || null }));
    return `${PLANS[plan]?.name} plan active until ${until}`;
  }, opts);
}
export async function adminTrial(f: FormData) {
  const a = await requireAdmin(), id = Number(str(f, 'id'));
  await done(`/admin/clients/${id}`, async () => {
    const d = str(f, 'trial_ends');
    if (!isDate(d)) throw new UserError('Choose a date');
    await system(async (q) => { await q("UPDATE institute SET plan='trial', paid_until=NULL, trial_ends=$2 WHERE id=$1", [idOf(f), d]); await log(q, a.id, id, 'Trial end changed', d); });
    return `Trial now ends ${d}`;
  }, opts);
}
export async function adminSuspend(f: FormData) {
  const a = await requireAdmin(), id = Number(str(f, 'id'));
  await done(`/admin/clients/${id}`, async () => {
    const [r] = await system(async (q) => { const r = await q('UPDATE institute SET suspended=NOT suspended WHERE id=$1 RETURNING suspended', [idOf(f)]);
      if (r[0]) await log(q, a.id, id, r[0].suspended ? 'Account paused' : 'Account resumed', str(f, 'reason').slice(0, 200)); return r; });
    if (!r) throw new UserError('Client not found');
    return r.suspended ? 'Account paused. The client sees a "contact support" screen.' : 'Account resumed';
  }, opts);
}
export async function adminNote(f: FormData) {
  const a = await requireAdmin(), id = Number(str(f, 'id'));
  await done(`/admin/clients/${id}`, async () => {
    await system(async (q) => { await q('UPDATE institute SET admin_note=$2 WHERE id=$1', [idOf(f), str(f, 'note').slice(0, 4000) || null]); await log(q, a.id, id, 'Note updated'); });
    return 'Note saved';
  }, opts);
}
/** Sets a one-time temporary password and returns it to the admin's screen only (never put in a URL or log). */
export async function adminResetPassword(f: FormData): Promise<{ password?: string; error?: string }> {
  const a = await currentAdmin();
  if (!a) return { error: 'Signed out. Sign in again.' };
  const userId = Number(str(f, 'user_id')), pw = crypto.randomBytes(8).toString('base64url');
  const [u] = await system(async (q) => {
    const r = await q('UPDATE app_user SET password_hash=$2 WHERE id=$1 RETURNING institute_id, email', [userId, hashPassword(pw)]);
    if (r[0]) await log(q, a.id, r[0].institute_id, 'Password reset', r[0].email); return r;
  });
  return u ? { password: pw } : { error: 'User not found' };
}

export async function adminRetryFailed() {
  const a = await requireAdmin();
  await done('/admin/automation', async () => {
    const n = await system(async (q) => { const r = await q(`UPDATE message SET status='queued', error=NULL, updated_at=now() WHERE status='failed'
      AND error IS DISTINCT FROM $1 AND updated_at > now() - interval '7 days' RETURNING id`, [SMS_OVER]); await log(q, a.id, null, 'Retried failed messages', `${r.length}`); return r.length; });
    return `${n} failed messages queued again`;
  }, opts);
}
export async function adminReleaseStuck() {
  const a = await requireAdmin();
  await done('/admin/automation', async () => {
    const n = await system(async (q) => { const r = await q(`UPDATE message SET status='queued', updated_at=now() WHERE status='sending' AND updated_at < now() - interval '10 minutes' RETURNING id`);
      await log(q, a.id, null, 'Released stuck messages', `${r.length}`); return r.length; });
    return `${n} stuck messages released`;
  }, opts);
}
export async function adminRetryOne(f: FormData) {
  await requireAdmin();
  await done('/admin/automation', async () => {
    await system((q) => q("UPDATE message SET status='queued', error=NULL, updated_at=now() WHERE id=$1 AND status='failed'", [Number(str(f, 'id'))]));
    return 'Queued again';
  }, opts);
}
export async function adminQueueNow() {
  const a = await requireAdmin();
  await done('/admin/automation', async () => {
    const ids = await system((q) => q<{ id: number }>(`SELECT id FROM institute i WHERE ${activeSql(1)}`, [today()]));
    let n = 0; for (const { id } of ids) n += await tenant(id, (q) => queueFeeReminders(q, id, today()));
    await system((q) => log(q, a.id, null, 'Queued due reminders', `${n}`));
    return `${n} reminders queued for ${ids.length} active clients`;
  }, opts);
}

export async function adminSaveSettings(f: FormData) {
  const a = await requireAdmin();
  await done('/admin/settings', async () => {
    const v: Record<string, string> = {};
    for (const k of Object.keys(DEFAULTS)) v[k] = str(f, k).slice(0, 2000);
    if (!['open', 'invite', 'closed'].includes(v.signup_mode)) throw new UserError('Choose a sign-up mode');
    if (v.signup_mode === 'invite' && v.invite_code.length < 4) throw new UserError('Invite code needs at least 4 characters');
    const d = Number(v.trial_days); if (!Number.isInteger(d) || d < 1 || d > 60) throw new UserError('Trial length must be 1 to 60 days');
    if (v.n8n_url && !/^https?:\/\//.test(v.n8n_url)) throw new UserError('The n8n link must start with https://');
    await system(async (q) => {
      for (const [k, val] of Object.entries(v)) await q('INSERT INTO platform_setting (key, value) VALUES ($1,$2) ON CONFLICT (key) DO UPDATE SET value=EXCLUDED.value, updated_at=now()', [k, val]);
      await log(q, a.id, null, 'Settings saved');
    });
    return 'Settings saved';
  }, opts);
}
export async function adminAddAdmin(f: FormData) {
  const a = await requireAdmin();
  await done('/admin/settings', async () => {
    const mail = str(f, 'email').toLowerCase(), pw = String(f.get('password') ?? '');
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(mail)) throw new UserError('Enter a valid email address');
    if (pw.length < 10) throw new UserError('Admin passwords need at least 10 characters');
    await system(async (q) => { await q('INSERT INTO platform_admin (name, email, password_hash) VALUES ($1,$2,$3)', [need(f, 'name', 'Name'), mail, hashPassword(pw)]); await log(q, a.id, null, 'Admin added', mail); });
    return 'Admin added';
  }, opts);
}
export async function adminToggleAdmin(f: FormData) {
  const a = await requireAdmin();
  await done('/admin/settings', async () => {
    const id = Number(str(f, 'id'));
    if (id === a.id) throw new UserError('You cannot disable your own account');
    await system(async (q) => { await q('UPDATE platform_admin SET active=NOT active WHERE id=$1', [id]); await log(q, a.id, null, 'Admin enabled/disabled', `#${id}`); });
    return 'Saved';
  }, opts);
}

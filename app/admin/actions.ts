'use server';
import { unlockUser } from '@/lib/login-guard';
import crypto from 'node:crypto';
import { cookies, headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { done, need, popupDone, str } from '@/lib/action';
import { cleanPromo, dealText } from '@/lib/promo';
import { currentAdmin, requireAdmin, startAdminSession } from '@/lib/admin-auth';
import { checkPassword, hashPassword } from '@/lib/auth';
import { system, tenant } from '@/lib/db';
import { activatePlan, log } from '@/lib/plan-admin';
import { activeSql, PLANS, SMS_OVER, type PlanKey } from '@/lib/plans';
import { queueFeeReminders } from '@/lib/reminders';
import { DEFAULTS, getSettings } from '@/lib/settings';
import { decisionMessage, notifyClient } from '@/lib/payments';
import { cents, isDate, phone as normPhone, today, UserError } from '@/lib/util';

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
export async function adminActivateAccount(f: FormData) {
  const a = await requireAdmin(), id = Number(str(f, 'id'));
  await done(`/admin/clients/${id}`, async () => {
    const r = await system(async (q) => {
      const r = await q('UPDATE institute SET activated_at=now() WHERE id=$1 AND activated_at IS NULL RETURNING id', [idOf(f)]);
      if (r.length) { await q('DELETE FROM activation_code WHERE institute_id=$1', [id]); await log(q, a.id, id, 'Account activated by admin', str(f, 'reason').slice(0, 200)); }
      return r;
    });
    if (!r.length) throw new UserError('This account is already active');
    return 'Account activated. The client can use the app now.';
  }, opts);
}
/** For a user who lost their phone and recovery codes: turns off their two-step sign-in (logged). They sign in with the password and can set it up again. */
export async function adminResetMfa(f: FormData) {
  const a = await requireAdmin(), id = Number(str(f, 'id')), userId = Number(str(f, 'user_id'));
  await done(`/admin/clients/${id}`, async () => {
    const r = await system(async (q) => {
      const [u] = await q('SELECT email FROM app_user WHERE id=$1 AND institute_id=$2', [userId, id]);
      if (!u) throw new UserError('User not found');
      const gone = await q('DELETE FROM user_mfa WHERE user_id=$1 AND method IS NOT NULL RETURNING user_id', [userId]);
      await q('DELETE FROM mfa_recovery WHERE user_id=$1', [userId]); await q('DELETE FROM login_challenge WHERE user_id=$1', [userId]);
      await q('UPDATE app_user SET session_version=session_version+1 WHERE id=$1', [userId]);
      if (gone.length) await log(q, a.id, id, 'Two-step sign-in turned off', `${u.email}${str(f, 'reason') ? ' · ' + str(f, 'reason').slice(0, 200) : ''}`);
      return { email: u.email, gone: gone.length };
    });
    if (!r.gone) throw new UserError('This user does not use two-step sign-in');
    return `Two-step sign-in turned off for ${r.email}. They can sign in with their password and set it up again.`;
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
    if (r[0]) { await unlockUser(q, userId); await log(q, a.id, r[0].institute_id, 'Password reset', r[0].email); } return r;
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
    v.activation_channels = f.getAll('activation_channels').map(String).filter((c) => ['email', 'sms', 'whatsapp'].includes(c)).join(',');
    if (!v.activation_channels) throw new UserError('Choose at least one way to send activation codes');
    if (!['open', 'invite', 'closed'].includes(v.signup_mode)) throw new UserError('Choose a sign-up mode');
    if (v.signup_mode === 'invite' && v.invite_code.length < 4) throw new UserError('Invite code needs at least 4 characters');
    const d = Number(v.trial_days); if (!Number.isInteger(d) || d < 1 || d > 60) throw new UserError('Trial length must be 1 to 60 days');
    for (const k of ['n8n_url', 'online_payment_url', 'slip_upload_url', 'n8n_notify_url', 'n8n_activation_url']) if (v[k] && !/^https?:\/\//.test(v[k])) throw new UserError('Links must start with https://');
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

// ---------- Plan requests and payment slips ----------

async function loadReq(id: number) {
  const [r] = await system((q) => q(`SELECT r.*, i.name AS institute, i.phone AS inst_phone, u.name AS owner, u.email FROM plan_request r JOIN institute i ON i.id=r.institute_id
    LEFT JOIN app_user u ON u.institute_id=r.institute_id AND u.role='owner' WHERE r.id=$1`, [id]));
  if (!r) throw new UserError('Request not found');
  return r;
}
const cleanPhone = (v: string) => { try { return normPhone(v); } catch { throw new UserError('Enter a valid Sri Lankan phone number for WhatsApp'); } };

export async function adminSendDetails(f: FormData) {
  const a = await requireAdmin(), id = Number(str(f, 'id'));
  await done(`/admin/payments/${id}`, async () => {
    const r = await loadReq(id);
    if (!['requested', 'sent'].includes(r.status)) throw new UserError('Payment details can only be sent for an open request');
    const channels = await notifyClient(await getSettings(), { code: r.code, channels: f.getAll('channels').map(String), email: str(f, 'email') || null,
      phone: str(f, 'phone') ? cleanPhone(str(f, 'phone')) : null, subject: str(f, 'subject').slice(0, 200), text: str(f, 'text').slice(0, 4000) });
    await system(async (q) => { await q("UPDATE plan_request SET status='sent', sent_at=now(), sent_via=$2, updated_at=now() WHERE id=$1", [id, channels.join(', ')]);
      await log(q, a.id, r.institute_id, 'Payment details sent', `${r.code} by ${channels.join(' and ')}`); });
    return `Payment details sent by ${channels.join(' and ')}`;
  }, opts);
}
export async function adminMarkSent(f: FormData) {
  const a = await requireAdmin(), id = Number(str(f, 'id'));
  await done(`/admin/payments/${id}`, async () => {
    const r = await loadReq(id);
    await system(async (q) => { await q("UPDATE plan_request SET status='sent', sent_at=now(), sent_via='manual', updated_at=now() WHERE id=$1 AND status='requested'", [id]);
      await log(q, a.id, r.institute_id, 'Payment details marked as sent', r.code); });
    return 'Marked as sent';
  }, opts);
}
export async function adminApprove(f: FormData) {
  const a = await requireAdmin(), id = Number(str(f, 'id'));
  await done(`/admin/payments/${id}`, async () => {
    const r = await loadReq(id), cfg = await getSettings();
    if (!['requested', 'sent', 'slip_received'].includes(r.status)) throw new UserError('This request is already closed');
    const amount = cents(str(f, 'amount')), method = str(f, 'method') === 'online' ? 'online' : 'bank';
    const until = await system(async (q) => {
      const u = await activatePlan(q, a.id, r.institute_id, r.plan, r.months + (r.bonus_months ?? 0), { amountCents: amount, method, reference: str(f, 'reference').slice(0, 120) || r.code });
      await q("UPDATE plan_request SET status='approved', decided_at=now(), decided_by=$2, updated_at=now() WHERE id=$1", [id, a.id]);
      await q("UPDATE plan_request SET status='cancelled', updated_at=now() WHERE institute_id=$1 AND id<>$2 AND status IN ('requested','sent')", [r.institute_id, id]);
      return u;
    });
    let note = '';
    if (f.get('notify') === 'on') {
      const m = decisionMessage(r, true, until, '', cfg);
      try { await notifyClient(cfg, { code: r.code, channels: ['email', 'whatsapp'], email: r.email, phone: r.inst_phone ? cleanPhone(r.inst_phone) : null, ...m }); note = ' The client was notified.'; }
      catch (e: any) { note = ` The plan is active, but the notification failed: ${e.message}`; }
    }
    return `Approved. ${r.institute} is on the ${PLANS[r.plan as PlanKey].name} plan until ${until}.${note}`;
  }, opts);
}
export async function adminReject(f: FormData) {
  const a = await requireAdmin(), id = Number(str(f, 'id'));
  await done(`/admin/payments/${id}`, async () => {
    const r = await loadReq(id), reason = str(f, 'reason').slice(0, 300), cfg = await getSettings();
    if (!reason) throw new UserError('Give a reason so the client knows what to fix');
    await system(async (q) => { await q("UPDATE plan_request SET status='rejected', decision_note=$3, decided_at=now(), decided_by=$2, updated_at=now() WHERE id=$1", [id, a.id, reason]);
      await log(q, a.id, r.institute_id, 'Payment rejected', `${r.code}: ${reason}`); });
    let note = '';
    if (f.get('notify') === 'on') {
      try { await notifyClient(cfg, { code: r.code, channels: ['email', 'whatsapp'], email: r.email, phone: r.inst_phone ? cleanPhone(r.inst_phone) : null, ...decisionMessage(r, false, null, reason, cfg) }); note = ' The client was notified.'; }
      catch (e: any) { note = ` Notification failed: ${e.message}`; }
    }
    return `Rejected.${note}`;
  }, opts);
}
export async function adminDeleteRequest(f: FormData) {
  const a = await requireAdmin(), id = Number(str(f, 'id'));
  await done(`/admin/payments/${id}`, async () => {
    const withSlips = f.get('slips') === 'on';
    const r = await system(async (q) => {
      const [r] = await q('SELECT id, institute_id, code, status FROM plan_request WHERE id=$1 FOR UPDATE', [id]);
      if (!r) throw new UserError('Request not found');
      if (str(f, 'confirm').toUpperCase() !== r.code) throw new UserError(`Type ${r.code} to confirm`);
      if (r.status === 'approved') throw new UserError('Approved requests are the record of a paid plan and cannot be deleted');
      const slips = (await q(withSlips ? 'DELETE FROM payment_slip WHERE request_id=$1 RETURNING id' : 'SELECT id FROM payment_slip WHERE request_id=$1', [id])).length;
      await q('DELETE FROM plan_request WHERE id=$1', [id]);
      await q(`UPDATE institute SET requested_plan=NULL, requested_at=NULL WHERE id=$1
        AND NOT EXISTS (SELECT 1 FROM plan_request WHERE institute_id=$1 AND status IN ('requested','sent','slip_received'))`, [r.institute_id]);
      await log(q, a.id, r.institute_id, 'Plan request deleted', `${r.code} (${r.status})${slips ? `, ${slips} slip(s) ${withSlips ? 'deleted' : 'moved to unmatched'}` : ''}`);
      return { ...r, slips };
    });
    const tab = ({ slip_received: 'verify', requested: 'new', sent: 'sent' } as Record<string, string>)[r.status] ?? 'closed';
    const extra = !r.slips ? '' : withSlips ? ` ${r.slips} slip(s) deleted too.` : ` ${r.slips} slip(s) moved to Unmatched slips.`;
    return { to: `/admin/payments?f=${tab}`, msg: `Request ${r.code} deleted.${extra}` };
  }, opts);
}
export async function adminLinkSlip(f: FormData) {
  const a = await requireAdmin();
  await done('/admin/payments?f=unmatched', async () => {
    const slip = Number(str(f, 'slip_id')), code = str(f, 'code').toUpperCase();
    const n = await system(async (q) => {
      const [r] = await q("SELECT id, institute_id FROM plan_request WHERE code=$1 AND status IN ('requested','sent','slip_received')", [code]);
      if (!r) throw new UserError(`No open request with code ${code}`);
      await q('UPDATE payment_slip SET request_id=$2, code=$3 WHERE id=$1', [slip, r.id, code]);
      await q("UPDATE plan_request SET status='slip_received', updated_at=now() WHERE id=$1", [r.id]);
      await log(q, a.id, r.institute_id, 'Slip linked to request', code); return r.id;
    });
    return { to: `/admin/payments/${n}`, msg: `Slip linked to ${code}` };
  }, opts);
}
/** Removes a client that signed up but never activated the account, with everything under it. The deletion is kept in the admin log. */
export async function adminDeleteClient(f: FormData) {
  const a = await requireAdmin(), id = Number(str(f, 'id'));
  await done(`/admin/clients/${id}`, async () => {
    const name = await system(async (q) => {
      const [i] = await q(`SELECT i.name, i.activated_at, (SELECT email FROM app_user WHERE institute_id=i.id AND role='owner' LIMIT 1) AS email,
        EXISTS (SELECT 1 FROM billing_record b WHERE b.institute_id=i.id) AS paid FROM institute i WHERE i.id=$1 FOR UPDATE`, [id]);
      if (!i) throw new UserError('Client not found');
      if (i.activated_at) throw new UserError('Only accounts that were never activated can be deleted. Pause this account instead.');
      if (i.paid) throw new UserError('This client has plan payments on record, so it is kept. Pause it instead.');
      if (str(f, 'confirm').trim().toLowerCase() !== i.name.trim().toLowerCase()) throw new UserError('Type the institute name exactly to confirm');
      await q('DELETE FROM institute WHERE id=$1', [id]);
      await q('INSERT INTO admin_log (admin_id, institute_id, action, detail) VALUES ($1, NULL, $2, $3)', [a.id, 'Client deleted (never activated)',
        [`#${id} ${i.name}`, i.email, str(f, 'reason').slice(0, 200)].filter(Boolean).join(' · ')]);
      return i.name;
    });
    return { to: '/admin/clients?f=pending', msg: `${name} was deleted` };
  }, opts);
}

/** Promo codes for plan payments. Codes can be switched off at any time; a code never used can be deleted. */
export async function adminSavePromo(f: FormData) {
  const a = await requireAdmin();
  return popupDone('/admin/promos', async () => {
    const code = cleanPromo(str(f, 'code'));
    if (!/^[A-Z0-9_-]{3,30}$/.test(code)) throw new UserError('Codes use 3 to 30 letters, numbers, - or _, e.g. NY2027');
    const kind = str(f, 'kind'), num = (k: string) => (str(f, k) ? Number(str(f, k)) : null);
    const pct = kind === 'percent' ? num('percent') : null, off = kind === 'amount' && str(f, 'amount') ? cents(str(f, 'amount')) : null, bonus = num('bonus') ?? 0;
    if (kind === 'percent' && !(Number.isInteger(pct) && pct! >= 1 && pct! <= 90)) throw new UserError('Percent off must be 1 to 90');
    if (kind === 'amount' && !off) throw new UserError('Enter the amount off');
    if (!Number.isInteger(bonus) || bonus < 0 || bonus > 12) throw new UserError('Free months must be 0 to 12');
    if (!pct && !off && !bonus) throw new UserError('Give money off, free months, or both');
    const plans = f.getAll('plans').map(String).filter((p) => ['teacher', 'institute', 'centre'].includes(p));
    const period = ['monthly', 'yearly'].includes(str(f, 'period')) ? str(f, 'period') : 'any';
    const pays = num('payments') ?? 1;
    if (!Number.isInteger(pays) || pays < 1 || pays > 24) throw new UserError('Discounted payments must be 1 to 24');
    const max = num('max_uses'), from = str(f, 'starts_on') || null, to = str(f, 'ends_on') || null;
    if (max !== null && !(Number.isInteger(max) && max >= 1 && max <= 100000)) throw new UserError('Maximum uses must be a whole number, or leave it empty');
    if ((from && !isDate(from)) || (to && !isDate(to)) || (from && to && to < from)) throw new UserError('Check the dates: the last day must be on or after the first day');
    await system(async (q) => {
      if ((await q('SELECT 1 FROM promo_code WHERE code=$1', [code])).length) throw new UserError(`${code} already exists. Choose another code.`);
      await q(`INSERT INTO promo_code (code, percent_off, amount_off_cents, bonus_months, plans, period, max_uses, starts_on, ends_on, note, created_by, payments)
        VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)`, [code, pct, off, bonus, plans.length && plans.length < 3 ? plans : null, period, max, from, to, str(f, 'note').slice(0, 200) || null, a.id, pays]);
      await log(q, a.id, null, 'Promo code added', `${code}: ${dealText({ percent_off: pct, amount_off_cents: off, bonus_months: bonus, payments: pays, period: period as 'any' })}`);
    });
    return `Promo code ${code} added`;
  });
}
export async function adminTogglePromo(f: FormData) {
  const a = await requireAdmin(), code = cleanPromo(str(f, 'code'));
  await done('/admin/promos', async () => {
    const [r] = await system(async (q) => { const x = await q('UPDATE promo_code SET active=NOT active WHERE code=$1 RETURNING active', [code]); if (x[0]) await log(q, a.id, null, x[0].active ? 'Promo code switched on' : 'Promo code switched off', code); return x; });
    if (!r) throw new UserError('Promo code not found');
    return r.active ? `${code} is on again` : `${code} is switched off. Requests already made keep their price.`;
  }, opts);
}
export async function adminDeletePromo(f: FormData) {
  const a = await requireAdmin(), code = cleanPromo(str(f, 'code'));
  await done('/admin/promos', async () => {
    await system(async (q) => {
      if ((await q('SELECT 1 FROM plan_request WHERE promo_code=$1 LIMIT 1', [code])).length) throw new UserError('This code has been used, so it cannot be deleted. Switch it off instead.');
      await q('DELETE FROM promo_code WHERE code=$1', [code]); await log(q, a.id, null, 'Promo code deleted', code);
    });
    return `${code} deleted`;
  }, opts);
}

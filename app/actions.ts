'use server';
import { assignStudentCode, cleanCode } from '@/lib/codes';
import { queueReceipt, type ReceiptChannel } from '@/lib/receipt-mail';
import { baseUrl } from '@/lib/receipt-link';
import { readLogo } from '@/lib/logo';
import { parseSlots, span, summary } from '@/lib/schedule';
import { cookies, headers } from 'next/headers';
import { redirect, unstable_rethrow } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { system, tenant, type Q } from '@/lib/db';
import { normalize } from '@/lib/permissions';
import { clearFailures, mustWait, recordFailure, unlockUser, unlockUserFor } from '@/lib/login-guard';
import { can, checkPassword, currentUser, endOtherSessions, hashPassword, mayClass, requireUser, startSession } from '@/lib/auth';
import { beginChallenge } from './mfa-actions';
import { checkActivationCode, sendActivationCode } from '@/lib/activation';
import { finishReset, sendResetCode } from '@/lib/password-reset';
import { instituteName, localPhone, mobile, personName, signupEmail } from '@/lib/validate';
import { assertActive, done, errorText, need, str } from '@/lib/action';
import { getSettings } from '@/lib/settings';
import { amountFor, newCode } from '@/lib/payments';
import { applyPromo, checkPromo, cleanPromo } from '@/lib/promo';
import { addDays, assertStaffRoom, assertStudentRoom, PAID, PLANS, smsUsed, SMS_OVER, smsUnits } from '@/lib/plans';
import { cents, DISTRICTS, isDate, money, parseCsv, phone, today, UserError } from '@/lib/util';
import { queue, queueFeeReminders, queueTimetable } from '@/lib/reminders';

const signups = new Map<string, number[]>();
/** The address added by the hosting proxy is the last one in X-Forwarded-For; earlier entries can be faked by the client. */
async function clientIp() { const h = await headers(); return (h.get('x-forwarded-for') ?? '').split(',').map((x) => x.trim()).filter(Boolean).pop() || h.get('x-real-ip') || 'local'; }
const email = (v: string) => { v = v.toLowerCase(); if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v)) throw new UserError('Enter a valid email address'); return v; };
const password = (v: string) => { if (v.length < 8 || v.length > 200) throw new UserError('Password needs at least 8 characters'); return v; };
const owner = async (allowEnded = false) => { const u = await requireUser({ allowEnded }); if (u.role !== 'owner') throw new UserError('Only the owner can do this'); return u; };

export async function signup(f: FormData) {
  let id = 0, inst = 0;
  const draft = { institute: str(f, 'institute'), name: str(f, 'name'), email: str(f, 'email'), mobile: str(f, 'mobile'), district: str(f, 'district') };
  try {
    // At most 3 new institutes (trials) per network address per day.
    const ip = await clientIp(), recent = (signups.get(ip) ?? []).filter((t) => t > Date.now() - 864e5);
    if (recent.length >= 3) throw new UserError('Too many new accounts from this network today. Please contact us to start another trial.');
    const cfg = await getSettings();
    if (cfg.signup_mode === 'closed') throw new UserError('New sign-ups are closed at the moment.' + (cfg.support_contact ? ` Contact ${cfg.support_contact}.` : ''));
    if (cfg.signup_mode === 'invite' && (!cfg.invite_code || str(f, 'invite').toLowerCase() !== cfg.invite_code.toLowerCase())) throw new UserError('Enter a valid invite code');
    const days = Math.min(60, Math.max(1, Number(cfg.trial_days) || 14));
    const name = instituteName(draft.institute), owner = personName(draft.name), district = draft.district;
    if (!DISTRICTS.includes(district)) throw new UserError('Choose a district');
    const mail = signupEmail(draft.email), mob = mobile(draft.mobile), hash = hashPassword(password(String(f.get('password') ?? '')));
    [id, inst] = await system(async (q) => {
      if ((await q('SELECT 1 FROM app_user WHERE lower(email)=$1', [mail])).length) throw new UserError('That email is already registered. Sign in instead.');
      if ((await q('SELECT 1 FROM institute WHERE lower(name)=lower($1) AND district=$2', [name, district])).length)
        throw new UserError(`An institute called "${name}" is already registered in ${district}. If it is yours, sign in instead.`);
      const [i] = await q('INSERT INTO institute (name,district,plan,trial_ends,mobile,phone) VALUES ($1,$2,$3,$4,$5,$6) RETURNING id', [name, district, 'trial', addDays(today(), days), mob, localPhone(mob)]);
      const [u] = await q("INSERT INTO app_user (institute_id,name,email,password_hash,role) VALUES ($1,$2,$3,$4,'owner') RETURNING id", [i.id, owner, mail, hash]);
      return [u.id, i.id];
    });
    signups.set(ip, [...recent, Date.now()]);
  } catch (e: any) {
    const m = e instanceof UserError ? e.message : e?.code === '23505' ? 'That email is already registered. Sign in instead.' : (console.error(e), 'Could not create the account');
    (await cookies()).set('signup_draft', JSON.stringify(draft), { httpOnly: true, sameSite: 'lax', path: '/signup', maxAge: 300 });
    redirect('/signup?err=' + encodeURIComponent(m));
  }
  (await cookies()).delete({ name: 'signup_draft', path: '/signup' });
  await startSession(id);
  let note = 'ok=' + encodeURIComponent('Account created. Enter the activation code we sent you.');
  try { await system((q) => sendActivationCode(q, inst)); }
  catch (e) { note = 'err=' + encodeURIComponent((e instanceof UserError ? e.message : (console.error(e), 'Could not send the code')) + ' Use "Send a new code" to try again.'); }
  redirect('/activate?' + note);
}
export async function activateAccount(f: FormData) {
  const u = (await currentUser()) ?? redirect('/login');
  if (u.activated) redirect('/');
  try { const wrong = await system((q) => checkActivationCode(q, u.institute_id, str(f, 'code'))); if (wrong) throw new UserError(wrong); }
  catch (e) { unstable_rethrow(e); redirect('/activate?err=' + encodeURIComponent(e instanceof UserError ? e.message : (console.error(e), 'Could not check the code'))); }
  redirect('/?ok=' + encodeURIComponent('Your account is active. Welcome!'));
}
/** Before activation the owner may fix a mistyped email or mobile; a new code goes to the new details (same send limits). */
export async function changeActivationContact(f: FormData) {
  const u = (await currentUser()) ?? redirect('/login');
  if (u.activated) redirect('/');
  let note: string;
  try {
    const mail = signupEmail(str(f, 'email')), mob = mobile(str(f, 'mobile'));
    const r = await system(async (q) => {
      if ((await q('SELECT 1 FROM app_user WHERE lower(email)=$1 AND id<>$2', [mail, u.id])).length) throw new UserError('That email is already registered');
      await q('UPDATE app_user SET email=$2 WHERE id=$1', [u.id, mail]);
      await q('UPDATE institute SET mobile=$2, phone=$3 WHERE id=$1 AND activated_at IS NULL', [u.institute_id, mob, localPhone(mob)]);
      return sendActivationCode(q, u.institute_id, { resend: true, newContact: true });
    });
    note = 'ok=' + encodeURIComponent(`Details updated. A new code was sent by ${r.via.map((v) => (v === 'sms' ? 'SMS' : v === 'whatsapp' ? 'WhatsApp' : 'email')).join(' and ')}.`);
  } catch (e) { unstable_rethrow(e); note = 'err=' + encodeURIComponent(e instanceof UserError ? e.message : (console.error(e), 'Could not update the details')); }
  redirect('/activate?' + note);
}
export async function resendActivation() {
  const u = (await currentUser()) ?? redirect('/login');
  if (u.activated) redirect('/');
  let note: string;
  try {
    const r = await system((q) => sendActivationCode(q, u.institute_id, { resend: true }));
    note = 'ok=' + encodeURIComponent(`A new code was sent by ${r.via.map((v) => (v === 'sms' ? 'SMS' : v === 'whatsapp' ? 'WhatsApp' : 'email')).join(' and ')}.`);
  } catch (e) { unstable_rethrow(e); note = 'err=' + encodeURIComponent(e instanceof UserError ? e.message : (console.error(e), 'Could not send the code')); }
  redirect('/activate?' + note);
}
export async function login(f: FormData) {
  const mail = str(f, 'email').toLowerCase().slice(0, 200), ip = (await clientIp()).slice(0, 100);
  const wait = await system((q) => mustWait(q, mail, ip));
  if (wait) redirect('/login?err=' + encodeURIComponent(wait));
  const [u] = await system((q) => q('SELECT id,password_hash FROM app_user WHERE email=$1 AND active', [mail]));
  if (!u || !checkPassword(String(f.get('password') ?? '').slice(0, 200), u.password_hash)) {
    const msg = await system(async (q) => recordFailure(q, mail, ip, await baseUrl()));
    redirect('/login?err=' + encodeURIComponent(msg));
  }
  await system((q) => clearFailures(q, mail));
  const [m] = await system((q) => q('SELECT method, phone FROM user_mfa WHERE user_id=$1 AND method IS NOT NULL', [u.id]));
  if (m) {   // two-step sign-in: the password was right, now the code
    const err = await beginChallenge(u.id, m.method, m.phone);
    redirect('/login/verify' + (err ? '?err=' + encodeURIComponent(err + ' Try "Send a new code", or use a recovery code.') : ''));
  }
  await system((q) => q('UPDATE app_user SET last_login_at=now() WHERE id=$1', [u.id])); await startSession(u.id); redirect('/');
}
export async function logout() { (await cookies()).delete('session'); redirect('/login'); }
export async function updateProfile(f: FormData) {
  const u = await requireUser({ allowEnded: true });
  await done('/profile', async () => {
    const name = need(f, 'name', 'Name');
    await tenant(u.institute_id, (q) => q('UPDATE app_user SET name=$2 WHERE id=$1', [u.id, name]));
    return 'Profile saved';
  }, { allowEnded: true });
}
export async function changePassword(f: FormData) {
  const u = await requireUser({ allowEnded: true });
  await done('/profile', async () => {
    const cur = String(f.get('current') ?? ''), next = password(String(f.get('password') ?? ''));
    if (next !== String(f.get('confirm') ?? '')) throw new UserError('The new passwords do not match');
    await tenant(u.institute_id, async (q) => {
      const [r] = await q('SELECT password_hash FROM app_user WHERE id=$1', [u.id]);
      if (!r || !checkPassword(cur.slice(0, 200), r.password_hash)) throw new UserError('Current password is wrong');
      await q('UPDATE app_user SET password_hash=$2 WHERE id=$1', [u.id, hashPassword(next)]);
    });
    await endOtherSessions(u.id);   // a new password signs out other browsers
    return 'Password changed';
  }, { allowEnded: true });
}
export async function requestPlan(f: FormData) {
  const raw = str(f, 'promo');
  await done(raw ? `/billing?promo=${encodeURIComponent(cleanPromo(raw))}` : '/billing', async () => {
    const u = await owner(true), plan = str(f, 'plan') as (typeof PAID)[number], months = str(f, 'months') === '12' ? 12 : 1;
    if (!PAID.includes(plan)) throw new UserError('Choose a plan');
    const code = newCode(), list = amountFor(plan, months);
    // Server connection: a promo code's use count spans every institute. Each statement names the institute.
    const r = await system(async (q) => {
      // Only one open request at a time: a new choice replaces requests that are not paid yet.
      await q("UPDATE plan_request SET status='cancelled', updated_at=now() WHERE institute_id=$1 AND status IN ('requested','sent')", [u.institute_id]);
      let price = { list, discount: 0, amount: list, bonus: 0 }, promo: string | null = null, nth = '';
      if (raw) {
        const c = await checkPromo(q, raw, u.institute_id, plan, months, true);
        if ('error' in c) throw new UserError(c.error);
        price = applyPromo(c.promo, list, c.used === 0); promo = c.promo.code;
        if (c.promo.payments > 1) nth = ` This is offer payment ${c.used + 1} of ${c.promo.payments}; after that the normal price applies.`;
      }
      await q('INSERT INTO plan_request (institute_id, code, plan, months, amount_cents, list_cents, discount_cents, bonus_months, promo_code) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)',
        [u.institute_id, code, plan, months, price.amount, price.list, price.discount, price.bonus, promo]);
      await q('UPDATE institute SET requested_plan=$2, requested_at=now() WHERE id=$1', [u.institute_id, plan]);
      return { ...price, promo, nth };
    });
    const deal = r.promo ? ` Promo ${r.promo}: you pay ${money(r.amount)}${r.discount ? ` (${money(r.discount)} off)` : ''}${r.bonus ? `, plus ${r.bonus} free month${r.bonus === 1 ? '' : 's'}` : ''}.${r.nth}` : '';
    return { to: '/billing', msg: `Request ${code} sent for the ${PLANS[plan].name} plan.${deal} We will send you the payment details.` };
  }, { allowEnded: true });
}
export async function setLang(f: FormData) {
  (await cookies()).set('lang', str(f, 'lang') === 'ta' ? 'ta' : 'en', { path: '/', maxAge: 31536000 });
  revalidatePath('/', 'layout');
}

const CHANNELS = ['whatsapp', 'sms', 'email'];
/** "whatsapp;email", "WhatsApp + SMS", ticked boxes... -> ['whatsapp','email'] in a fixed order. */
function channelsOf(f: FormData) {
  const raw = [...f.getAll('channels').map(String), str(f, 'channel')].join(' ').toLowerCase().split(/[\s;,|+/&]+/).map((x) => (x === 'mail' || x === 'e-mail' ? 'email' : x === 'wa' ? 'whatsapp' : x));
  return CHANNELS.filter((c) => raw.includes(c));
}
/** A WhatsApp number: a Sri Lankan mobile, or any international number written with + and the country code. */
function waPhone(v: string) {
  const x = v.replace(/[\s()-]/g, '');
  if (!x) return null;
  if (/^\+\d{8,15}$/.test(x) && !x.startsWith('+94')) return x;
  try { return phone(x); } catch { throw new UserError(`Invalid WhatsApp number: ${v}. For a number outside Sri Lanka, start with + and the country code.`); }
}
/** Optional student details: date of birth, student email, WhatsApp number, address. */
function detailValues(f: FormData) {
  const dob = str(f, 'dob');
  if (dob && (!isDate(dob) || dob > today() || dob < '1920-01-01')) throw new UserError('Check the date of birth');
  return [dob || null, str(f, 'student_email') ? email(str(f, 'student_email')) : null, waPhone(str(f, 'whatsapp')),
    str(f, 'address').slice(0, 200) || null, str(f, 'city').slice(0, 60) || null, str(f, 'country').slice(0, 60) || null];
}
const DETAILS_SQL = 'UPDATE student SET dob=$2, student_email=$3, whatsapp=$4, address=$5, city=$6, country=$7 WHERE id=$1';
function studentValues(f: FormData, form = true) {
  const channels = channelsOf(f);
  if (!channels.length) { if (form) throw new UserError('Choose at least one way to send messages: WhatsApp, SMS or Email'); channels.push('whatsapp'); }
  const mail = str(f, 'parent_email') ? email(str(f, 'parent_email')) : null, tel = phone(str(f, 'parent_phone'));
  const consent = f.get('consent') === 'on';
  const wa = waPhone(str(f, 'whatsapp')), missing = channels.filter((c) => (c === 'sms' && !tel) || (c === 'whatsapp' && !tel && !wa));
  if (consent && missing.length) throw new UserError(`Add the parent phone for ${missing.map((c) => (c === 'sms' ? 'SMS' : 'WhatsApp')).join(' and ')}`);
  if (consent && channels.includes('email') && !mail) throw new UserError('Add the parent email to send messages by email');
  return [need(f, 'name', 'Name'), str(f, 'parent_name') || null, tel, mail, channels[0], str(f, 'language') === 'en' ? 'en' : 'ta', consent, channels];
}
export async function saveStudent(f: FormData) {
  const u = await requireUser({ perm: 'students.edit' }), id = Number(str(f, 'id'));
  await done(id ? `/students/${id}/edit` : '/students/new', () => tenant(u.institute_id, async (q) => {
    const v = studentValues(f), det = detailValues(f);
    if (id) {
      const [was] = await q('SELECT active FROM student WHERE id=$1', [id]);
      if (was && !was.active && f.get('active') === 'on') await assertStudentRoom(q, u.institute_id);
      // Keep the main channel when it is still chosen, so messages already sent on it are not sent again.
      const r = await q(`UPDATE student SET name=$2,parent_name=$3,parent_phone=$4,parent_email=$5,channel=CASE WHEN channel = ANY($9::text[]) THEN channel ELSE $6 END,language=$7,consent=$8,channels=$9,active=$10
        WHERE id=$1 RETURNING id`, [id, ...v, f.get('active') === 'on']);
      if (!r.length) throw new UserError('Student not found');
      await q(DETAILS_SQL, [id, ...det]);
      return { to: `/students/${id}`, msg: 'Saved' };
    }
    await assertStudentRoom(q, u.institute_id);
    const [s] = await q('INSERT INTO student (institute_id,name,parent_name,parent_phone,parent_email,channel,language,consent,channels) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING id', [u.institute_id, ...v]);
    await q(DETAILS_SQL, [s.id, ...det]);
    return { to: `/students/${s.id}`, msg: 'Student added' };
  }));
}
/** Used by the Add student popup: returns the error so the popup can show it and keep what was typed. */
export async function createStudent(f: FormData): Promise<{ error: string }> {
  const u = await requireUser();
  if (!can(u, 'students.edit')) return { error: 'Your role does not allow adding students.' };
  let id: number;
  try {
    await assertActive();
    const v = studentValues(f), det = detailValues(f);
    id = await tenant(u.institute_id, async (q) => {
      await assertStudentRoom(q, u.institute_id);
      const [s] = await q('INSERT INTO student (institute_id,name,parent_name,parent_phone,parent_email,channel,language,consent,channels) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING id', [u.institute_id, ...v]);
      await q(DETAILS_SQL, [s.id, ...det]);
      return s.id;
    });
  } catch (e) { return { error: errorText(e) }; }
  revalidatePath('/', 'layout');
  redirect(`/students/${id}?ok=${encodeURIComponent('Student added')}`);
}
export async function importStudents(f: FormData) {
  const u = await requireUser({ perm: 'students.edit' });
  await done('/students/import', async () => {
    const file = f.get('file');
    if (!(file instanceof File) || !file.size) throw new UserError('Choose a CSV file');
    if (file.size > 500_000) throw new UserError('File is larger than 500 KB');
    const [head, ...rows] = parseCsv(await file.text());
    const cols = (head ?? []).map((h) => h.trim().toLowerCase());
    if (!cols.includes('name')) throw new UserError('The first row must contain a "name" column');
    return tenant(u.institute_id, async (q) => {
      let added = 0, skipped = 0;
      for (const [i, r] of rows.entries()) {
        const get = (c: string) => (r[cols.indexOf(c)] ?? '').trim();
        const form = new FormData();
        for (const c of ['name', 'parent_name', 'parent_phone', 'parent_email', 'language', 'dob', 'student_email', 'whatsapp', 'address', 'city', 'country']) form.set(c, get(c));
        form.set('channel', get('channel') || get('channels'));
        if (/^(yes|y|true|1)$/i.test(get('consent'))) form.set('consent', 'on');
        let v: unknown[], det: unknown[];
        try { v = studentValues(form, false); det = detailValues(form); } catch (e: any) { throw new UserError(`Row ${i + 2}: ${e.message}. Nothing was imported.`); }
        let [s] = await q('SELECT id FROM student WHERE lower(name)=lower($1) AND parent_phone IS NOT DISTINCT FROM $2', [v[0], v[2]]);
        if (s) skipped++;
        else {
          try { await assertStudentRoom(q, u.institute_id); } catch (e: any) { throw new UserError(`Row ${i + 2}: ${e.message} Nothing was imported.`); }
          [s] = await q('INSERT INTO student (institute_id,name,parent_name,parent_phone,parent_email,channel,language,consent,channels) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING id', [u.institute_id, ...v]); added++;
          await q(DETAILS_SQL, [s.id, ...det]); }
        if (get('class')) {
          const [c] = await q('SELECT id, course_id FROM class WHERE lower(name)=lower($1)', [get('class')]);
          if (!c) throw new UserError(`Row ${i + 2}: class "${get('class')}" does not exist. Nothing was imported.`);
          if (c.course_id) throw new UserError(`Row ${i + 2}: "${get('class')}" is a course batch. Enrol course students on the Courses page. Nothing was imported.`);
          await q('INSERT INTO enrolment (institute_id,student_id,class_id) VALUES ($1,$2,$3) ON CONFLICT (student_id,class_id) DO UPDATE SET active=true', [u.institute_id, s.id, c.id]);
          await assignStudentCode(q, u.institute_id, s.id, c.id);
        }
      }
      return { to: '/students', msg: `Imported ${added} students, ${skipped} already existed` };
    });
  });
}
export async function saveClass(f: FormData) {
  const u = await requireUser({ perm: 'classes.edit' }), id = Number(str(f, 'id'));
  await done(id ? `/classes/${id}/edit` : '/classes/new', () => tenant(u.institute_id, async (q) => {
    const sessions = parseSlots(str(f, 'sessions'));
    const v = [need(f, 'name', 'Name'), str(f, 'subject') || null, summary(sessions) || null, cents(str(f, 'fee'))];
    let cid = id, before = '';
    if (id) {
      before = (await q("SELECT string_agg(weekday||' '||starts||'-'||ends, ',' ORDER BY weekday, starts) AS v FROM class_session WHERE class_id=$1", [id]))[0]?.v ?? '';
      const r = await q('UPDATE class SET name=$2,subject=$3,schedule=$4,fee_cents=$5,active=$6,code=$7 WHERE id=$1 RETURNING id', [id, ...v, f.get('active') === 'on', cleanCode(str(f, 'code'))]);
      if (!r.length) throw new UserError('Class not found');
      await q('DELETE FROM class_session WHERE class_id=$1', [id]);
    } else cid = (await q('INSERT INTO class (institute_id,name,subject,schedule,fee_cents,code) VALUES ($1,$2,$3,$4,$5,$6) RETURNING id', [u.institute_id, ...v, cleanCode(str(f, 'code'))]))[0].id;
    for (const s of sessions)
      await q('INSERT INTO class_session (institute_id,class_id,weekday,starts,ends) VALUES ($1,$2,$3,$4,$5)', [u.institute_id, cid, s.weekday, s.starts, s.ends]);
    if (id && sessions.length && f.get('notify') === 'on') {
      const after = (await q("SELECT string_agg(weekday||' '||starts||'-'||ends, ',' ORDER BY weekday, starts) AS v FROM class_session WHERE class_id=$1", [id]))[0]?.v ?? '';
      if (after !== before) { const n = await queueTimetable(q, id, 'timechange'); if (n) return { to: `/classes/${cid}`, msg: `Saved. The new times will be sent to ${n} parent${n === 1 ? '' : 's'}.` }; }
    }
    return { to: `/classes/${cid}`, msg: 'Saved' };
  }));
}
export async function enrol(f: FormData) {
  const u = await requireUser({ perm: 'classes.edit' }), cls = Number(str(f, 'class_id'));
  await done(`/classes/${cls}`, () => tenant(u.institute_id, async (q) => {
    const sid = Number(str(f, 'student_id'));
    if (!sid) throw new UserError('Choose a student');
    if ((await q('SELECT 1 FROM class WHERE id=$1 AND course_id IS NOT NULL', [cls])).length) throw new UserError('This is a course batch. Enrol or remove students on its course page.');
    if (str(f, 'remove')) await q('UPDATE enrolment SET active=false WHERE class_id=$1 AND student_id=$2', [cls, sid]);
    else {
      await q('INSERT INTO enrolment (institute_id,student_id,class_id,fee_cents) VALUES ($1,$2,$3,$4) ON CONFLICT (student_id,class_id) DO UPDATE SET active=true, fee_cents=EXCLUDED.fee_cents',
        [u.institute_id, sid, cls, str(f, 'fee') ? cents(str(f, 'fee')) : null]);
      await assignStudentCode(q, u.institute_id, sid, cls);
      if (f.get('send_times') === 'on' && await queueTimetable(q, cls, 'timetable', sid)) return 'Enrolled. The class times will be sent to the parent.';
    }
  }));
}
export async function sendTimetable(f: FormData) {
  const u = await requireUser({ perm: 'classes.edit' }), cls = Number(str(f, 'class_id'));
  await done(`/classes/${cls}`, () => tenant(u.institute_id, async (q) => {
    const [c] = await q('SELECT (SELECT count(*)::int FROM class_session x WHERE x.class_id=c.id) AS n FROM class c WHERE c.id=$1', [cls]);
    if (!c) throw new UserError('Class not found');
    if (!c.n) throw new UserError('Add class times first (Edit class)');
    const n = await queueTimetable(q, cls, 'timetable');
    if (!n) throw new UserError('No parent could be messaged. Check that parents agreed to messages and have a phone number or email.');
    return `Class times will be sent to ${n} parent${n === 1 ? '' : 's'} by WhatsApp, SMS or email`;
  }));
}
export async function saveAttendance(f: FormData) {
  const u = await requireUser({ perm: 'attendance' }), cls = Number(str(f, 'class_id')), day = str(f, 'day');
  await done(`/attendance?class=${cls}&day=${isDate(day) ? day : today()}`, () => tenant(u.institute_id, async (q) => {
    if (!mayClass(u, cls)) throw new UserError('This is not one of your classes');
    if (!isDate(day) || day > today()) throw new UserError('Choose today or an earlier date');
    const roll = await q('SELECT e.student_id, c.name AS cls FROM enrolment e JOIN class c ON c.id=e.class_id JOIN student s ON s.id=e.student_id WHERE e.class_id=$1 AND e.active AND s.active', [cls]);
    const shown = new Set(f.getAll('shown').map(Number)), present = new Set(f.getAll('present').map(Number));
    const time = (await q(`SELECT to_char(starts,'HH24:MI') AS starts, to_char(ends,'HH24:MI') AS ends FROM class_session WHERE class_id=$1 AND weekday=extract(isodow FROM $2::date) ORDER BY starts`, [cls, day])).map(span).join(', ');
    let absent = 0;
    for (const r of roll.filter((r) => shown.has(r.student_id))) {
      const here = present.has(r.student_id), key = `absent:${r.student_id}:${cls}:${day}`;
      await q('INSERT INTO attendance (institute_id,student_id,class_id,day,present) VALUES ($1,$2,$3,$4,$5) ON CONFLICT (student_id,class_id,day) DO UPDATE SET present=EXCLUDED.present', [u.institute_id, r.student_id, cls, day, here]);
      if (here) await q("UPDATE message SET status='cancelled', updated_at=now() WHERE (dedupe_key=$1 OR dedupe_key LIKE $1 || '@%') AND status='queued'", [key]);
      else { absent++; if (day === today()) await queue(q, r.student_id, 'absent', key, { cls: r.cls, date: day, time }); }
    }
    // Taking the roll means the class was held: by this teacher, or the class's only teacher (a substitute can be chosen after).
    const [only] = await q('SELECT CASE WHEN count(*)=1 THEN min(teacher_id) END AS t FROM class_teacher WHERE class_id=$1', [cls]);
    const sched = (await q('SELECT 1 FROM class_session WHERE class_id=$1 AND weekday=extract(isodow FROM $2::date)', [cls, day])).length > 0;
    await q(`INSERT INTO class_held (institute_id, class_id, day, status, teacher_id, extra, recorded_by) VALUES ($1,$2,$3,'held',$4,$5,$6)
      ON CONFLICT (class_id, day) DO UPDATE SET status='held', note=NULL, teacher_id=COALESCE(class_held.teacher_id, EXCLUDED.teacher_id), updated_at=now()`,
      [u.institute_id, cls, day, u.teacherId ?? only?.t ?? null, !sched, u.id]);
    return `Attendance saved, ${absent} absent`;
  }));
}
export async function createInvoices(f: FormData) {
  const u = await requireUser({ perm: 'fees.manage' }), month = str(f, 'month');
  await done(`/fees?month=${month}`, () => tenant(u.institute_id, async (q) => {
    if (!isDate(month + '-01')) throw new UserError('Choose a month');
    const r = await q(
      `INSERT INTO invoice (institute_id,student_id,class_id,period,due_date,amount_cents)
       SELECT e.institute_id,e.student_id,e.class_id,$1::date,$1::date + (i.due_day-1), COALESCE(e.fee_cents,c.fee_cents)
         FROM enrolment e JOIN class c ON c.id=e.class_id AND c.active AND c.course_id IS NULL JOIN student s ON s.id=e.student_id AND s.active JOIN institute i ON i.id=e.institute_id
        WHERE e.active AND COALESCE(e.fee_cents,c.fee_cents) > 0
       ON CONFLICT (student_id,class_id,period,kind) DO NOTHING RETURNING id`, [month + '-01']);
    return `${r.length} fees created`;
  }));
}
export async function pay(f: FormData) {
  const u = await requireUser({ perm: 'fees.collect' }), back = `/fees?month=${str(f, 'month')}${str(f, 'status') ? `&status=${str(f, 'status')}` : ''}`;
  await done(back, () => tenant(u.institute_id, async (q) => {
    const id = Number(str(f, 'invoice_id')), amount = cents(str(f, 'amount'));
    // Row lock: two staff paying the same fee at once cannot overpay it.
    await q('SELECT 1 FROM invoice WHERE id=$1 FOR UPDATE', [id]);
    const [b] = await q('SELECT balance_cents, kind FROM invoice_balance WHERE id=$1', [id]);
    if (!b) throw new UserError('Fee not found');
    if (amount <= 0 || amount > b.balance_cents) throw new UserError('Amount must be more than 0 and not more than the balance');
    // A student who chose full payment for a course pays the whole course fee at once.
    if (b.kind === 'full' && amount !== Number(b.balance_cents)) throw new UserError(`This student chose full payment for the course. Pay the full LKR ${(b.balance_cents / 100).toLocaleString('en-LK', { minimumFractionDigits: 2 })}.`);
    const [{ receipt_seq }] = await q('UPDATE institute SET receipt_seq=receipt_seq+1 WHERE id=$1 RETURNING receipt_seq', [u.institute_id]);
    const method = ['cash', 'bank', 'other'].includes(str(f, 'method')) ? str(f, 'method') : 'cash';
    const [p] = await q('INSERT INTO payment (institute_id,invoice_id,receipt_no,amount_cents,method,paid_on,recorded_by) VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING id', [u.institute_id, id, receipt_seq, amount, method, today(), u.id]);
    if (amount === b.balance_cents) await q("UPDATE message SET status='cancelled', updated_at=now() WHERE invoice_id=$1 AND status='queued'", [id]);
    // Part payment: the rest can be given a new due date.
    const next = str(f, 'next_due');
    if (next && amount < b.balance_cents) {
      if (!isDate(next) || next < today()) throw new UserError('The new due date for the balance cannot be in the past');
      await q('UPDATE invoice SET due_date=$2 WHERE id=$1', [id, next]);
      await q("UPDATE message SET status='cancelled', updated_at=now() WHERE invoice_id=$1 AND status='queued'", [id]);
    }
    const told = await queueReceipt(q, [p.id], await baseUrl());
    return `Payment recorded, receipt ${receipt_seq}${toldText(told)}`;
  }));
}
export async function voidPayment(f: FormData) {
  const id = Number(str(f, 'id')), u = await requireUser({ perm: 'fees.void' });
  await done(`/receipts/${id}`, async () => {
    await tenant(u.institute_id, (q) => q('UPDATE payment SET voided=true WHERE id=$1', [id]));
    return 'Payment voided';
  });
}
export async function runReminders() {
  const u = await requireUser({ perm: 'reminders' });
  await done('/reminders', () => tenant(u.institute_id, async (q) => `${await queueFeeReminders(q, u.institute_id, today())} reminders queued`));
}
export async function retryMessage(f: FormData) {
  const u = await requireUser({ perm: 'reminders' });
  await done('/reminders', async () => {
    await tenant(u.institute_id, async (q) => {
      const id = Number(str(f, 'id')), [m] = await q('SELECT channel, sms_units FROM message WHERE id=$1', [id]);
      if (m?.channel === 'sms') {
        const [i] = await q('SELECT plan FROM institute');
        if ((await smsUsed(q, u.institute_id, id)) + m.sms_units > PLANS[i.plan as keyof typeof PLANS].sms) throw new UserError(`${SMS_OVER} for this month. Choose a bigger plan on the Plan & billing page.`);
      }
      await q("UPDATE message SET status='queued', error=NULL, updated_at=now() WHERE id=$1 AND (status='failed' OR status='sending' AND updated_at < now() - interval '10 minutes')", [id]);
    });
    return 'Queued again';
  });
}
export async function saveSettings(f: FormData) {
  await done('/settings', async () => {
    const u = await owner(), due = Number(str(f, 'due_day')), before = Number(str(f, 'remind_before'));
    if (!Number.isInteger(due) || due < 1 || due > 28 || !Number.isInteger(before) || before < 0 || before > 20) throw new UserError('Due day must be 1 to 28 and reminder days 0 to 20');
    const tagline = str(f, 'tagline').slice(0, 120) || null, address = str(f, 'address').slice(0, 250) || null;
    const file = f.get('logo'), logo = file instanceof File && file.size ? await readLogo(file) : null;
    await tenant(u.institute_id, async (q) => {
      if (str(f, 'code') && !cleanCode(str(f, 'code'))) throw new UserError('Student ID letters must be exactly 2 letters (A–Z)');
      await q('UPDATE institute SET name=$2,phone=$3,due_day=$4,remind_before=$5,tagline=$6,address=$7,code=$8 WHERE id=$1', [u.institute_id, need(f, 'name', 'Name'), str(f, 'phone') || null, due, before, tagline, address, cleanCode(str(f, 'code'))]);
      if (f.has('receipt_ch_shown')) {
        const ch = ['email', 'whatsapp', 'sms'].filter((c) => f.getAll('receipt_ch').includes(c));
        await q('UPDATE institute SET receipt_channels=$2, email_receipts=$3 WHERE id=$1', [u.institute_id, ch, ch.includes('email')]);
      }
      if (f.has('lms_shown')) {
        const lock = str(f, 'lms_lock'), n = Number(lock);
        if (lock !== 'never' && !(Number.isInteger(n) && n >= 0 && n <= 90)) throw new UserError('Choose when lessons lock');
        await q('UPDATE institute SET lms_lock_days=$2 WHERE id=$1', [u.institute_id, lock === 'never' ? null : n]);
      }
      if (logo) await q('UPDATE institute SET logo=$2,logo_type=$3 WHERE id=$1', [u.institute_id, logo.data, logo.type]);
      else if (f.get('remove_logo') === 'on') await q('UPDATE institute SET logo=NULL,logo_type=NULL WHERE id=$1', [u.institute_id]);
    });
  });
}
/** Staff accounts and roles (Team page). The owner, or staff whose role has "Manage staff and roles". Only the owner may grant
 *  that permission or give a role that has it, and nobody can change their own role or switch themselves off. */
async function teamUser() { return requireUser({ perm: 'team' }); }
async function roleFor(q: Q, u: { role: string }, roleId: number) {
  const [r] = await q('SELECT id, permissions FROM staff_role WHERE id=$1', [roleId]);
  if (!r) throw new UserError('Choose a role');
  if (u.role !== 'owner' && (r.permissions as string[]).includes('team')) throw new UserError('Only the owner can give a role that manages staff');
  return r.id as number;
}
export async function addStaff(f: FormData) {
  await done('/team', async () => {
    const u = await teamUser();
    const v = [u.institute_id, need(f, 'name', 'Name'), email(str(f, 'email')), hashPassword(password(String(f.get('password') ?? '')))];
    await tenant(u.institute_id, async (q) => {
      await assertStaffRoom(q, u.institute_id);
      const roleId = await roleFor(q, u, Number(str(f, 'role_id')));
      await q("INSERT INTO app_user (institute_id,name,email,password_hash,role,role_id) VALUES ($1,$2,$3,$4,'staff',$5)", [...v, roleId]);
    });
    return 'Staff added';
  });
}
export async function toggleStaff(f: FormData) {
  await done('/team', async () => {
    const u = await teamUser(), id = Number(str(f, 'id'));
    if (id === u.id) throw new UserError('You cannot switch off your own account');
    await tenant(u.institute_id, async (q) => {
      const [s] = await q("SELECT active FROM app_user WHERE id=$1 AND role='staff'", [id]);
      if (s && !s.active) await assertStaffRoom(q, u.institute_id);
      await q("UPDATE app_user SET active=NOT active, session_version=session_version+1 WHERE id=$1 AND role='staff'", [id]);
    });
  });
}
export async function assignRole(f: FormData) {
  await done('/team', async () => {
    const u = await teamUser(), id = Number(str(f, 'id'));
    if (id === u.id) throw new UserError('You cannot change your own role');
    await tenant(u.institute_id, async (q) => {
      const [s] = await q("SELECT s.id, r.permissions FROM app_user s LEFT JOIN staff_role r ON r.id=s.role_id WHERE s.id=$1 AND s.role='staff'", [id]);
      if (!s) throw new UserError('Staff member not found');
      if (u.role !== 'owner' && (s.permissions ?? []).includes('team')) throw new UserError('Only the owner can change the role of someone who manages staff');
      await q('UPDATE app_user SET role_id=$2 WHERE id=$1', [id, await roleFor(q, u, Number(str(f, 'role_id')))]);
    });
    return 'Role changed';
  });
}
export async function saveRole(f: FormData) {
  const id = Number(str(f, 'id'));
  await done(id ? `/team?role=${id}` : '/team?role=new', async () => {
    const u = await teamUser();
    const name = need(f, 'name', 'Role name').replace(/\s+/g, ' ').slice(0, 40);
    const perms = normalize(f.getAll('perms').map(String));
    if (!perms.length) throw new UserError('Tick at least one thing this role can do');
    if (u.role !== 'owner' && perms.includes('team')) throw new UserError('Only the owner can give "Manage staff and roles"');
    await tenant(u.institute_id, async (q) => {
      if (id) {
        const [r] = await q('SELECT permissions FROM staff_role WHERE id=$1', [id]);
        if (!r) throw new UserError('Role not found');
        if (u.role !== 'owner' && (r.permissions as string[]).includes('team')) throw new UserError('Only the owner can change a role that manages staff');
        const [mine] = await q('SELECT 1 FROM app_user WHERE id=$1 AND role_id=$2', [u.id, id]);
        if (mine) throw new UserError('You cannot change the role you have yourself');
        await q('UPDATE staff_role SET name=$2, permissions=$3 WHERE id=$1', [id, name, perms]);
      } else await q('INSERT INTO staff_role (institute_id, name, permissions) VALUES ($1,$2,$3)', [u.institute_id, name, perms]);
    }).catch((e) => { throw e?.code === '23505' ? new UserError('There is already a role with that name') : e; });
    return { to: '/team', msg: id ? 'Role saved. Staff with this role see the change straight away.' : 'Role added' };
  });
}
export async function deleteRole(f: FormData) {
  await done('/team', async () => {
    const u = await teamUser(), id = Number(str(f, 'id'));
    await tenant(u.institute_id, async (q) => {
      const [r] = await q('SELECT permissions, (SELECT count(*)::int FROM app_user a WHERE a.role_id=r.id) AS n FROM staff_role r WHERE id=$1', [id]);
      if (!r) throw new UserError('Role not found');
      if (r.n) throw new UserError(`This role is given to ${r.n} staff member${r.n === 1 ? '' : 's'}. Give them another role first.`);
      if (u.role !== 'owner' && (r.permissions as string[]).includes('team')) throw new UserError('Only the owner can delete a role that manages staff');
      await q('DELETE FROM staff_role WHERE id=$1', [id]);
    });
    return 'Role deleted';
  });
}
/** Change the amount or due date of a fee nothing has been paid towards yet. */
export async function editInvoice(f: FormData) {
  const u = await requireUser({ perm: 'fees.manage' }), back = `/fees?month=${str(f, 'month')}${str(f, 'status') ? `&status=${str(f, 'status')}` : ''}`;
  await done(back, () => tenant(u.institute_id, async (q) => {
    const id = Number(str(f, 'invoice_id')), amount = cents(str(f, 'fee')), due = str(f, 'due_date');
    if (amount <= 0) throw new UserError('The fee must be more than 0');
    if (!isDate(due)) throw new UserError('Choose the due date');
    await q('SELECT 1 FROM invoice WHERE id=$1 FOR UPDATE', [id]);
    const [b] = await q('SELECT paid_cents FROM invoice_balance WHERE id=$1', [id]);
    if (!b) throw new UserError('Fee not found');
    if (b.paid_cents > 0) throw new UserError('Part of this fee is already paid, so it cannot be changed. Void the payment first.');
    await q('UPDATE invoice SET amount_cents=$2, due_date=$3 WHERE id=$1', [id, amount, due]);
    // Reminders already waiting were written with the old amount or date; they are made again when due.
    await q("UPDATE message SET status='cancelled', updated_at=now() WHERE invoice_id=$1 AND status='queued'", [id]);
    return 'Fee updated';
  }));
}
/** Remove a fee nothing has been paid towards (for example billed by mistake). */
export async function deleteInvoice(f: FormData) {
  const u = await requireUser({ perm: 'fees.manage' }), back = `/fees?month=${str(f, 'month')}${str(f, 'status') ? `&status=${str(f, 'status')}` : ''}`;
  await done(back, () => tenant(u.institute_id, async (q) => {
    const id = Number(str(f, 'invoice_id'));
    await q('SELECT 1 FROM invoice WHERE id=$1 FOR UPDATE', [id]);
    const [p] = await q('SELECT count(*)::int AS n, count(*) FILTER (WHERE NOT voided)::int AS live FROM payment WHERE invoice_id=$1', [id]);
    if (p.live) throw new UserError('Part of this fee is already paid, so it cannot be deleted. Void the payment first.');
    if (p.n) throw new UserError('This fee has a voided payment, so it is kept for the records. You can change its amount instead.');
    await q(`UPDATE message SET invoice_id=NULL, status=CASE WHEN status='queued' THEN 'cancelled' ELSE status END, updated_at=now() WHERE invoice_id=$1`, [id]);
    const r = await q('DELETE FROM invoice WHERE id=$1 RETURNING id', [id]);
    if (!r.length) throw new UserError('Fee not found');
    return 'Fee deleted';
  }));
}

const toldText = (w: ReceiptChannel[]) => w.length ? `. The receipt will be sent to the parent by ${w.map((x) => (x === 'sms' ? 'SMS' : x === 'whatsapp' ? 'WhatsApp' : 'email')).join(' and ')}.` : '';

const resets = new Map<string, number[]>();
/** Forgot password, step 1: send a 6-digit code. The reply is the same whether or not the email has an account. */
export async function requestReset(f: FormData) {
  const mail = str(f, 'email').toLowerCase().slice(0, 200), ip = await clientIp();
  const page = str(f, 'from') === 'reset' ? '/forgot/reset' : '/forgot';   // "Send a new code" stays on the code page
  const back = (k: string, m: string) => redirect(`${page}?email=${encodeURIComponent(mail)}&${k}=${encodeURIComponent(m)}`);
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(mail)) back('err', 'Enter the email you sign in with');
  const recent = (resets.get(ip) ?? []).filter((t) => t > Date.now() - 3600e3);
  if (recent.length >= 10) back('err', 'Too many requests from this network. Please try again in an hour.');
  resets.set(ip, [...recent, Date.now()]);
  try { await system((q) => sendResetCode(q, mail)); }
  catch (e) { unstable_rethrow(e); back('err', errorText(e)); }
  redirect(`/forgot/reset?email=${encodeURIComponent(mail)}&ok=${encodeURIComponent('If an account uses this email, we sent it a 6-digit code. It works for 15 minutes.')}`);
}
/** Forgot password, step 2: the code and a new password. Signs out every device; then the user signs in again. */
export async function resetPassword(f: FormData) {
  const mail = str(f, 'email').toLowerCase().slice(0, 200), pw = String(f.get('password') ?? '');
  const back = (m: string) => redirect(`/forgot/reset?email=${encodeURIComponent(mail)}&err=${encodeURIComponent(m)}`);
  if (pw.length < 8) back('The password needs at least 8 characters');
  if (pw !== String(f.get('password2') ?? '')) back('The two passwords do not match');
  let msg: string | null = null;
  try { msg = await system((q) => finishReset(q, mail, str(f, 'code'), pw)); }
  catch (e) { unstable_rethrow(e); back(errorText(e)); }
  if (msg) back(msg);
  redirect('/login?ok=' + encodeURIComponent('Password changed. Sign in with your new password.'));
}

/** Unlock link from the lock email: set a new password, clear the lock, sign out other devices, sign in. */
export async function unlockAccount(f: FormData) {
  const token = str(f, 'token'), pw = String(f.get('password') ?? '');
  const back = `/unlock/${encodeURIComponent(token)}`;
  const u = await system((q) => unlockUserFor(q, token));
  if (!u) redirect('/login?err=' + encodeURIComponent('This unlock link has expired or was already used. Wait for the lock to end, or ask the owner.'));
  if (pw.length < 8) redirect(back + '?err=' + encodeURIComponent('The password needs at least 8 characters'));
  if (pw !== String(f.get('password2') ?? '')) redirect(back + '?err=' + encodeURIComponent('The two passwords do not match'));
  await system(async (q) => {
    await q('UPDATE app_user SET password_hash=$2, session_version=session_version+1 WHERE id=$1', [u.id, hashPassword(pw.slice(0, 200))]);
    await unlockUser(q, u.id);
  });
  redirect('/login?ok=' + encodeURIComponent('Account unlocked and password changed. Sign in with the new password.'));
}

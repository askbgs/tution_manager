import crypto from 'node:crypto';
import { cookies } from 'next/headers';
import { system, type Q } from './db';
import { postCode } from './activation';
import { activeSql, PLANS, type PlanKey } from './plans';
import { getSettings } from './settings';
import { phone, today, UserError } from './util';

/**
 * Student and parent portal sign-in. No passwords: a 6-digit code goes to a phone number (SMS) or email that an institute
 * saved for a student (parent phone, student WhatsApp, parent email, student email). One sign-in shows every child that
 * uses that number or email, in every institute whose plan includes lessons. The answer is the same whether or not the
 * number is known, so the page can't be used to find out who studies where.
 */
export const PORTAL_MINUTES = 15, PORTAL_TRIES = 5, PORTAL_WAIT = 60, PORTAL_PER_HOUR = 5, PORTAL_DAYS = 30;
const secret = () => process.env.SESSION_SECRET ?? '';
const hash = (contact: string, code: string) => crypto.createHmac('sha256', secret()).update(`portal:${contact}:${code}`).digest('hex');
const sign = (v: string) => crypto.createHmac('sha256', secret()).update(`portal-session:${v}`).digest('base64url');

/** "077 123 4567" -> "+94771234567"; emails are lower-cased. */
export function contactOf(input: string): string {
  const v = input.trim().toLowerCase().slice(0, 200);
  if (v.includes('@')) {
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v)) throw new UserError('Enter a valid email address');
    return v;
  }
  if (!v) throw new UserError('Enter the mobile number or email the institute has for you');
  try { return phone(v)!; } catch { throw new UserError('Enter a Sri Lankan mobile number, e.g. 077 123 4567, or an email'); }
}
export const isEmail = (c: string) => c.includes('@');

export type PortalStudent = { id: number; name: string; code: string | null; institute_id: number; institute: string };
/** Active students saved with this number or email, in institutes with a running plan that includes lessons. */
export async function portalStudents(q: Q, contact: string): Promise<PortalStudent[]> {
  const rows = await q(`SELECT s.id, s.name, s.code, s.institute_id, i.name AS institute, i.plan FROM student s JOIN institute i ON i.id=s.institute_id
    WHERE s.active AND i.activated_at IS NOT NULL AND ${activeSql(3)} AND (CASE WHEN $2 THEN lower(s.parent_email)=$1 OR lower(s.student_email)=$1
      ELSE s.parent_phone=$1 OR regexp_replace(COALESCE(s.whatsapp,''), '[^0-9+]', '', 'g')=$1 END)
    ORDER BY i.name, s.name`, [contact, isEmail(contact), today()]);
  return rows.filter((r) => PLANS[r.plan as PlanKey]?.lms).map(({ plan, ...r }) => r as PortalStudent);
}

export async function sendPortalCode(q: Q, contact: string) {
  const kids = await portalStudents(q, contact);
  if (!kids.length) return;   // unknown: say nothing different
  const [r] = await q('SELECT last_sent_at, window_start, sends_in_window FROM portal_code WHERE contact=$1', [contact]);
  let sends = 1, windowStart = new Date();
  if (r) {
    const wait = PORTAL_WAIT - Math.floor((Date.now() - +new Date(r.last_sent_at)) / 1000);
    if (wait > 0) throw new UserError(`Please wait ${wait} seconds before asking for another code.`);
    if (Date.now() - +new Date(r.window_start) < 3600e3) {
      if (r.sends_in_window >= PORTAL_PER_HOUR) throw new UserError('Too many codes sent. Please try again in an hour.');
      sends = r.sends_in_window + 1; windowStart = new Date(r.window_start);
    }
  }
  const code = String(crypto.randomInt(0, 1_000_000)).padStart(6, '0');
  await q(`INSERT INTO portal_code (contact, code_hash, expires_at, attempts, last_sent_at, window_start, sends_in_window)
    VALUES ($1,$2, now() + make_interval(mins => $3), 0, now(), $4, $5)
    ON CONFLICT (contact) DO UPDATE SET code_hash=EXCLUDED.code_hash, expires_at=EXCLUDED.expires_at, attempts=0, last_sent_at=now(), window_start=EXCLUDED.window_start, sends_in_window=EXCLUDED.sends_in_window`,
    [contact, hash(contact, code), PORTAL_MINUTES, windowStart, sends]);
  const inst = [...new Set(kids.map((k) => k.institute))].join(', ');
  const text = `${code} is your ${inst} student portal code. It works for ${PORTAL_MINUTES} minutes. Do not share it.`;
  const cfg = await getSettings();
  try {
    await postCode(cfg.n8n_activation_url || cfg.n8n_notify_url, {
      kind: 'portal_login', code, institute: inst, owner: kids[0].name, minutes: PORTAL_MINUTES,
      channels: [isEmail(contact) ? 'email' : 'sms'], email: isEmail(contact) ? contact : null, phone: isEmail(contact) ? null : contact.replace(/^\+/, ''),
      subject: `${code} is your ${inst} student portal code`, text,
      intro: `Use this code to open the student portal of <b>${inst}</b>:`,
      note: 'If you did not ask for this code, ignore this email.',
      note_ta: 'மாணவர் தளத்தில் உள்நுழைய மேலே உள்ள குறியீட்டை உள்ளிடவும்.' });
  } catch (e) {
    console.error('portal code not sent', e);
    throw new UserError('We could not send the code right now. Please try again in a few minutes.');
  }
}

/** Wrong codes RETURN a message so the try count is saved (a throw would roll it back). */
export async function checkPortalCode(q: Q, contact: string, input: string): Promise<string | null> {
  const code = input.replace(/\D/g, '');
  if (code.length !== 6) throw new UserError('Enter the 6-digit code');
  const [r] = await q('SELECT code_hash, expires_at, attempts FROM portal_code WHERE contact=$1 FOR UPDATE', [contact]);
  if (!r) throw new UserError('That code is not right. Ask for a new code.');
  if (+new Date(r.expires_at) < Date.now()) throw new UserError('This code has expired. Ask for a new code.');
  if (r.attempts >= PORTAL_TRIES) throw new UserError('Too many wrong codes. Ask for a new code.');
  if (!crypto.timingSafeEqual(Buffer.from(r.code_hash), Buffer.from(hash(contact, code)))) {
    await q('UPDATE portal_code SET attempts=attempts+1 WHERE contact=$1', [contact]);
    const left = PORTAL_TRIES - r.attempts - 1;
    return left > 0 ? `That code is not right. ${left} ${left === 1 ? 'try' : 'tries'} left.` : 'Too many wrong codes. Ask for a new code.';
  }
  await q('DELETE FROM portal_code WHERE contact=$1', [contact]);
  return null;
}

const COOKIE = 'portal';
export async function startPortal(contact: string) {
  const body = `${Buffer.from(contact).toString('base64url')}.${Date.now() + PORTAL_DAYS * 864e5}`;
  (await cookies()).set(COOKIE, `${body}.${sign(body)}`, { httpOnly: true, sameSite: 'lax', path: '/', maxAge: PORTAL_DAYS * 86400,
    secure: process.env.COOKIE_SECURE !== 'false' && process.env.NODE_ENV === 'production' });
}
export async function endPortal() { (await cookies()).delete(COOKIE); }
/** The signed-in number or email and the students it may see (looked up again on every request, so a removed number loses access). */
export async function currentPortal(): Promise<{ contact: string; students: PortalStudent[] } | null> {
  const [c, exp, mac] = ((await cookies()).get(COOKIE)?.value ?? '').split('.');
  if (!mac || Number(exp) < Date.now()) return null;
  const want = sign(`${c}.${exp}`);
  if (mac.length !== want.length || !crypto.timingSafeEqual(Buffer.from(mac), Buffer.from(want))) return null;
  const contact = Buffer.from(c, 'base64url').toString();
  return { contact, students: await system((q) => portalStudents(q, contact)) };
}

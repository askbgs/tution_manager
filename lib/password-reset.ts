import crypto from 'node:crypto';
import type { Q } from './db';
import { postCode } from './activation';
import { getSettings } from './settings';
import { unlockUser } from './login-guard';
import { hashPassword } from './auth';
import { UserError } from './util';

/**
 * Forgot password: a 6-digit code goes to the user's email (and, for an owner, the institute mobile by SMS).
 * The code works for 15 minutes and 5 tries. A new code can be sent after 60 seconds, at most 5 an hour.
 * The answer is the same whether or not the email has an account, so the page can't be used to find out who has one.
 */
export const RESET_MINUTES = 15, RESET_TRIES = 5, RESET_WAIT = 60, RESET_PER_HOUR = 5;
const hash = (userId: number, code: string) => crypto.createHmac('sha256', process.env.SESSION_SECRET ?? '').update(`reset:${userId}:${code}`).digest('hex');

export async function sendResetCode(q: Q, email: string) {
  const [u] = await q(`SELECT u.id, u.name, u.email, u.role, i.name AS inst, i.mobile, r.last_sent_at, r.window_start, r.sends_in_window
    FROM app_user u JOIN institute i ON i.id=u.institute_id LEFT JOIN password_reset r ON r.user_id=u.id WHERE u.email=$1 AND u.active`, [email]);
  if (!u) return;   // no account: say nothing different
  let sends = 1, windowStart = new Date();
  if (u.last_sent_at) {
    const wait = RESET_WAIT - Math.floor((Date.now() - +new Date(u.last_sent_at)) / 1000);
    if (wait > 0) throw new UserError(`Please wait ${wait} seconds before asking for another code.`);
    if (Date.now() - +new Date(u.window_start) < 3600e3) {
      if (u.sends_in_window >= RESET_PER_HOUR) throw new UserError('Too many codes sent. Please try again in an hour.');
      sends = u.sends_in_window + 1; windowStart = new Date(u.window_start);
    }
  }
  const code = String(crypto.randomInt(0, 1_000_000)).padStart(6, '0');
  await q(`INSERT INTO password_reset (user_id, code_hash, expires_at, attempts, last_sent_at, window_start, sends_in_window)
    VALUES ($1,$2, now() + make_interval(mins => $3), 0, now(), $4, $5)
    ON CONFLICT (user_id) DO UPDATE SET code_hash=EXCLUDED.code_hash, expires_at=EXCLUDED.expires_at, attempts=0, last_sent_at=now(), window_start=EXCLUDED.window_start, sends_in_window=EXCLUDED.sends_in_window`,
    [u.id, hash(u.id, code), RESET_MINUTES, windowStart, sends]);
  const cfg = await getSettings();
  const sms = u.role === 'owner' && u.mobile && cfg.activation_channels.split(',').map((c: string) => c.trim()).includes('sms');
  const text = `Your Tuition Class Manager password reset code is ${code}. It expires in ${RESET_MINUTES} minutes. If you did not ask to reset your password, ignore this message.`;
  try {
    await postCode(cfg.n8n_activation_url || cfg.n8n_notify_url, {
      kind: 'password_reset', code, institute: u.inst, owner: u.name, minutes: RESET_MINUTES,
      channels: sms ? ['email', 'sms'] : ['email'], email: u.email, phone: u.mobile?.replace(/^\+/, ''),
      subject: `${code} is your Tuition Class Manager password reset code`, text,
      intro: `Use this code to set a new password for <b>${u.email}</b>:`,
      note: 'If you did not ask to reset your password, ignore this email. Your password stays the same.',
      note_ta: 'புதிய கடவுச்சொல்லை அமைக்க மேலே உள்ள குறியீட்டை உள்ளிடவும்.' });
  } catch (e) {
    console.error('password reset code not sent', e);
    throw new UserError('We could not send the code right now. Please try again in a few minutes, or contact support.');
  }
}

/** Checks the code and sets the new password. Wrong codes RETURN a message so the try count is saved (a throw would roll it back). */
export async function finishReset(q: Q, email: string, input: string, password: string): Promise<string | null> {
  const code = input.replace(/\D/g, '');
  if (code.length !== 6) throw new UserError('Enter the 6-digit code');
  const [r] = await q('SELECT r.user_id, r.code_hash, r.expires_at, r.attempts FROM password_reset r JOIN app_user u ON u.id=r.user_id WHERE u.email=$1 AND u.active FOR UPDATE OF r', [email]);
  if (!r) throw new UserError('That code is not right. Ask for a new code.');
  if (+new Date(r.expires_at) < Date.now()) throw new UserError('This code has expired. Ask for a new code.');
  if (r.attempts >= RESET_TRIES) throw new UserError('Too many wrong codes. Ask for a new code.');
  if (!crypto.timingSafeEqual(Buffer.from(r.code_hash), Buffer.from(hash(r.user_id, code)))) {
    await q('UPDATE password_reset SET attempts=attempts+1 WHERE user_id=$1', [r.user_id]);
    const left = RESET_TRIES - r.attempts - 1;
    return left > 0 ? `That code is not right. ${left} ${left === 1 ? 'try' : 'tries'} left.` : 'Too many wrong codes. Ask for a new code.';
  }
  await q('UPDATE app_user SET password_hash=$2, session_version=session_version+1 WHERE id=$1', [r.user_id, hashPassword(password.slice(0, 200))]);
  await q('DELETE FROM password_reset WHERE user_id=$1', [r.user_id]);
  await unlockUser(q, r.user_id);   // a reset also clears a wrong-password lock
  return null;
}

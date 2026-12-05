'use server';
import crypto from 'node:crypto';
import { cookies } from 'next/headers';
import { redirect, unstable_rethrow } from 'next/navigation';
import { checkPassword, endOtherSessions, requireUser, startSession } from '@/lib/auth';
import { system } from '@/lib/db';
import { str } from '@/lib/action';
import { assertFresh, checkTotp, cleanCode, hmac, issueRecoveryCodes, LOGIN_MINUTES, MAX_SENDS, MAX_TRIES, newTotpSecret, open, RESEND_SECONDS,
  seal, sixDigits, SMS_MINUTES, smsCode, useRecoveryCode } from '@/lib/mfa';
import { mobile } from '@/lib/validate';
import { UserError } from '@/lib/util';

const PENDING = 'mfa_pending';
const msg = (e: unknown, fallback: string) => (e instanceof UserError ? e.message : (console.error(e), fallback));
const go = (path: string, kind: 'ok' | 'err', text: string) => redirect(`${path}${path.includes('?') ? '&' : '?'}${kind}=${encodeURIComponent(text)}`);

// ---------- Signing in: the second step ----------

/** Called by login() after a correct password when the user has two-step sign-in. */
export async function beginChallenge(userId: number, method: 'sms' | 'totp', phone: string | null) {
  const token = crypto.randomBytes(32).toString('base64url');
  let sendError = '';
  await system(async (q) => {
    await q("DELETE FROM login_challenge WHERE user_id=$1 OR expires_at < now() - interval '1 day'", [userId]);
    await q("INSERT INTO login_challenge (token_hash, user_id, method, expires_at) VALUES ($1,$2,$3, now() + make_interval(mins => $4))", [hmac('challenge', token), userId, method, LOGIN_MINUTES]);
  });
  if (method === 'sms' && phone) sendError = await sendLoginSms(hmac('challenge', token), phone).then(() => '', (e) => msg(e, 'Could not send the code'));
  (await cookies()).set(PENDING, token, { httpOnly: true, sameSite: 'lax', path: '/', maxAge: LOGIN_MINUTES * 60, secure: process.env.COOKIE_SECURE !== 'false' && process.env.NODE_ENV === 'production' });
  return sendError;
}
async function sendLoginSms(tokenHash: string, phone: string) {
  const code = sixDigits();
  await system(async (q) => {
    const [c] = await q('SELECT sends, last_sent_at FROM login_challenge WHERE token_hash=$1 FOR UPDATE', [tokenHash]);
    if (!c) throw new UserError('This sign-in has expired. Please sign in again.');
    if (c.sends >= MAX_SENDS) throw new UserError('Too many codes sent. Please sign in again later.');
    assertFresh(c.last_sent_at, RESEND_SECONDS);
    await q('UPDATE login_challenge SET code_hash=$2, sends=sends+1, last_sent_at=now(), attempts=0 WHERE token_hash=$1', [tokenHash, hmac('login-sms', code)]);
    await smsCode(phone, code, 'login');
  });
}
/** The pending sign-in for this browser, or null. */
export async function pendingChallenge() {
  const token = (await cookies()).get(PENDING)?.value;
  if (!token) return null;
  const [c] = await system((q) => q(`SELECT c.token_hash, c.user_id, c.method, c.attempts, extract(epoch FROM now() - c.last_sent_at)::int AS age, m.phone, u.email
    FROM login_challenge c JOIN app_user u ON u.id=c.user_id AND u.active LEFT JOIN user_mfa m ON m.user_id=c.user_id
    WHERE c.token_hash=$1 AND c.expires_at > now()`, [hmac('challenge', token)]));
  return c ?? null;
}
export async function verifyLogin(f: FormData) {
  const c = (await pendingChallenge()) ?? go('/login', 'err', 'Your sign-in expired. Please sign in again.');
  const recovery = str(f, 'recovery'), code = cleanCode(str(f, 'code'));
  let note = '';
  try {
    const result = await system(async (q) => {
      const [row] = await q('SELECT attempts, code_hash, last_sent_at FROM login_challenge WHERE token_hash=$1 FOR UPDATE', [c.token_hash]);
      if (!row) return { done: false, error: 'Your sign-in expired. Please sign in again.', restart: true };
      if (row.attempts >= MAX_TRIES) { await q('DELETE FROM login_challenge WHERE token_hash=$1', [c.token_hash]); return { done: false, error: 'Too many wrong codes. Please sign in again.', restart: true }; }
      let ok = false;
      if (recovery) {
        const left = await useRecoveryCode(q, c.user_id, recovery);
        if (left !== null) { ok = true; note = left ? `You used a recovery code. ${left} left.` : 'You used your last recovery code. Make new ones in My profile.'; }
      } else if (code.length === 6 && c.method === 'totp') {
        const [m] = await q('SELECT totp_secret, totp_last_step FROM user_mfa WHERE user_id=$1 FOR UPDATE', [c.user_id]);
        const step = m?.totp_secret ? checkTotp(open(m.totp_secret), code, Number(m.totp_last_step)) : null;
        if (step !== null) { ok = true; await q('UPDATE user_mfa SET totp_last_step=$2 WHERE user_id=$1', [c.user_id, step]); }
      } else if (code.length === 6 && c.method === 'sms') {
        ok = !!row.code_hash && row.last_sent_at && Date.now() - +new Date(row.last_sent_at) < SMS_MINUTES * 60e3 && row.code_hash === hmac('login-sms', code);
        if (!ok && row.last_sent_at && Date.now() - +new Date(row.last_sent_at) >= SMS_MINUTES * 60e3) { await q('UPDATE login_challenge SET attempts=attempts+1 WHERE token_hash=$1', [c.token_hash]); return { done: false, error: 'That code has expired. Send a new code.' }; }
      }
      if (!ok) {
        await q('UPDATE login_challenge SET attempts=attempts+1 WHERE token_hash=$1', [c.token_hash]);
        const left = MAX_TRIES - row.attempts - 1;
        return { done: false, error: left > 0 ? `That code is not right. ${left} ${left === 1 ? 'try' : 'tries'} left.` : 'Too many wrong codes. Please sign in again.', restart: left <= 0 };
      }
      await q('DELETE FROM login_challenge WHERE token_hash=$1', [c.token_hash]);
      await q('UPDATE app_user SET last_login_at=now() WHERE id=$1', [c.user_id]);
      return { done: true, error: '' };
    });
    if (!result.done) {
      if (result.restart) { (await cookies()).delete(PENDING); go('/login', 'err', result.error); }
      go('/login/verify', 'err', result.error);
    }
  } catch (e) { unstable_rethrow(e); go('/login/verify', 'err', msg(e, 'Could not check the code')); }
  (await cookies()).delete(PENDING);
  await startSession(c.user_id);
  redirect(note ? '/?ok=' + encodeURIComponent(note) : '/');
}
export async function resendLoginCode() {
  const c = (await pendingChallenge()) ?? go('/login', 'err', 'Your sign-in expired. Please sign in again.');
  if (c.method !== 'sms' || !c.phone) go('/login/verify', 'err', 'Codes come from your authenticator app.');
  try { await sendLoginSms(c.token_hash, c.phone); } catch (e) { unstable_rethrow(e); go('/login/verify', 'err', msg(e, 'Could not send the code')); }
  go('/login/verify', 'ok', 'A new code was sent.');
}
export async function cancelLogin() {
  const c = await pendingChallenge();
  if (c) await system((q) => q('DELETE FROM login_challenge WHERE token_hash=$1', [c.token_hash]));
  (await cookies()).delete(PENDING);
  redirect('/login');
}

// ---------- Setting it up (My profile > Two-step sign-in) ----------

const SETUP = '/profile/two-step';
export async function startTotpSetup() {
  const u = await requireUser({ allowEnded: true });
  await system((q) => q(`INSERT INTO user_mfa (user_id, pending_method, pending_secret, pending_expires, pending_attempts) VALUES ($1,'totp',$2, now() + interval '15 minutes', 0)
    ON CONFLICT (user_id) DO UPDATE SET pending_method='totp', pending_secret=EXCLUDED.pending_secret, pending_expires=EXCLUDED.pending_expires, pending_attempts=0, pending_code_hash=NULL`,
    [u.id, seal(newTotpSecret())]));
  redirect(SETUP + '?method=totp');
}
export async function sendSmsSetupCode(f: FormData) {
  const u = await requireUser({ allowEnded: true });
  try {
    const phone = mobile(str(f, 'phone')), code = sixDigits();
    await system(async (q) => {
      const [m] = await q('SELECT pending_sent_at, pending_method FROM user_mfa WHERE user_id=$1 FOR UPDATE', [u.id]);
      if (m?.pending_method === 'sms') assertFresh(m.pending_sent_at, RESEND_SECONDS);
      await q(`INSERT INTO user_mfa (user_id, pending_method, pending_phone, pending_code_hash, pending_expires, pending_attempts, pending_sent_at)
        VALUES ($1,'sms',$2,$3, now() + make_interval(mins => $4), 0, now())
        ON CONFLICT (user_id) DO UPDATE SET pending_method='sms', pending_phone=$2, pending_code_hash=$3, pending_expires=now() + make_interval(mins => $4), pending_attempts=0, pending_sent_at=now(), pending_secret=NULL`,
        [u.id, phone, hmac(`setup-sms:${u.id}`, code), SMS_MINUTES]);
      await smsCode(phone, code, 'setup');
    });
  } catch (e) { unstable_rethrow(e); go(SETUP + '?method=sms', 'err', msg(e, 'Could not send the code')); }
  go(SETUP + '?method=sms&sent=1', 'ok', 'We sent a 6-digit code by SMS.');
}
/** Confirms the first code (from the app or the SMS) and turns two-step sign-in on. */
export async function confirmSetup(f: FormData) {
  const u = await requireUser({ allowEnded: true });
  const code = cleanCode(str(f, 'code'));
  let back = SETUP;
  try {
    const wrong = await system(async (q) => {
      const [m] = await q('SELECT * FROM user_mfa WHERE user_id=$1 FOR UPDATE', [u.id]);
      if (!m?.pending_method || +new Date(m.pending_expires) < Date.now()) return 'This set-up has expired. Please start again.';
      back = `${SETUP}?method=${m.pending_method}${m.pending_method === 'sms' ? '&sent=1' : ''}`;
      if (m.pending_attempts >= MAX_TRIES) return 'Too many wrong codes. Please start again.';
      if (code.length !== 6) return 'Enter the 6-digit code';
      const step = m.pending_method === 'totp' ? checkTotp(open(m.pending_secret), code, 0) : null;
      const ok = m.pending_method === 'totp' ? step !== null : m.pending_code_hash === hmac(`setup-sms:${u.id}`, code);
      if (!ok) { await q('UPDATE user_mfa SET pending_attempts=pending_attempts+1 WHERE user_id=$1', [u.id]); return `That code is not right. ${Math.max(0, MAX_TRIES - m.pending_attempts - 1)} tries left.`; }
      await q(`UPDATE user_mfa SET method=pending_method, totp_secret=CASE WHEN pending_method='totp' THEN pending_secret END, totp_last_step=$2,
        phone=CASE WHEN pending_method='sms' THEN pending_phone END, enabled_at=now(),
        pending_method=NULL, pending_secret=NULL, pending_phone=NULL, pending_code_hash=NULL, pending_expires=NULL, pending_attempts=0 WHERE user_id=$1`, [u.id, step ?? 0]);
      await issueRecoveryCodes(q, u.id);
      return null;
    });
    if (wrong) go(back, 'err', wrong);
  } catch (e) { unstable_rethrow(e); go(back, 'err', msg(e, 'Could not turn on two-step sign-in')); }
  await endOtherSessions(u.id);
  go(SETUP + '?done=1', 'ok', 'Two-step sign-in is on. Save your recovery codes now.');
}
async function needPassword(userId: number, pw: string) {
  const [r] = await system((q) => q('SELECT password_hash FROM app_user WHERE id=$1', [userId]));
  if (!r || !checkPassword(pw.slice(0, 200), r.password_hash)) throw new UserError('Your password is not right');
}
export async function disableMfa(f: FormData) {
  const u = await requireUser({ allowEnded: true });
  try { await needPassword(u.id, String(f.get('password') ?? '')); } catch (e) { go('/profile', 'err', msg(e, 'Could not check the password')); }
  await system(async (q) => { await q('DELETE FROM mfa_recovery WHERE user_id=$1', [u.id]); await q('DELETE FROM user_mfa WHERE user_id=$1', [u.id]); await q('DELETE FROM login_challenge WHERE user_id=$1', [u.id]); });
  await endOtherSessions(u.id);
  go('/profile', 'ok', 'Two-step sign-in is off.');
}
export async function regenerateRecoveryCodes(f: FormData) {
  const u = await requireUser({ allowEnded: true });
  try { await needPassword(u.id, String(f.get('password') ?? '')); } catch (e) { go('/profile', 'err', msg(e, 'Could not check the password')); }
  await system((q) => issueRecoveryCodes(q, u.id));
  go(SETUP + '?done=1', 'ok', 'New recovery codes made. The old ones no longer work.');
}
export async function hideRecoveryCodes() {
  const u = await requireUser({ allowEnded: true });
  await system((q) => q('UPDATE user_mfa SET recovery_plain=NULL, recovery_shown_until=NULL WHERE user_id=$1', [u.id]));
  go('/profile', 'ok', 'Two-step sign-in is on.');
}

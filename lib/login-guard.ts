import crypto from 'node:crypto';
import type { Q } from './db';

/**
 * Wrong-password protection, kept in the database so a restart or a second server does not reset it.
 * Counted per account (email), whatever the IP address:
 *   3 wrong tries  -> wait 30 seconds between tries, and the account holder is told (email; WhatsApp for the owner)
 *   5 wrong tries  -> wait 5 minutes between tries
 *   10 wrong tries -> sign-in locked for 1 hour; an unlock link (set a new password) is emailed
 * Plus per IP address: 30 wrong tries in 15 minutes (any emails) -> that address waits 15 minutes.
 * Wrong tries older than 1 hour are forgotten; a successful sign-in clears them.
 */
export const RULES = { alertAt: 3, shortWaitAt: 3, shortWait: 30, longWaitAt: 5, longWait: 300, lockAt: 10, lockMinutes: 60, window: 3600, ipMax: 30, ipWindow: 900 };

const hash = (s: string) => crypto.createHash('sha256').update(s).digest('hex');
const mins = (sec: number) => sec >= 90 ? `${Math.ceil(sec / 60)} minutes` : `${Math.max(1, Math.ceil(sec))} seconds`;

/** Before checking the password: a message if this email or IP address must wait, else null. */
export async function mustWait(q: Q, email: string, ip: string) {
  const [u] = await q('SELECT EXTRACT(EPOCH FROM (locked_until - now()))::int AS left FROM app_user WHERE email=$1 AND locked_until > now()', [email]);
  if (u) return `Too many attempts. This account is locked for ${mins(u.left)} after ${RULES.lockAt} wrong passwords. We emailed a link to unlock it and set a new password.`;
  const [f] = await q(`SELECT count(*)::int AS n, EXTRACT(EPOCH FROM (now() - max(at)))::int AS ago FROM login_failure WHERE email=$1 AND at > now() - make_interval(secs => $2)`, [email, RULES.window]);
  const wait = f.n >= RULES.longWaitAt ? RULES.longWait : f.n >= RULES.shortWaitAt ? RULES.shortWait : 0;
  if (wait && f.ago < wait) return `Too many attempts. Wait ${mins(wait - f.ago)} before trying again.`;
  const [i] = await q(`SELECT count(*)::int AS n FROM login_failure WHERE ip=$1 AND at > now() - make_interval(secs => $2)`, [ip, RULES.ipWindow]);
  if (i.n >= RULES.ipMax) return 'Too many attempts from this network. Wait 15 minutes.';
  return null;
}

/** After a wrong password: records it, alerts the account holder at 3, locks at 10. Returns the message to show. */
export async function recordFailure(q: Q, email: string, ip: string, base: string) {
  await q('INSERT INTO login_failure (email, ip) VALUES ($1,$2)', [email, ip]);
  await q("DELETE FROM login_failure WHERE at < now() - interval '1 day'");
  const [{ n }] = await q(`SELECT count(*)::int AS n FROM login_failure WHERE email=$1 AND at > now() - make_interval(secs => $2)`, [email, RULES.window]);
  const [u] = await q(`SELECT u.id, u.name, u.email, u.role, u.institute_id, i.name AS inst, i.mobile FROM app_user u JOIN institute i ON i.id=u.institute_id WHERE u.email=$1 AND u.active`, [email]);
  if (u && n === RULES.alertAt) await alert(q, u, 'tries', ip, base, null);
  if (u && n >= RULES.lockAt) {
    const token = crypto.randomBytes(24).toString('base64url');
    const [l] = await q(`UPDATE app_user SET locked_until = now() + make_interval(mins => $2), unlock_hash=$3, unlock_expires = now() + interval '24 hours'
      WHERE id=$1 AND (locked_until IS NULL OR locked_until < now()) RETURNING id`, [u.id, RULES.lockMinutes, hash(token)]);
    if (l) await alert(q, u, 'locked', ip, base, token);
    return `Too many attempts. This account is locked for ${RULES.lockMinutes} minutes. We emailed a link to unlock it and set a new password.`;
  }
  const left = RULES.shortWaitAt - n;
  return left > 0 ? `Wrong email or password. ${left} more ${left === 1 ? 'try' : 'tries'} before you have to wait.` : `Wrong email or password. Wait ${mins(n >= RULES.longWaitAt ? RULES.longWait : RULES.shortWait)} before trying again.`;
}

/** A successful sign-in forgets the wrong tries for that email. */
export const clearFailures = (q: Q, email: string) => q('DELETE FROM login_failure WHERE email=$1', [email]);

/** Clears the lock and wrong tries (unlock link, or the platform admin resetting the password). */
export const unlockUser = (q: Q, userId: number) =>
  q(`WITH u AS (UPDATE app_user SET locked_until=NULL, unlock_hash=NULL, unlock_expires=NULL WHERE id=$1 RETURNING email) DELETE FROM login_failure WHERE email IN (SELECT email FROM u)`, [userId]);

/** The user an unlock link belongs to (link valid 24 hours, once). */
export async function unlockUserFor(q: Q, token: string) {
  if (!/^[\w-]{20,64}$/.test(token)) return null;
  const [u] = await q('SELECT id, name, email FROM app_user WHERE unlock_hash=$1 AND unlock_expires > now() AND active', [hash(token)]);
  return u ?? null;
}

async function alert(q: Q, u: any, what: 'tries' | 'locked', ip: string, base: string, token: string | null) {
  const when = new Date().toLocaleString('en-GB', { timeZone: 'Asia/Colombo', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
  const link = token && base ? `${base}/unlock/${token}` : '';
  const head = what === 'tries'
    ? `Security alert - ${u.inst}\nSomeone entered a wrong password ${RULES.alertAt} times for your login ${u.email} (${when}, network ${ip}).`
    : `Security alert - ${u.inst}\nYour login ${u.email} was locked for ${RULES.lockMinutes} minutes after ${RULES.lockAt} wrong passwords (${when}, network ${ip}).`;
  const tail = what === 'tries'
    ? 'If this was you, no action is needed. If not, sign in and change your password in My profile, and turn on two-step sign-in.'
    : 'If this was not you, someone may be trying to guess your password.';
  const subject = what === 'tries' ? `Wrong password tries on your ${u.inst} login` : `Your ${u.inst} login was locked`;
  const key = `security:${what}:${u.id}:${Math.floor(Date.now() / 36e5)}`;
  const add = (channel: string, to: string, body: string) => q(`INSERT INTO message (institute_id, student_id, dedupe_key, kind, channel, recipient, body, language, params, subject)
    VALUES ($1, NULL, $2, 'security', $3, $4, $5, 'en', $6, $7) ON CONFLICT (institute_id, dedupe_key) DO NOTHING`,
    [u.institute_id, `${key}@${channel}`, channel, to, body, JSON.stringify([u.inst, u.email, what]), channel === 'email' ? subject : null]);
  await add('email', u.email, `${head}\n\n${tail}${link ? `\n\nUnlock now and set a new password (link works once, for 24 hours):\n${link}` : ''}`);
  // The owner's phone is the institute mobile; WhatsApp never carries the unlock link.
  if (u.role === 'owner' && u.mobile) await add('whatsapp', u.mobile, `${head}\n${tail}${link ? '\nWe emailed you a link to unlock it.' : ''}`);
}

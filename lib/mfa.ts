import crypto from 'node:crypto';
import QRCode from 'qrcode';
import type { Q } from './db';
import { postCode } from './activation';
import { getSettings } from './settings';
import { UserError } from './util';

export const LOGIN_MINUTES = 10, SMS_MINUTES = 5, MAX_TRIES = 5, RESEND_SECONDS = 30, MAX_SENDS = 5;
const secret = () => process.env.SESSION_SECRET ?? '';
export const hmac = (label: string, v: string) => crypto.createHmac('sha256', secret()).update(`${label}:${v}`).digest('hex');
const same = (a: string, b: string) => a.length === b.length && crypto.timingSafeEqual(Buffer.from(a), Buffer.from(b));

// --- Authenticator-app secrets are encrypted at rest (AES-256-GCM, key from SESSION_SECRET) ---
const key = () => crypto.createHash('sha256').update('mfa-key:' + secret()).digest();
export function seal(plain: string) {
  const iv = crypto.randomBytes(12), c = crypto.createCipheriv('aes-256-gcm', key(), iv);
  const data = Buffer.concat([c.update(plain, 'utf8'), c.final()]);
  return [iv, c.getAuthTag(), data].map((b) => b.toString('base64url')).join('.');
}
export function open(sealed: string) {
  const [iv, tag, data] = sealed.split('.').map((s) => Buffer.from(s, 'base64url'));
  const d = crypto.createDecipheriv('aes-256-gcm', key(), iv); d.setAuthTag(tag);
  return Buffer.concat([d.update(data), d.final()]).toString('utf8');
}

// --- TOTP (RFC 6238: 30-second steps, 6 digits, SHA-1), as used by Google / Microsoft Authenticator ---
const B32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
export function newTotpSecret() {
  const bytes = crypto.randomBytes(20); let bits = '', out = '';
  for (const b of bytes) bits += b.toString(2).padStart(8, '0');
  for (let i = 0; i + 5 <= bits.length; i += 5) out += B32[parseInt(bits.slice(i, i + 5), 2)];
  return out;
}
function b32decode(s: string) {
  let bits = ''; for (const ch of s.replace(/=+$/, '').toUpperCase()) { const v = B32.indexOf(ch); if (v < 0) continue; bits += v.toString(2).padStart(5, '0'); }
  const out = []; for (let i = 0; i + 8 <= bits.length; i += 8) out.push(parseInt(bits.slice(i, i + 8), 2));
  return Buffer.from(out);
}
export function totpAt(base32: string, step: number) {
  const msg = Buffer.alloc(8); msg.writeBigUInt64BE(BigInt(step));
  const h = crypto.createHmac('sha1', b32decode(base32)).update(msg).digest(), o = h[h.length - 1] & 15;
  return String(((h.readUInt32BE(o) & 0x7fffffff) % 1_000_000)).padStart(6, '0');
}
export const stepNow = () => Math.floor(Date.now() / 30000);
/** The matching step (one step of clock drift either way) that is newer than lastStep, else null. Each code works once. */
export function checkTotp(base32: string, code: string, lastStep: number) {
  const now = stepNow();
  for (const s of [now - 1, now, now + 1]) if (s > lastStep && same(totpAt(base32, s), code)) return s;
  return null;
}
export const otpauthUri = (base32: string, email: string) =>
  `otpauth://totp/${encodeURIComponent('Tuition Class Manager:' + email)}?secret=${base32}&issuer=${encodeURIComponent('Tuition Class Manager')}&digits=6&period=30`;
export const qrDataUrl = (uri: string) => QRCode.toDataURL(uri, { margin: 1, width: 220, errorCorrectionLevel: 'M' });

// --- Codes ---
export const sixDigits = () => String(crypto.randomInt(0, 1_000_000)).padStart(6, '0');
export const cleanCode = (s: string) => s.replace(/\D/g, '');
export function newRecoveryCodes() {
  const abc = 'abcdefghjkmnpqrstuvwxyz23456789';
  return Array.from({ length: 8 }, () => Array.from({ length: 8 }, () => abc[crypto.randomInt(0, abc.length)]).join('').replace(/^(.{4})/, '$1-'));
}
export const recoveryHash = (userId: number, code: string) => hmac(`recovery:${userId}`, code.toLowerCase().replace(/[^a-z0-9]/g, ''));

/** Saves 8 new recovery codes (only their hashes) and keeps an encrypted copy for 30 minutes so the profile page can show them once. */
export async function issueRecoveryCodes(q: Q, userId: number) {
  const codes = newRecoveryCodes();
  await q('DELETE FROM mfa_recovery WHERE user_id=$1', [userId]);
  for (const c of codes) await q('INSERT INTO mfa_recovery (user_id, code_hash) VALUES ($1,$2)', [userId, recoveryHash(userId, c)]);
  await q("UPDATE user_mfa SET recovery_plain=$2, recovery_shown_until=now() + interval '30 minutes' WHERE user_id=$1", [userId, seal(codes.join(' '))]);
  return codes;
}
/** Uses a recovery code if it matches an unused one. Returns how many are left, or null. */
export async function useRecoveryCode(q: Q, userId: number, input: string) {
  const r = await q('UPDATE mfa_recovery SET used_at=now() WHERE user_id=$1 AND used_at IS NULL AND code_hash=$2 RETURNING id', [userId, recoveryHash(userId, input)]);
  if (!r.length) return null;
  return (await q('SELECT count(*)::int AS n FROM mfa_recovery WHERE user_id=$1 AND used_at IS NULL', [userId]))[0].n as number;
}

/** Sends a sign-in or set-up code by SMS through the n8n code workflow. */
export async function smsCode(phone: string, code: string, purpose: 'login' | 'setup') {
  const cfg = await getSettings();
  const text = purpose === 'login'
    ? `${code} is your Tuition Class Manager sign-in code. It expires in ${SMS_MINUTES} minutes. Never share it with anyone.`
    : `${code} is your code to turn on two-step sign-in for Tuition Class Manager. It expires in ${SMS_MINUTES} minutes.`;
  await postCode(cfg.n8n_activation_url || cfg.n8n_notify_url, { kind: purpose === 'login' ? 'mfa_login' : 'mfa_setup', code, minutes: SMS_MINUTES,
    channels: ['sms'], phone: phone.replace(/^\+/, ''), subject: 'Tuition Class Manager sign-in code', text });
}
export function assertFresh(sentAt: Date | null, seconds: number) {
  if (!sentAt) return;
  const wait = seconds - Math.floor((Date.now() - +new Date(sentAt)) / 1000);
  if (wait > 0) throw new UserError(`Please wait ${wait} seconds before asking for another code.`);
}

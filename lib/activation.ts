import crypto from 'node:crypto';
import type { Q } from './db';
import { getSettings } from './settings';
import { UserError } from './util';

export const CODE_MINUTES = 15, MAX_TRIES = 5, RESEND_SECONDS = 60, MAX_SENDS_PER_HOUR = 5;
const hash = (instituteId: number, code: string) =>
  crypto.createHmac('sha256', process.env.SESSION_SECRET ?? '').update(`activation:${instituteId}:${code}`).digest('hex');

/** "kumaran@gmail.com" -> "ku•••••@gmail.com", "+94771234567" -> "+94 77 ••• 4567" */
export const maskEmail = (e: string) => e.replace(/^(.{1,2})[^@]*(@.*)$/, (_, a, b) => `${a}•••••${b}`);
export const maskPhone = (p: string) => p.replace(/^\+94(\d{2})\d{3}(\d{4})$/, '+94 $1 ••• $2');

/** Makes a new 6-digit code for the institute, saves only its hash, and sends it through the n8n notifier. Returns how it went out. */
export async function sendActivationCode(q: Q, instituteId: number, opts: { resend?: boolean; newContact?: boolean } = {}) {
  const [i] = await q(`SELECT i.name, i.mobile, u.email, u.name AS owner, a.last_sent_at, a.window_start, a.sends_in_window
    FROM institute i JOIN app_user u ON u.institute_id=i.id AND u.role='owner' LEFT JOIN activation_code a ON a.institute_id=i.id WHERE i.id=$1 ORDER BY u.id LIMIT 1`, [instituteId]);
  if (!i) throw new UserError('Account not found');
  let sends = 1, windowStart = new Date();
  if (opts.resend && i.last_sent_at) {
    const wait = RESEND_SECONDS - Math.floor((Date.now() - +new Date(i.last_sent_at)) / 1000);
    if (wait > 0 && !opts.newContact) throw new UserError(`Please wait ${wait} seconds before asking for another code.`);
    const inWindow = Date.now() - +new Date(i.window_start) < 3600e3;
    if (inWindow && i.sends_in_window >= MAX_SENDS_PER_HOUR) throw new UserError('Too many codes sent. Please try again in an hour, or contact support.');
    if (inWindow) { sends = i.sends_in_window + 1; windowStart = new Date(i.window_start); }
  }
  const code = String(crypto.randomInt(0, 1_000_000)).padStart(6, '0');
  const cfg = await getSettings();
  const wanted = cfg.activation_channels.split(',').map((c) => c.trim()).filter(Boolean);
  await q(`INSERT INTO activation_code (institute_id, code_hash, expires_at, attempts, last_sent_at, window_start, sends_in_window)
    VALUES ($1,$2, now() + make_interval(mins => $3), 0, now(), $4, $5)
    ON CONFLICT (institute_id) DO UPDATE SET code_hash=EXCLUDED.code_hash, expires_at=EXCLUDED.expires_at, attempts=0, last_sent_at=now(), window_start=EXCLUDED.window_start, sends_in_window=EXCLUDED.sends_in_window`,
    [instituteId, hash(instituteId, code), CODE_MINUTES, windowStart, sends]);
  const text = `Your Tuition Class Manager activation code is ${code}. It expires in ${CODE_MINUTES} minutes. If you did not sign up for ${i.name}, ignore this message.`;
  const via = await postActivation(cfg.n8n_activation_url || cfg.n8n_notify_url, {
    kind: 'activation', code, institute: i.name, owner: i.owner, minutes: CODE_MINUTES,
    channels: wanted.filter((c) => (c === 'email' && i.email) || ((c === 'sms' || c === 'whatsapp') && i.mobile)),
    email: i.email, phone: i.mobile?.replace(/^\+/, ''), subject: `${code} is your Tuition Class Manager activation code`, text });
  await q('UPDATE activation_code SET sent_via=$2 WHERE institute_id=$1', [instituteId, via.join(',')]);
  return { via, email: i.email as string, mobile: i.mobile as string | null };
}

/** Sends the code to the n8n "activation codes" workflow (webhook tcm-activation), authorised with AUTOMATION_KEY. */
async function postActivation(url: string, body: { channels: string[] } & Record<string, unknown>) {
  if (!url) throw new UserError('Activation codes are not set up yet (no n8n activation webhook in the admin Settings). Please contact support.');
  if (!body.channels.length) throw new UserError('There is no email or mobile number to send the code to.');
  let r: Response;
  try {
    r = await fetch(url, { method: 'POST', signal: AbortSignal.timeout(15000),
      headers: { 'content-type': 'application/json', authorization: `Bearer ${process.env.AUTOMATION_KEY ?? ''}` }, body: JSON.stringify(body) });
  } catch { throw new UserError('Could not reach the code service right now.'); }
  if (!r.ok) throw new UserError(`The code service did not accept the request (HTTP ${r.status}).`);
  return body.channels;
}

/** Checks a code. Right: the institute is activated (returns null). Wrong: counts the try and RETURNS the message, so the count is
 *  committed with the transaction (a thrown error would roll it back). After MAX_TRIES a new code is needed. */
export async function checkActivationCode(q: Q, instituteId: number, input: string): Promise<string | null> {
  const code = input.replace(/\D/g, '');
  if (code.length !== 6) throw new UserError('Enter the 6-digit code');
  const [a] = await q('SELECT code_hash, expires_at, attempts FROM activation_code WHERE institute_id=$1 FOR UPDATE', [instituteId]);
  if (!a) throw new UserError('No code is waiting. Send a new code.');
  if (+new Date(a.expires_at) < Date.now()) throw new UserError('This code has expired. Send a new code.');
  if (a.attempts >= MAX_TRIES) throw new UserError('Too many wrong codes. Send a new code.');
  const ok = crypto.timingSafeEqual(Buffer.from(a.code_hash), Buffer.from(hash(instituteId, code)));
  if (!ok) {
    await q('UPDATE activation_code SET attempts=attempts+1 WHERE institute_id=$1', [instituteId]);
    const left = MAX_TRIES - a.attempts - 1;
    return left > 0 ? `That code is not right. ${left} ${left === 1 ? 'try' : 'tries'} left.` : 'Too many wrong codes. Send a new code.';
  }
  await q('UPDATE institute SET activated_at=now() WHERE id=$1 AND activated_at IS NULL', [instituteId]);
  await q('DELETE FROM activation_code WHERE institute_id=$1', [instituteId]);
  return null;
}

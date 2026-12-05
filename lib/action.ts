import { redirect, unstable_rethrow } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { UserError } from './util';
import { currentUser } from './auth';
import { tenant } from './db';
import { loadStatus } from './plans';
/** Runs a form action and returns to `path` with a success or error notice. */
export function errorText(e: any) {
  if (e instanceof UserError) return e.message;
  if (e?.code === '23505') return 'That already exists';
  if (e?.code === '23503') return 'Record not found';
  console.error(e); return 'Something went wrong. Please try again.';
}
export type Done = string | void | { to: string; msg: string; warn?: boolean } | { warn: string };
/** Errors return to `path` (the form); success may send the user somewhere else. */
export async function assertActive() {
  const u = await currentUser();
  if (u && !u.activated) throw new UserError('Activate your account first with the code we sent you.');
  if (u && !(await tenant(u.institute_id, (q) => loadStatus(q, u.institute_id))).active)
    throw new UserError('Your plan has ended, so changes are paused. Choose a plan on the Plan & billing page. Your data is safe.');
}
export async function done(path: string, fn: () => Promise<Done>, opts: { allowEnded?: boolean } = {}): Promise<never> {
  let key = 'ok', text = 'Saved', to = path;
  try { if (!opts.allowEnded) await assertActive(); const r = await fn(); if (typeof r === 'string') text = r || text; else if (r && 'to' in r) { to = r.to; text = r.msg; if (r.warn) key = 'warn'; } else if (r) { key = 'warn'; text = r.warn; } }
  catch (e) { unstable_rethrow(e); key = 'err'; text = errorText(e); }
  revalidatePath('/', 'layout');
  redirect(`${to}${to.includes('?') ? '&' : '?'}${key}=${encodeURIComponent(text)}`);
}
export const str = (f: FormData, k: string) => String(f.get(k) ?? '').trim();
export function need(f: FormData, k: string, label = k) {
  const v = str(f, k);
  if (!v || v.length > 200) throw new UserError(`${label} is required (up to 200 characters)`);
  return v;
}

import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { UserError } from './util';
/** Runs a form action and returns to `path` with a success or error notice. */
export function errorText(e: any) {
  if (e instanceof UserError) return e.message;
  if (e?.code === '23505') return 'That already exists';
  if (e?.code === '23503') return 'Record not found';
  console.error(e); return 'Something went wrong. Please try again.';
}
export type Done = string | void | { to: string; msg: string };
/** Errors return to `path` (the form); success may send the user somewhere else. */
export async function done(path: string, fn: () => Promise<Done>): Promise<never> {
  let key = 'ok', text = 'Saved', to = path;
  try { const r = await fn(); if (typeof r === 'string') text = r || text; else if (r) { to = r.to; text = r.msg; } }
  catch (e) { key = 'err'; text = errorText(e); }
  revalidatePath('/', 'layout');
  redirect(`${to}${to.includes('?') ? '&' : '?'}${key}=${encodeURIComponent(text)}`);
}
export const str = (f: FormData, k: string) => String(f.get(k) ?? '').trim();
export function need(f: FormData, k: string, label = k) {
  const v = str(f, k);
  if (!v || v.length > 200) throw new UserError(`${label} is required (up to 200 characters)`);
  return v;
}

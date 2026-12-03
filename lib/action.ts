import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { UserError } from './util';
/** Runs a form action and returns to `path` with a success or error notice. */
export type Done = string | void | { to: string; msg: string };
/** Errors return to `path` (the form); success may send the user somewhere else. */
export async function done(path: string, fn: () => Promise<Done>): Promise<never> {
  let key = 'ok', text = 'Saved', to = path;
  try { const r = await fn(); if (typeof r === 'string') text = r || text; else if (r) { to = r.to; text = r.msg; } }
  catch (e: any) {
    key = 'err';
    if (e instanceof UserError) text = e.message;
    else if (e?.code === '23505') text = 'That already exists';
    else if (e?.code === '23503') text = 'Record not found';
    else { console.error(e); text = 'Something went wrong. Please try again.'; }
  }
  revalidatePath('/', 'layout');
  redirect(`${to}${to.includes('?') ? '&' : '?'}${key}=${encodeURIComponent(text)}`);
}
export const str = (f: FormData, k: string) => String(f.get(k) ?? '').trim();
export function need(f: FormData, k: string, label = k) {
  const v = str(f, k);
  if (!v || v.length > 200) throw new UserError(`${label} is required (up to 200 characters)`);
  return v;
}

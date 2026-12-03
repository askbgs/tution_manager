import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { UserError } from './util';
/** Runs a form action and returns to `path` with a success or error notice. */
export async function done(path: string, fn: () => Promise<string | void>): Promise<never> {
  let key = 'ok', text = 'Saved';
  try { text = (await fn()) || text; }
  catch (e: any) {
    key = 'err';
    if (e instanceof UserError) text = e.message;
    else if (e?.code === '23505') text = 'That already exists';
    else if (e?.code === '23503') text = 'Record not found';
    else { console.error(e); text = 'Something went wrong. Please try again.'; }
  }
  revalidatePath('/', 'layout');
  redirect(`${path}${path.includes('?') ? '&' : '?'}${key}=${encodeURIComponent(text)}`);
}
export const str = (f: FormData, k: string) => String(f.get(k) ?? '').trim();
export function need(f: FormData, k: string, label = k) {
  const v = str(f, k);
  if (!v || v.length > 200) throw new UserError(`${label} is required (up to 200 characters)`);
  return v;
}

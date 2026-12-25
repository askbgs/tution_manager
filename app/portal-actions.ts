'use server';
import { headers } from 'next/headers';
import { redirect, unstable_rethrow } from 'next/navigation';
import { system, tenant } from '@/lib/db';
import { errorText, str } from '@/lib/action';
import { lessonFor } from '@/lib/lms';
import { checkPortalCode, contactOf, currentPortal, endPortal, sendPortalCode, startPortal } from '@/lib/portal';
import { today } from '@/lib/util';

const asks = new Map<string, number[]>();
async function clientIp() { const h = await headers(); return (h.get('x-forwarded-for') ?? '').split(',').map((x) => x.trim()).filter(Boolean).pop() || h.get('x-real-ip') || 'local'; }
const enc = encodeURIComponent;

/** Portal sign-in, step 1: a code to the number or email. Same answer whether or not it is saved for a student. */
export async function requestPortalCode(f: FormData) {
  const raw = str(f, 'contact').slice(0, 200), page = str(f, 'from') === 'code' ? '/portal/login/code' : '/portal/login';
  const back = (m: string) => redirect(`${page}?to=${enc(raw)}&err=${enc(m)}`);
  let contact = '';
  try { contact = contactOf(raw); } catch (e) { back(errorText(e)); }
  const ip = await clientIp(), recent = (asks.get(ip) ?? []).filter((t) => t > Date.now() - 3600e3);
  if (recent.length >= 15) back('Too many requests from this network. Please try again in an hour.');
  asks.set(ip, [...recent, Date.now()]);
  try { await system((q) => sendPortalCode(q, contact)); }
  catch (e) { unstable_rethrow(e); back(errorText(e)); }
  redirect(`/portal/login/code?to=${enc(contact)}&ok=${enc('If the institute saved this number or email for a student, we sent it a 6-digit code. It works for 15 minutes.')}`);
}
/** Step 2: the code signs this browser in for 30 days. */
export async function verifyPortalCode(f: FormData) {
  const raw = str(f, 'contact');
  const back = (m: string) => redirect(`/portal/login/code?to=${enc(raw)}&err=${enc(m)}`);
  let msg: string | null = null, contact = '';
  try { contact = contactOf(raw); msg = await system((q) => checkPortalCode(q, contact, str(f, 'code'))); }
  catch (e) { unstable_rethrow(e); back(errorText(e)); }
  if (msg) back(msg);
  await startPortal(contact);
  redirect('/portal');
}
export async function portalLogout() {
  await endPortal();
  redirect('/portal/login');
}
/** "I've finished this lesson" (or undo). Only for a lesson the student can open. */
export async function markLesson(f: FormData) {
  const p = await currentPortal();
  if (!p) redirect('/portal/login');
  const sid = Number(str(f, 's')), lid = Number(str(f, 'lesson')), s = p.students.find((x) => x.id === sid);
  if (!s) redirect('/portal');
  const ok = await tenant(s.institute_id, async (q) => {
    const x = await lessonFor(q, sid, lid, today());
    if (!x || x.l.locked) return false;
    if (str(f, 'undo')) await q('DELETE FROM lesson_progress WHERE student_id=$1 AND lesson_id=$2', [sid, lid]);
    else await q('INSERT INTO lesson_progress (institute_id, student_id, lesson_id) VALUES ($1,$2,$3) ON CONFLICT DO NOTHING', [s.institute_id, sid, lid]);
    return x.next && !str(f, 'undo') && !x.next.locked ? x.next.id : true;
  });
  if (!ok) redirect(`/portal?s=${sid}`);
  redirect(typeof ok === 'number' && str(f, 'go') ? `/portal/lesson/${ok}?s=${sid}` : `/portal/lesson/${lid}?s=${sid}`);
}

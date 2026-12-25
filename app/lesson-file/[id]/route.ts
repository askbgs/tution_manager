import { currentUser, can, mayClass } from '@/lib/auth';
import { tenant } from '@/lib/db';

/** A lesson PDF for staff who can see the class or course (preview from the Lessons page). */
export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const u = await currentUser(), id = Number((await params).id) || 0;
  if (!u || !can(u, 'classes')) return new Response('Sign in first.', { status: 403 });
  const f = await tenant(u.institute_id, async (q) => (await q(`SELECT f.name, f.data, m.class_id, (SELECT array_agg(c.id) FROM class c WHERE c.course_id=m.course_id) AS batches
    FROM lesson_file f JOIN lesson l ON l.id=f.lesson_id JOIN lms_module m ON m.id=l.module_id WHERE f.id=$1`, [id]))[0]);
  if (!f || (u.ownClasses && !(f.class_id ? mayClass(u, f.class_id) : (f.batches ?? []).some((c: number) => mayClass(u, c))))) return new Response('Not found', { status: 404 });
  return new Response(new Uint8Array(f.data), { headers: { 'content-type': 'application/pdf', 'content-disposition': `inline; filename="${encodeURIComponent(f.name)}"`,
    'cache-control': 'private, no-store', 'x-content-type-options': 'nosniff' } });
}

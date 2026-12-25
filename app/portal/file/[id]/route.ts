import { tenant } from '@/lib/db';
import { lessonFor } from '@/lib/lms';
import { currentPortal } from '@/lib/portal';
import { today } from '@/lib/util';

/** A lesson PDF, only for a signed-in student or parent who can open that lesson (not locked). Not cached by shared caches. */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const p = await currentPortal(), id = Number((await params).id) || 0, sid = Number(new URL(req.url).searchParams.get('s'));
  const s = p?.students.find((x) => x.id === sid);
  if (!s) return new Response('Sign in to the student portal first.', { status: 403 });
  const f = await tenant(s.institute_id, async (q) => {
    const [r] = await q('SELECT lesson_id, name, data FROM lesson_file WHERE id=$1', [id]);
    const x = r && await lessonFor(q, sid, r.lesson_id, today());
    return x && !x.l.locked ? r : null;
  });
  if (!f) return new Response('Not found', { status: 404 });
  return new Response(new Uint8Array(f.data), { headers: { 'content-type': 'application/pdf', 'content-disposition': `inline; filename="${encodeURIComponent(f.name)}"`,
    'cache-control': 'private, no-store', 'x-content-type-options': 'nosniff' } });
}

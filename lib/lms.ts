import type { Q } from './db';
import { addDays } from './plans';
import { UserError } from './util';

/**
 * Learning (LMS stage 1). Modules belong to a course (shared by all its batches) or to a class. Lessons open on their
 * publish date. A student sees the lessons of every class or batch they're in (still studying or completed).
 * Fees lock: when a bill of that class is more than `lms_lock_days` overdue, lessons published after that point are locked
 * until the bill is paid. Older lessons stay open. NULL lock days: never lock.
 */
export const MAX_FILE = 10 * 1024 * 1024, MAX_FILES = 5;

/** A video link the lesson page can play: YouTube (also unlisted, Shorts and live), Vimeo or a Google Drive file. Other links open in a new tab. */
export function videoEmbed(url: string | null): string | null {
  if (!url) return null;
  let u: URL;
  try { u = new URL(url); } catch { return null; }
  const host = u.hostname.replace(/^(www|m)\./, '');
  const yt = host === 'youtu.be' ? u.pathname.slice(1) : host.endsWith('youtube.com') || host === 'youtube-nocookie.com'
    ? u.searchParams.get('v') ?? /^\/(?:embed|shorts|live|v)\/([\w-]{11})/.exec(u.pathname)?.[1] : null;
  if (yt && /^[\w-]{11}$/.test(yt)) return `https://www.youtube-nocookie.com/embed/${yt}?rel=0&modestbranding=1`;
  const vimeo = host.endsWith('vimeo.com') && /\/(\d{6,12})(?:$|\/)/.exec(u.pathname)?.[1];
  if (vimeo) return `https://player.vimeo.com/video/${vimeo}`;
  const drive = host === 'drive.google.com' && /\/file\/d\/([\w-]{10,})/.exec(u.pathname)?.[1];
  if (drive) return `https://drive.google.com/file/d/${drive}/preview`;
  return null;
}
export function cleanVideoUrl(input: string): string | null {
  const v = input.trim();
  if (!v) return null;
  let u: URL;
  try { u = new URL(/^https?:\/\//i.test(v) ? v : `https://${v}`); } catch { throw new UserError('The video link is not a web address. Paste the full link, e.g. https://youtu.be/…'); }
  if (u.protocol !== 'https:' && u.protocol !== 'http:') throw new UserError('The video link must start with https://');
  if (u.toString().length > 500) throw new UserError('The video link is too long');
  return u.toString();
}

export type Scope = { course_id: number } | { class_id: number };
export const scopeWhere = (s: Scope) => ('course_id' in s ? ['course_id=$1', s.course_id] : ['class_id=$1', s.class_id]) as [string, number];

export type PLesson = { id: number; title: string; publish_on: string; video: boolean; files: number; done: boolean; locked: boolean; module: string; module_id: number };
export type PClass = { class_id: number; name: string; course: string | null; cutoff: string | null; overdueSince: string | null; modules: { id: number; title: string; lessons: PLesson[] }[]; lessons: PLesson[] };

/** Everything a student can see, by class or batch, with what's done and what's locked. Runs inside the student's institute. */
export async function studentLearning(q: Q, studentId: number, day: string): Promise<PClass[]> {
  const [{ lock }] = await q('SELECT lms_lock_days AS lock FROM institute');
  const rows = await q(`SELECT c.id AS class_id, c.name, k.name AS course, m.id AS module_id, m.title AS module, l.id, l.title, l.publish_on,
      (l.video_url IS NOT NULL) AS video, (SELECT count(*)::int FROM lesson_file f WHERE f.lesson_id=l.id) AS files, (p.lesson_id IS NOT NULL) AS done,
      (SELECT min(b.due_date) FROM invoice_balance b WHERE b.student_id=e.student_id AND b.class_id=c.id AND b.balance_cents>0 AND b.due_date < $2::date - COALESCE($3::int, 0)) AS overdue_since
    FROM enrolment e JOIN class c ON c.id=e.class_id LEFT JOIN course k ON k.id=c.course_id
    JOIN lms_module m ON m.class_id=c.id OR (c.course_id IS NOT NULL AND m.course_id=c.course_id)
    LEFT JOIN lesson l ON l.module_id=m.id AND l.publish_on <= $2
    LEFT JOIN lesson_progress p ON p.lesson_id=l.id AND p.student_id=e.student_id
    WHERE e.student_id=$1 AND e.active AND e.status IN ('active','completed')
    ORDER BY COALESCE(k.name, c.name), c.name, m.position, m.id, l.publish_on, l.id`, [studentId, day, lock]);
  const out: PClass[] = [];
  for (const r of rows) {
    let c = out.find((x) => x.class_id === r.class_id);
    if (!c) {
      const since = lock === null ? null : r.overdue_since as string | null;
      out.push(c = { class_id: r.class_id, name: r.name, course: r.course, overdueSince: since, cutoff: since ? addDays(since, lock) : null, modules: [], lessons: [] });
    }
    let m = c.modules.find((x) => x.id === r.module_id);
    if (!m) c.modules.push(m = { id: r.module_id, title: r.module, lessons: [] });
    if (r.id) {
      const l: PLesson = { id: r.id, title: r.title, publish_on: r.publish_on, video: r.video, files: r.files, done: r.done, module: r.module, module_id: r.module_id,
        locked: !!c.cutoff && r.publish_on > c.cutoff };
      m.lessons.push(l); c.lessons.push(l);
    }
  }
  return out;
}

/** One lesson the student may see (or null), with the class it came through and the lessons before and after it. */
export async function lessonFor(q: Q, studentId: number, lessonId: number, day: string) {
  for (const c of await studentLearning(q, studentId, day)) {
    const i = c.lessons.findIndex((l) => l.id === lessonId);
    if (i >= 0) return { c, l: c.lessons[i], prev: c.lessons[i - 1] ?? null, next: c.lessons[i + 1] ?? null };
  }
  return null;
}

/** Students who can see a course's or class's lessons (still studying or completed). */
export const SCOPE_STUDENTS = (s: Scope) => 'course_id' in s
  ? `SELECT DISTINCT s.id, s.name, s.code FROM enrolment e JOIN class c ON c.id=e.class_id JOIN student s ON s.id=e.student_id WHERE c.course_id=$1 AND e.active AND e.status IN ('active','completed') AND s.active`
  : `SELECT s.id, s.name, s.code FROM enrolment e JOIN student s ON s.id=e.student_id WHERE e.class_id=$1 AND e.active AND e.status IN ('active','completed') AND s.active`;

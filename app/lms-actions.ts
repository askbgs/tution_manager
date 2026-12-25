'use server';
import { mayClass, requireUser, type User } from '@/lib/auth';
import { tenant, type Q } from '@/lib/db';
import { popupDone, str } from '@/lib/action';
import { cleanVideoUrl, MAX_FILE, MAX_FILES, SCOPE_STUDENTS, type Scope } from '@/lib/lms';
import { loadStatus, LMS_PLAN } from '@/lib/plans';
import { baseUrl } from '@/lib/receipt-link';
import { queue } from '@/lib/reminders';
import { isDate, today, UserError } from '@/lib/util';

const num = (f: FormData, k: string) => Number(str(f, k)) || 0;
const lessonsUrl = async (s: Scope) => 'course_id' in s ? `/courses/${s.course_id}/lessons` : `/classes/${s.class_id}/lessons`;
const scopeOf = (f: FormData): Scope => num(f, 'course_id') ? { course_id: num(f, 'course_id') } : { class_id: num(f, 'class_id') };

/** The course or class exists, the plan includes lessons, and a teacher limited to their own classes teaches it (for a course: one of its batches). */
async function checkScope(q: Q, u: User, s: Scope) {
  if (!(await loadStatus(q, u.institute_id)).plan.lms) throw new UserError(LMS_PLAN);
  if ('course_id' in s) {
    const [k] = await q('SELECT name FROM course WHERE id=$1', [s.course_id]);
    const mine = !u.ownClasses || (await q('SELECT 1 FROM class WHERE course_id=$1 AND id = ANY($2::int[])', [s.course_id, u.ownClasses])).length > 0;
    if (!k || !mine) throw new UserError('Course not found');
    return k.name as string;
  }
  const [c] = await q('SELECT name, course_id FROM class WHERE id=$1', [s.class_id]);
  if (!c || !mayClass(u, s.class_id)) throw new UserError('Class not found');
  if (c.course_id) throw new UserError('Lessons for a course batch are added on the course, so every batch gets them.');
  return c.name as string;
}
/** A module, with the course or class it belongs to (checked as above). */
async function moduleScope(q: Q, u: User, moduleId: number) {
  const [m] = await q('SELECT id, course_id, class_id FROM lms_module WHERE id=$1', [moduleId]);
  if (!m) throw new UserError('Module not found');
  const s: Scope = m.course_id ? { course_id: m.course_id } : { class_id: m.class_id };
  return { s, name: await checkScope(q, u, s) };
}

export async function saveModulePopup(f: FormData) {
  const u = await requireUser({ perm: 'classes.edit' }), id = num(f, 'id');
  return popupDone(await lessonsUrl(scopeOf(f)), () => tenant(u.institute_id, async (q) => {
    const title = str(f, 'title').replace(/\s+/g, ' ').slice(0, 120);
    if (!title) throw new UserError('Give the module a name, e.g. Week 1 or Unit 2: Algebra');
    if (id) {
      await moduleScope(q, u, id);
      await q('UPDATE lms_module SET title=$2 WHERE id=$1', [id, title]);
      return 'Module saved';
    }
    const s = scopeOf(f), [col, v] = 'course_id' in s ? ['course_id', s.course_id] : ['class_id', s.class_id];
    await checkScope(q, u, s);
    await q(`INSERT INTO lms_module (institute_id, ${col}, title, position) VALUES ($1,$2,$3, (SELECT COALESCE(max(position),0)+1 FROM lms_module WHERE ${col}=$2))`, [u.institute_id, v, title]);
    return `Module “${title}” added. Now add its lessons.`;
  }));
}
export async function deleteModulePopup(f: FormData) {
  const u = await requireUser({ perm: 'classes.edit' });
  return popupDone(await lessonsUrl(scopeOf(f)), () => tenant(u.institute_id, async (q) => {
    await moduleScope(q, u, num(f, 'id'));
    const [r] = await q('WITH d AS (DELETE FROM lms_module WHERE id=$1 RETURNING id) SELECT (SELECT count(*)::int FROM lesson WHERE module_id=$1) AS n', [num(f, 'id')]);
    return `Module deleted${r?.n ? ` with its ${r.n} lesson${r.n === 1 ? '' : 's'}` : ''}`;
  }));
}

async function readPdfs(f: FormData) {
  const files = f.getAll('files').filter((x): x is File => x instanceof File && x.size > 0);
  const out = [];
  for (const x of files) {
    if (x.size > MAX_FILE) throw new UserError(`“${x.name}” is bigger than 10 MB. Make the PDF smaller, or share big files as a link in the notes.`);
    const data = Buffer.from(await x.arrayBuffer());
    if (data.subarray(0, 5).toString('latin1') !== '%PDF-') throw new UserError(`“${x.name}” is not a PDF. Save notes and papers as PDF first.`);
    out.push({ name: x.name.replace(/[\\/\r\n"]/g, '_').slice(0, 120) || 'notes.pdf', data });
  }
  return out;
}

export async function saveLessonPopup(f: FormData) {
  const u = await requireUser({ perm: 'classes.edit' }), id = num(f, 'id');
  const pdfs = await readPdfs(f).catch((e) => e as Error);
  return popupDone(await lessonsUrl(scopeOf(f)), () => tenant(u.institute_id, async (q) => {
    if (pdfs instanceof Error) throw pdfs;
    const title = str(f, 'title').replace(/\s+/g, ' ').slice(0, 150);
    if (!title) throw new UserError('Give the lesson a title');
    const video = cleanVideoUrl(str(f, 'video_url')), notes = String(f.get('notes') ?? '').replace(/\r/g, '').trim().slice(0, 20000) || null;
    const day = str(f, 'publish_on') || today();
    if (!isDate(day)) throw new UserError('Choose a valid date');
    const { s, name } = await moduleScope(q, u, num(f, 'module_id'));
    let lid = id;
    if (id) {
      const [old] = await q('SELECT l.id FROM lesson l WHERE l.id=$1', [id]);
      if (!old) throw new UserError('Lesson not found');
      await moduleScope(q, u, (await q('SELECT module_id FROM lesson WHERE id=$1', [id]))[0].module_id);   // may edit the lesson where it is now
      await q('UPDATE lesson SET module_id=$2, title=$3, video_url=$4, notes=$5, publish_on=$6 WHERE id=$1', [id, num(f, 'module_id'), title, video, notes, day]);
      const drop = f.getAll('remove_file').map(Number).filter(Boolean);
      if (drop.length) await q('DELETE FROM lesson_file WHERE lesson_id=$1 AND id = ANY($2::int[])', [id, drop]);
    } else {
      [{ id: lid }] = await q('INSERT INTO lesson (institute_id, module_id, title, video_url, notes, publish_on, created_by) VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING id',
        [u.institute_id, num(f, 'module_id'), title, video, notes, day, u.id]);
    }
    const [{ n }] = await q('SELECT count(*)::int AS n FROM lesson_file WHERE lesson_id=$1', [lid]);
    if (n + pdfs.length > MAX_FILES) throw new UserError(`A lesson can have up to ${MAX_FILES} PDF files.`);
    for (const p of pdfs) await q('INSERT INTO lesson_file (institute_id, lesson_id, name, size, data) VALUES ($1,$2,$3,$4,$5)', [u.institute_id, lid, p.name, p.data.length, p.data]);
    let told = 0;
    if (f.get('notify') === 'on' && day <= today()) {
      const url = `${await baseUrl()}/portal`;
      for (const st of await q(SCOPE_STUDENTS(s), ['course_id' in s ? s.course_id : s.class_id]))
        told += await queue(q, st.id, 'custom', `lesson:${lid}:${st.id}`, { cls: name, text: {
          en: `New lesson for ${st.name} in ${name}: "${title}". Open it in the student portal: ${url}`,
          ta: `${st.name} - ${name} புதிய பாடம்: "${title}". மாணவர் தளத்தில் பார்க்க: ${url}` } });
    }
    const when = day > today() ? ` It opens for students on ${day}.` : '';
    return `${id ? 'Lesson saved.' : `Lesson “${title}” added.`}${when}${told ? ` ${told} message${told === 1 ? '' : 's'} will tell students and parents.` : ''}`;
  }));
}
export async function deleteLessonPopup(f: FormData) {
  const u = await requireUser({ perm: 'classes.edit' });
  return popupDone(await lessonsUrl(scopeOf(f)), () => tenant(u.institute_id, async (q) => {
    const [l] = await q('SELECT module_id FROM lesson WHERE id=$1', [num(f, 'id')]);
    if (!l) throw new UserError('Lesson not found');
    await moduleScope(q, u, l.module_id);
    await q('DELETE FROM lesson WHERE id=$1', [num(f, 'id')]);
    return 'Lesson deleted';
  }));
}

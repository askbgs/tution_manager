import type { Q } from './db';

/** Two capital letters from a name: first letters of the first two words, or the first two letters ("Digital Marketing" → DM, "Chemistry" → CH). */
export function initials(name: string) {
  const words = (name ?? '').toUpperCase().replace(/[^A-Z\s]/g, ' ').split(/\s+/).filter(Boolean);
  const two = words.length >= 2 ? words[0][0] + words[1][0] : (words[0] ?? '').slice(0, 2);
  return (two + 'XX').slice(0, 2);
}
export const cleanCode = (v: string) => { const c = (v ?? '').toUpperCase().replace(/[^A-Z]/g, ''); return c.length === 2 ? c : null; };

/** Gives a student their ID the first time they join a class or course. Keeps an ID they already have. */
export async function assignStudentCode(q: Q, instituteId: number, studentId: number, classId: number) {
  const [s] = await q('SELECT code FROM student WHERE id=$1', [studentId]);
  if (!s || s.code) return s?.code ?? null;
  const [c] = await q(`SELECT i.code AS icode, i.name AS iname, c.code AS ccode, c.name AS cname, k.code AS kcode, k.name AS kname
    FROM class c JOIN institute i ON i.id=c.institute_id LEFT JOIN course k ON k.id=c.course_id WHERE c.id=$1`, [classId]);
  if (!c) return null;
  const prefix = (c.icode ?? initials(c.iname)) + (c.kname ? c.kcode ?? initials(c.kname) : c.ccode ?? initials(c.cname));
  for (;;) {
    const [{ student_seq }] = await q('UPDATE institute SET student_seq=student_seq+1 WHERE id=$1 RETURNING student_seq', [instituteId]);
    const code = prefix + String(student_seq).padStart(4, '0');
    if ((await q('UPDATE student SET code=$2 WHERE id=$1 AND code IS NULL AND NOT EXISTS (SELECT 1 FROM student x WHERE x.institute_id=$3 AND x.code=$2) RETURNING code', [studentId, code, instituteId])).length) return code;
    if ((await q('SELECT code FROM student WHERE id=$1 AND code IS NOT NULL', [studentId])).length) return null;
  }
}
/** Students who joined a class before IDs existed get one, in the order they were added. */
export async function backfillStudentCodes(q: Q, instituteId: number) {
  const rows = await q(`SELECT DISTINCT ON (s.id) s.id, e.class_id FROM student s JOIN enrolment e ON e.student_id=s.id
    WHERE s.code IS NULL ORDER BY s.id, e.joined_on NULLS LAST, e.class_id LIMIT 500`);
  for (const r of rows) await assignStudentCode(q, instituteId, r.id, r.class_id);
  return rows.length;
}

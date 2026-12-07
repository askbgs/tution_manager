'use server';
import { hashPassword, mayClass, requireUser, type User } from '@/lib/auth';
import { tenant, type Q } from '@/lib/db';
import { done, need, popupDone, str } from '@/lib/action';
import { assertStaffRoom, assertTeacherRoom } from '@/lib/plans';
import { TEMPLATES } from '@/lib/permissions';
import { queue } from '@/lib/reminders';
import { DAYS, span } from '@/lib/schedule';
import { isDate, phone, today, UserError } from '@/lib/util';

const num = (f: FormData, k: string) => Number(str(f, k)) || 0;
const emailOrNull = (v: string) => { v = v.trim().toLowerCase(); if (!v) return null; if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v)) throw new UserError('Enter a valid email address'); return v; };
function anyPhone(v: string, label: string) {
  const x = v.replace(/[\s()-]/g, '');
  if (!x) return null;
  if (/^\+\d{8,15}$/.test(x) && !x.startsWith('+94')) return x;
  try { return phone(x); } catch { throw new UserError(`Invalid ${label}: ${v}`); }
}

export async function saveTeacher(f: FormData) {
  const u = await requireUser({ perm: 'teachers.edit' }), id = num(f, 'id');
  await done(id ? `/teachers/${id}/edit` : '/teachers/new', async () => {
    const v = [need(f, 'name', 'Name').replace(/\s+/g, ' ').slice(0, 80), anyPhone(str(f, 'phone'), 'phone number'), anyPhone(str(f, 'whatsapp'), 'WhatsApp number'),
      emailOrNull(str(f, 'email')), str(f, 'subjects').slice(0, 200) || null, str(f, 'qualifications').slice(0, 300) || null, str(f, 'nic').slice(0, 20) || null,
      str(f, 'bank').slice(0, 300) || null, str(f, 'notes').slice(0, 500) || null];
    return tenant(u.institute_id, async (q) => {
      const active = f.get('active') !== null || !f.has('active_shown');
      if (id) {
        const [was] = await q('SELECT active FROM teacher WHERE id=$1', [id]);
        if (was && !was.active && active) await assertTeacherRoom(q, u.institute_id);
        if (!(await q('UPDATE teacher SET name=$2,phone=$3,whatsapp=$4,email=$5,subjects=$6,qualifications=$7,nic=$8,bank=$9,notes=$10,active=$11 WHERE id=$1 RETURNING id',
          [id, ...v, active])).length) throw new UserError('Teacher not found');
        return { to: `/teachers/${id}`, msg: 'Teacher saved' };
      }
      await assertTeacherRoom(q, u.institute_id);
      if ((await q('SELECT count(*)::int AS n FROM teacher'))[0].n >= 1000) throw new UserError('Up to 1000 teachers');
      const [t] = await q('INSERT INTO teacher (institute_id,name,phone,whatsapp,email,subjects,qualifications,nic,bank,notes) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING id', [u.institute_id, ...v]);
      return { to: `/teachers/${t.id}`, msg: 'Teacher added. Now give them their classes.' };
    });
  });
}

/** Class times of `classId` that clash with the teacher's other classes (same day, overlapping times). */
async function clashes(q: Q, teacherId: number, classId: number) {
  return q(`SELECT c.name, a.weekday, to_char(a.starts,'HH24:MI') AS starts, to_char(a.ends,'HH24:MI') AS ends
    FROM class_session a JOIN class_session b ON b.weekday=a.weekday AND b.starts < a.ends AND a.starts < b.ends
    JOIN class_teacher ct ON ct.class_id=b.class_id AND ct.teacher_id=$1 JOIN class c ON c.id=b.class_id AND c.active
    WHERE a.class_id=$2 AND b.class_id<>$2 ORDER BY a.weekday, a.starts`, [teacherId, classId]);
}
export async function assignClass(f: FormData) {
  const u = await requireUser({ perm: 'teachers.edit' }), tid = num(f, 'teacher_id'), back = str(f, 'back').startsWith('/') ? str(f, 'back') : `/teachers/${tid}`;
  await done(back, assignJob(u, f, tid));
}
/** The Add teacher popup: a clash warning stays in the popup so "Assign anyway" can be ticked. */
export async function assignClassPopup(f: FormData) {
  const u = await requireUser({ perm: 'teachers.edit' }), tid = num(f, 'teacher_id'), back = str(f, 'back').startsWith('/') ? str(f, 'back') : `/teachers/${tid}`;
  if (!tid) return { error: 'Choose a teacher' };
  return popupDone(back, assignJob(u, f, tid));
}
const assignJob = (u: User, f: FormData, tid: number) => () => tenant(u.institute_id, async (q) => {
    const cid = num(f, 'class_id');
    if (!cid) throw new UserError('Choose a class');
    const [t] = await q('SELECT name FROM teacher WHERE id=$1 AND active', [tid]);
    if (!t) throw new UserError('Teacher not found');
    const [c] = await q('SELECT name FROM class WHERE id=$1', [cid]);
    if (!c) throw new UserError('Class not found');
    const x = await clashes(q, tid, cid);
    if (x.length && f.get('anyway') !== 'on')
      throw new UserError(`${t.name} already has ${x[0].name} on ${DAYS.en[x[0].weekday - 1]} ${span(x[0])}, at the same time as ${c.name}. Tick "Assign anyway" to keep both.`);
    await q('INSERT INTO class_teacher (institute_id, class_id, teacher_id) VALUES ($1,$2,$3) ON CONFLICT DO NOTHING', [u.institute_id, cid, tid]);
    return `${c.name} given to ${t.name}${x.length ? ' (times overlap)' : ''}`;
  });
export async function unassignClass(f: FormData) {
  const u = await requireUser({ perm: 'teachers.edit' }), tid = num(f, 'teacher_id'), back = str(f, 'back').startsWith('/') ? str(f, 'back') : `/teachers/${tid}`;
  await done(back, async () => {
    await tenant(u.institute_id, (q) => q('DELETE FROM class_teacher WHERE teacher_id=$1 AND class_id=$2', [tid, num(f, 'class_id')]));
    return 'Class removed from the teacher';
  });
}

/** Gives a teacher their own login, as staff with the Teacher role: they see their timetable and mark attendance. */
export async function giveLogin(f: FormData) {
  const u = await requireUser({ perm: 'teachers.edit' }), tid = num(f, 'teacher_id');
  await done(`/teachers/${tid}`, async () => {
    const mail = emailOrNull(str(f, 'email')), pw = String(f.get('password') ?? '');
    if (!mail) throw new UserError('Enter the email they will sign in with');
    if (pw.length < 8) throw new UserError('The password needs at least 8 characters');
    return tenant(u.institute_id, async (q) => {
      const [t] = await q('SELECT name, user_id FROM teacher WHERE id=$1', [tid]);
      if (!t) throw new UserError('Teacher not found');
      if (t.user_id) throw new UserError('This teacher already has a login');
      await assertStaffRoom(q, u.institute_id);
      const perms = TEMPLATES.find((r) => r.name === 'Teacher')!.perms;
      let [role] = await q("SELECT id FROM staff_role WHERE lower(name)='teacher'");
      if (!role) [role] = await q('INSERT INTO staff_role (institute_id, name, permissions) VALUES ($1,$2,$3) RETURNING id', [u.institute_id, 'Teacher', perms]);
      let user;
      try { [user] = await q("INSERT INTO app_user (institute_id,name,email,password_hash,role,role_id) VALUES ($1,$2,$3,$4,'staff',$5) RETURNING id", [u.institute_id, t.name, mail, hashPassword(pw), role.id]); }
      catch (e: any) { throw e?.code === '23505' ? new UserError('That email is already used by another login') : e; }
      await q('UPDATE teacher SET user_id=$2, email=COALESCE(email,$3) WHERE id=$1', [tid, user.id, mail]);
      return `${t.name} can now sign in with ${mail}. Share the password with them; they can change it in My profile.`;
    });
  });
}
/** Links an existing staff login to the teacher (e.g. a staff member who also teaches). */
export async function linkLogin(f: FormData) {
  const u = await requireUser({ perm: 'teachers.edit' }), tid = num(f, 'teacher_id');
  await done(`/teachers/${tid}`, async () => {
    await tenant(u.institute_id, async (q) => {
      const uid = num(f, 'user_id');
      if (!(await q("SELECT 1 FROM app_user WHERE id=$1 AND role='staff'", [uid])).length) throw new UserError('Choose a staff login');
      try { await q('UPDATE teacher SET user_id=$2 WHERE id=$1', [tid, uid]); }
      catch (e: any) { throw e?.code === '23505' ? new UserError('That login already belongs to another teacher') : e; }
    });
    return 'Login linked to the teacher';
  });
}
export async function unlinkLogin(f: FormData) {
  const u = await requireUser({ perm: 'teachers.edit' }), tid = num(f, 'teacher_id');
  await done(`/teachers/${tid}`, async () => {
    await tenant(u.institute_id, (q) => q('UPDATE teacher SET user_id=NULL WHERE id=$1', [tid]));
    return 'Login removed from the teacher. The staff login itself is kept (switch it off in Team & roles).';
  });
}
export async function setOwnOnly(f: FormData) {
  const u = await requireUser({ perm: 'teachers.edit' }), tid = num(f, 'teacher_id');
  await done(`/teachers/${tid}`, async () => {
    const own = f.get('own_only') === 'on';
    await tenant(u.institute_id, (q) => q('UPDATE teacher SET own_only=$2 WHERE id=$1', [tid, own]));
    return own ? 'The teacher sees only their own classes' : 'The teacher can see all classes';
  });
}

/** Whether a class was held on a day, and who taught it (a substitute if not the usual teacher). */
export async function setTaughtBy(f: FormData) {
  const u = await requireUser({ perm: 'attendance' }), cls = num(f, 'class_id'), day = str(f, 'day');
  await done(`/attendance?class=${cls}&day=${isDate(day) ? day : today()}`, async () => {
    if (!mayClass(u, cls)) throw new UserError('This is not one of your classes');
    if (!isDate(day) || day > today()) throw new UserError('Choose today or an earlier date');
    const tid = num(f, 'teacher_id') || null;
    await tenant(u.institute_id, async (q) => {
      if (tid && !(await q('SELECT 1 FROM teacher WHERE id=$1', [tid])).length) throw new UserError('Teacher not found');
      await q(`INSERT INTO class_held (institute_id, class_id, day, status, teacher_id, recorded_by) VALUES ($1,$2,$3,'held',$4,$5)
        ON CONFLICT (class_id, day) DO UPDATE SET status='held', teacher_id=EXCLUDED.teacher_id, note=NULL, recorded_by=EXCLUDED.recorded_by, updated_at=now()`, [u.institute_id, cls, day, tid, u.id]);
    });
    return 'Saved: class held';
  });
}
export async function cancelClass(f: FormData) {
  const u = await requireUser({ perm: 'attendance' }), cls = num(f, 'class_id'), day = str(f, 'day');
  await done(`/attendance?class=${cls}&day=${isDate(day) ? day : today()}`, async () => {
    if (!mayClass(u, cls)) throw new UserError('This is not one of your classes');
    if (!isDate(day)) throw new UserError('Choose the day');
    const reason = str(f, 'reason').slice(0, 200);
    if (reason.length < 3) throw new UserError('Write why the class is cancelled');
    return tenant(u.institute_id, async (q) => {
      if ((await q('SELECT 1 FROM attendance WHERE class_id=$1 AND day=$2 LIMIT 1', [cls, day])).length) throw new UserError('Attendance is already marked for this day, so the class was held');
      const [c] = await q('SELECT name FROM class WHERE id=$1', [cls]);
      await q(`INSERT INTO class_held (institute_id, class_id, day, status, note, recorded_by) VALUES ($1,$2,$3,'cancelled',$4,$5)
        ON CONFLICT (class_id, day) DO UPDATE SET status='cancelled', note=EXCLUDED.note, teacher_id=NULL, recorded_by=EXCLUDED.recorded_by, updated_at=now()`, [u.institute_id, cls, day, reason, u.id]);
      let n = 0;
      if (f.get('notify') === 'on' && day >= today()) {
        const kids = await q("SELECT e.student_id FROM enrolment e JOIN student s ON s.id=e.student_id WHERE e.class_id=$1 AND e.active AND e.status='active' AND s.active", [cls]);
        const time = (await q(`SELECT to_char(starts,'HH24:MI') AS starts, to_char(ends,'HH24:MI') AS ends FROM class_session WHERE class_id=$1 AND weekday=extract(isodow FROM $2::date) ORDER BY starts`, [cls, day])).map(span).join(', ');
        for (const k of kids) n += await queue(q, k.student_id, 'cancelled', `cancel:${cls}:${day}:${k.student_id}`, { cls: c.name, date: day, time, text: { en: reason } });
      }
      return `Class marked as cancelled${n ? `. ${n} message${n === 1 ? '' : 's'} to parents queued` : ''}`;
    });
  });
}
export async function undoCancel(f: FormData) {
  const u = await requireUser({ perm: 'attendance' }), cls = num(f, 'class_id'), day = str(f, 'day');
  await done(`/attendance?class=${cls}&day=${isDate(day) ? day : today()}`, async () => {
    if (!mayClass(u, cls)) throw new UserError('This is not one of your classes');
    await tenant(u.institute_id, (q) => q("DELETE FROM class_held WHERE class_id=$1 AND day=$2 AND status='cancelled'", [cls, day]));
    return 'The class is no longer marked as cancelled';
  });
}

import Link from 'next/link';
import { Suspense } from 'react';
import { can, type User } from '@/lib/auth';
import { tenant } from '@/lib/db';
import { SCOPE_STUDENTS, type Scope } from '@/lib/lms';
import { loadStatus, LMS_PLAN } from '@/lib/plans';
import { today } from '@/lib/util';
import { baseUrl } from '@/lib/receipt-link';
import { deleteLessonPopup, deleteModulePopup, saveLessonPopup, saveModulePopup } from './lms-actions';
import { ActionForm, ModalButton } from './modal';
import { fmtDay } from './course-ui';
import { Icon } from './icons';
import { Avatar } from './student-ui';
import { Empty, Field, Kpi } from './ui';

type T = (s: string) => string;
const kb = (n: number) => n >= 1048576 ? `${(n / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`;

/** Lessons of a course (all its batches) or a class: modules, lessons, and how far each student has got. */
export async function LessonsBoard({ u, scope, t }: { u: User; scope: Scope; t: T }) {
  const edit = can(u, 'classes.edit'), d0 = today(), [col, v] = 'course_id' in scope ? ['course_id', scope.course_id] : ['class_id', scope.class_id];
  const d = await tenant(u.institute_id, async (q) => {
    const modules = await q(`SELECT id, title FROM lms_module WHERE ${col}=$1 ORDER BY position, id`, [v]);
    const lessons = await q(`SELECT l.id, l.module_id, l.title, l.notes, l.video_url, l.publish_on,
        (SELECT count(*)::int FROM lesson_progress p WHERE p.lesson_id=l.id) AS done,
        COALESCE((SELECT json_agg(json_build_object('id', f.id, 'name', f.name, 'size', f.size) ORDER BY f.id) FROM lesson_file f WHERE f.lesson_id=l.id), '[]') AS files
      FROM lesson l JOIN lms_module m ON m.id=l.module_id WHERE m.${col}=$1 ORDER BY l.publish_on, l.id`, [v]);
    const students = await q(`SELECT x.*, (SELECT count(*)::int FROM lesson_progress p JOIN lesson l ON l.id=p.lesson_id JOIN lms_module m ON m.id=l.module_id
        WHERE p.student_id=x.id AND m.${col}=$1 AND l.publish_on <= $2) AS done,
        (SELECT max(p.done_at) FROM lesson_progress p JOIN lesson l ON l.id=p.lesson_id JOIN lms_module m ON m.id=l.module_id WHERE p.student_id=x.id AND m.${col}=$1) AS last
      FROM (${SCOPE_STUDENTS(scope)}) x ORDER BY x.name`, [v, d0]);
    return { modules, lessons, students, lms: (await loadStatus(q, u.institute_id)).plan.lms };
  });
  if (!d.lms) return <Empty icon="lock" title={t('Lessons are not in your plan')} text={t(LMS_PLAN)}>{u.role === 'owner' && <Link className="btn" href="/billing">{t('Choose a plan')}</Link>}</Empty>;
  const portal = `${await baseUrl()}/portal`;
  const open = d.lessons.filter((l) => l.publish_on <= d0), n = d.students.length;
  const avg = n && open.length ? Math.round(d.students.reduce((a, s) => a + s.done, 0) * 100 / (n * open.length)) : 0;
  const hid = <input type="hidden" name={col} value={v} />;
  const M = { submit: t('Save'), cancel: t('Cancel'), saving: t('Saving…') };
  const lessonForm = (l?: any) => <ActionForm action={saveLessonPopup} submit={l ? t('Save changes') : t('Add lesson')} cancel={M.cancel} saving={M.saving}>
    {hid}{l && <input type="hidden" name="id" value={l.id} />}
    <div className="cgrid">
      <div className="span2"><Field label={t('Lesson title')}><input name="title" required maxLength={150} defaultValue={l?.title} placeholder={t('e.g. Newton’s laws: worked examples')} /></Field></div>
      <Field label={t('Module')}><select name="module_id" required defaultValue={l?.module_id ?? d.modules[d.modules.length - 1]?.id}>{d.modules.map((m) => <option key={m.id} value={m.id}>{m.title}</option>)}</select></Field>
      <Field label={t('Opens for students on')} hint={t('A later date keeps it hidden until then.')}><input name="publish_on" type="date" required defaultValue={l?.publish_on ?? d0} /></Field>
      <div className="span2"><Field label={t('Video link')} hint={t('YouTube (unlisted is best), Vimeo or Google Drive. It plays inside the lesson.')}><input name="video_url" type="url" maxLength={500} defaultValue={l?.video_url ?? ''} placeholder="https://youtu.be/…" /></Field></div>
      <div className="span2"><Field label={t('Notes for students')}><textarea name="notes" rows={5} maxLength={20000} defaultValue={l?.notes ?? ''} placeholder={t('What to study, homework, page numbers…')} /></Field></div>
      {l?.files.length > 0 && <div className="span2 field"><span>{t('Files')}</span><ul className="lfiles">{l.files.map((f: any) => <li key={f.id}><Icon name="file" /><a href={`/lesson-file/${f.id}`} target="_blank" rel="noreferrer">{f.name}</a> <small className="muted">{kb(f.size)}</small>
        <label className="check sm"><input type="checkbox" name="remove_file" value={f.id} />{t('Remove')}</label></li>)}</ul></div>}
      <div className="span2"><Field label={t('Add PDF notes or past papers')} hint={t('Up to 5 PDFs a lesson, 10 MB each. Only students in this class can open them.')}><input name="files" type="file" accept="application/pdf,.pdf" multiple /></Field></div>
      {n > 0 && <label className="toggle-row span2"><input type="checkbox" name="notify" defaultChecked={!l} /><span><b>{t('Tell students and parents')}</b><small>{t('A message with the portal link goes out by WhatsApp, SMS or email, as set for each student. Only for lessons that open today or earlier.')}</small></span></label>}
    </div>
  </ActionForm>;
  return <>
    {edit && <div className="phead-actions lms-actions"><Suspense>
      <ModalButton variant={d.modules.length ? 'secondary' : undefined} label={t('Add module')} icon={<Icon name="layers" />} title={t('Add module')} sub={t('A group of lessons, e.g. Week 1 or Unit 2: Algebra.')} openParam="module">
        <ActionForm action={saveModulePopup} submit={t('Add module')} cancel={M.cancel} saving={M.saving}>{hid}
          <Field label={t('Module name')}><input name="title" required maxLength={120} placeholder={t('e.g. Week 1')} autoFocus /></Field></ActionForm>
      </ModalButton>
      {d.modules.length > 0 && <ModalButton label={t('Add lesson')} icon={<Icon name="plus" />} title={t('Add lesson')} sub={t('A video, notes and PDFs. Students open it in the student portal.')} openParam="lesson">{lessonForm()}</ModalButton>}
    </Suspense></div>}
    <div className="kpis">
      <Kpi icon="play" label={t('Lessons open')} value={open.length} foot={d.lessons.length > open.length ? <small className="muted">{d.lessons.length - open.length} {t('scheduled')}</small> : undefined} />
      <Kpi icon="layers" label={t('Modules')} value={d.modules.length} />
      <Kpi icon="users" label={t('Students')} value={n} />
      <Kpi icon="chart" label={t('Average progress')} value={`${avg}%`} tone={avg >= 60 ? 'good' : ''} />
    </div>
    {d.modules.length === 0 ? <Empty icon="layers" title={t('No lessons yet')} text={t('Start with a module such as “Week 1”, then add lessons with a video, notes and PDFs.')} /> :
    <div className="lms-grid">
      <div className="lms-mods">{d.modules.map((m, mi) => {
        const ls = d.lessons.filter((l) => l.module_id === m.id);
        return <section key={m.id} className="card lmod">
          <div className="card-head"><h2><span className="lnum">{mi + 1}</span>{m.title}</h2>
            {edit && <span className="row"><Suspense>
              <ModalButton variant="secondary" label={t('Rename')} icon={<Icon name="edit" />} title={t('Rename module')}>
                <ActionForm action={saveModulePopup} submit={t('Save')} cancel={M.cancel} saving={M.saving}>{hid}<input type="hidden" name="id" value={m.id} />
                  <Field label={t('Module name')}><input name="title" required maxLength={120} defaultValue={m.title} /></Field></ActionForm></ModalButton>
              <ModalButton variant="secondary" label={t('Delete')} icon={<Icon name="trash" />} title={t('Delete module')}>
                <ActionForm action={deleteModulePopup} submit={t('Delete module')} cancel={M.cancel} saving={M.saving}>{hid}<input type="hidden" name="id" value={m.id} />
                  <p className="muted">{ls.length ? `${t('Its lessons, files and student progress are deleted too')} (${ls.length}).` : t('The module has no lessons.')}</p></ActionForm></ModalButton>
            </Suspense></span>}</div>
          {ls.length === 0 ? <p className="muted small">{t('No lessons in this module yet.')}</p> : <ul className="llist">{ls.map((l) => {
            const later = l.publish_on > d0, pct = n ? Math.round((100 * l.done) / n) : 0;
            return <li key={l.id}>
              <span className={`lico ${later ? 'later' : ''}`}><Icon name={l.video_url ? 'play' : 'file'} /></span>
              <span className="lmain"><b>{l.title}</b><small>{later ? <span className="badge warn">{t('Opens')} {fmtDay(l.publish_on)}</span> : fmtDay(l.publish_on)}
                {l.video_url && ` · ${t('Video')}`}{l.files.length > 0 && ` · ${l.files.length} PDF`}{l.notes && ` · ${t('Notes')}`}</small></span>
              {!later && n > 0 && <span className="lprog" title={`${l.done} / ${n}`}><span className="hbar"><i style={{ width: `${pct}%` }} /></span><small>{l.done} {t('of')} {n} {t('finished')}</small></span>}
              {edit && <span className="row lacts"><Suspense>
                <ModalButton variant="secondary" label={t('Edit')} icon={<Icon name="edit" />} title={t('Edit lesson')}>{lessonForm(l)}</ModalButton>
                <ModalButton variant="secondary" label={t('Delete')} icon={<Icon name="trash" />} title={t('Delete lesson')}>
                  <ActionForm action={deleteLessonPopup} submit={t('Delete lesson')} cancel={M.cancel} saving={M.saving}>{hid}<input type="hidden" name="id" value={l.id} />
                    <p className="muted">{t('Students can no longer open it. Its files and progress are deleted.')}</p></ActionForm></ModalButton>
              </Suspense></span>}
            </li>;
          })}</ul>}
        </section>;
      })}</div>
      <section className="card lms-side"><div className="card-head"><h2>{t('Student progress')}</h2><span className="muted small">{open.length} {open.length === 1 ? t('lesson open') : t('lessons open')}</span></div>
        {n === 0 ? <p className="muted small">{t('No students yet.')}</p> : <ul className="roster">{d.students.map((s) => {
          const pct = open.length ? Math.round((100 * s.done) / open.length) : 0;
          return <li key={s.id}><Link href={`/students/${s.id}`} className="who"><Avatar name={s.name} size={32} /><span><b>{s.name}</b>
            <small>{s.done} / {open.length}{s.last ? ` · ${t('last')} ${fmtDay(new Date(s.last).toISOString().slice(0, 10))}` : ` · ${t('not started')}`}</small></span></Link>
            <span className="minibar" title={`${pct}%`}><i style={{ width: `${pct}%` }} /><em>{pct}%</em></span></li>;
        })}</ul>}
        <p className="muted small">{t('Students and parents sign in at')} <a href={portal} target="_blank" rel="noreferrer"><b>{portal}</b></a> {t('with the mobile number or email saved for the student.')}</p>
      </section>
    </div>}
  </>;
}

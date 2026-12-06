import Link from 'next/link';
import { notFound } from 'next/navigation';
import { can, requireUser } from '@/lib/auth';
import { tenant } from '@/lib/db';
import { getT } from '@/lib/i18n';
import { SESSIONS_SQL, summary } from '@/lib/schedule';
import { today } from '@/lib/util';
import { assignClass, giveLogin, linkLogin, setOwnOnly, unassignClass, unlinkLogin } from '../../../teacher-actions';
import { Icon } from '../../../icons';
import { Avatar, grad } from '../../../student-ui';
import { Timetable } from '../../../timetable';
import { Field, Kpi, Notice, type SP } from '../../../ui';

export default async function Page({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: SP }) {
  const u = await requireUser({ perm: 'teachers' }), { t, lang } = await getT(), sp = await searchParams, id = Number((await params).id) || 0, edit = can(u, 'teachers.edit');
  const month = today().slice(0, 7) + '-01';
  const d = await tenant(u.institute_id, async (q) => {
    const [x] = await q('SELECT t.*, a.email AS login_email, a.active AS login_active FROM teacher t LEFT JOIN app_user a ON a.id=t.user_id WHERE t.id=$1', [id]);
    if (!x) return null;
    return {
      x,
      classes: await q(`SELECT c.id, c.name, c.course_id, c.active, ${SESSIONS_SQL('c')} AS sessions,
          (SELECT count(*)::int FROM enrolment e WHERE e.class_id=c.id AND e.active AND e.status='active') AS n
        FROM class_teacher ct JOIN class c ON c.id=ct.class_id WHERE ct.teacher_id=$1 ORDER BY c.active DESC, c.name`, [id]),
      free: await q('SELECT c.id, c.name FROM class c WHERE c.active AND NOT EXISTS (SELECT 1 FROM class_teacher ct WHERE ct.class_id=c.id AND ct.teacher_id=$1) ORDER BY c.name', [id]),
      log: await q(`SELECT h.day, h.status, h.extra, h.note, c.name AS cls, c.id AS class_id, (h.teacher_id IS NOT NULL AND h.teacher_id<>$1) AS other
        FROM class_held h JOIN class c ON c.id=h.class_id
        WHERE (h.teacher_id=$1 OR EXISTS (SELECT 1 FROM class_teacher ct WHERE ct.class_id=h.class_id AND ct.teacher_id=$1))
          AND h.day >= $2::date - interval '2 months' ORDER BY h.day DESC LIMIT 40`, [id, month]),
      counts: (await q(`SELECT count(*) FILTER (WHERE h.status='held' AND h.teacher_id=$1)::int AS held,
          count(*) FILTER (WHERE h.status='held' AND h.teacher_id=$1 AND h.extra)::int AS extra,
          count(*) FILTER (WHERE h.status='cancelled')::int AS cancelled
        FROM class_held h WHERE h.day >= $2::date AND (h.teacher_id=$1 OR EXISTS (SELECT 1 FROM class_teacher ct WHERE ct.class_id=h.class_id AND ct.teacher_id=$1))`, [id, month]))[0],
      subs: (await q(`SELECT count(*)::int AS n FROM class_held h WHERE h.day >= $2::date AND h.status='held' AND h.teacher_id<>$1
          AND EXISTS (SELECT 1 FROM class_teacher ct WHERE ct.class_id=h.class_id AND ct.teacher_id=$1)`, [id, month]))[0].n,
      staff: edit ? await q("SELECT a.id, a.name, a.email FROM app_user a WHERE a.role='staff' AND a.active AND NOT EXISTS (SELECT 1 FROM teacher t WHERE t.user_id=a.id) ORDER BY a.name") : [],
    };
  });
  if (!d) notFound();
  const { x } = d, dow = ((new Date(today() + 'T00:00:00').getDay() + 6) % 7) + 1;
  const slots = d.classes.filter((c) => c.active).flatMap((c) => c.sessions.map((s: any) => ({ ...s, title: c.name, sub: `${c.n} ${t('students')}`, href: c.course_id ? `/courses/${c.course_id}/batch/${c.id}` : `/classes/${c.id}` })));
  const hours = slots.reduce((a, s) => { const [h1, m1] = s.starts.split(':').map(Number), [h2, m2] = s.ends.split(':').map(Number); return a + (h2 * 60 + m2 - h1 * 60 - m1) / 60; }, 0);
  const back = `/teachers/${id}`;
  return <>
    <Link href="/teachers" className="backlink"><Icon name="back" />{t('Teachers')}</Link>
    <Notice sp={sp} />
    <section className="hero card">
      <div className="hero-main"><Avatar name={x.name} size={64} />
        <div className="hero-txt"><div className="row"><h1>{x.name}</h1>{!x.active && <span className="badge">{t('Inactive')}</span>}{x.user_id && <span className="badge good">{t('Has a login')}</span>}</div>
          <p className="muted">{x.subjects || t('No subjects yet')}{x.qualifications ? ` · ${x.qualifications}` : ''}</p>
          <div className="chips">{x.phone && <a className="chip" href={`tel:${x.phone}`}><Icon name="phone" />{x.phone}</a>}
            {(x.whatsapp || x.phone) && <a className="chip" href={`https://wa.me/${(x.whatsapp || x.phone).replace('+', '')}`} target="_blank" rel="noopener"><Icon name="chat" />WhatsApp</a>}
            {x.email && <a className="chip" href={`mailto:${x.email}`}><Icon name="mail" />{x.email}</a>}</div></div></div>
      {edit && <div className="hero-actions"><Link className="btn secondary" href={`/teachers/${id}/edit`}><Icon name="edit" />{t('Edit')}</Link></div>}
    </section>
    <div className="kpis kpis4">
      <Kpi icon="book" label={t('Classes')} value={String(d.classes.filter((c) => c.active).length)} foot={<small className="muted">{slots.length} {t('a week')} · {Math.round(hours * 10) / 10} {t('hours')}</small>} />
      <Kpi icon="check" label={t('Held this month')} value={String(d.counts.held)} tone="good" foot={d.counts.extra ? <small className="muted">{d.counts.extra} {t('extra')}</small> : undefined} />
      <Kpi icon="alert" label={t('Cancelled this month')} value={String(d.counts.cancelled)} tone={d.counts.cancelled ? 'bad' : ''} />
      <Kpi icon="users" label={t('Taken by others')} value={String(d.subs)} foot={<small className="muted">{t('substitute classes this month')}</small>} />
    </div>
    <section className="card"><div className="card-head"><h2>{t('Weekly timetable')}</h2></div>
      <Timetable slots={slots} lang={lang} todayDow={dow} empty={t('No class times yet. Give the teacher a class below.')} /></section>
    <div className="two-col wide-left">
      <section className="card"><div className="card-head"><h2>{t('Classes')}</h2><span className="muted small">{d.classes.length}</span></div>
        {d.classes.length === 0 ? <p className="muted">{t('No classes yet.')}</p> : <ul className="roster">{d.classes.map((c) =>
          <li key={c.id} className={c.active ? '' : 'dim'}><Link href={c.course_id ? `/courses/${c.course_id}/batch/${c.id}` : `/classes/${c.id}`} className="who"><span className="ctile sm" style={{ background: grad(c.name) }}><Icon name={c.course_id ? 'grad' : 'book'} /></span>
            <span><b>{c.name}</b><small>{summary(c.sessions, lang) || t('No class times')} · {c.n} {t('students')}</small></span></Link>
            {edit && <form action={unassignClass}><input type="hidden" name="teacher_id" value={id} /><input type="hidden" name="class_id" value={c.id} /><input type="hidden" name="back" value={back} />
              <button className="linkbtn danger-text">{t('Remove')}</button></form>}</li>)}</ul>}
        {edit && d.free.length > 0 && <form action={assignClass} className="assignrow"><input type="hidden" name="teacher_id" value={id} /><input type="hidden" name="back" value={back} />
          <select name="class_id" required defaultValue="" aria-label={t('Class')}><option value="" disabled>{t('Give a class…')}</option>{d.free.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select>
          <label className="check small"><input type="checkbox" name="anyway" />{t('Assign anyway if times overlap')}</label>
          <button className="sm"><Icon name="plus" />{t('Give class')}</button></form>}
      </section>
      <div className="colstack">
        {edit && <section className="card"><div className="card-head"><h2>{t('App login')}</h2></div>
          {x.user_id ? <>
            <p>{t('Signs in with')} <b>{x.login_email}</b>{!x.login_active && <span className="badge"> {t('switched off')}</span>}</p>
            <form action={setOwnOnly} className="row"><input type="hidden" name="teacher_id" value={id} />
              <label className="check"><input type="checkbox" name="own_only" defaultChecked={x.own_only} />{t('Sees only their own classes and students')}</label><button className="secondary sm">{t('Save')}</button></form>
            <p className="muted small">{t('What they can do is set by their role in Team & roles (Teacher: see students and classes, mark attendance).')}</p>
            <form action={unlinkLogin}><input type="hidden" name="teacher_id" value={id} /><button className="linkbtn danger-text">{t('Remove login from teacher')}</button></form>
          </> : <>
            <form action={giveLogin} className="stackform"><input type="hidden" name="teacher_id" value={id} />
              <p className="muted small">{t('The teacher signs in to see their timetable and mark attendance for their classes.')}</p>
              <Field label={t('Email to sign in with')}><input name="email" type="email" required defaultValue={x.email ?? ''} /></Field>
              <Field label={t('Password')} hint={t('At least 8 characters. Share it with the teacher.')}><input name="password" type="text" required minLength={8} autoComplete="off" /></Field>
              <button><Icon name="lock" />{t('Give login')}</button></form>
            {d.staff.length > 0 && <details className="linkexisting"><summary className="linkbtn">{t('Or link an existing staff login')}</summary>
              <form action={linkLogin} className="row"><input type="hidden" name="teacher_id" value={id} />
                <select name="user_id" required defaultValue="" aria-label={t('Staff')}><option value="" disabled>{t('Choose…')}</option>{d.staff.map((s) => <option key={s.id} value={s.id}>{s.name} · {s.email}</option>)}</select>
                <button className="secondary sm">{t('Link')}</button></form></details>}
          </>}</section>}
        {edit && (x.nic || x.bank || x.notes) && <section className="card"><div className="card-head"><h2>{t('Private details')}</h2></div>
          {x.nic && <p className="small"><span className="muted">{t('NIC')}:</span> {x.nic}</p>}
          {x.bank && <p className="small"><span className="muted">{t('Bank account (for payments)')}:</span> {x.bank}</p>}
          {x.notes && <p className="small"><span className="muted">{t('Notes')}:</span> {x.notes}</p>}</section>}
      </div>
    </div>
    <section className="card"><div className="card-head"><h2>{t('Class log')}</h2><span className="muted small">{t('Last 2 months')}</span></div>
      {d.log.length === 0 ? <p className="muted">{t('Classes appear here when attendance is marked or a class is cancelled.')}</p> :
        <ul className="heldlog">{d.log.map((h, i) => <li key={i}>
          <span className="hday">{new Date(h.day + 'T00:00:00').toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' })}</span>
          <span className="hcls"><b>{h.cls}</b>{h.note && <small className="muted">{h.note}</small>}</span>
          <span className={`badge ${h.status === 'cancelled' ? 'bad' : h.other ? 'warn' : 'good'}`}>{h.status === 'cancelled' ? t('Cancelled') : h.other ? t('Taken by another teacher') : h.extra ? t('Extra class') : t('Held')}</span>
        </li>)}</ul>}</section>
  </>;
}

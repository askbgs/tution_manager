import Link from 'next/link';
import { Suspense } from 'react';
import { notFound } from 'next/navigation';
import { can, mayClass, requireUser } from '@/lib/auth';
import { ClassTeachers } from '../../../../../class-teachers';
import { tenant } from '@/lib/db';
import { getT } from '@/lib/i18n';
import { monthsPassed } from '@/lib/courses';
import { DAYS, SESSIONS_SQL, span, toSlots } from '@/lib/schedule';
import { money, today } from '@/lib/util';
import { sendTimetable } from '../../../../../actions';
import { closeBatchPopup, dropCourse, enrolCoursePopup, moveCourse, payCourse, saveBatchPopup, saveBatchTimesPopup } from '../../../../../course-actions';
import { assignClassPopup } from '../../../../../teacher-actions';
import { ActionForm, ModalButton } from '../../../../../modal';
import { ScheduleEditor } from '../../../../../schedule-editor';
import { batchState, fmtDay, STATE_LABEL, STATE_TONE } from '../../../../../course-ui';
import { Icon } from '../../../../../icons';
import { Avatar } from '../../../../../student-ui';
import { Field, Kpi, Notice, type SP } from '../../../../../ui';

export default async function Page({ params, searchParams }: { params: Promise<{ id: string; bid: string }>; searchParams: SP }) {
  const u = await requireUser({ perm: 'classes' }), { t, lang } = await getT(), p = await params, cid = Number(p.id) || 0, bid = Number(p.bid) || 0;
  const edit = can(u, 'classes.edit'), fees = can(u, 'fees'), collect = can(u, 'fees.collect'), d0 = today();
  const d = await tenant(u.institute_id, async (q) => {
    const [b] = await q(`SELECT c.*, ${SESSIONS_SQL('c')} AS sessions FROM class c WHERE c.id=$1 AND c.course_id=$2`, [bid, cid]);
    if (!b) return null;
    return {
      b, k: (await q('SELECT * FROM course WHERE id=$1', [cid]))[0],
      roster: await q(`SELECT s.id, s.name, s.code, s.parent_phone, e.plan, e.status, e.joined_on, e.ended_on, e.discount_note, e.reg_fee_cents, e.monthly_cents, e.full_cents,
          COALESCE(sum(ib.amount_cents),0)::bigint AS billed, COALESCE(sum(ib.paid_cents),0)::bigint AS paid,
          COALESCE(sum(ib.balance_cents) FILTER (WHERE ib.due_date < $2),0)::bigint AS overdue,
          (SELECT round(100.0*count(*) FILTER (WHERE a.present)/NULLIF(count(*),0)) FROM attendance a WHERE a.student_id=s.id AND a.class_id=$1) AS att
        FROM enrolment e JOIN student s ON s.id=e.student_id LEFT JOIN invoice_balance ib ON ib.student_id=e.student_id AND ib.class_id=e.class_id
        WHERE e.class_id=$1 GROUP BY s.id, s.code, e.plan, e.status, e.joined_on, e.ended_on, e.discount_note, e.reg_fee_cents, e.monthly_cents, e.full_cents
        ORDER BY (e.status IN ('active','completed')) DESC, s.name`, [bid, d0]),
      outside: await q(`SELECT id, name FROM student s WHERE active AND NOT EXISTS (SELECT 1 FROM enrolment e WHERE e.student_id=s.id AND e.class_id=$1 AND e.status='active') ORDER BY name`, [bid]),
      others: await q('SELECT id, name, starts_on, seats, active FROM class WHERE course_id=$1 AND id<>$2 AND active ORDER BY starts_on', [cid, bid]),
      teachers: can(u, 'teachers.edit') ? await q('SELECT t.id, t.name FROM teacher t WHERE t.active AND NOT EXISTS (SELECT 1 FROM class_teacher ct WHERE ct.class_id=$1 AND ct.teacher_id=t.id) ORDER BY t.name', [bid]) : [],
      anyTeacher: (await q('SELECT 1 FROM teacher LIMIT 1')).length > 0,
    };
  });
  if (!d || !d.k || !mayClass(u, bid)) notFound();
  const { b, k } = d, st = batchState(b, k.months), label = b.name.startsWith(k.name + ' · ') ? b.name.slice(k.name.length + 3) : b.name;
  const now = d.roster.filter((r) => r.status === 'active' || r.status === 'completed'), past = d.roster.filter((r) => r.status === 'dropped' || r.status === 'moved');
  const passed = monthsPassed(b.starts_on, d0, k.months), full = k.full_cents ?? k.monthly_cents * k.months, open = st.state === 'upcoming' || st.state === 'running';
  const others = d.others.filter((o) => batchState(o, k.months).state !== 'ended');
  const sum = (key: string) => now.reduce((a, r) => a + Number(r[key]), 0);
  const back = `/courses/${cid}/batch/${bid}`, hid = (sid: number) => <><input type="hidden" name="class_id" value={bid} /><input type="hidden" name="course_id" value={cid} /><input type="hidden" name="student_id" value={sid} /></>;
  const STATUS: Record<string, [string, string]> = { active: [t('Studying'), 'good'], completed: [t('Completed'), 'info'], dropped: [t('Left'), 'bad'], moved: [t('Moved'), ''] };
  return <>
    <Link href={`/courses/${cid}`} className="backlink"><Icon name="back" />{k.name}</Link>
    <Notice sp={await searchParams} />
    <section className="hero card">
      <div className="hero-main"><span className="ctile xl batchtile"><b>{st.state === 'running' ? st.month : st.state === 'upcoming' ? '0' : k.months}</b><small>/ {k.months}</small></span>
        <div className="hero-txt"><div className="row"><h1>{label}</h1><span className={`badge ${STATE_TONE[st.state]}`}>{t(STATE_LABEL[st.state])}</span></div>
          <p className="muted">{k.name} · {fmtDay(b.starts_on)} – {fmtDay(st.ends)}{st.state === 'running' ? ` · ${t('Month')} ${st.month} ${t('of')} ${k.months}` : ''}</p>
          {b.sessions.length > 0 ? <div className="times">{b.sessions.map((s: any, i: number) => <span key={i} className="time"><b>{DAYS[lang][s.weekday - 1]}</b>{span(s)}</span>)}</div>
            : <p className="muted small">{t('No class times yet.')}</p>}</div></div>
      <div className="hero-actions"><Suspense>
        {can(u, 'attendance') && b.active && <Link className="btn" href={`/attendance?class=${bid}`}><Icon name="check" />{t('Mark attendance')}</Link>}
        <Link className="btn secondary" href={`/courses/${cid}/lessons`}><Icon name="play" />{t('Lessons')}</Link>
        {edit && open && <ModalButton label={t('Enrol student')} icon={<Icon name="userplus" />} title={t('Enrol a student')} sub={b.seats ? `${Math.max(0, b.seats - now.length)} ${t('seats left')}` : undefined} openParam="enrol">
          {b.seats && now.length >= b.seats ? <div className="dlg-body"><p className="muted">{t('The batch is full.')}</p></div> : d.outside.length === 0 ? <div className="dlg-body"><p className="muted">{t('Every active student is already in this batch.')} <Link href="/students?add=1">{t('Add student')}</Link></p></div> :
          <ActionForm action={enrolCoursePopup} submit={t('Enrol')} cancel={t('Cancel')} saving={t('Saving…')}><input type="hidden" name="class_id" value={bid} /><input type="hidden" name="course_id" value={cid} />
            <div className="stackform">
            <Field label={t('Student')}><select name="student_id" required defaultValue=""><option value="" disabled>{t('Choose a student')}</option>{d.outside.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select></Field>
            <fieldset className="plans2"><legend>{t('How they pay')}</legend>
              <label className="planpick"><input type="radio" name="plan" value="monthly" defaultChecked /><span><b>{t('Monthly')}</b><small>{money(k.monthly_cents)} × {k.months}{k.reg_fee_cents ? ` + ${money(k.reg_fee_cents)} ${t('registration')}` : ''}</small></span></label>
              <label className="planpick"><input type="radio" name="plan" value="full" /><span><b>{t('Full upfront')}</b><small>{money(full)}{k.full_cents && k.full_cents < k.monthly_cents * k.months ? ` · ${t('saves')} ${money(k.monthly_cents * k.months - k.full_cents)}` : ''}{k.reg_fee_cents ? ` + ${money(k.reg_fee_cents)} ${t('registration')}` : ''}</small></span></label>
            </fieldset>
            {passed > 0 && st.state === 'running' && <fieldset className="plans2"><legend>{t('This batch started')} {passed} {passed === 1 ? t('month ago') : t('months ago')}</legend>
              <label className="planpick"><input type="radio" name="missed" value="skip" defaultChecked /><span><b>{t('Skip the months already passed')}</b><small>{t('Bill months')} {passed + 1}–{k.months} {t('only')}</small></span></label>
              <label className="planpick"><input type="radio" name="missed" value="all" /><span><b>{t('Charge all months')}</b><small>{t('Past months are due today')}</small></span></label></fieldset>}
            <details className="adjust"><summary className="linkbtn">{t('Discount or waive registration')}</summary>
              {k.reg_fee_cents > 0 && <label className="check"><input type="checkbox" name="waive_reg" />{t('Waive the registration fee')}</label>}
              <Field label={t('Discount on course fees (%)')}><input name="discount" type="number" min={0} max={100} step={1} placeholder="0" /></Field>
              <Field label={t('Reason')} hint={t('Needed for a discount, e.g. sibling or scholarship')}><input name="note" maxLength={200} /></Field></details>
            <label className="check"><input type="checkbox" name="send" defaultChecked />{t('Send the payment plan and class times to the parent')}</label>
            </div></ActionForm>}
        </ModalButton>}
        {can(u, 'teachers.edit') && <ModalButton variant="secondary" label={t('Add teacher')} icon={<Icon name="user" />} title={t('Add teacher')} sub={t('The teacher sees this batch in their timetable and can mark its attendance.')}>
          {d.teachers.length === 0 ? <div className="dlg-body"><p className="muted">{d.anyTeacher ? t('Every active teacher already teaches this batch.') : t('No teachers yet.')} <Link href="/teachers/new">{t('Add a new teacher')}</Link></p></div> :
          <ActionForm action={assignClassPopup} submit={t('Add teacher')} cancel={t('Cancel')} saving={t('Saving…')}><input type="hidden" name="class_id" value={bid} /><input type="hidden" name="back" value={back} />
            <div className="stackform"><Field label={t('Teacher')}><select name="teacher_id" required defaultValue=""><option value="" disabled>{t('Choose…')}</option>{d.teachers.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select></Field>
              <label className="toggle-row"><input type="checkbox" name="anyway" /><span><b>{t('Assign anyway if times overlap')}</b><small>{t('Otherwise a teacher with another class at the same time is not added.')}</small></span></label></div>
          </ActionForm>}
        </ModalButton>}
        {edit && <ModalButton variant="secondary" label={b.sessions.length ? t('Edit class times') : t('Add class times')} icon={<Icon name="clock" />} title={t('Class times')} sub={t('Pick the days, then the start and end time. Add another row for a different time.')}>
          <ActionForm action={saveBatchTimesPopup} submit={t('Save class times')} cancel={t('Cancel')} saving={t('Saving…')}><input type="hidden" name="class_id" value={bid} /><input type="hidden" name="course_id" value={cid} />
            <ScheduleEditor initial={toSlots(b.sessions)} l={{ days: DAYS[lang], start: t('Start time'), end: t('End time'), add: t('Add another time'), remove: t('Remove'),
              none: t('No class times yet. You can add them later.'), pickDay: t('Choose at least one day'), endAfter: t('End time must be after the start time'), weekdays: t('Mon–Fri'), weekend: t('Sat & Sun') }} />
            {now.length > 0 && <label className="toggle-row"><input type="checkbox" name="notify" defaultChecked /><span><b>{t('Tell parents if the times change')}</b><small>{t('The new times go to the parents of every student in this class by WhatsApp, SMS or email.')}</small></span></label>}
          </ActionForm>
        </ModalButton>}
        {edit && <ModalButton variant="secondary" label={t('Edit batch')} icon={<Icon name="edit" />} title={t('Edit batch')}>
          <ActionForm action={saveBatchPopup} submit={t('Save changes')} cancel={t('Cancel')} saving={t('Saving…')}><input type="hidden" name="id" value={bid} /><input type="hidden" name="course_id" value={cid} />
            <div className="cgrid">
              <div className="span2"><Field label={t('Batch name')}><input name="name" required maxLength={60} defaultValue={label} /></Field></div>
              <Field label={t('Start date')} hint={now.length ? t('Changing it moves every unpaid bill to the new dates. Paid bills stay.') : undefined}><input name="starts_on" type="date" required defaultValue={b.starts_on} /></Field>
              <Field label={t('Seats')} hint={t('Optional. Leave empty for no limit')}><input name="seats" type="number" min={1} max={2000} defaultValue={b.seats ?? ''} /></Field>
              {now.length > 0 && <label className="toggle-row span2"><input type="checkbox" name="notify" defaultChecked /><span><b>{t('Tell parents if the start date changes')}</b><small>{t('By WhatsApp, SMS or email, as set for each student.')}</small></span></label>}
            </div>
          </ActionForm>
        </ModalButton>}
        {edit && b.active && <ModalButton variant="secondary" label={t('Complete batch')} icon={<Icon name="check" />} title={t('Complete batch')}>
          <ActionForm action={closeBatchPopup} submit={t('Complete batch')} cancel={t('Cancel')} saving={t('Saving…')}><input type="hidden" name="class_id" value={bid} /><input type="hidden" name="course_id" value={cid} />
            <p className="muted">{st.state === 'ended' ? t('The course has finished. Close the batch to mark everyone as completed.') : t('Closing marks every student as completed and removes the batch from attendance.')}</p>
          </ActionForm>
        </ModalButton>}
        {edit && b.sessions.length > 0 && now.length > 0 && b.active && <form action={sendTimetable}><input type="hidden" name="class_id" value={bid} /><button className="secondary"><Icon name="send" />{t('Send class times to parents')}</button></form>}
      </Suspense></div>
    </section>
    <ClassTeachers u={u} classId={bid} back={`/courses/${cid}/batch/${bid}`} t={t} addElsewhere />
    <div className="kpis">
      <Kpi icon="users" label={t('Students')} value={`${now.length}${b.seats ? ` / ${b.seats}` : ''}`} foot={past.length ? <small className="muted">{past.length} {t('left or moved')}</small> : undefined} />
      {fees && <><Kpi icon="wallet" label={t('Course fees billed')} value={money(sum('billed'))} />
        <Kpi icon="check" label={t('Collected')} value={money(sum('paid'))} tone="good" />
        <Kpi icon="alert" label={t('Overdue')} value={money(sum('overdue'))} tone={sum('overdue') ? 'bad' : ''} /></>}
    </div>
    <section className="card"><div className="card-head"><h2>{t('Students')}</h2>{fees && <span className="muted small">{t('Paid of total course fees')}</span>}</div>
        {now.length === 0 ? <p className="muted">{t('No students in this batch yet.')}</p> : <ul className="croster">{now.map((r) => {
          const pct = Number(r.billed) ? Math.round((100 * Number(r.paid)) / Number(r.billed)) : 0, left = Number(r.billed) - Number(r.paid);
          return <li key={r.id}>
            <div className="crtop"><Link href={`/students/${r.id}`} className="who"><Avatar name={r.name} size={38} /><span><b>{r.name}{r.code && <span className="sid">{r.code}</span>}</b>
              <small>{r.plan === 'full' ? t('Full payment') : t('Monthly')}{r.discount_note ? ` · ${r.discount_note}` : ''}{r.att !== null ? ` · ${t('Attendance')} ${r.att}%` : ''}</small></span></Link>
              <span className={`badge ${STATUS[r.status][1]}`}>{STATUS[r.status][0]}</span></div>
            {fees && <div className="crpay"><span className="hbar"><i style={{ width: `${pct}%` }} /></span>
              <small>{money(r.paid)} {t('of')} {money(r.billed)}{left > 0 ? ` · ${money(left)} ${t('left')}` : ` · ${t('Fully paid')}`}{Number(r.overdue) > 0 && <b className="danger-text"> · {money(r.overdue)} {t('overdue')}</b>}</small></div>}
            {(collect && left > 0 || edit && r.status === 'active') && <div className="cracts">
              {collect && left > 0 && <details><summary className="linkbtn">{t('Record payment')}</summary><form action={payCourse} className="row">{hid(r.id)}<input type="hidden" name="back" value={back} />
                <input name="amount" required inputMode="decimal" defaultValue={(Math.min(left, Number(r.overdue) || left) / 100).toFixed(2)} aria-label={t('Amount (LKR)')} />
                <select name="method" defaultValue="cash" aria-label={t('Paid by')}><option value="cash">{t('Cash')}</option><option value="bank">{t('Bank')}</option><option value="other">{t('Other')}</option></select>
                <button className="sm">{t('Save')}</button></form><small className="muted">{t('Paid towards the oldest bills first. One receipt per bill.')}</small></details>}
              {edit && r.status === 'active' && others.length > 0 && <details><summary className="linkbtn">{t('Move batch')}</summary><form action={moveCourse} className="row">{hid(r.id)}
                <select name="to_class_id" required defaultValue="" aria-label={t('Move to')}><option value="" disabled>{t('Move to…')}</option>{others.map((o) => <option key={o.id} value={o.id}>{o.name.replace(k.name + ' · ', '')} · {fmtDay(o.starts_on)}</option>)}</select>
                <button className="secondary sm">{t('Move')}</button></form><small className="muted">{t('Unpaid months not yet due move to the new batch. No new registration fee.')}</small></details>}
              {edit && r.status === 'active' && <details><summary className="linkbtn danger-text">{t('Leave course')}</summary><form action={dropCourse} className="row">{hid(r.id)}
                <button className="secondary sm danger-text">{t('Confirm: leaves the course')}</button></form><small className="muted">{t('Future unpaid bills are cancelled. Bills already due stay.')}</small></details>}
            </div>}
          </li>;
        })}</ul>}
        {past.length > 0 && <details className="pastlist"><summary className="muted small">{t('Left or moved')} ({past.length})</summary><ul className="roster">{past.map((r) =>
          <li key={r.id}><Link href={`/students/${r.id}`} className="who"><Avatar name={r.name} size={32} /><span><b>{r.name}</b><small>{r.ended_on}{fees ? ` · ${money(r.paid)} ${t('paid')}` : ''}</small></span></Link>
            <span className={`badge ${STATUS[r.status][1]}`}>{STATUS[r.status][0]}</span></li>)}</ul></details>}
      </section></>;
}

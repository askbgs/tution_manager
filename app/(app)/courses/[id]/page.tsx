import Link from 'next/link';
import { Suspense } from 'react';
import { notFound } from 'next/navigation';
import { can, requireUser } from '@/lib/auth';
import { tenant } from '@/lib/db';
import { getT } from '@/lib/i18n';
import { money, today } from '@/lib/util';
import { saveBatchPopup, saveCoursePopup } from '../../../course-actions';
import { ActionForm, ModalButton } from '../../../modal';
import { batchState, fmtDay, STATE_LABEL, STATE_TONE } from '../../../course-ui';
import { Icon } from '../../../icons';
import { grad } from '../../../student-ui';
import { Field, Notice, type SP } from '../../../ui';

const M = { cancel: 'Cancel', saving: 'Saving…' };

export default async function Page({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: SP }) {
  const u = await requireUser({ perm: 'classes' }), { t } = await getT(), id = Number((await params).id) || 0, edit = can(u, 'classes.edit'), fees = can(u, 'fees');
  const d = await tenant(u.institute_id, async (q) => ({
    k: (await q('SELECT * FROM course WHERE id=$1', [id]))[0],
    batches: await q(`SELECT c.id, c.name, c.starts_on, c.seats, c.active, c.schedule,
        (SELECT count(*)::int FROM enrolment e WHERE e.class_id=c.id AND e.status IN ('active','completed')) AS n,
        (SELECT COALESCE(sum(paid_cents),0)::bigint FROM invoice_balance b WHERE b.class_id=c.id) AS paid,
        (SELECT COALESCE(sum(balance_cents),0)::bigint FROM invoice_balance b WHERE b.class_id=c.id AND b.balance_cents>0 AND b.due_date < $2) AS overdue,
        (SELECT count(*)::int FROM enrolment e WHERE e.class_id=c.id AND e.status='dropped') AS dropped
      FROM class c WHERE c.course_id=$1 ORDER BY c.starts_on DESC`, [id, today()]),
  }));
  if (!d.k) notFound();
  const k = d.k, label = (n: string) => n.startsWith(k.name + ' · ') ? n.slice(k.name.length + 3) : n;
  return <>
    <Link href="/courses" className="backlink"><Icon name="back" />{t('Courses')}</Link>
    <Notice sp={await searchParams} />
    <section className="hero card">
      <div className="hero-main"><span className="ctile xl" style={{ background: grad(k.name) }}><Icon name="grad" /></span>
        <div className="hero-txt"><div className="row"><h1>{k.name}</h1><span className={`badge ${k.active ? 'good' : ''}`}>{t(k.active ? 'Active' : 'Inactive')}</span></div>
          <p className="muted">{k.months} {t('months')}{k.description ? ` · ${k.description}` : ''}</p>
          <div className="chips"><span className="chip">{t('Registration')}: {k.reg_fee_cents ? money(k.reg_fee_cents) : t('None')}</span><span className="chip">{t('Monthly')}: {money(k.monthly_cents)} × {k.months}</span>
            {k.full_cents && <span className="chip">{t('Full price')}: {money(k.full_cents)}</span>}</div></div></div>
      <div className="hero-actions"><Suspense>
        <Link className="btn secondary" href={`/courses/${id}/lessons`}><Icon name="play" />{t('Lessons')}</Link>
        {edit && <><ModalButton variant="secondary" label={t('Edit course')} icon={<Icon name="edit" />} title={t('Edit course and fees')} sub={t('Changed fees apply to new enrolments. Bills already created stay the same.')} openParam="edit">
          <ActionForm action={saveCoursePopup} submit={t('Save changes')} cancel={t(M.cancel)} saving={t(M.saving)}>
            <input type="hidden" name="id" value={id} /><input type="hidden" name="active_shown" value="1" />
            <div className="cgrid">
              <div className="span2"><Field label={t('Course name')}><input name="name" required maxLength={80} defaultValue={k.name} /></Field></div>
              <Field label={t('Length (months)')}><input name="months" type="number" min={1} max={36} required defaultValue={k.months} /></Field>
              <Field label={t('ID letters')} hint={t('2 letters used in student IDs, e.g. DM. Empty: taken from the name')}><input name="code" maxLength={2} pattern="[A-Za-z]{2}" defaultValue={k.code ?? ''} placeholder="DM" style={{ textTransform: 'uppercase' }} /></Field>
              <Field label={t('Registration fee (LKR)')}><input name="reg_fee" inputMode="decimal" defaultValue={(k.reg_fee_cents / 100).toFixed(2)} /></Field>
              <Field label={t('Monthly fee (LKR)')}><input name="monthly" required inputMode="decimal" defaultValue={(k.monthly_cents / 100).toFixed(2)} /></Field>
              <Field label={t('Full course price (LKR)')}><input name="full" inputMode="decimal" defaultValue={k.full_cents ? (k.full_cents / 100).toFixed(2) : ''} /></Field>
              <Field label={t('Description')}><input name="description" maxLength={300} defaultValue={k.description ?? ''} /></Field>
              <label className="toggle-row span2"><input type="checkbox" name="active" defaultChecked={k.active} /><span><b>{t('Open for new batches')}</b></span></label>
            </div>
          </ActionForm>
        </ModalButton>
        <ModalButton label={t('Add batch')} icon={<Icon name="plus" />} title={t('Add batch')} sub={t('A new intake of this course, with its own start date.')} openParam="add">
          <ActionForm action={saveBatchPopup} submit={t('Add batch')} cancel={t(M.cancel)} saving={t(M.saving)}>
            <input type="hidden" name="course_id" value={id} />
            <div className="cgrid">
              <div className="span2"><Field label={t('Batch name')}><input name="name" required maxLength={60} placeholder={t('e.g. January 2027')} autoFocus /></Field></div>
              <Field label={t('Start date')}><input name="starts_on" type="date" required defaultValue={today()} /></Field>
              <Field label={t('Seats')} hint={t('Optional. Leave empty for no limit')}><input name="seats" type="number" min={1} max={2000} /></Field>
            </div>
          </ActionForm>
        </ModalButton></>}</Suspense></div>
    </section>
    <section className="card"><div className="card-head"><h2>{t('Batches')}</h2><span className="muted small">{d.batches.length}</span></div>
        {d.batches.length === 0 ? <p className="muted">{t('No batches yet. Add the first intake.')}</p> : <ul className="batchlist">{d.batches.map((b) => {
          const s = batchState(b, k.months), pct = b.seats ? Math.min(100, Math.round((100 * b.n) / b.seats)) : 0;
          return <li key={b.id}><Link href={`/courses/${id}/batch/${b.id}`} className="bmain">
            <b>{label(b.name)}</b><small>{fmtDay(b.starts_on)} – {fmtDay(s.ends)}{s.state === 'running' ? ` · ${t('Month')} ${s.month} ${t('of')} ${k.months}` : ''}</small>
            <span className="bseats"><span className="hbar"><i style={{ width: `${b.seats ? pct : 100}%` }} /></span><small>{b.n}{b.seats ? ` / ${b.seats}` : ''} {t('students')}{b.dropped ? ` · ${b.dropped} ${t('left')}` : ''}</small></span></Link>
            <span className="bmeta"><span className={`badge ${STATE_TONE[s.state]}`}>{t(STATE_LABEL[s.state])}</span>
              {fees && <small className="muted">{t('Collected')} {money(b.paid)}{b.overdue ? <> · <span className="danger-text">{money(b.overdue)} {t('overdue')}</span></> : null}</small>}</span></li>;
        })}</ul>}</section></>;
}

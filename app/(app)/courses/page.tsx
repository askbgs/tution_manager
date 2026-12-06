import Link from 'next/link';
import { can, requireUser } from '@/lib/auth';
import { tenant } from '@/lib/db';
import { getT } from '@/lib/i18n';
import { money } from '@/lib/util';
const short = (c: number) => money(c).replace('LKR ', '').replace(/\.00$/, '');
import { saveCourse } from '../../course-actions';
import { batchState, fmtDay, STATE_LABEL, STATE_TONE } from '../../course-ui';
import { Icon } from '../../icons';
import { grad } from '../../student-ui';
import { Empty, Field, Notice, PageHead, type SP } from '../../ui';

export default async function Page({ searchParams }: { searchParams: SP }) {
  const u = await requireUser({ perm: 'classes' }), { t } = await getT(), sp = await searchParams, edit = can(u, 'classes.edit');
  const courses = await tenant(u.institute_id, (q) => q(`SELECT k.*,
      COALESCE((SELECT json_agg(json_build_object('id', c.id, 'name', c.name, 'starts_on', c.starts_on, 'active', c.active, 'seats', c.seats,
        'n', (SELECT count(*) FROM enrolment e WHERE e.class_id=c.id AND e.status IN ('active','completed'))) ORDER BY c.starts_on DESC) FROM class c WHERE c.course_id=k.id AND ($1::int[] IS NULL OR c.id = ANY($1))), '[]') AS batches
    FROM course k WHERE ($1::int[] IS NULL OR EXISTS (SELECT 1 FROM class c WHERE c.course_id=k.id AND c.id = ANY($1))) ORDER BY k.active DESC, k.name`, [u.ownClasses]));
  const form = <form action={saveCourse} className="sform"><fieldset className="card"><legend><span className="lico"><Icon name="plus" /></span><span><b>{t('New course')}</b><small>{t('For example a 6-month diploma with a registration fee and a monthly fee')}</small></span></legend>
    <div className="fgrid">
      <Field label={t('Course name')}><input name="name" required maxLength={80} placeholder={t('e.g. English Diploma')} /></Field>
      <Field label={t('Length (months)')}><select name="months" defaultValue="6">{[1, 2, 3, 4, 6, 9, 12, 18, 24].map((m) => <option key={m} value={m}>{m}</option>)}</select></Field>
      <Field label={t('Registration fee (LKR)')} hint={t('One time. 0 for none')}><input name="reg_fee" inputMode="decimal" placeholder="0.00" /></Field>
      <Field label={t('Monthly fee (LKR)')}><input name="monthly" required inputMode="decimal" placeholder="0.00" /></Field>
      <Field label={t('Full course price (LKR)')} hint={t('Optional. A lower price for paying everything at once')}><input name="full" inputMode="decimal" /></Field>
    </div>
    <Field label={t('ID letters')} hint={t('2 letters used in student IDs, e.g. DM. Empty: taken from the name')}><input name="code" maxLength={2} pattern="[A-Za-z]{2}" placeholder="DM" style={{ textTransform: 'uppercase' }} /></Field>
    <Field label={t('Description')}><input name="description" maxLength={300} /></Field>
    <div className="savebar inline"><button><Icon name="check" />{t('Add course')}</button></div></fieldset></form>;
  return <><PageHead title={t('Courses')} sub={t('Fixed-length courses with batches, a registration fee and monthly or full payment')} />
    <Notice sp={sp} />
    {courses.length === 0 ? <><Empty icon="grad" title={t('No courses yet')} text={t('Add a course like "English Diploma, 6 months", then open batches for each intake.')} />{edit && form}</> : <>
      <div className="coursegrid">{courses.map((k) => {
        const live = k.batches.filter((b: any) => b.active), next = [...k.batches].reverse().find((b: any) => batchState(b, k.months).state !== 'completed');
        return <Link key={k.id} href={`/courses/${k.id}`} className={`card coursecard ${k.active ? '' : 'dim'}`}>
          <div className="row"><span className="ctile" style={{ background: grad(k.name) }}><Icon name="grad" /></span><div className="ccname"><b>{k.name}</b><small>{k.months} {t('months')} · LKR{k.active ? '' : ` · ${t('Inactive')}`}</small></div></div>
          <dl className="cfees" title="LKR"><div><dt>{t('Registration')}</dt><dd>{k.reg_fee_cents ? short(k.reg_fee_cents) : '—'}</dd></div><div><dt>{t('Monthly')}</dt><dd>{short(k.monthly_cents)}</dd></div>
            <div><dt>{t('Full price')}</dt><dd>{k.full_cents ? short(k.full_cents) : '—'}</dd></div></dl>
          <div className="cfoot"><span>{live.length} {t('open batches')} · {k.batches.reduce((a: number, b: any) => a + Number(b.n), 0)} {t('students')}</span>
            {next && (() => { const s = batchState(next, k.months); return <span className={`badge ${STATE_TONE[s.state]}`}>{t(STATE_LABEL[s.state])} · {fmtDay(next.starts_on)}</span>; })()}</div>
        </Link>;
      })}</div>
      {edit && <details className="addcourse"><summary className="btn secondary"><Icon name="plus" />{t('New course')}</summary>{form}</details>}
    </>}
  </>;
}

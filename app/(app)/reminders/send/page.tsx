import Link from 'next/link';
import { requireUser } from '@/lib/auth';
import { tenant } from '@/lib/db';
import { getT } from '@/lib/i18n';
import { PLACEHOLDERS } from '@/lib/reminders';
import { today } from '@/lib/util';
import { sendBroadcast } from '../../../message-actions';
import { Icon } from '../../../icons';
import { Submit } from '../../../submit';
import { Field, Notice, PageHead, type SP } from '../../../ui';

export default async function Page({ searchParams }: { searchParams: SP }) {
  const u = await requireUser({ perm: 'reminders' }), { t } = await getT(), sp = await searchParams;
  const d = await tenant(u.institute_id, async (q) => ({
    classes: await q(`SELECT c.id, c.name, (SELECT count(*)::int FROM enrolment e JOIN student s ON s.id=e.student_id WHERE e.class_id=c.id AND e.active AND e.status='active' AND s.active) AS n
      FROM class c WHERE c.active ORDER BY c.course_id IS NOT NULL, c.name`),
    students: await q('SELECT id, name, code, consent FROM student WHERE active ORDER BY name'),
    due: (await q('SELECT count(DISTINCT b.student_id)::int AS n FROM invoice_balance b JOIN student s ON s.id=b.student_id WHERE s.active AND b.balance_cents>0 AND b.due_date<$1', [today()]))[0].n,
    sent: await q('SELECT b.*, a.name AS by FROM broadcast b LEFT JOIN app_user a ON a.id=b.created_by ORDER BY b.id DESC LIMIT 10'),
  }));
  return <div className="formpage"><Link href="/reminders" className="backlink"><Icon name="back" />{t('Reminders')}</Link>
    <PageHead title={t('Send a message to parents')} sub={t('Holidays, exam dates, class changes… sent by each parent\'s chosen ways (WhatsApp, SMS, email).')} />
    <Notice sp={sp} />
    <form action={sendBroadcast} className="sform">
      <fieldset className="card"><legend><span className="lico"><Icon name="users" /></span><span><b>{t('Who gets it')}</b><small>{t('Only parents who agreed to messages')}</small></span></legend>
        <div className="audience">
          <label className="planpick"><input type="radio" name="to" value="all" defaultChecked /><span><b>{t('All active students')}</b><small>{d.students.length} {t('students')}</small></span></label>
          <label className="planpick"><input type="radio" name="to" value="due" /><span><b>{t('Students with overdue fees')}</b><small>{d.due} {t('students')}</small></span></label>
          {d.classes.map((c) => <label key={c.id} className="planpick"><input type="radio" name="to" value={`class:${c.id}`} /><span><b>{c.name}</b><small>{c.n} {t('students')}</small></span></label>)}
          <label className="planpick"><input type="radio" name="to" value="pick" /><span><b>{t('Chosen students')}</b><small>{t('Tick them below')}</small></span></label>
        </div>
        <details className="pickstudents"><summary className="linkbtn">{t('Choose students')}</summary><div className="picklist">{d.students.map((s) =>
          <label key={s.id} className="check"><input type="checkbox" name="student_id" value={s.id} />{s.name}{s.code && <span className="sid">{s.code}</span>}{!s.consent && <small className="muted"> · {t('no consent')}</small>}</label>)}</div></details>
      </fieldset>
      <fieldset className="card"><legend><span className="lico"><Icon name="send" /></span><span><b>{t('Message')}</b><small>{t('Words in curly brackets are filled in for each student')}: {PLACEHOLDERS.filter((p) => ['student', 'student_id', 'parent', 'institute'].includes(p)).map((p) => `{${p}}`).join(' ')}</small></span></legend>
        <Field label="English"><textarea name="text_en" rows={5} required maxLength={700} placeholder={t('Dear parent, classes for {student} are cancelled on Friday for the holiday. - {institute}')} /></Field>
        <Field label="தமிழ்" hint={t('Optional. Parents who chose Tamil get this one; if empty they get the English one.')}><textarea name="text_ta" rows={5} maxLength={700} lang="ta" /></Field>
        <div className="savebar inline"><Submit icon="send" label={t('Send message')} busy={t('Sending…')} /></div></fieldset>
    </form>
    {d.sent.length > 0 && <section className="card"><div className="card-head"><h2>{t('Sent messages')}</h2></div><ul className="roster">{d.sent.map((b) =>
      <li key={b.id}><span className="who"><span><b>{b.audience}</b><small>{new Date(b.created_at).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' })}{b.by ? ` · ${b.by}` : ''} · {b.text_en.slice(0, 90)}{b.text_en.length > 90 ? '…' : ''}</small></span></span>
        <span className="badge info">{b.recipients} {t('parents')}</span></li>)}</ul></section>}
  </div>;
}

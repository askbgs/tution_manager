import { backfillStudentCodes } from '@/lib/codes';
import Link from 'next/link';
import { Suspense } from 'react';
import { createStudent } from '../../actions';
import { ActionForm, ModalButton } from '../../modal';
import { StudentFieldsCompact } from '../../student-form';
import { can, requireUser } from '@/lib/auth';
import { tenant } from '@/lib/db';
import { getT } from '@/lib/i18n';
import { money, today } from '@/lib/util';
import { Icon } from '../../icons';
import { Avatar, ChannelIcons } from '../../student-ui';
import { Notice, type SP } from '../../ui';
export default async function Page({ searchParams }: { searchParams: SP }) {
  const u = await requireUser({ perm: 'students' }), { t } = await getT(), sp = await searchParams;
  const status = ['active', 'inactive', 'all', 'due'].includes(sp.status ?? '') ? sp.status! : 'active', q = (sp.q ?? '').slice(0, 100);
  const d = await tenant(u.institute_id, async (db) => {
    await backfillStudentCodes(db, u.institute_id);
    return {
    counts: (await db(`SELECT count(*) FILTER (WHERE active) AS active, count(*) FILTER (WHERE NOT active) AS inactive, count(*) AS all,
      count(*) FILTER (WHERE EXISTS (SELECT 1 FROM invoice_balance b WHERE b.student_id=s.id AND b.balance_cents>0 AND b.due_date<$1)) AS due FROM student s WHERE ($2::int[] IS NULL OR EXISTS (SELECT 1 FROM enrolment e WHERE e.student_id=s.id AND e.active AND e.class_id = ANY($2)))`, [today(), u.ownClasses]))[0],
    rows: await db(
      `SELECT s.id,s.name,s.code,s.parent_name,s.parent_phone,s.parent_email,s.channel,s.channels,s.consent,s.active,
              COALESCE((SELECT json_agg(c.name ORDER BY c.name) FROM enrolment e JOIN class c ON c.id=e.class_id WHERE e.student_id=s.id AND e.active),'[]') AS classes,
              COALESCE((SELECT sum(balance_cents) FROM invoice_balance b WHERE b.student_id=s.id AND b.balance_cents>0 AND b.due_date<$2),0)::bigint AS overdue
         FROM student s
        WHERE ($1='' OR strpos(lower(s.name||' '||COALESCE(s.parent_name,'')||' '||COALESCE(s.parent_phone,'')||' '||COALESCE(s.code,'')), lower($1))>0)
          AND ($3='all' OR ($3='active' AND s.active) OR ($3='inactive' AND NOT s.active)
               OR ($3='due' AND EXISTS (SELECT 1 FROM invoice_balance b WHERE b.student_id=s.id AND b.balance_cents>0 AND b.due_date<$2)))
          AND ($4::int[] IS NULL OR EXISTS (SELECT 1 FROM enrolment e WHERE e.student_id=s.id AND e.active AND e.class_id = ANY($4)))
        ORDER BY s.active DESC, s.name LIMIT 500`, [q, today(), status, u.ownClasses]),
  }; });
  const tabs = [['active', t('Active')], ['due', t('Fees overdue')], ['inactive', t('Inactive')], ['all', t('All')]];
  const qs = (st: string) => `/students?status=${st}${q ? `&q=${encodeURIComponent(q)}` : ''}`;
  return <>
    <div className="phead"><div><h1>{t('Students')}</h1><p className="sub">{d.counts.active} {t('active')} · {d.counts.all} {t('total')}</p></div>
      {can(u, 'students.edit') && <div className="phead-actions"><a href="/students/import" className="btn secondary"><Icon name="upload" />{t('Import CSV')}</a><Suspense fallback={<a href="/students/new" className="btn"><Icon name="userplus" />{t('Add student')}</a>}>
        <ModalButton label={t('Add student')} icon={<Icon name="userplus" />} title={t('Add student')} sub={t('After saving, enrol the student in a class from the class page.')} openParam="add">
          <ActionForm action={createStudent} submit={t('Add student')} cancel={t('Cancel')} saving={t('Saving…')}><StudentFieldsCompact t={t} /></ActionForm>
        </ModalButton></Suspense></div>}</div>
    <Notice sp={sp} />
    <div className="toolbar">
      <form className="searchbox"><input type="hidden" name="status" value={status} /><Icon name="search" /><input name="q" defaultValue={q} placeholder={t('Search by name, ID, parent or phone')} aria-label={t('Search')} /><button className="secondary">{t('Search')}</button></form>
      <div className="seg" role="tablist">{tabs.map(([k, l]) => <Link key={k} href={qs(k)} className={status === k ? 'on' : ''} role="tab" aria-selected={status === k}>{l}<span>{d.counts[k]}</span></Link>)}</div>
    </div>
    {d.rows.length === 0 ? <div className="card empty"><span className="empty-ico"><Icon name="users" /></span><b>{q ? t('No students match your search') : t('No students yet')}</b><p>{t('Add students one by one or import a CSV file.')}</p>{can(u, 'students.edit') && <Link href="/students?add=1" className="btn"><Icon name="userplus" />{t('Add student')}</Link>}</div> :
    <div className="plist">
      <div className="plist-head"><span>{t('Student')}</span><span>{t('Classes')}</span><span>{t('Contact')}</span><span>{can(u, 'fees') ? t('Overdue') : ''}</span><span /></div>
      {d.rows.map((s) => <Link key={s.id} href={`/students/${s.id}`} className={`prow ${s.active ? '' : 'dim'}`}>
        <span className="pcell who"><Avatar name={s.name} /><span><b>{s.name}{s.code && <span className="sid">{s.code}</span>}</b><small>{s.parent_name ? `${t('Parent')}: ${s.parent_name}` : '—'}</small></span></span>
        <span className="pcell chips">{s.classes.length ? s.classes.map((c: string) => <span key={c} className="chip">{c}</span>) : <small className="muted">{t('No class')}</small>}</span>
        <span className="pcell contact"><ChannelIcons cs={s.channels} /><span>{(s.channels.some((c: string) => c !== 'email') ? s.parent_phone : s.parent_email) ?? s.parent_email ?? '—'}{!s.consent && <small className="warn-text">{t('No consent')}</small>}</span></span>
        <span className="pcell due">{!can(u, 'fees') ? null : s.overdue > 0 ? <span className="badge bad">{money(s.overdue)}</span> : <span className="badge good">{t('Clear')}</span>}{!s.active && <span className="badge">{t('Inactive')}</span>}</span>
        <span className="pcell go"><Icon name="chevron" /></span>
      </Link>)}
    </div>}
  </>;
}

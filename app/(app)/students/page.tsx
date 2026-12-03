import Link from 'next/link';
import { requireUser } from '@/lib/auth';
import { tenant } from '@/lib/db';
import { getT } from '@/lib/i18n';
import { importStudents } from '../../actions';
import { StudentForm } from '../../student-form';
import { Badge, Notice, Table, type SP } from '../../ui';
export default async function Page({ searchParams }: { searchParams: SP }) {
  const u = await requireUser(), { t } = await getT(), sp = await searchParams;
  const rows = await tenant(u.institute_id, (q) => q(
    `SELECT s.id,s.name,s.parent_phone,s.active, string_agg(c.name, ', ' ORDER BY c.name) AS classes FROM student s
       LEFT JOIN enrolment e ON e.student_id=s.id AND e.active LEFT JOIN class c ON c.id=e.class_id
      WHERE strpos(lower(s.name || ' ' || COALESCE(s.parent_phone,'')), lower($1)) > 0 OR $1='' GROUP BY s.id ORDER BY s.active DESC, s.name LIMIT 500`, [sp.q ?? '']));
  return <><h1>{t('Students')}</h1><Notice sp={sp} />
    <form className="row card"><input name="q" defaultValue={sp.q} placeholder={t('Search')} /><button className="secondary">{t('Search')}</button></form>
    <Table empty={t('Nothing here yet.')} head={[t('Name'), t('Parent phone'), t('Classes'), t('Active')]}
      rows={rows.map((s) => [<Link key="l" href={`/students/${s.id}`}>{s.name}</Link>, s.parent_phone, s.classes, <Badge key="b" tone={s.active ? 'good' : ''}>{t(s.active ? 'Active' : 'Inactive')}</Badge>])} />
    <h2>{t('Add student')}</h2><StudentForm t={t} />
    <h2>{t('Import CSV')}</h2><form action={importStudents} className="card row"><input type="file" name="file" accept=".csv" required /><button>{t('Import CSV')}</button>
      <span className="muted">name, parent_name, parent_phone, parent_email, channel, language, consent, class · <a href="/sample-students.csv">sample</a></span></form></>;
}

import Link from 'next/link';
import { requireUser } from '@/lib/auth';
import { tenant } from '@/lib/db';
import { getT } from '@/lib/i18n';
import { money } from '@/lib/util';
import { ClassForm } from '../../class-form';
import { Notice, Table, type SP } from '../../ui';
export default async function Page({ searchParams }: { searchParams: SP }) {
  const u = await requireUser(), { t } = await getT();
  const rows = await tenant(u.institute_id, (q) => q('SELECT c.*, (SELECT count(*) FROM enrolment e WHERE e.class_id=c.id AND e.active) AS n FROM class c ORDER BY c.active DESC, c.name'));
  return <><h1>{t('Classes')}</h1><Notice sp={await searchParams} />
    <Table empty={t('Nothing here yet.')} head={[t('Name'), t('Schedule'), t('Monthly fee (LKR)'), t('Students')]}
      rows={rows.map((c) => [<Link key="l" href={`/classes/${c.id}`}>{c.name}</Link>, c.schedule, money(c.fee_cents), c.n])} />
    <h2>{t('Add class')}</h2><ClassForm t={t} /></>;
}

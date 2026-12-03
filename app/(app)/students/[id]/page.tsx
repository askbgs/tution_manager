import { notFound } from 'next/navigation';
import { requireUser } from '@/lib/auth';
import { tenant } from '@/lib/db';
import { getT } from '@/lib/i18n';
import { money } from '@/lib/util';
import { StudentForm } from '../../../student-form';
import { Notice, Table, type SP } from '../../../ui';
export default async function Page({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: SP }) {
  const u = await requireUser(), { t } = await getT(), id = Number((await params).id) || 0;
  const d = await tenant(u.institute_id, async (q) => ({
    s: (await q('SELECT * FROM student WHERE id=$1', [id]))[0],
    fees: await q('SELECT b.*, c.name AS cls FROM invoice_balance b JOIN class c ON c.id=b.class_id WHERE b.student_id=$1 ORDER BY b.period DESC, c.name', [id]),
    att: await q('SELECT a.day,a.present,c.name AS cls FROM attendance a JOIN class c ON c.id=a.class_id WHERE a.student_id=$1 ORDER BY a.day DESC LIMIT 30', [id]),
  }));
  if (!d.s) notFound();
  return <><h1>{d.s.name}</h1><Notice sp={await searchParams} /><StudentForm s={d.s} t={t} />
    <h2>{t('Fees')}</h2><Table empty={t('Nothing here yet.')} head={[t('Month'), t('Class'), t('Amount'), t('Balance')]} rows={d.fees.map((f) => [f.period.slice(0, 7), f.cls, money(f.amount_cents), money(f.balance_cents)])} />
    <h2>{t('Attendance')}</h2><Table empty={t('Nothing here yet.')} head={[t('Date'), t('Class'), t('Present')]} rows={d.att.map((a) => [a.day, a.cls, a.present ? '✓' : '✗'])} /></>;
}

import { requireUser } from '@/lib/auth';
import { tenant } from '@/lib/db';
import { getT } from '@/lib/i18n';
import { isDate, money, today } from '@/lib/util';
import { Field, Table, type SP } from '../../ui';
export default async function Page({ searchParams }: { searchParams: SP }) {
  const u = await requireUser(), { t } = await getT(), sp = await searchParams;
  const month = sp.month && isDate(sp.month + '-01') ? sp.month : today().slice(0, 7), first = month + '-01';
  const d = await tenant(u.institute_id, async (q) => ({
    arrears: await q('SELECT s.name, s.parent_phone, sum(b.balance_cents)::bigint AS bal, min(b.due_date) AS oldest FROM invoice_balance b JOIN student s ON s.id=b.student_id WHERE b.balance_cents>0 AND b.due_date<$1 GROUP BY s.id ORDER BY bal DESC', [today()]),
    coll: await q(`SELECT c.name, sum(p.amount_cents)::bigint AS total FROM payment p JOIN invoice i ON i.id=p.invoice_id JOIN class c ON c.id=i.class_id WHERE NOT p.voided AND p.paid_on>=$1::date AND p.paid_on<$1::date + interval '1 month' GROUP BY c.id ORDER BY c.name`, [first]),
    att: await q(`SELECT c.name, count(*) AS marked, round(100.0*count(*) FILTER (WHERE a.present)/count(*)) AS pct FROM attendance a JOIN class c ON c.id=a.class_id WHERE a.day>=$1::date AND a.day<$1::date + interval '1 month' GROUP BY c.id ORDER BY c.name`, [first]),
  }));
  const e = t('Nothing here yet.');
  return <><h1>{t('Reports')}</h1><form className="card row"><Field label={t('Month')}><input type="month" name="month" key={month} defaultValue={month} /></Field><button className="secondary">{t('Show')}</button></form>
    <h2>{t('Collections')} · {money(d.coll.reduce((a, r) => a + r.total, 0))}</h2><Table empty={e} head={[t('Class'), t('Paid')]} rows={d.coll.map((r) => [r.name, money(r.total)])} />
    <h2>{t('Arrears')}</h2><Table empty={e} head={[t('Student'), t('Parent phone'), t('Due'), t('Balance')]} rows={d.arrears.map((r) => [r.name, r.parent_phone, r.oldest, money(r.bal)])} />
    <h2>{t('Attendance')}</h2><Table empty={e} head={[t('Class'), '#', '%']} rows={d.att.map((r) => [r.name, r.marked, r.pct + '%'])} /></>;
}

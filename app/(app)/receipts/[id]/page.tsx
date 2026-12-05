import Link from 'next/link';
import { notFound } from 'next/navigation';
import { can, requireUser } from '@/lib/auth';
import { tenant } from '@/lib/db';
import { getT } from '@/lib/i18n';
import { logoSrc } from '@/lib/logo';
import { billLabel } from '@/lib/courses';
import { money } from '@/lib/util';
import { voidPayment } from '../../../actions';
import { Icon } from '../../../icons';
import { PaidSeal } from '../../../paid-seal';
import { Print } from '../../../print';
import { Notice, type SP } from '../../../ui';
export default async function Page({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: SP }) {
  const u = await requireUser({ perm: 'fees' }), { t } = await getT(), id = Number((await params).id) || 0;
  const [r] = await tenant(u.institute_id, (q) => q(
    `SELECT p.*, i.period, i.kind, i.seq, i.of_months, i.amount_cents AS fee_cents, s.name, s.code AS sid, c.name AS cls, n.name AS inst, n.phone, n.district, n.address, n.tagline, n.logo, n.logo_type,
       -- what was still owed on this month's fee right after this payment (later payments don't change an older receipt)
       (i.amount_cents - (SELECT COALESCE(sum(x.amount_cents),0) FROM payment x WHERE x.invoice_id=p.invoice_id AND NOT x.voided AND x.id <= p.id))::bigint AS left_cents
     FROM payment p JOIN invoice i ON i.id=p.invoice_id JOIN student s ON s.id=i.student_id JOIN class c ON c.id=i.class_id JOIN institute n ON n.id=p.institute_id WHERE p.id=$1`, [id]));
  if (!r) notFound();
  const logo = logoSrc(r), full = !r.voided && r.left_cents <= 0;
  const date = new Date(r.paid_on + 'T00:00:00').toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }).toUpperCase();
  return <><Link href={`/fees?month=${r.period.slice(0, 7)}`} className="backlink noprint"><Icon name="back" />{t('Fees')}</Link><Notice sp={await searchParams} />
    <div className="card receipt">
      <header className="rbrand">
        {logo ? <img className="rlogo" src={logo} alt={r.inst} /> : <span className="logo rlogo-txt">{r.inst.trim().charAt(0).toUpperCase()}</span>}
        <h1>{r.inst}</h1>
        {r.tagline && <p className="rtag">{r.tagline}</p>}
        {r.address && <p className="raddr">{r.address}</p>}
        {r.phone && <p className="raddr"><Icon name="phone" />{r.phone}{!r.address && r.district ? ` · ${r.district}` : ''}</p>}
        {!r.phone && !r.address && r.district && <p className="raddr">{r.district}</p>}
      </header>
      <div className="rtitle"><span>{t('Receipt')}</span><b>#{String(r.receipt_no).padStart(5, '0')}</b></div>
      <div className="rbody">
        <PaidSeal label={r.voided ? 'VOID' : full ? 'PAID' : 'PART PAID'} name={r.inst} date={date} tone={r.voided ? 'void' : full ? 'paid' : 'part'} />
        {[[t('Date'), r.paid_on], [t('Student'), r.sid ? `${r.name} (${r.sid})` : r.name], [t('Class'), r.cls], [r.kind === 'monthly' ? t('Month') : t('For'), billLabel(r, t)],
          [t('Month fee'), money(r.fee_cents)], [t('Method'), r.method]].map(([k, v]) => <div className="kv" key={k}><span>{k}</span><b>{v}</b></div>)}
        <div className="rtotal"><span>{t('Amount paid')}</span><b>{money(r.amount_cents)}</b></div>
        {!r.voided && <div className={`rleft ${full ? 'good' : 'warn'}`}>{full ? t('Paid in full') : <>{t('Balance due')}: <b>{money(r.left_cents)}</b></>}</div>}
      </div>
      <p className="muted small center">{t('Thank you.')}</p>
    </div>
    <div className="row noprint receipt-actions"><Print label={t('Print')} />{can(u, 'fees.void') && !r.voided && <form action={voidPayment}><input type="hidden" name="id" value={id} /><button className="secondary danger-text"><Icon name="trash" />{t('Void')}</button></form>}</div></>;
}

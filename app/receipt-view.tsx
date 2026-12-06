import { billLabel } from '@/lib/courses';
import { logoSrc } from '@/lib/logo';
import { money } from '@/lib/util';
import { Icon } from './icons';
import { PaidSeal } from './paid-seal';

/** One payment with what it was for, the institute's branding and what was still owed right after it. */
export const RECEIPT_SQL = `SELECT p.*, i.period, i.due_date, i.kind, i.seq, i.of_months, i.amount_cents AS fee_cents, s.name, s.code AS sid, c.name AS cls, n.name AS inst, n.phone, n.district, n.address, n.tagline, n.logo, n.logo_type, n.plan,
    -- what was still owed on this fee right after this payment (later payments don't change an older receipt)
    (i.amount_cents - (SELECT COALESCE(sum(x.amount_cents),0) FROM payment x WHERE x.invoice_id=p.invoice_id AND NOT x.voided AND x.id <= p.id))::bigint AS left_cents
  FROM payment p JOIN invoice i ON i.id=p.invoice_id JOIN student s ON s.id=i.student_id JOIN class c ON c.id=i.class_id JOIN institute n ON n.id=p.institute_id WHERE p.id=$1`;

export function ReceiptCard({ r, t }: { r: any; t: (s: string) => string }) {
  const logo = logoSrc(r), full = !r.voided && r.left_cents <= 0;
  const date = new Date(r.paid_on + 'T00:00:00').toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }).toUpperCase();
  return <div className="card receipt">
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
        [r.kind === 'monthly' ? t('Month fee') : t('Fee'), money(r.fee_cents)], ...(full || r.voided ? [] : [[t('Balance due by'), r.due_date]]), [t('Method'), r.method]].map(([k, v]) => <div className="kv" key={k}><span>{k}</span><b>{v}</b></div>)}
      <div className="rtotal"><span>{t('Amount paid')}</span><b>{money(r.amount_cents)}</b></div>
      {!r.voided && <div className={`rleft ${full ? 'good' : 'warn'}`}>{full ? t('Paid in full') : <>{t('Balance due')}: <b>{money(r.left_cents)}</b> · {t('due by')} <b>{r.due_date}</b></>}</div>}
    </div>
    <p className="muted small center">{t('Thank you.')}</p>
  </div>;
}

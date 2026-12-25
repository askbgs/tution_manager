import { notFound } from 'next/navigation';
import { system } from '@/lib/db';
import { STATUS, periodText } from '@/lib/payments';
import { PLANS } from '@/lib/plans';
import { getSettings } from '@/lib/settings';
import { money } from '@/lib/util';
import { Icon } from '../../icons';
export const metadata = { title: 'Payment · Tuition Class Manager', robots: { index: false } };
/** Public page linked from the payment message: what to pay, how, and where to upload the slip. Shows no other client data. */
export default async function Page({ params }: { params: Promise<{ code: string }> }) {
  const code = decodeURIComponent((await params).code).toUpperCase();
  if (!/^TCM-[A-Z0-9]{6}$/.test(code)) notFound();
  const [r] = await system((q) => q('SELECT r.code, r.plan, r.months, r.amount_cents, r.status, r.promo_code, r.list_cents, r.discount_cents, r.bonus_months, i.name AS institute FROM plan_request r JOIN institute i ON i.id=r.institute_id WHERE r.code=$1', [code]));
  if (!r) notFound();
  const cfg = await getSettings(), p = PLANS[r.plan as keyof typeof PLANS], open = ['requested', 'sent', 'slip_received', 'rejected'].includes(r.status);
  const upload = cfg.slip_upload_url ? `${cfg.slip_upload_url}${cfg.slip_upload_url.includes('?') ? '&' : '?'}code=${encodeURIComponent(r.code)}` : '';
  return <main className="paypage"><div className="paybox">
    <div className="payhead"><span className="logo">T</span><div><b>Tuition Class Manager</b><small>{r.institute}</small></div></div>
    <section className="card">
      <div className="reqhead"><div><small className="muted">Plan</small><h1>{p.name} · {periodText(r.months)}</h1></div><span className={`badge ${STATUS[r.status][1]}`}>{STATUS[r.status][0]}</span></div>
      <div className="paysum"><div><small>Amount</small><b>{money(r.amount_cents)}</b></div><div><small>Request code</small><b className="code">{r.code}</b></div></div>
      {r.promo_code && <p className="promoline">Promo code {r.promo_code}{r.discount_cents > 0 && <> · <s className="muted">{money(r.list_cents)}</s> {money(r.discount_cents)} off</>}{r.bonus_months > 0 && <> · +{r.bonus_months} month{r.bonus_months === 1 ? '' : 's'} free</>}</p>}
      <p className="muted small">Write the request code as the payment reference so we can match your payment.</p>
    </section>
    {r.status === 'approved' ? <section className="card center"><span className="empty-ico"><Icon name="check" /></span><h2>Payment confirmed</h2><p className="muted">Your plan is active. Thank you!</p></section> :
     !open ? <section className="card center"><p className="muted">This request was cancelled. Choose a plan again on the Plan &amp; billing page.</p></section> : <>
    {cfg.bank_details && <section className="card"><h2><Icon name="building" /> Pay by bank transfer</h2><pre className="bank">{cfg.bank_details}</pre></section>}
    {cfg.online_payment_url && <section className="card"><h2><Icon name="card" /> Pay online</h2><a className="btn" href={cfg.online_payment_url} target="_blank" rel="noopener noreferrer">Open payment page</a></section>}
    <section className="card"><h2><Icon name="upload" /> After paying, upload your slip</h2>
      <p className="muted">A photo or screenshot of the bank slip or online transfer receipt (JPG, PNG or PDF).</p>
      {r.status === 'slip_received' && <p className="note ok">We received your slip and are checking it. You can upload another one if needed.</p>}
      {upload ? <a className="btn" href={upload} target="_blank" rel="noopener noreferrer"><Icon name="upload" />Upload payment slip</a> : <p className="muted">Send the slip to us{cfg.support_contact ? `: ${cfg.support_contact}` : '.'}</p>}
    </section></>}
    {cfg.support_contact && <p className="muted center small">Questions: {cfg.support_contact}</p>}
  </div></main>;
}

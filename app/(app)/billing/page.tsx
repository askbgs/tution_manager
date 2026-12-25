import { redirect } from 'next/navigation';
import { requireUser } from '@/lib/auth';
import { system, tenant } from '@/lib/db';
import { applyPromo, checkPromo, cleanPromo, dealText, fitsPlan, ongoingPromo } from '@/lib/promo';
import { amountFor } from '@/lib/payments';
import { getT } from '@/lib/i18n';
import { loadStatus, PAID, PLANS, priceText, usage } from '@/lib/plans';
import { requestPlan } from '../../actions';
import { getSettings, notePoints } from '@/lib/settings';
import Link from 'next/link';
import { STATUS, periodText } from '@/lib/payments';
import { money } from '@/lib/util';
import { Icon } from '../../icons';
import { Notice, PageHead, type SP } from '../../ui';
export default async function Page({ searchParams }: { searchParams: SP }) {
  const u = await requireUser({ allowEnded: true }), { t, lang } = await getT(), cfg = await getSettings(), sp = await searchParams;
  // A typed code (?promo=), or the offer this institute already started on (renewals keep the offer price until its payments are used). ?promo= with nothing: no code.
  const promoRaw = sp.promo ? cleanPromo(sp.promo) : '', owner = u.role === 'owner';
  const pc = !owner ? null : promoRaw ? await system((q) => checkPromo(q, promoRaw, u.institute_id)) : sp.promo === undefined ? await system((q) => ongoingPromo(q, u.institute_id)) : null;
  const promo = pc && 'promo' in pc ? pc.promo : null, used = pc && 'promo' in pc ? pc.used : 0;
  const priced = (k: (typeof PAID)[number], months: number) => { const list = amountFor(k, months); return promo && fitsPlan(promo, k, months) ? applyPromo(promo, list, used === 0) : null; };
  const optText = (k: (typeof PAID)[number], months: number, base: string) => { const x = priced(k, months); return x ? `${base} · ${money(x.amount).replace('.00', '')} (${t('was')} ${money(x.list).replace('.00', '')})${x.bonus ? ` +${x.bonus} ${t('months free')}` : ''}` : base; };
  const { s, use, req } = await tenant(u.institute_id, async (q) => ({ s: await loadStatus(q, u.institute_id), use: await usage(q, u.institute_id),
    req: (await q("SELECT * FROM plan_request WHERE status IN ('requested','sent','slip_received','rejected') ORDER BY id DESC LIMIT 1"))[0] }));
  const meters: [string, string, number, number | null][] = [['users', t('Active students'), use.students, s.plan.students], ['user', t('Staff logins'), use.staff, s.plan.staff], ['send', t('SMS units this month'), use.sms, s.plan.sms], ['user', t('Active teachers'), use.teachers, s.teachers]];
  const state = !s.active ? `${t('Ended on')} ${s.end}` : s.trial ? `${s.daysLeft} ${t('days left')} · ${t('ends')} ${s.end}` : `${t('Active until')} ${s.end}`;
  const features = (k: (typeof PAID)[number]) => { const p = PLANS[k]; return [`${t('Up to')} ${p.students} ${t('active students')}`, p.staff === null ? t('Unlimited staff logins') : p.staff === 1 ? t('Owner login only') : `${p.staff} ${t('staff logins')}`,
      p.teachersYearly === null ? `${p.teachers} ${t('teachers monthly, unlimited yearly')}` : p.teachers === 1 ? t('1 teacher') : `${p.teachers} ${t('teachers')}`, `${p.sms.toLocaleString('en')} ${t('SMS units a month')}`, t('WhatsApp and email reminders'), t('Attendance, fees, receipts, reports')].map((x) => [x, true] as [string, boolean]).concat([[t('Email designs (HTML templates)'), p.emailDesign], [t('PDF invoices with your own design'), p.invoiceDesign], [t('Expenses, profit & loss, day-end cash'), p.finance], [t('Lessons and student portal'), p.lms]]); };
  if (u.role !== 'owner') return s.active ? redirect('/?err=' + encodeURIComponent('Only the owner can open that.')) : <div className="card lock"><span className="empty-ico"><Icon name="clock" /></span>
    <h1>{s.suspended ? t('Your account is paused') : s.trial ? t('Your free trial has ended') : t('Your plan has ended')}</h1>
    <p className="muted">{t('Your students, fees and records are safe.')}</p><p><b>{s.suspended ? t('Please contact support.') : t('Please ask the institute owner to renew the plan.')}</b></p></div>;
  return <><PageHead title={t('Plan & billing')} sub={t('Your plan, what you are using, and how to upgrade')} />
    <Notice sp={sp} />
    {!s.active && <div className="card lock-inline"><span className="empty-ico"><Icon name="clock" /></span><div><b>{s.suspended ? t('Your account is paused') : s.trial ? t('Your free trial has ended') : t('Your plan has ended')}</b>
      <p className="muted">{s.suspended ? `${t('Your students, fees and records are safe.')} ${t('Please contact support.')}${cfg.support_contact ? ` ${cfg.support_contact}` : ''}` : t('Your students, fees and records are safe. Choose a plan to continue using the app.')}</p></div></div>}
    <section className={`card planhero ${s.active ? '' : 'ended'}`}>
      <div><small className="muted">{t('Current plan')}</small><h2>{s.plan.name} {s.trial && <span className="badge info">{t('Free trial')}</span>}</h2>
        <p className={s.active ? 'muted' : 'danger-text'}><Icon name="clock" /> {state}</p>
        {s.trial && s.active && <p className="small muted">{t('Your free trial includes every feature, including expenses and profit & loss.')}</p>}
        {s.requested && <p className="badge warn">{t('Requested')}: {PLANS[s.requested].name} · {t('we will contact you')}</p>}</div>
      <div className="meters">{meters.map(([icon, label, used, max]) => { const pct = max === null ? 0 : Math.min(100, Math.round((100 * used) / max));
        return <div key={label} className="meter"><div className="bl"><span><Icon name={icon} />{label}</span><b>{used} / {max === null ? '∞' : max}</b></div>
          <span className={`hbar ${pct >= 90 ? 'warnbar' : ''}`}><i style={{ width: `${pct}%` }} /></span></div>; })}</div>
    </section>
    {req && <section className={`card reqcard ${req.status}`}><div className="reqhead"><div><small className="muted">{t('Your plan request')}</small>
        <h2>{PLANS[req.plan as keyof typeof PLANS].name} · {t(periodText(req.months))} · {money(req.amount_cents)}</h2>
        <p className="muted">{t('Request code')}: <b className="code">{req.code}</b></p>
        {req.promo_code && <p className="promoline"><Icon name="tick" />{t('Promo code')} <b>{req.promo_code}</b>{req.discount_cents > 0 && <> · <s className="muted">{money(req.list_cents)}</s> −{money(req.discount_cents)}</>}{req.bonus_months > 0 && <> · +{req.bonus_months} {t('months free')}</>}</p>}</div><span className={`badge ${STATUS[req.status][1]}`}>{t(STATUS[req.status][0])}</span></div>
      <ol className="steps">{[['requested', t('Requested')], ['sent', t('Payment details sent')], ['slip_received', t('Slip received')], ['approved', t('Activated')]].map(([k, l], i) => {
        const order = ['requested', 'sent', 'slip_received', 'approved'], at = order.indexOf(req.status === 'rejected' ? 'sent' : req.status);
        return <li key={k} className={i <= at ? 'done' : ''}><span>{i + 1}</span>{l}</li>; })}</ol>
      {req.status === 'rejected' && <p className="danger-text">{t('We could not confirm the payment.')} {req.decision_note}</p>}
      <Link href={`/pay/${req.code}`} className="btn"><Icon name="upload" />{t('Payment details and slip upload')}</Link></section>}
    <h2>{t('Plans')}</h2>
    <section className="card promobox"><form method="get">
        <label className="field" htmlFor="promo"><span>{t('Promo code')}</span></label>
        <div className="promoform"><input id="promo" name="promo" defaultValue={promo?.code ?? promoRaw} maxLength={30} placeholder="NY2027" autoComplete="off" />
          <button className="secondary">{t('Apply')}</button>{promo && <Link href="/billing?promo=" className="linkbtn">{t('Remove code')}</Link>}</div>
        <small className="hint">{t('Have an offer code? Apply it to see your price, then choose a plan.')}</small></form>
      {promo && <p className="note ok"><b>{promo.code}</b>: {dealText(used ? { ...promo, bonus_months: 0 } : promo, lang === 'ta')}{promo.payments > 1 ? ` · ${t('offer payment')} ${used + 1} / ${promo.payments}, ${t('then the normal price')}` : ''}{promo.plans?.length ? ` · ${t('for')} ${promo.plans.map((k) => PLANS[k as keyof typeof PLANS]?.name).join(', ')}` : ''}{promo.period !== 'any' ? ` · ${t(promo.period === 'yearly' ? 'yearly payment only' : 'monthly payment only')}` : ''}{promo.ends_on && !used ? ` · ${t('until')} ${promo.ends_on}` : ''}</p>}
      {pc && 'error' in pc && <p className="note err">{t(pc.error)}</p>}</section>
    <div className="plans">{PAID.map((k) => { const p = PLANS[k], cur = !s.trial && s.key === k, pop = k === 'institute', fits = use.students <= p.students && (p.staff === null || use.staff <= p.staff) && (p.teachersYearly === null || use.teachers <= (p.teachers ?? 0));
      return <div key={k} className={`card plan ${pop ? 'pop' : ''} ${cur ? 'cur' : ''}`}>
        {promo && (priced(k, 1) || priced(k, 12)) ? <span className="plan-tag offer">{t('Offer applied')}</span> : pop && <span className="plan-tag">{t('Most popular')}</span>}
        <h3>{p.name}</h3><div className="price">{priced(k, 1) ? <><s className="was">{priceText(p)}</s> {money(priced(k, 1)!.amount).replace('.00', '')}</> : priceText(p)}<small> / {t('month')}</small></div>
        {priced(k, 12) && <p className="offerline"><Icon name="tick" />{t('Yearly')}: <s>{money(priced(k, 12)!.list).replace('.00', '')}</s> <b>{money(priced(k, 12)!.amount).replace('.00', '')}</b>{priced(k, 12)!.bonus ? ` + ${priced(k, 12)!.bonus} ${t('months free')}` : ''}</p>}
        <ul>{features(k).map(([x, on]) => <li key={x} className={on ? '' : 'off'}><Icon name={on ? 'check' : 'x'} />{x}</li>)}</ul>
        {cur && <span className="badge good big">{t('Current plan')}</span>}
        {s.requested === k ? <span className="badge warn big">{t('Requested')}</span> :
          <form action={requestPlan} className="planform"><input type="hidden" name="plan" value={k} />{promo && <input type="hidden" name="promo" value={promo.code} />}
            <select name="months" aria-label={t('Period')} defaultValue={promo && !priced(k, 1) && priced(k, 12) ? '12' : '1'}><option value="1">{optText(k, 1, `${t('Monthly')} · ${priceText(p)}`)}</option><option value="12">{optText(k, 12, `${t('Yearly')} · ${money(p.priceCents * 10).replace('.00', '')} (${t('2 months free')})`)}</option></select>
            <button className={pop || cur ? '' : 'secondary'} disabled={!fits} title={fits ? '' : t('You have more students, staff or teachers than this plan allows')}>{cur ? `${t('Renew')} ${p.name}` : `${t('Choose')} ${p.name}`}</button></form>}
        {!fits && !cur && <small className="muted">{t('You have more students, staff or teachers than this plan allows')}</small>}
      </div>; })}</div>
    <section className="card paynote"><span className="lico"><Icon name="wallet" /></span><div><b>{t('How payment works')}</b>
      {(() => { const pts = notePoints((lang === 'ta' && cfg.billing_note_ta.trim()) || cfg.billing_note);
        return pts.length ? <ol className="paysteps">{pts.map((x, i) => <li key={i}>{x}</li>)}</ol>
          : <p className="muted">{t('After you choose a plan, we contact you with bank transfer details. Your plan is activated as soon as payment is received.')}</p>; })()}
      {cfg.support_contact && <p className="muted">{t('Questions')}: <b>{cfg.support_contact}</b></p>}
      <p className="muted">{t('Pay yearly and get 12 months for the price of 10. A one-time setup fee of LKR 5,000 covers data import and training, and is waived on yearly plans.')}</p></div></section></>;
}

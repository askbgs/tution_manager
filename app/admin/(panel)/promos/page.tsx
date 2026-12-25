import { Suspense } from 'react';
import { requireAdmin } from '@/lib/admin-auth';
import { system } from '@/lib/db';
import { PLANS, type PlanKey } from '@/lib/plans';
import { dealText } from '@/lib/promo';
import { money, today } from '@/lib/util';
import { adminDeletePromo, adminSavePromo, adminTogglePromo } from '../../actions';
import { ActionForm, ModalButton } from '../../../modal';
import { Icon } from '../../../icons';
import { Field, Notice, type SP } from '../../../ui';

export default async function Page({ searchParams }: { searchParams: SP }) {
  await requireAdmin();
  const d0 = today();
  const codes = await system((q) => q(`SELECT p.*, (SELECT count(DISTINCT r.institute_id)::int FROM plan_request r WHERE r.promo_code=p.code AND r.status NOT IN ('cancelled','rejected')) AS uses,
      (SELECT count(*)::int FROM plan_request r WHERE r.promo_code=p.code AND r.status='approved') AS paid,
      (SELECT COALESCE(sum(r.discount_cents),0)::bigint FROM plan_request r WHERE r.promo_code=p.code AND r.status='approved') AS given
    FROM promo_code p ORDER BY p.active DESC, p.created_at DESC`));
  const state = (p: any): [string, string] => !p.active ? ['Off', ''] : p.ends_on && d0 > p.ends_on ? ['Expired', 'bad'] : p.starts_on && d0 < p.starts_on ? ['Starts ' + p.starts_on, 'info']
    : p.max_uses && p.uses >= p.max_uses ? ['Used up', 'warn'] : ['Live', 'good'];
  return <>
    <div className="phead"><div><h1>Promo codes</h1><p className="sub">Offer codes owners enter on Plan &amp; billing. The price is fixed when they choose a plan; free months are added when you approve the payment.</p></div>
      <div className="phead-actions"><Suspense><ModalButton label="New promo code" icon={<Icon name="plus" />} title="New promo code" sub="Each institute can use a code once." openParam="new">
        <ActionForm action={adminSavePromo} submit="Add promo code" cancel="Cancel" saving="Saving…">
          <div className="cgrid">
            <Field label="Code" hint="Letters and numbers, e.g. NY2027"><input name="code" required maxLength={30} pattern="[A-Za-z0-9_\-]{3,30}" placeholder="NY2027" style={{ textTransform: 'uppercase' }} autoFocus /></Field>
            <Field label="Money off"><select name="kind" defaultValue="percent"><option value="percent">Percent off</option><option value="amount">Fixed amount off</option><option value="none">No money off</option></select></Field>
            <Field label="Percent off (1 to 90)"><input name="percent" type="number" min={1} max={90} placeholder="20" /></Field>
            <Field label="Amount off (LKR)" hint="Used with Fixed amount off"><input name="amount" inputMode="decimal" placeholder="1000" /></Field>
            <Field label="Free months" hint="Added to the plan on approval, 0 to 12"><input name="bonus" type="number" min={0} max={12} defaultValue={0} /></Field>
            <Field label="Discounted payments" hint="1 = first payment only. 2 with Monthly only = first 2 months, then normal price. 2 with Yearly only = first 2 years."><input name="payments" type="number" min={1} max={24} defaultValue={1} /></Field>
            <Field label="Payment"><select name="period" defaultValue="any"><option value="any">Monthly or yearly</option><option value="monthly">Monthly only</option><option value="yearly">Yearly only</option></select></Field>
            <div className="field span2"><span>Plans</span><div className="rchans">{(['teacher', 'institute', 'centre'] as PlanKey[]).map((k) =>
              <label key={k} className="chpick"><input type="checkbox" name="plans" value={k} defaultChecked />{PLANS[k].name}</label>)}</div><small className="hint">All ticked: every plan</small></div>
            <Field label="First day" hint="Optional"><input name="starts_on" type="date" /></Field>
            <Field label="Last day" hint="Optional, e.g. 15 January"><input name="ends_on" type="date" /></Field>
            <Field label="Maximum uses" hint="Optional, e.g. 50 for “first 50 institutes”"><input name="max_uses" type="number" min={1} /></Field>
            <Field label="Note" hint="Only admins see it"><input name="note" maxLength={200} placeholder="New Year Facebook post" /></Field>
          </div></ActionForm></ModalButton></Suspense></div></div>
    <Notice sp={await searchParams} />
    {codes.length === 0 ? <div className="card empty"><span className="empty-ico"><Icon name="key" /></span><b>No promo codes yet</b><p>Make one for your New Year offer, e.g. NY2027 for 20% off.</p></div> :
    <div className="card"><ul className="promolist">{codes.map((p) => { const [label, tone] = state(p);
      return <li key={p.code}><div><b className="code">{p.code}</b> <span className={`badge ${tone}`}>{label}</span>
          <p className="muted small">{dealText(p)} · {p.plans?.length ? p.plans.map((k: string) => PLANS[k as PlanKey].name).join(', ') : 'All plans'} · {p.period === 'any' ? 'monthly or yearly' : `${p.period} only`}
            {(p.starts_on || p.ends_on) && ` · ${p.starts_on ?? '…'} to ${p.ends_on ?? '…'}`}{p.note && ` · ${p.note}`}</p></div>
        <div className="pstats"><b>{p.uses}{p.max_uses ? ` / ${p.max_uses}` : ''}</b><small>institutes · {p.paid} payments{Number(p.given) ? ` · ${money(p.given)} given` : ''}</small></div>
        <div className="row"><form action={adminTogglePromo}><input type="hidden" name="code" value={p.code} /><button className="secondary sm">{p.active ? 'Switch off' : 'Switch on'}</button></form>
          {p.uses === 0 && p.paid === 0 && <form action={adminDeletePromo}><input type="hidden" name="code" value={p.code} /><button className="secondary sm danger-text">Delete</button></form>}</div></li>; })}</ul></div>}
  </>;
}

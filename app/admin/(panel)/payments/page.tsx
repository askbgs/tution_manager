import Link from 'next/link';
import { system } from '@/lib/db';
import { periodText, STATUS } from '@/lib/payments';
import { PLANS } from '@/lib/plans';
import { money } from '@/lib/util';
import { adminLinkSlip } from '../../actions';
import { Icon } from '../../../icons';
import { Empty, Notice, Seg, type SP } from '../../../ui';
import { when } from '../../fmt';
const TABS: [string, string, string[]][] = [['verify', 'To verify', ['slip_received']], ['new', 'New requests', ['requested']], ['sent', 'Waiting for payment', ['sent']],
  ['approved', 'Approved', ['approved']], ['closed', 'Rejected / cancelled', ['rejected', 'cancelled']]];
export default async function Page({ searchParams }: { searchParams: SP }) {
  const sp = await searchParams, f = [...TABS.map((x) => x[0]), 'unmatched'].includes(sp.f ?? '') ? sp.f! : 'verify';
  const d = await system(async (q) => ({
    reqs: await q(`SELECT r.*, i.name AS institute, (SELECT count(*)::int FROM payment_slip s WHERE s.request_id=r.id) AS slips FROM plan_request r JOIN institute i ON i.id=r.institute_id ORDER BY r.updated_at DESC LIMIT 300`),
    loose: await q('SELECT * FROM payment_slip WHERE request_id IS NULL ORDER BY id DESC LIMIT 100'),
  }));
  const tab = TABS.find((x) => x[0] === f), shown = tab ? d.reqs.filter((r) => tab[2].includes(r.status)) : [];
  return <><div className="phead"><div><h1>Payments</h1><p className="sub">Plan requests, payment details sent, and slips from n8n to verify</p></div></div>
    <Notice sp={sp} />
    <div className="toolbar"><Seg on={f} items={[...TABS.map(([k, l, st]) => [k, l, d.reqs.filter((r) => st.includes(r.status)).length, `/admin/payments?f=${k}`] as [string, string, number, string]), ['unmatched', 'Unmatched slips', d.loose.length, '/admin/payments?f=unmatched']]} /></div>
    {f === 'unmatched' ? (d.loose.length === 0 ? <Empty icon="card" title="No unmatched slips" text="Slips whose request code could not be found appear here." /> :
      <ul className="slips">{d.loose.map((s) => <li key={s.id} className="card"><div className="slipinfo"><b>{s.payer_name ?? 'Unknown payer'} · {s.amount_cents ? money(s.amount_cents) : 'amount not read'}</b>
        <small className="muted">Code read: {s.code ?? 'none'} · {s.paid_on ?? 'no date'} · {s.reference ?? 'no reference'} · received {when(s.received_at)}</small>
        {s.file_url && <a href={s.file_url} target="_blank" rel="noopener noreferrer" className="small">Open slip in Google Drive</a>}</div>
        <form action={adminLinkSlip} className="row"><input type="hidden" name="slip_id" value={s.id} /><input name="code" placeholder="TCM-XXXXXX" required pattern="[Tt][Cc][Mm]-[A-Za-z0-9]{6}" aria-label="Request code" /><button className="secondary sm">Link to request</button></form></li>)}</ul>) :
    shown.length === 0 ? <Empty icon="card" title="Nothing here" /> :
    <div className="plist apay"><div className="plist-head"><span>Client</span><span>Plan</span><span>Amount</span><span>Status</span><span /></div>
      {shown.map((r) => <Link key={r.id} href={`/admin/payments/${r.id}`} className="prow">
        <span className="pcell who"><span className="ctile sm" style={{ background: '#6366f1' }}><Icon name="card" /></span><span><b>{r.institute}</b><small className="code">{r.code}</small></span></span>
        <span className="pcell"><span><b>{PLANS[r.plan as keyof typeof PLANS].name}</b><small className="muted"> · {periodText(r.months)}</small></span></span>
        <span className="pcell amt2"><b>{money(r.amount_cents)}</b>{r.promo_code && <small className="muted"> · {r.promo_code}</small>}</span>
        <span className="pcell chips"><span className={`badge ${STATUS[r.status][1]}`}>{STATUS[r.status][0]}</span>{r.slips > 0 && <span className="badge">{r.slips} slip{r.slips > 1 ? 's' : ''}</span>}<small className="muted">{when(r.updated_at)}</small></span>
        <span className="pcell go"><Icon name="chevron" /></span></Link>)}</div>}</>;
}

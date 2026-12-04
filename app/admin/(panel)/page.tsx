import Link from 'next/link';
import { ago, n8nState } from '@/lib/automation';
import { system } from '@/lib/db';
import { PLANS, status } from '@/lib/plans';
import { money } from '@/lib/util';
import { Icon } from '../../icons';
import { Kpi } from '../../ui';
import { clientState, day, when } from '../fmt';
export default async function Page() {
  const d = await system(async (q) => ({
    inst: await q('SELECT i.*, u.email FROM institute i LEFT JOIN app_user u ON u.institute_id=i.id AND u.role=$1 ORDER BY i.created_at DESC', ['owner']),
    msg: (await q(`SELECT count(*) FILTER (WHERE status='sent' AND updated_at > now()-interval '24 hours')::int AS sent,
                          count(*) FILTER (WHERE status='failed' AND updated_at > now()-interval '24 hours')::int AS failed,
                          count(*) FILTER (WHERE status='queued')::int AS waiting FROM message`))[0],
    seen: (await q('SELECT last_seen FROM automation_status WHERE id=1'))[0]?.last_seen ?? null,
    logs: await q('SELECT l.*, a.name AS admin, i.name AS client FROM admin_log l LEFT JOIN platform_admin a ON a.id=l.admin_id LEFT JOIN institute i ON i.id=l.institute_id ORDER BY l.id DESC LIMIT 8'),
    paid30: (await q("SELECT COALESCE(sum(amount_cents),0)::bigint AS v FROM billing_record WHERE created_at > now() - interval '30 days'"))[0].v,
  }));
  const st = d.inst.map((i) => ({ i, ...clientState(i) }));
  const trials = st.filter((x) => x.s.trial && x.s.active && !x.s.suspended), paid = st.filter((x) => !x.s.trial && x.s.active);
  const mrr = paid.reduce((a, x) => a + PLANS[x.s.key].priceCents, 0), requests = st.filter((x) => x.s.requested), ending = trials.filter((x) => x.s.daysLeft <= 3);
  const n8n = n8nState(d.seen), mins = n8n.mins, n8nOk = n8n.ok;
  const Row = ({ x, extra }: { x: (typeof st)[number]; extra?: React.ReactNode }) => <li><Link href={`/admin/clients/${x.i.id}`} className="who"><span className="ctile sm" style={{ background: '#6366f1' }}><Icon name="building" /></span><span><b>{x.i.name}</b><small>{x.i.email}</small></span></Link>
    <span className="rmeta">{extra}<span className={`badge ${x.tone}`}>{x.label}</span></span><span /></li>;
  return <><div className="phead"><div><h1>Dashboard</h1><p className="sub">All clients and the reminder automation at a glance</p></div></div>
    <div className="kpis">
      <Kpi icon="building" label="Clients" value={d.inst.length} foot={<small>{paid.length} paid · {trials.length} on trial</small>} />
      <Kpi icon="wallet" label="Monthly revenue (MRR)" value={money(mrr)} tone="good" foot={<small>{money(d.paid30)} received in 30 days</small>} />
      <Kpi icon="clock" label="Plan requests" value={requests.length} tone={requests.length ? 'warn' : ''} foot={<small>{ending.length} trials end within 3 days</small>} />
      <Kpi icon="send" label="Messages, 24 hours" value={`${d.msg.sent} sent`} tone={d.msg.failed ? 'bad' : 'good'} foot={<small>{d.msg.failed} failed · {d.msg.waiting} waiting</small>} />
    </div>
    <div className={`card conn ${n8nOk ? 'on' : 'off'}`}><span className="conn-dot" /><div><b>{n8n.state === 'on' ? 'Automate Workflow is connected' : n8n.state === 'resting' ? 'Automate Workflow is resting until 7.00 AM' : 'Automate Workflow is not connected'}</b>
      <small>{mins === null ? 'The workflow has never checked in: add the key credential in n8n, run it once, then publish it.' : `Last checked ${ago(mins)}${n8n.state === 'resting' ? ' · it sends from 7.00 AM to 8.00 PM' : ''}`}</small></div><Link href="/admin/automation" className="btn secondary sm" style={{ marginLeft: 'auto' }}>Automation</Link></div>
    <div className="two-col">
      <section className="card"><div className="card-head"><h2>Waiting for you</h2><Link href="/admin/clients?f=requested" className="small">All requests</Link></div>
        {requests.length + ending.length === 0 ? <p className="muted">Nothing to do right now.</p> : <ul className="roster">
          {requests.map((x) => <Row key={x.i.id} x={x} extra={<span className="badge warn">Wants {PLANS[x.s.requested!].name}</span>} />)}
          {ending.filter((x) => !x.s.requested).map((x) => <Row key={`e${x.i.id}`} x={x} extra={<span className="badge">Trial ending</span>} />)}</ul>}</section>
      <section className="card"><div className="card-head"><h2>Newest clients</h2><Link href="/admin/clients" className="small">All clients</Link></div>
        <ul className="roster">{st.slice(0, 6).map((x) => <Row key={x.i.id} x={x} extra={<small className="muted">{day(x.i.created_at)}</small>} />)}</ul></section>
    </div>
    <section className="card"><div className="card-head"><h2>Recent admin activity</h2></div>
      {d.logs.length === 0 ? <p className="muted">No activity yet.</p> : <ul className="alog">{d.logs.map((l) => <li key={l.id}><b>{l.action}</b>{l.client && <> · <Link href={`/admin/clients/${l.institute_id}`}>{l.client}</Link></>}{l.detail && <span className="muted"> · {l.detail}</span>}<small className="muted">{l.admin ?? 'script'} · {when(l.created_at)}</small></li>)}</ul>}</section></>;
}

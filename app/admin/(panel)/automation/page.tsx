import Link from 'next/link';
import { ago, n8nState } from '@/lib/automation';
import { system } from '@/lib/db';
import { SMS_OVER } from '@/lib/plans';
import { getSettings } from '@/lib/settings';
import { adminQueueNow, adminReleaseStuck, adminRetryFailed, adminRetryOne } from '../../actions';
import { Icon } from '../../../icons';
import { ChannelIcon } from '../../../student-ui';
import { Kpi, Notice, type SP } from '../../../ui';
import { when } from '../../fmt';
export default async function Page({ searchParams }: { searchParams: SP }) {
  const cfg = await getSettings(), keyOk = (process.env.AUTOMATION_KEY ?? '').length >= 24;
  const d = await system(async (q) => ({
    a: (await q('SELECT last_seen, last_claimed FROM automation_status WHERE id=1'))[0],
    by: await q(`SELECT channel, count(*) FILTER (WHERE status='sent')::int AS sent, count(*) FILTER (WHERE status='failed')::int AS failed,
                 count(*) FILTER (WHERE status IN ('queued','sending'))::int AS waiting FROM message WHERE updated_at > now() - interval '7 days' GROUP BY channel ORDER BY channel`),
    stuck: (await q("SELECT count(*)::int AS n FROM message WHERE status='sending' AND updated_at < now() - interval '10 minutes'"))[0].n,
    fails: await q(`SELECT m.id, m.channel, m.recipient, m.error, m.kind, m.updated_at, i.name AS client, i.id AS iid FROM message m JOIN institute i ON i.id=m.institute_id
                    WHERE m.status='failed' AND m.updated_at > now() - interval '7 days' ORDER BY m.updated_at DESC LIMIT 50`),
  }));
  const n8n = n8nState(d.a?.last_seen), mins = n8n.mins, ok = n8n.ok;
  const tot = d.by.reduce((x, r) => ({ sent: x.sent + r.sent, failed: x.failed + r.failed, waiting: x.waiting + r.waiting }), { sent: 0, failed: 0, waiting: 0 });
  const base = process.env.APP_URL || 'https://YOUR-APP';
  return <><div className="phead"><div><h1>Automation</h1><p className="sub">The n8n workflow that sends reminders and absence alerts for every client</p></div>
      <div className="phead-actions"><form action={adminQueueNow}><button><Icon name="send" />Queue due reminders now</button></form></div></div>
    <Notice sp={await searchParams} />
    <div className={`card conn ${ok ? 'on' : 'off'}`}><span className="conn-dot" /><div><b>{n8n.state === 'on' ? 'Automate Workflow is connected' : n8n.state === 'resting' ? 'Automate Workflow is resting until 7.00 AM' : 'Automate Workflow is not connected'}</b>
      <small>{mins === null ? 'The workflow has never checked in: add the key credential in n8n, run it once, then publish it.' : `Last checked ${ago(mins)} · took ${d.a.last_claimed} messages last time${n8n.state === 'resting' ? ' · it sends from 7.00 AM to 8.00 PM' : ''}`}</small></div>
      {cfg.n8n_url ? <a href={cfg.n8n_url} target="_blank" rel="noopener noreferrer" className="btn secondary sm" style={{ marginLeft: 'auto' }}>Open workflow</a> : <Link href="/admin/settings" className="btn secondary sm" style={{ marginLeft: 'auto' }}>Add workflow link</Link>}</div>
    <div className="kpis">
      <Kpi icon="send" label="Sent, 7 days" value={tot.sent} tone="good" /><Kpi icon="alert" label="Failed, 7 days" value={tot.failed} tone={tot.failed ? 'bad' : ''} />
      <Kpi icon="clock" label="Waiting now" value={tot.waiting} /><Kpi icon="refresh" label="Stuck in sending" value={d.stuck} tone={d.stuck ? 'warn' : ''} foot={<small>more than 10 minutes</small>} />
    </div>
    <div className="two-col">
      <section className="card"><div className="card-head"><h2>By channel, 7 days</h2></div>
        {d.by.length === 0 ? <p className="muted">No messages in the last 7 days.</p> : <ul className="roster">{d.by.map((r) => <li key={r.channel}><span className="who"><ChannelIcon c={r.channel} /><b>{({ sms: 'SMS', whatsapp: 'WhatsApp', email: 'Email' } as Record<string, string>)[r.channel] ?? r.channel}</b></span>
          <span className="rmeta"><span className="badge good">{r.sent} sent</span>{r.failed > 0 && <span className="badge bad">{r.failed} failed</span>}{r.waiting > 0 && <span className="badge info">{r.waiting} waiting</span>}</span><span /></li>)}</ul>}</section>
      <section className="card"><div className="card-head"><h2>Fix problems</h2></div>
        <div className="stackform">
          <form action={adminRetryFailed} className="row"><button className="secondary" disabled={!tot.failed}><Icon name="refresh" />Retry all failed</button><small className="muted">Last 7 days, except SMS over a client&apos;s allowance</small></form>
          <form action={adminReleaseStuck} className="row"><button className="secondary" disabled={!d.stuck}><Icon name="refresh" />Release stuck messages</button><small className="muted">Check n8n first: they may already have been sent</small></form>
        </div></section>
    </div>
    <section className="card"><div className="card-head"><h2>Failed messages</h2><small className="muted">Last 7 days, newest first</small></div>
      {d.fails.length === 0 ? <p className="muted">No failures. </p> : <ul className="roster">{d.fails.map((m) => <li key={m.id}>
        <span className="who"><ChannelIcon c={m.channel} /><span><b><Link href={`/admin/clients/${m.iid}`}>{m.client}</Link> · {m.recipient}</b><small className={m.error === SMS_OVER ? 'warn-text' : 'danger-text'}>{m.error ?? 'failed'} · {when(m.updated_at)}</small></span></span>
        <span className="rmeta"><span className="badge">{m.kind}</span></span>
        {m.error === SMS_OVER ? <span /> : <form action={adminRetryOne}><input type="hidden" name="id" value={m.id} /><button className="secondary sm">Retry</button></form>}</li>)}</ul>}</section>
    <section className="card"><div className="card-head"><h2>Connection details for n8n</h2></div>
      <ul className="alog">
        <li><b>Automation key</b><span className={keyOk ? 'badge good' : 'badge bad'}>{keyOk ? 'Set on the server' : 'Missing: set AUTOMATION_KEY'}</span><small className="muted">Sent by n8n as Authorization: Bearer &lt;key&gt;</small></li>
        {['queue', 'pending', 'result'].map((p) => <li key={p}><b>POST</b><code>{base}/api/automation/{p}</code></li>)}
      </ul></section></>;
}

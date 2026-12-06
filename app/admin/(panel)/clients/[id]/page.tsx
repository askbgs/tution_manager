import Link from 'next/link';
import { notFound } from 'next/navigation';
import { system, tenant } from '@/lib/db';
import { addDays, PAID, PLANS, usage } from '@/lib/plans';
import { getSettings } from '@/lib/settings';
import { money, today } from '@/lib/util';
import { adminActivate, adminNote, adminResetPassword, adminResetMfa, adminActivateAccount, adminDeleteClient, adminSuspend, adminTrial } from '../../../actions';
import { ResetPassword } from '../../../reset-password';
import { Icon } from '../../../../icons';
import { Field, Kpi, Notice, type SP } from '../../../../ui';
import { clientState, day, when } from '../../../fmt';
import { periodText, STATUS } from '@/lib/payments';
export default async function Page({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: SP }) {
  const id = Number((await params).id) || 0;
  const d = await system(async (q) => ({
    i: (await q('SELECT * FROM institute WHERE id=$1', [id]))[0],
    users: await q('SELECT u.id, u.name, u.email, u.role, u.active, u.last_login_at, m.method AS mfa FROM app_user u LEFT JOIN user_mfa m ON m.user_id=u.id AND m.method IS NOT NULL WHERE u.institute_id=$1 ORDER BY u.role DESC, u.id', [id]),
    bills: await q('SELECT b.*, a.name AS admin FROM billing_record b LEFT JOIN platform_admin a ON a.id=b.admin_id WHERE b.institute_id=$1 ORDER BY b.id DESC', [id]),
    reqs: await q('SELECT * FROM plan_request WHERE institute_id=$1 ORDER BY id DESC LIMIT 10', [id]),
    logs: await q('SELECT l.*, a.name AS admin FROM admin_log l LEFT JOIN platform_admin a ON a.id=l.admin_id WHERE l.institute_id=$1 ORDER BY l.id DESC LIMIT 20', [id]),
    stats: (await q(`SELECT (SELECT count(*)::int FROM class WHERE institute_id=$1 AND active) AS classes,
      (SELECT count(*)::int FROM message WHERE institute_id=$1 AND status='sent' AND updated_at > now()-interval '30 days') AS sent30,
      (SELECT count(*)::int FROM message WHERE institute_id=$1 AND status='failed' AND updated_at > now()-interval '30 days') AS failed30,
      (SELECT COALESCE(sum(amount_cents),0)::bigint FROM payment WHERE institute_id=$1 AND NOT voided AND paid_on >= date_trunc('month', $2::date)) AS collected`, [id, today()]))[0],
  }));
  if (!d.i) notFound();
  const use = await tenant(id, (q) => usage(q, id)), { s, label, tone } = clientState(d.i), cfg = await getSettings();
  const owner = d.users.find((u) => u.role === 'owner'), want = s.requested ?? (s.trial ? 'teacher' : s.key);
  return <>
    <Link href="/admin/clients" className="backlink"><Icon name="back" />Clients</Link>
    <Notice sp={await searchParams} />
    <section className="hero card"><div className="hero-main"><span className="ctile xl" style={{ background: 'linear-gradient(135deg,#6366f1,#8b5cf6)' }}><Icon name="building" /></span>
      <div className="hero-txt"><div className="row"><h1>{d.i.name}</h1><span className={`badge ${tone}`}>{label}</span>{s.requested && <span className="badge warn">Wants {PLANS[s.requested].name}</span>}{!d.i.activated_at && <span className="badge bad">Not activated</span>}</div>
        <p className="muted">{d.i.district} · joined {day(d.i.created_at)} · {owner ? `${owner.name}, ${owner.email}` : 'no owner'}{d.i.phone ? ` · ${d.i.phone}` : ''}</p></div></div>
      <div className="hero-actions">{owner && <a className="btn secondary" href={`mailto:${owner.email}`}><Icon name="mail" />Email owner</a>}{cfg.n8n_url && <a className="btn secondary" href={cfg.n8n_url} target="_blank" rel="noopener noreferrer"><Icon name="send" />n8n</a>}</div></section>
    <div className="kpis">
      <Kpi icon="users" label="Active students" value={`${use.students} / ${s.plan.students}`} />
      <Kpi icon="user" label="Logins" value={`${use.staff} / ${s.plan.staff ?? '∞'}`} />
      <Kpi icon="user" label={`Teachers${s.yearly ? ' (yearly)' : ''}`} value={`${use.teachers} / ${s.teachers ?? '∞'}`} />
      <Kpi icon="send" label="SMS units this month" value={`${use.sms} / ${s.plan.sms}`} />
      <Kpi icon="bell" label="Messages, 30 days" value={`${d.stats.sent30} sent`} tone={d.stats.failed30 ? 'bad' : ''} foot={<small>{d.stats.failed30} failed · {d.stats.classes} classes · {money(d.stats.collected)} fees this month</small>} />
    </div>
    <div className="two-col">
      <section className="card"><div className="card-head"><h2>Activate or extend a plan</h2><small className="muted">{s.trial ? `Trial ends ${s.end}` : `Paid until ${s.end ?? '—'}`}</small></div>
        <form action={adminActivate} className="stackform"><input type="hidden" name="id" value={id} />
          <div className="fgrid">
            <Field label="Plan"><select name="plan" defaultValue={want}>{PAID.map((k) => <option key={k} value={k}>{PLANS[k].name} · {money(PLANS[k].priceCents)}/month</option>)}</select></Field>
            <Field label="Months" hint="12 = yearly. Same plan adds to the current end date."><input name="months" type="number" min={1} max={36} defaultValue={1} required /></Field>
            <Field label="Amount received (LKR)" hint="Leave blank if free"><input name="amount" inputMode="decimal" placeholder={String(PLANS[want].priceCents / 100)} /></Field>
            <Field label="Method"><select name="method" defaultValue="bank"><option value="bank">Bank transfer</option><option value="cash">Cash</option><option value="online">Online</option><option value="free">Free / promo</option></select></Field>
            <Field label="Reference" hint="Slip number or note"><input name="reference" maxLength={120} /></Field>
          </div><button><Icon name="check" />Activate plan</button></form></section>
      <div>
        <section className="card"><div className="card-head"><h2>Trial</h2></div>
          <form action={adminTrial} className="row"><input type="hidden" name="id" value={id} /><Field label={s.trial ? 'Trial ends on' : 'Move back to a trial ending on'}><input type="date" name="trial_ends" defaultValue={s.trial ? d.i.trial_ends : addDays(today(), 14)} required /></Field><button className="secondary">Save trial date</button></form></section>
        {!d.i.activated_at && <section className="card"><div className="card-head"><h2>Waiting for activation</h2></div>
          <p className="muted small">The owner signed up{d.i.mobile ? ` with mobile ${d.i.mobile}` : ''} but has not entered the activation code yet. If the code did not reach them, you can activate the account yourself after checking who they are.</p>
          <form action={adminActivateAccount} className="row"><input type="hidden" name="id" value={id} /><input name="reason" placeholder="How you checked (kept in the log)" maxLength={200} style={{ flex: 1 }} />
            <button>Activate now</button></form>
          <details className="delclient"><summary className="linkbtn danger-text">Delete this sign-up</summary>
            <p className="muted small">For fake, duplicate or abandoned sign-ups. Removes the institute, its owner login and anything it holds. This cannot be undone.</p>
            <form action={adminDeleteClient} className="stackform"><input type="hidden" name="id" value={id} />
              <Field label={`Type "${d.i.name}" to confirm`}><input name="confirm" required autoComplete="off" /></Field>
              <input name="reason" placeholder="Reason (kept in the log)" maxLength={200} />
              <button className="danger"><Icon name="trash" />Delete permanently</button></form></details></section>}
        <section className="card"><div className="card-head"><h2>{d.i.suspended ? 'Account is paused' : 'Pause account'}</h2></div>
          <p className="muted small">{d.i.suspended ? 'The client sees a "contact support" screen and no messages are sent. Their data is kept.' : 'Locks the app for this client (for example unpaid or abuse) without deleting anything.'}</p>
          <form action={adminSuspend} className="row"><input type="hidden" name="id" value={id} />{!d.i.suspended && <input name="reason" placeholder="Reason (kept in the log)" maxLength={200} style={{ flex: 1 }} />}
            <button className={d.i.suspended ? '' : 'secondary danger-text'}>{d.i.suspended ? 'Resume account' : 'Pause account'}</button></form></section>
      </div>
    </div>
    {d.reqs.length > 0 && <section className="card"><div className="card-head"><h2>Plan requests</h2></div>
      <ul className="roster">{d.reqs.map((r) => <li key={r.id}><Link href={`/admin/payments/${r.id}`} className="who"><span><b>{PLANS[r.plan as keyof typeof PLANS].name} · {periodText(r.months)} · {money(r.amount_cents)}</b><small className="code">{r.code}</small></span></Link>
        <span className="rmeta"><span className={`badge ${STATUS[r.status][1]}`}>{STATUS[r.status][0]}</span></span><small className="muted">{day(r.created_at)}</small></li>)}</ul></section>}
    <section className="card"><div className="card-head"><h2>Team</h2><small className="muted">Reset gives a temporary password to share privately</small></div>
      <ul className="roster">{d.users.map((u) => <li key={u.id} className={u.active ? '' : 'dim'}><span className="who"><span className="avatar sm">{u.name.split(/\s+/).map((w: string) => w[0]).slice(0, 2).join('').toUpperCase()}</span><span><b>{u.name}</b><small>{u.email} · last login {when(u.last_login_at)}</small></span></span>
        <span className="rmeta"><span className={`badge ${u.role === 'owner' ? 'info' : ''}`}>{u.role}</span>{!u.active && <span className="badge bad">disabled</span>}{u.mfa && <span className="badge good" title={u.mfa === 'sms' ? 'SMS codes' : 'Authenticator app'}>2-step · {u.mfa === 'sms' ? 'SMS' : 'app'}</span>}</span><ResetPassword userId={u.id} action={adminResetPassword} />
          {u.mfa && <form action={adminResetMfa} className="row mfareset"><input type="hidden" name="id" value={id} /><input type="hidden" name="user_id" value={u.id} />
            <input name="reason" placeholder="How you checked who they are" maxLength={200} aria-label={`Reason for ${u.email}`} /><button className="secondary sm">Turn off 2-step</button></form>}</li>)}</ul></section>
    <div className="two-col">
      <section className="card"><div className="card-head"><h2>Payments received</h2></div>
        {d.bills.length === 0 ? <p className="muted">No payments recorded yet.</p> : <ul className="roster">{d.bills.map((b) => <li key={b.id}><span className="who"><span><b>{money(b.amount_cents)} · {PLANS[b.plan as keyof typeof PLANS]?.name} × {b.months}</b><small>{b.method}{b.reference ? ` · ${b.reference}` : ''} · until {b.paid_until}</small></span></span><small className="muted">{day(b.created_at)}</small><span /></li>)}</ul>}</section>
      <section className="card"><div className="card-head"><h2>Private note</h2></div>
        <form action={adminNote} className="stackform"><input type="hidden" name="id" value={id} /><textarea name="note" rows={4} defaultValue={d.i.admin_note ?? ''} placeholder="Only admins see this" /><button className="secondary">Save note</button></form></section>
    </div>
    <section className="card"><div className="card-head"><h2>Activity</h2></div>
      {d.logs.length === 0 ? <p className="muted">No admin activity for this client yet.</p> : <ul className="alog">{d.logs.map((l) => <li key={l.id}><b>{l.action}</b>{l.detail && <span className="muted"> · {l.detail}</span>}<small className="muted">{l.admin ?? 'script'} · {when(l.created_at)}</small></li>)}</ul>}</section></>;
}

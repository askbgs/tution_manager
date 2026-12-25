import Link from 'next/link';
import { notFound } from 'next/navigation';
import { system } from '@/lib/db';
import { payUrl, paymentMessage, periodText, STATUS } from '@/lib/payments';
import { PLANS } from '@/lib/plans';
import { getSettings } from '@/lib/settings';
import { money } from '@/lib/util';
import { adminApprove, adminDeleteRequest, adminMarkSent, adminReject, adminSendDetails } from '../../../actions';
import { Icon } from '../../../../icons';
import { Field, Notice, type SP } from '../../../../ui';
import { when } from '../../../fmt';
export default async function Page({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: SP }) {
  const id = Number((await params).id) || 0;
  const d = await system(async (q) => ({
    r: (await q(`SELECT r.*, i.name AS institute, i.phone AS inst_phone, u.name AS owner, u.email, a.name AS decider FROM plan_request r JOIN institute i ON i.id=r.institute_id
      LEFT JOIN app_user u ON u.institute_id=r.institute_id AND u.role='owner' LEFT JOIN platform_admin a ON a.id=r.decided_by WHERE r.id=$1`, [id]))[0],
    slips: await q('SELECT * FROM payment_slip WHERE request_id=$1 ORDER BY id DESC', [id]),
  }));
  if (!d.r) notFound();
  const r = d.r, cfg = await getSettings(), p = PLANS[r.plan as keyof typeof PLANS], open = ['requested', 'sent', 'slip_received'].includes(r.status);
  const msg = paymentMessage(r, cfg), latest = d.slips[0], waPhone = (r.inst_phone ?? '').replace(/\D/g, '').replace(/^0/, '94');
  const match = (s: any) => s.amount_cents === null ? ['amount not read', 'warn'] : s.amount_cents === r.amount_cents ? ['amount matches', 'good'] : [`${s.amount_cents > r.amount_cents ? 'more' : 'less'} than expected by ${money(Math.abs(s.amount_cents - r.amount_cents))}`, 'bad'];
  return <>
    <Link href="/admin/payments" className="backlink"><Icon name="back" />Payments</Link>
    <Notice sp={await searchParams} />
    <section className="hero card"><div className="hero-main"><span className="ctile xl" style={{ background: 'linear-gradient(135deg,#6366f1,#8b5cf6)' }}><Icon name="card" /></span>
      <div className="hero-txt"><div className="row"><h1>{r.institute}</h1><span className={`badge ${STATUS[r.status][1]}`}>{STATUS[r.status][0]}</span></div>
        <p className="muted">{p.name} · {periodText(r.months)} · <b>{money(r.amount_cents)}</b> · code <span className="code">{r.code}</span>{r.promo_code && <> · promo <b>{r.promo_code}</b>{r.discount_cents > 0 && <> (list {money(r.list_cents)}, {money(r.discount_cents)} off)</>}{r.bonus_months > 0 && <> +{r.bonus_months} free month{r.bonus_months === 1 ? '' : 's'}</>}</>} · requested {when(r.created_at)}</p>
        <p className="muted small">{r.owner}, {r.email}{r.inst_phone ? ` · ${r.inst_phone}` : ''}{r.sent_at ? ` · details sent ${when(r.sent_at)} (${r.sent_via})` : ''}{r.decided_at ? ` · decided ${when(r.decided_at)} by ${r.decider ?? 'admin'}` : ''}</p>
        {r.decision_note && <p className="danger-text small">Reason: {r.decision_note}</p>}</div></div>
      <div className="hero-actions"><Link className="btn secondary" href={`/admin/clients/${r.institute_id}`}><Icon name="building" />Client</Link><a className="btn secondary" href={payUrl(r.code)} target="_blank" rel="noopener noreferrer"><Icon name="card" />Pay page</a></div></section>

    {['requested', 'sent'].includes(r.status) && <section className="card"><div className="card-head"><h2>{r.status === 'sent' ? 'Send payment details again' : 'Send payment details'}</h2><small className="muted">Plan summary, amount, code, bank details and the slip upload link</small></div>
      <form action={adminSendDetails} className="stackform"><input type="hidden" name="id" value={id} />
        <div className="fgrid"><Field label="Email"><input name="email" type="email" defaultValue={r.email ?? ''} /></Field><Field label="WhatsApp number" hint="From the client's Settings"><input name="phone" type="tel" defaultValue={r.inst_phone ?? ''} placeholder="077 123 4567" /></Field></div>
        <div className="row"><label className="check"><input type="checkbox" name="channels" value="email" defaultChecked />Email</label><label className="check"><input type="checkbox" name="channels" value="whatsapp" defaultChecked={!!r.inst_phone} />WhatsApp</label></div>
        <Field label="Subject"><input name="subject" defaultValue={msg.subject} /></Field>
        <Field label="Message"><textarea name="text" rows={14} defaultValue={msg.text} /></Field>
        {!cfg.bank_details && <p className="note err">Add your bank details in Settings so they appear in the message.</p>}
        <div className="row"><button><Icon name="send" />Send with n8n</button>
          {waPhone && <a className="btn secondary" href={`https://wa.me/${waPhone}?text=${encodeURIComponent(msg.text)}`} target="_blank" rel="noopener noreferrer"><Icon name="chat" />Open in WhatsApp</a>}
          <a className="btn secondary" href={`mailto:${r.email ?? ''}?subject=${encodeURIComponent(msg.subject)}&body=${encodeURIComponent(msg.text)}`}><Icon name="mail" />Open in email</a></div></form>
      {r.status === 'requested' && <form action={adminMarkSent} className="row" style={{ marginTop: 10 }}><input type="hidden" name="id" value={id} /><button className="secondary sm">Mark as sent</button><small className="muted">If you sent it yourself with the buttons above</small></form>}</section>}

    <section className="card"><div className="card-head"><h2>Payment slips</h2><small className="muted">Read by n8n from the uploaded file. Check against your bank statement.</small></div>
      {d.slips.length === 0 ? <p className="muted">No slip yet. It appears here a minute or two after the client uploads it.</p> :
      <ul className="slips">{d.slips.map((s) => { const [mt, tone] = match(s); return <li key={s.id} className="slip">
        <div className="slipgrid">
          <div><small>Payer</small><b>{s.payer_name ?? '—'}</b></div><div><small>Amount on slip</small><b>{s.amount_cents !== null ? money(s.amount_cents) : '—'}</b><span className={`badge ${tone}`}>{mt}</span></div>
          <div><small>Paid on</small><b>{s.paid_on ?? '—'}</b></div><div><small>Reference</small><b>{s.reference ?? '—'}</b></div><div><small>Bank</small><b>{s.bank ?? '—'}</b></div><div><small>Received</small><b>{when(s.received_at)}</b></div>
        </div>
        {s.extracted?.code_on_slip && s.extracted.code_on_slip.toUpperCase() !== r.code && <p className="warn-text small">Code written on the slip: {s.extracted.code_on_slip}</p>}
        {s.file_url && <a href={s.file_url} target="_blank" rel="noopener noreferrer" className="btn secondary sm"><Icon name="receipt" />Open slip in Google Drive</a>}</li>; })}</ul>}</section>

    {open && <div className="two-col">
      <section className="card"><div className="card-head"><h2>Approve and activate</h2></div>
        <form action={adminApprove} className="stackform"><input type="hidden" name="id" value={id} />
          <div className="fgrid"><Field label="Amount received (LKR)"><input name="amount" inputMode="decimal" required defaultValue={String((latest?.amount_cents ?? r.amount_cents) / 100)} /></Field>
            <Field label="Method"><select name="method" defaultValue="bank"><option value="bank">Bank transfer</option><option value="online">Online payment</option></select></Field>
            <Field label="Reference"><input name="reference" maxLength={120} defaultValue={`${r.code}${latest?.reference ? ` / ${latest.reference}` : ''}`} /></Field></div>
          <label className="check"><input type="checkbox" name="notify" defaultChecked />Tell the client by email and WhatsApp</label>
          <p className="muted small">Activates {p.name} for {periodText(r.months)} and records the payment.</p>
          <button><Icon name="check" />Approve and activate</button></form></section>
      <section className="card"><div className="card-head"><h2>Reject</h2></div>
        <form action={adminReject} className="stackform"><input type="hidden" name="id" value={id} />
          <Field label="Reason" hint="The client sees this"><input name="reason" maxLength={300} placeholder="e.g. Payment not found in our account" required /></Field>
          <label className="check"><input type="checkbox" name="notify" defaultChecked />Tell the client by email and WhatsApp</label>
          <button className="secondary danger-text">Reject payment</button></form></section>
    </div>}

    {r.status !== 'approved' && <section className="card dangerzone"><div className="card-head"><h2>Delete request</h2><small className="muted">Removes this request for good. The client is not told. Use it for duplicates, tests or spam.</small></div>
      <form action={adminDeleteRequest} className="stackform"><input type="hidden" name="id" value={id} />
        {d.slips.length > 0 && <label className="check"><input type="checkbox" name="slips" />Also delete its {d.slips.length} payment slip{d.slips.length > 1 ? 's' : ''} (otherwise they move to Unmatched slips; the files stay in Google Drive)</label>}
        <div className="row"><Field label={`Type ${r.code} to confirm`}><input name="confirm" required autoComplete="off" aria-label="Confirm code" /></Field></div>
        <button className="secondary danger-text"><Icon name="trash" />Delete request</button></form></section>}
    {r.status === 'approved' && <p className="muted small">Approved requests are kept as the record of a paid plan and cannot be deleted.</p>}</>;
}

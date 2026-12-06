import { requireAdmin } from '@/lib/admin-auth';
import { system } from '@/lib/db';
import { PAID, PLANS, teacherLimitText } from '@/lib/plans';
import { getSettings } from '@/lib/settings';
import { money } from '@/lib/util';
import { adminAddAdmin, adminSaveSettings, adminToggleAdmin } from '../../actions';
import { Icon } from '../../../icons';
import { Field, Notice, type SP } from '../../../ui';
import { when } from '../../fmt';
export default async function Page({ searchParams }: { searchParams: SP }) {
  const me = await requireAdmin(), cfg = await getSettings();
  const admins = await system((q) => q('SELECT id, name, email, active, last_login_at FROM platform_admin ORDER BY id'));
  return <div className="formpage wide"><div className="phead"><div><h1>Settings</h1><p className="sub">Sign-up, trials, billing text, announcements and admins</p></div></div>
    <Notice sp={await searchParams} />
    <form action={adminSaveSettings} className="sform">
      <fieldset className="card"><legend><span className="lico"><Icon name="userplus" /></span><span><b>Sign-up and trial</b><small>Who can create a new institute, and for how long the free trial runs</small></span></legend>
        <div className="fgrid">
          <Field label="New sign-ups"><select name="signup_mode" defaultValue={cfg.signup_mode}><option value="open">Open to anyone</option><option value="invite">Invite code only</option><option value="closed">Closed</option></select></Field>
          <Field label="Invite code" hint="Needed when sign-ups are invite only"><input name="invite_code" defaultValue={cfg.invite_code} autoComplete="off" /></Field>
          <Field label="Trial length (days)" hint="For new sign-ups. 1 to 60"><input name="trial_days" type="number" min={1} max={60} defaultValue={cfg.trial_days} /></Field>
        </div></fieldset>
      <fieldset className="card"><legend><span className="lico"><Icon name="wallet" /></span><span><b>Billing and support</b><small>Shown to owners on the Plan &amp; billing page</small></span></legend>
        <div className="fgrid">
          <Field label="Payment instructions (English)" hint="One point per line. Owners see them as a bullet list"><textarea name="billing_note" rows={6} defaultValue={cfg.billing_note} placeholder={'Choose your plan on the Plan & billing page\nTransfer the exact amount to our bank account\n...'} /></Field>
          <Field label="Payment instructions (Tamil)" hint="Shown when the owner's app is in Tamil. If empty, the English ones are shown"><textarea name="billing_note_ta" rows={6} lang="ta" defaultValue={cfg.billing_note_ta} /></Field>
          <Field label="Support contact" hint="For example WhatsApp 077 123 4567"><input name="support_contact" defaultValue={cfg.support_contact} /></Field>
          <Field label="Bank details" hint="Shown on the pay page and in payment messages"><textarea name="bank_details" rows={4} defaultValue={cfg.bank_details} placeholder={'Bank: ...\nBranch: ...\nAccount name: ...\nAccount number: ...'} /></Field>
          <Field label="Online payment link" hint="Optional, for example a PayHere payment link"><input name="online_payment_url" type="url" defaultValue={cfg.online_payment_url} /></Field>
        </div></fieldset>
      <fieldset className="card"><legend><span className="lico"><Icon name="bell" /></span><span><b>Announcement</b><small>A message at the top of every client&apos;s app. Leave empty for none</small></span></legend>
        <div className="fgrid"><Field label="Message"><input name="announcement" maxLength={300} defaultValue={cfg.announcement} placeholder="e.g. Scheduled maintenance on Sunday 6am-7am" /></Field></div></fieldset>
      <fieldset className="card"><legend><span className="lico"><Icon name="send" /></span><span><b>Automation</b><small>Links to your n8n workflows</small></span></legend>
        <div className="fgrid"><Field label="n8n workflow URL"><input name="n8n_url" type="url" defaultValue={cfg.n8n_url} placeholder="https://n8n.example.com/workflow/..." /></Field>
          <Field label="Slip upload form (n8n)" hint="The form's production URL. The request code is added automatically"><input name="slip_upload_url" type="url" defaultValue={cfg.slip_upload_url} placeholder="https://n8n.example.com/form/tcm-payment-slip" /></Field>
          <Field label="Client notification webhook (n8n)" hint="Sends activation codes, payment details and confirmations by email / SMS / WhatsApp"><input name="n8n_notify_url" type="url" defaultValue={cfg.n8n_notify_url} placeholder="https://n8n.example.com/webhook/tcm-notify" /></Field></div>
        <Field label="Activation code webhook (n8n)" hint="The 'Tuition Manager - activation codes' workflow. Empty: the notification webhook above is used."><input name="n8n_activation_url" type="url" defaultValue={cfg.n8n_activation_url} placeholder="https://n8n.example.com/webhook/tcm-activation" /></Field>
        <div className="field"><span>Send activation codes for new sign-ups by</span>
          <div className="row">{[['email', 'Email'], ['sms', 'SMS'], ['whatsapp', 'WhatsApp']].map(([v, l]) => <label key={v} className="check"><input type="checkbox" name="activation_channels" value={v} defaultChecked={cfg.activation_channels.split(',').includes(v)} />{l}</label>)}</div>
          <small className="hint">New institutes must enter the 6-digit code before they can use the app. Codes go through the notification webhook above.</small></div></fieldset>
      <div className="savebar"><button>Save settings</button></div>
    </form>
    <section className="card"><div className="card-head"><h2>Plans</h2><small className="muted">Change limits in lib/plan-data.json</small></div>
      <ul className="roster">{PAID.map((k) => <li key={k}><span className="who"><span><b>{PLANS[k].name} · {money(PLANS[k].priceCents)}/month</b><small>{PLANS[k].students} students · {PLANS[k].staff ?? 'unlimited'} logins · {teacherLimitText(PLANS[k])} · {PLANS[k].sms} SMS units{PLANS[k].finance ? ' · expenses & profit' : ''}</small></span></span><span /><span /></li>)}</ul></section>
    <section className="card"><div className="card-head"><h2>Admins</h2></div>
      <ul className="roster">{admins.map((a) => <li key={a.id} className={a.active ? '' : 'dim'}><span className="who"><span className="avatar sm">{a.name.slice(0, 1).toUpperCase()}</span><span><b>{a.name}{a.id === me.id ? ' (you)' : ''}</b><small>{a.email} · last login {when(a.last_login_at)}</small></span></span>
        <span className="rmeta">{!a.active && <span className="badge bad">disabled</span>}</span>
        {a.id === me.id ? <span /> : <form action={adminToggleAdmin}><input type="hidden" name="id" value={a.id} /><button className="secondary sm">{a.active ? 'Disable' : 'Enable'}</button></form>}</li>)}</ul>
      <form action={adminAddAdmin} className="fgrid" style={{ marginTop: 16 }}><Field label="Name"><input name="name" required /></Field><Field label="Email"><input name="email" type="email" required /></Field>
        <Field label="Password" hint="At least 10 characters"><input name="password" type="password" minLength={10} required autoComplete="new-password" /></Field><button><Icon name="plus" />Add admin</button></form></section>
  </div>;
}

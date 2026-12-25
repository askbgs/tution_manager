import { initials } from '@/lib/codes';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { requireUser } from '@/lib/auth';
import { tenant } from '@/lib/db';
import { getT } from '@/lib/i18n';
import { addStaff, saveSettings, toggleStaff } from '../../actions';
import { Icon } from '../../icons';
import { Avatar } from '../../student-ui';
import { LogoInput } from '../../logo-input';
import { logoSrc } from '@/lib/logo';
import { Field, Notice, PageHead, type SP } from '../../ui';
import { baseUrl } from '@/lib/receipt-link';
export default async function Page({ searchParams }: { searchParams: SP }) {
  const u = await requireUser({ perm: 'owner' }), { t } = await getT();
  if (u.role !== 'owner') redirect('/');
  const d = await tenant(u.institute_id, async (q) => ({ i: (await q('SELECT * FROM institute'))[0], staff: await q('SELECT id,name,email,role,active FROM app_user ORDER BY role DESC, id') }));
  return <div className="formpage wide"><PageHead title={t('Settings')} sub={t('Institute details, fee rules and your team')} />
    <Notice sp={await searchParams} />
    <form action={saveSettings} className="sform">
      <fieldset className="card"><legend><span className="lico"><Icon name="building" /></span><span><b>{t('Institute')}</b><small>{t('Shown on receipts and messages')}</small></span></legend>
        <div className="field"><span>{t('Logo')}</span><LogoInput current={logoSrc(d.i)} initial={d.i.name.trim().charAt(0).toUpperCase()}
          l={{ choose: t('Upload logo'), change: t('Change logo'), remove: t('Remove logo'), hint: t('PNG, JPG or WebP, up to 300 KB. A square logo looks best.'), tooBig: t('The logo must be 300 KB or smaller. Try a smaller PNG or JPG.') }} /></div>
        <div className="fgrid"><Field label={t('Institute name')}><input name="name" defaultValue={d.i.name} required /></Field>
          <Field label={t('Tagline')} hint={t('A short line under your name, e.g. Excellence in Science since 2010')}><input name="tagline" maxLength={120} defaultValue={d.i.tagline ?? ''} placeholder={t('e.g. Excellence in Science since 2010')} /></Field>
          <Field label={t('Student ID letters')} hint={`${t('2 letters at the start of every student ID')}: ${(d.i.code ?? initials(d.i.name))}DM0001`}><input name="code" maxLength={2} pattern="[A-Za-z]{2}" defaultValue={d.i.code ?? ''} placeholder={initials(d.i.name)} style={{ textTransform: 'uppercase' }} /></Field>
          <Field label={t('Contact number')}><input name="phone" type="tel" defaultValue={d.i.phone ?? ''} placeholder="026 222 1234" /></Field>
          <Field label={t('District')}><input value={d.i.district} disabled /></Field></div>
        <Field label={t('Address')}><textarea name="address" rows={2} maxLength={250} defaultValue={d.i.address ?? ''} placeholder="No. 12, Main Street, Trincomalee" /></Field></fieldset>
      <fieldset className="card"><legend><span className="lico"><Icon name="bell" /></span><span><b>{t('Fees and reminders')}</b><small>{t('When monthly fees fall due and when parents are reminded')}</small></span></legend>
        <div className="fgrid"><Field label={t('Fee due day of month')} hint={t('1 to 28')}><input type="number" name="due_day" min={1} max={28} defaultValue={d.i.due_day} /></Field>
          <Field label={t('Remind days before due')} hint={t('0 to 20. Overdue reminders follow on the day after and a week after.')}><input type="number" name="remind_before" min={0} max={20} defaultValue={d.i.remind_before} /></Field></div>
        <input type="hidden" name="receipt_ch_shown" value="1" />
        <div className="field"><span>{t('After each payment, send the receipt to the parent by')}</span>
          <div className="rchans">{[['email', t('Email'), 'mail'], ['whatsapp', 'WhatsApp', 'chat'], ['sms', 'SMS', 'phone']].map(([k, l, ic]) =>
            <label key={k} className="chpick"><input type="checkbox" name="receipt_ch" value={k} defaultChecked={(d.i.receipt_channels ?? []).includes(k)} /><Icon name={ic} />{l}</label>)}</div>
          <small className="hint">{t('Email goes to the parent email. WhatsApp and SMS go to parents who chose that way and agreed to messages. SMS uses your SMS allowance. Wording: Reminders → Message wording.')}</small></div></fieldset>
      <fieldset className="card"><legend><span className="lico"><Icon name="play" /></span><span><b>{t('Lessons and student portal')}</b><small>{t('Students and parents sign in with the mobile number or email you saved for the student')}</small></span></legend>
        <div className="fgrid"><input type="hidden" name="lms_shown" value="1" /><Field label={t('When a fee is overdue')} hint={t('Lessons published before that stay open. Paying the fee unlocks the rest at once.')}>
          <select name="lms_lock" defaultValue={d.i.lms_lock_days === null ? 'never' : String(d.i.lms_lock_days)}>
            <option value="never">{t('Never lock lessons')}</option>
            {[0, 3, 7, 14, 30].map((n) => <option key={n} value={n}>{n === 0 ? t('Lock new lessons once a fee is overdue') : `${t('Lock new lessons when a fee is overdue by')} ${n} ${t('days')}`}</option>)}</select></Field>
          <Field label={t('Student portal link')} hint={t('Share it with parents, e.g. in your WhatsApp group.')}><input value={`${await baseUrl()}/portal`} readOnly /></Field></div></fieldset>
      <div className="savebar"><button>{t('Save')}</button></div>
    </form>
    <Link href="/team" className="card linkcard"><span className="lico"><Icon name="users" /></span><span><b>{t('Team & roles')}</b><small>{t('Add staff and choose what each role can see and do')}</small></span><Icon name="chevron" /></Link></div>;
}

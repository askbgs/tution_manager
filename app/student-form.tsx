import { saveStudent } from './actions';
import { Icon } from './icons';
import { Field } from './ui';
import { ChannelPicker } from './channel-picker';
/** Compact one-screen layout for the Add student popup. */
export function StudentFieldsCompact({ t }: { t: (k: string) => string }) {
  return <div className="cgrid">
    <Field label={t('Name')}><input name="name" required placeholder="e.g. Kavin Raj" autoFocus /></Field>
    <Field label={t('Parent name')}><input name="parent_name" /></Field>
    <Field label={t('Parent phone')}><input name="parent_phone" type="tel" placeholder="077 123 4567" /></Field>
    <Field label={t('Parent email')}><input name="parent_email" type="email" placeholder="parent@example.com" /></Field>
    <Field label={t('Message language')}><select name="language" defaultValue="ta"><option value="ta">தமிழ்</option><option value="en">English</option></select></Field>
    <div className="field span2"><span>{t('Send by')}</span><ChannelPicker hint={t('At least one is needed')} /></div>
    <label className="toggle-row span2"><input type="checkbox" name="consent" /><span><b>{t('Parent agreed to receive messages')}</b><small>{t('Required before any reminder is sent')}</small></span></label>
    <details className="span2 moredetails"><summary className="linkbtn">{t('More details (optional)')}</summary><div className="cgrid">
      <Field label={t('WhatsApp number')} hint={t('If different from the parent phone')}><input name="whatsapp" type="tel" placeholder="077 123 4567" /></Field>
      <Field label={t('Date of birth')}><input name="dob" type="date" max={new Date().toISOString().slice(0, 10)} /></Field>
      <Field label={t('Student email')}><input name="student_email" type="email" placeholder="student@example.com" /></Field>
      <Field label={t('Address')}><input name="address" maxLength={200} /></Field>
      <Field label={t('City')}><input name="city" maxLength={60} /></Field>
      <Field label={t('Country')}><input name="country" maxLength={60} placeholder="Sri Lanka" /></Field>
    </div></details>
  </div>;
}
/** The student fields, shared by the full-page form and the Add student popup. */
export function StudentFields({ s, t }: { s?: any; t: (k: string) => string }) {
  return <>
    {s && <input type="hidden" name="id" value={s.id} />}
    <fieldset className="card"><legend><span className="lico"><Icon name="users" /></span><span><b>{t('Student')}</b><small>{t('Basic details')}</small></span></legend>
      <div className="fgrid"><Field label={t('Name')}><input name="name" required defaultValue={s?.name} placeholder="e.g. Kavin Raj" autoFocus={!s} /></Field>
        <Field label={t('Date of birth')} hint={t('Optional')}><input name="dob" type="date" max={new Date().toISOString().slice(0, 10)} defaultValue={s?.dob ?? ''} /></Field>
        <Field label={t('Student email')} hint={t('Optional')}><input name="student_email" type="email" placeholder="student@example.com" defaultValue={s?.student_email ?? ''} /></Field></div></fieldset>
    <fieldset className="card"><legend><span className="lico"><Icon name="home" /></span><span><b>{t('Address')}</b><small>{t('Optional')}</small></span></legend>
      <div className="fgrid"><Field label={t('Address')}><input name="address" maxLength={200} defaultValue={s?.address ?? ''} placeholder={t('e.g. 12 Main Street')} /></Field>
        <Field label={t('City')}><input name="city" maxLength={60} defaultValue={s?.city ?? ''} placeholder="Trincomalee" /></Field>
        <Field label={t('Country')}><input name="country" maxLength={60} defaultValue={s?.country ?? ''} placeholder="Sri Lanka" /></Field></div></fieldset>
    <fieldset className="card"><legend><span className="lico"><Icon name="phone" /></span><span><b>{t('Parent')}</b><small>{t('Who receives reminders and alerts')}</small></span></legend>
      <div className="fgrid">
        <Field label={t('Parent name')}><input name="parent_name" defaultValue={s?.parent_name ?? ''} /></Field>
        <Field label={t('Parent phone')} hint={t('Sri Lankan mobile, e.g. 077 123 4567')}><input name="parent_phone" type="tel" placeholder="077 123 4567" defaultValue={s?.parent_phone ?? ''} /></Field>
        <Field label={t('Parent email')} hint={t('Receipts are emailed here')}><input name="parent_email" type="email" placeholder="parent@example.com" defaultValue={s?.parent_email ?? ''} /></Field>
        <Field label={t('WhatsApp number')} hint={t('If different from the parent phone. Outside Sri Lanka: start with + and the country code')}><input name="whatsapp" type="tel" placeholder="077 123 4567" defaultValue={s?.whatsapp ?? ''} /></Field>
      </div></fieldset>
    <fieldset className="card"><legend><span className="lico"><Icon name="bell" /></span><span><b>{t('Messages')}</b><small>{t('How and in which language to contact the parent')}</small></span></legend>
      <div className="fgrid">
        <div className="field"><span>{t('Send by')}</span><ChannelPicker initial={s?.channels} hint={t('At least one is needed')} /><small className="hint">{t('Choose one or more. Each message goes to every one you choose.')}</small></div>
        <Field label={t('Message language')}><select name="language" defaultValue={s?.language ?? 'ta'}><option value="ta">தமிழ்</option><option value="en">English</option></select></Field>
      </div>
      <label className="toggle-row"><input type="checkbox" name="consent" defaultChecked={s?.consent} /><span><b>{t('Parent agreed to receive messages')}</b><small>{t('Required before any reminder is sent')}</small></span></label>
      {s && <label className="toggle-row"><input type="checkbox" name="active" defaultChecked={s.active} /><span><b>{t('Active')}</b><small>{t('Inactive students get no new fees or messages')}</small></span></label>}
    </fieldset>
  </>;
}
export function StudentForm({ s, t, cancel }: { s?: any; t: (k: string) => string; cancel: string }) {
  return <form action={saveStudent} className="sform"><StudentFields s={s} t={t} />
    <div className="savebar"><a href={cancel} className="btn secondary">{t('Cancel')}</a><button>{s ? t('Save changes') : t('Add student')}</button></div></form>;
}

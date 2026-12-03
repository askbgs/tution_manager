import { saveStudent } from './actions';
import { Icon } from './icons';
import { Field } from './ui';
export function StudentForm({ s, t }: { s?: any; t: (k: string) => string }) {
  return <form action={saveStudent} className="sform">
    {s && <input type="hidden" name="id" value={s.id} />}
    <fieldset><legend><Icon name="users" />{t('Student')}</legend>
      <div className="fgrid"><Field label={t('Name')}><input name="name" required defaultValue={s?.name} placeholder="e.g. Kavin Raj" /></Field></div></fieldset>
    <fieldset><legend><Icon name="phone" />{t('Parent')}</legend>
      <div className="fgrid">
        <Field label={t('Parent name')}><input name="parent_name" defaultValue={s?.parent_name ?? ''} /></Field>
        <Field label={t('Parent phone')}><input name="parent_phone" type="tel" placeholder="077 123 4567" defaultValue={s?.parent_phone ?? ''} /></Field>
        <Field label={t('Parent email')}><input name="parent_email" type="email" placeholder="parent@example.com" defaultValue={s?.parent_email ?? ''} /></Field>
      </div></fieldset>
    <fieldset><legend><Icon name="bell" />{t('Messages')}</legend>
      <div className="fgrid">
        <Field label={t('Send by')}><select name="channel" defaultValue={s?.channel ?? 'whatsapp'}><option value="whatsapp">WhatsApp</option><option value="sms">SMS</option><option value="email">Email</option></select></Field>
        <Field label={t('Message language')}><select name="language" defaultValue={s?.language ?? 'ta'}><option value="ta">தமிழ்</option><option value="en">English</option></select></Field>
      </div>
      <label className="toggle-row"><input type="checkbox" name="consent" defaultChecked={s?.consent} /><span><b>{t('Parent agreed to receive messages')}</b><small>{t('Required before any reminder is sent')}</small></span></label>
      {s && <label className="toggle-row"><input type="checkbox" name="active" defaultChecked={s.active} /><span><b>{t('Active')}</b><small>{t('Inactive students get no new fees or messages')}</small></span></label>}
    </fieldset>
    <div className="sform-actions"><button>{s ? t('Save changes') : t('Add student')}</button></div>
  </form>;
}

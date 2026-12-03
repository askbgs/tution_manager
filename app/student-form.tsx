import { saveStudent } from './actions';
import { Field } from './ui';
export function StudentForm({ s, t }: { s?: any; t: (k: string) => string }) {
  return <form action={saveStudent} className="card grid">
    {s && <input type="hidden" name="id" value={s.id} />}
    <Field label={t('Name')}><input name="name" required defaultValue={s?.name} /></Field>
    <Field label={t('Parent name')}><input name="parent_name" defaultValue={s?.parent_name ?? ''} /></Field>
    <Field label={t('Parent phone')}><input name="parent_phone" placeholder="077 123 4567" defaultValue={s?.parent_phone ?? ''} /></Field>
    <Field label={t('Parent email')}><input name="parent_email" type="email" defaultValue={s?.parent_email ?? ''} /></Field>
    <Field label={t('Send by')}><select name="channel" defaultValue={s?.channel ?? 'whatsapp'}><option value="whatsapp">WhatsApp</option><option value="sms">SMS</option><option value="email">Email</option></select></Field>
    <Field label={t('Message language')}><select name="language" defaultValue={s?.language ?? 'ta'}><option value="ta">தமிழ்</option><option value="en">English</option></select></Field>
    <label className="check"><input type="checkbox" name="consent" defaultChecked={s?.consent} />{t('Parent agreed to receive messages')}</label>
    {s && <label className="check"><input type="checkbox" name="active" defaultChecked={s.active} />{t('Active')}</label>}
    <button>{s ? t('Save') : t('Add student')}</button>
  </form>;
}

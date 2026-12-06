import { saveTeacher } from './teacher-actions';
import { Icon } from './icons';
import { Field } from './ui';

export function TeacherForm({ t: tr, x }: { t: (s: string) => string; x?: any }) {
  const t = tr;
  return <form action={saveTeacher} className="sform">
    {x && <><input type="hidden" name="id" value={x.id} /><input type="hidden" name="active_shown" value="1" /></>}
    <fieldset className="card"><legend><span className="lico"><Icon name="user" /></span><span><b>{t('Teacher')}</b><small>{t('Name, subjects and how to reach them')}</small></span></legend>
      <div className="fgrid">
        <Field label={t('Name')}><input name="name" required maxLength={80} defaultValue={x?.name} placeholder="e.g. Mr. S. Rajan" autoFocus={!x} /></Field>
        <Field label={t('Subjects')} hint={t('e.g. Chemistry, Physics')}><input name="subjects" maxLength={200} defaultValue={x?.subjects ?? ''} /></Field>
        <Field label={t('Phone')}><input name="phone" type="tel" defaultValue={x?.phone ?? ''} placeholder="077 123 4567" /></Field>
        <Field label={t('WhatsApp number')} hint={t('If different from the phone')}><input name="whatsapp" type="tel" defaultValue={x?.whatsapp ?? ''} /></Field>
        <Field label={t('Email')}><input name="email" type="email" defaultValue={x?.email ?? ''} /></Field>
        <Field label={t('Qualifications')}><input name="qualifications" maxLength={300} defaultValue={x?.qualifications ?? ''} placeholder="e.g. B.Sc (Hons), 10 years" /></Field>
      </div></fieldset>
    <fieldset className="card"><legend><span className="lico"><Icon name="lock" /></span><span><b>{t('Private details')}</b><small>{t('Only staff who can edit teachers see these')}</small></span></legend>
      <div className="fgrid">
        <Field label={t('NIC')}><input name="nic" maxLength={20} defaultValue={x?.nic ?? ''} /></Field>
        <Field label={t('Bank account (for payments)')}><input name="bank" maxLength={300} defaultValue={x?.bank ?? ''} placeholder="Bank, branch, account number" /></Field>
      </div>
      <Field label={t('Notes')}><input name="notes" maxLength={500} defaultValue={x?.notes ?? ''} /></Field>
      {x && <label className="check"><input type="checkbox" name="active" defaultChecked={x.active} />{t('Active (teaching now)')}</label>}
    </fieldset>
    <div className="savebar"><button><Icon name="check" />{x ? t('Save changes') : t('Add teacher')}</button></div>
  </form>;
}

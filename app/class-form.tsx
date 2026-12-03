import { saveClass } from './actions';
import { Icon } from './icons';
import { Field } from './ui';
export function ClassForm({ c, t, cancel }: { c?: any; t: (k: string) => string; cancel: string }) {
  return <form action={saveClass} className="sform">
    {c && <input type="hidden" name="id" value={c.id} />}
    <fieldset className="card"><legend><span className="lico"><Icon name="book" /></span><span><b>{t('Class')}</b><small>{t('Name, subject and when it meets')}</small></span></legend>
      <div className="fgrid">
        <Field label={t('Name')}><input name="name" required defaultValue={c?.name} placeholder="e.g. A/L Physics 2027" autoFocus={!c} /></Field>
        <Field label={t('Subject')}><input name="subject" defaultValue={c?.subject ?? ''} placeholder="Physics" /></Field>
        <Field label={t('Schedule')}><input name="schedule" placeholder="Sat 8.00–10.00" defaultValue={c?.schedule ?? ''} /></Field>
      </div></fieldset>
    <fieldset className="card"><legend><span className="lico"><Icon name="wallet" /></span><span><b>{t('Fee')}</b><small>{t('Charged to each student every month')}</small></span></legend>
      <div className="fgrid"><Field label={t('Monthly fee (LKR)')} hint={t('Individual students can get a special fee')}><input name="fee" required inputMode="decimal" placeholder="2500" defaultValue={c ? (c.fee_cents / 100).toString() : ''} /></Field></div>
      {c && <label className="toggle-row"><input type="checkbox" name="active" defaultChecked={c.active} /><span><b>{t('Active')}</b><small>{t('Inactive classes get no new monthly fees')}</small></span></label>}
    </fieldset>
    <div className="savebar"><a href={cancel} className="btn secondary">{t('Cancel')}</a><button>{c ? t('Save changes') : t('Add class')}</button></div>
  </form>;
}

import { saveClass } from './actions';
import { Icon } from './icons';
import { Field } from './ui';
import { ScheduleEditor } from './schedule-editor';
import { DAYS, toSlots } from '@/lib/schedule';
export function ClassForm({ c, t, lang = 'en', cancel }: { c?: any; t: (k: string) => string; lang?: 'en' | 'ta'; cancel: string }) {
  return <form action={saveClass} className="sform">
    {c && <input type="hidden" name="id" value={c.id} />}
    <fieldset className="card"><legend><span className="lico"><Icon name="book" /></span><span><b>{t('Class')}</b><small>{t('Name and subject')}</small></span></legend>
      <div className="fgrid">
        <Field label={t('Name')}><input name="name" required defaultValue={c?.name} placeholder="e.g. A/L Physics 2027" autoFocus={!c} /></Field>
        <Field label={t('Subject')}><input name="subject" defaultValue={c?.subject ?? ''} placeholder="Physics" /></Field>
        <Field label={t('ID letters')} hint={t('2 letters used in student IDs, e.g. PH. Empty: taken from the name')}><input name="code" maxLength={2} pattern="[A-Za-z]{2}" defaultValue={c?.code ?? ''} placeholder="PH" style={{ textTransform: 'uppercase' }} /></Field>
      </div></fieldset>
    <fieldset className="card"><legend><span className="lico"><Icon name="clock" /></span><span><b>{t('Class times')}</b><small>{t('Pick the days, then the start and end time. Add another row for a different time.')}</small></span></legend>
      {c?.schedule && !c.sessions?.length && <p className="note small">{t('Current schedule')}: {c.schedule}</p>}
      <ScheduleEditor initial={toSlots(c?.sessions ?? [])} l={{ days: DAYS[lang], start: t('Start time'), end: t('End time'), add: t('Add another time'), remove: t('Remove'),
        none: t('No class times yet. You can add them later.'), pickDay: t('Choose at least one day'), endAfter: t('End time must be after the start time'), weekdays: t('Mon–Fri'), weekend: t('Sat & Sun') }} />
      {c && <label className="toggle-row"><input type="checkbox" name="notify" defaultChecked /><span><b>{t('Tell parents if the times change')}</b><small>{t('The new times go to the parents of every student in this class by WhatsApp, SMS or email.')}</small></span></label>}
    </fieldset>
    <fieldset className="card"><legend><span className="lico"><Icon name="wallet" /></span><span><b>{t('Fee')}</b><small>{t('Charged to each student every month')}</small></span></legend>
      <div className="fgrid"><Field label={t('Monthly fee (LKR)')} hint={t('Individual students can get a special fee')}><input name="fee" required inputMode="decimal" placeholder="2500" defaultValue={c ? (c.fee_cents / 100).toString() : ''} /></Field></div>
      {c && <label className="toggle-row"><input type="checkbox" name="active" defaultChecked={c.active} /><span><b>{t('Active')}</b><small>{t('Inactive classes get no new monthly fees')}</small></span></label>}
    </fieldset>
    <div className="savebar"><a href={cancel} className="btn secondary">{t('Cancel')}</a><button>{c ? t('Save changes') : t('Add class')}</button></div>
  </form>;
}

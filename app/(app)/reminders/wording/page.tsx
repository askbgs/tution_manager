import Link from 'next/link';
import { requireUser } from '@/lib/auth';
import { tenant } from '@/lib/db';
import { getT } from '@/lib/i18n';
import { defaultWording, PLACEHOLDERS, WORDING_KINDS } from '@/lib/reminders';
import { RECEIPT_CHANNELS, RECEIPT_DEFAULT, RECEIPT_WORDS } from '@/lib/receipt-mail';
import { saveWording } from '../../../message-actions';
import { Icon } from '../../../icons';
import { Notice, PageHead, type SP } from '../../../ui';

export default async function Page({ searchParams }: { searchParams: SP }) {
  const u = await requireUser({ perm: 'reminders' }), { t } = await getT(), sp = await searchParams;
  const [i] = await tenant(u.institute_id, (q) => q('SELECT msg_templates FROM institute'));
  const tpl: Record<string, string> = i.msg_templates ?? {};
  const NAMES: Record<string, [string, string]> = {
    before: [t('Fee reminder (before the due date)'), t('Sent a few days before a fee is due')], overdue: [t('Fee overdue'), t('Sent the day after the due date')],
    overdue7: [t('Fee overdue 7 days'), t('Sent a week after the due date')], absent: [t('Absence alert'), t('Sent when a student is marked absent')],
    timetable: [t('Class times'), t('Sent with "Send class times to parents"')], timechange: [t('Class time change'), t('Sent when class times are changed')],
    course: [t('Course enrolment'), t('Sent when a student joins a course, with the payment plan')],
  };
  const WORD: Record<string, string> = { student: t('student name'), student_id: t('student ID'), parent: t('parent name'), class: t('class or course'), amount: t('amount due'), date: t('date'), time: t('class time'), times: t('weekly class times'), plan: t('course payment plan'), institute: t('your institute name') };
  return <div className="formpage"><Link href="/reminders" className="backlink"><Icon name="back" />{t('Reminders')}</Link>
    <PageHead title={t('Message wording')} sub={t('Write the automatic messages in your own words. Leave a box empty to use the built-in text shown in it.')} />
    <Notice sp={sp} />
    <section className="card wordhelp"><b>{t('Words you can use')}</b><div className="chips">{PLACEHOLDERS.map((p) => <span key={p} className="chip"><code>{`{${p}}`}</code> {WORD[p]}</span>)}</div>
      <p className="muted small">{t('Example')}: <code>{t('Dear parent, {student} ({student_id}) has a fee of {amount} due on {date}. - {institute}')}</code></p></section>
    <form action={saveWording} className="sform">
      {WORDING_KINDS.map((k) => <fieldset key={k} className="card"><legend><span className="lico"><Icon name="send" /></span><span><b>{NAMES[k][0]}</b><small>{NAMES[k][1]}</small></span></legend>
        <div className="fgrid wording">
          <label className="field"><span>English</span><textarea name={`${k}.en`} rows={4} maxLength={700} defaultValue={tpl[`${k}.en`] ?? ''} placeholder={defaultWording(k, 'en')} /></label>
          <label className="field"><span>தமிழ்</span><textarea name={`${k}.ta`} rows={4} maxLength={700} lang="ta" defaultValue={tpl[`${k}.ta`] ?? ''} placeholder={defaultWording(k, 'ta')} /></label>
        </div>{(tpl[`${k}.en`] || tpl[`${k}.ta`]) && <small className="badge info">{t('Your wording')}</small>}</fieldset>)}
      <fieldset id="receipt" className="card"><legend><span className="lico"><Icon name="receipt" /></span><span><b>{t('Payment receipt')}</b><small>{t('Sent after a class or course fee is paid. Choose the ways in Settings.')}</small></span></legend>
        <p className="muted small">{t('Words for receipts')}: {RECEIPT_WORDS.map((w) => <code key={w}>{`{${w}}`} </code>)}</p>
        {RECEIPT_CHANNELS.map((ch) => <div key={ch} className="rchan"><b className="rchan-h"><Icon name={ch === 'email' ? 'mail' : ch === 'whatsapp' ? 'chat' : 'phone'} />{ch === 'email' ? t('Email') : ch === 'whatsapp' ? 'WhatsApp' : 'SMS'}</b>
          <div className="fgrid wording">
            <label className="field"><span>English</span><textarea name={`receipt_${ch}.en`} rows={ch === 'sms' ? 3 : 6} maxLength={700} defaultValue={tpl[`receipt_${ch}.en`] ?? ''} placeholder={RECEIPT_DEFAULT[ch].en} /></label>
            <label className="field"><span>தமிழ்</span><textarea name={`receipt_${ch}.ta`} rows={ch === 'sms' ? 3 : 6} maxLength={700} lang="ta" defaultValue={tpl[`receipt_${ch}.ta`] ?? ''} placeholder={RECEIPT_DEFAULT[ch].ta} /></label>
          </div>{ch === 'sms' && <small className="muted">{t('Keep SMS short: one SMS is 160 English or 70 Tamil characters.')}</small>}</div>)}
      </fieldset>
      <div className="savebar"><button><Icon name="check" />{t('Save wording')}</button></div>
    </form></div>;
}

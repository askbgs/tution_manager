import Link from 'next/link';
import { requireUser } from '@/lib/auth';
import { tenant } from '@/lib/db';
import { brandOf } from '@/lib/email-design';
import { renderEmail, sampleBody, SAMPLES } from '@/lib/email-render';
import { getT } from '@/lib/i18n';
import { PLANS } from '@/lib/plans';
import { baseUrl } from '@/lib/receipt-link';
import { chooseDesign, deleteTemplate, sendTestEmail } from '../../email-actions';
import { Icon } from '../../icons';
import { Notice, PageHead, type SP } from '../../ui';

export default async function Page({ searchParams }: { searchParams: SP }) {
  const u = await requireUser({ perm: 'reminders' }), { t } = await getT(), sp = await searchParams, allowed = PLANS[u.plan]?.emailDesign, base = await baseUrl();
  const d = await tenant(u.institute_id, async (q) => ({
    i: (await q('SELECT id, name, plan, email_design, tagline, phone, address, district, (logo IS NOT NULL) AS has_logo FROM institute WHERE id=$1', [u.institute_id]))[0],
    mine: await q('SELECT id, name, html, updated_at FROM email_template ORDER BY name'),
  }));
  const brand = brandOf(d.i, base), body = sampleBody(d.i.name), on = d.i.email_design;
  const card = (key: string, name: string, note: string, html: string | null, extra?: React.ReactNode) =>
    <div key={key} className={`card dcard ${on === key ? 'on' : ''}`}>
      <div className="dprev">{html ? <iframe title={name} sandbox="" srcDoc={renderEmail(html, brand, t('January fee reminder'), body)} tabIndex={-1} /> : <pre>{body}</pre>}</div>
      <div className="dinfo"><b>{name}{on === key && <span className="badge good">{t('In use')}</span>}</b><small>{note}</small></div>
      <div className="dacts">
        {on !== key && <form action={chooseDesign}><input type="hidden" name="design" value={key} /><button className="sm" disabled={!allowed}><Icon name="check" />{t('Use this')}</button></form>}
        {allowed && <form action={sendTestEmail}><input type="hidden" name="design" value={key} /><button className="secondary sm"><Icon name="send" />{t('Send me a test')}</button></form>}
        {extra}
      </div>
    </div>;
  return <>
    <PageHead title={t('Email design')} sub={t('How emails to parents look: reminders, receipts, course enrolments and your messages.')}>
      {allowed && <Link href="/email-design/new" className="btn"><Icon name="plus" />{t('Create template')}</Link>}
      <Link href="/reminders" className="btn secondary"><Icon name="bell" />{t('Reminders')}</Link></PageHead>
    <Notice sp={sp} />
    {!allowed ? <p className="note warn">{t('Email designs come with the Institute and Centre plans. Your emails are sent as plain text.')} {u.role === 'owner' && <Link href="/billing">{t('See plans')}</Link>}</p>
      : u.plan === 'trial' ? <p className="note">{t('Your free trial includes email designs, so you can try them. After the trial they need the Institute or Centre plan.')}</p> : null}
    <h2 className="sechead">{t('Ready-made designs')}</h2>
    <div className="dgrid">
      {card('plain', t('Plain text'), t('No design, just the message'), null)}
      {SAMPLES.map((s) => card(`sample:${s.key}`, t(s.name), t(s.note), s.html, allowed && <Link href={`/email-design/new?from=${s.key}`} className="btn secondary sm"><Icon name="edit" />{t('Copy and edit')}</Link>))}
    </div>
    <h2 className="sechead">{t('Your templates')}</h2>
    {d.mine.length === 0 ? <p className="muted">{allowed ? <>{t('Make your own HTML design, or copy a ready-made one and change it.')} <Link href="/email-design/new">{t('Create template')}</Link></> : t('No templates yet.')}</p> :
      <div className="dgrid">{d.mine.map((m) => card(`custom:${m.id}`, m.name, `${t('Changed')} ${new Date(m.updated_at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}`, m.html, <>
        <Link href={`/email-design/${m.id}`} className="btn secondary sm"><Icon name="edit" />{t('Edit')}</Link>
        <details className="ddel"><summary className="linkbtn danger-text">{t('Delete')}</summary><form action={deleteTemplate}><input type="hidden" name="id" value={m.id} /><button className="danger sm">{t('Yes, delete')}</button></form></details></>))}</div>}
  </>;
}

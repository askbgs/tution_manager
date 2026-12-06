import Link from 'next/link';
import { can, requireUser } from '@/lib/auth';
import { tenant } from '@/lib/db';
import { getT } from '@/lib/i18n';
import { INVOICE_SAMPLES, renderInvoice, sampleInvoice } from '@/lib/invoice';
import { logoSrc } from '@/lib/logo';
import { PLANS } from '@/lib/plans';
import { chooseInvoiceDesign, deleteInvoiceTemplate, setInvoiceAttach } from '../../invoice-actions';
import { Icon } from '../../icons';
import { Notice, PageHead, type SP } from '../../ui';

export default async function Page({ searchParams }: { searchParams: SP }) {
  const u = await requireUser({ perm: 'fees' }), { t } = await getT(), sp = await searchParams, allowed = !!PLANS[u.plan]?.invoiceDesign, edit = can(u, 'fees.manage') && allowed;
  const d = await tenant(u.institute_id, async (q) => ({
    i: (await q('SELECT name, tagline, address, district, phone, logo, logo_type, invoice_design, invoice_attach FROM institute WHERE id=$1', [u.institute_id]))[0],
    mine: await q('SELECT id, name, html, updated_at FROM invoice_template ORDER BY name'),
  }));
  const sample = sampleInvoice({ institute: d.i.name, logoUrl: logoSrc(d.i), tagline: d.i.tagline, address: d.i.address ?? d.i.district, phone: d.i.phone }), on = d.i.invoice_design;
  const card = (key: string, name: string, note: string, html: string, extra?: React.ReactNode) =>
    <div key={key} className={`card dcard ${on === key ? 'on' : ''}`}>
      <div className="dprev a4p"><iframe title={name} sandbox="" srcDoc={renderInvoice(html, sample)} tabIndex={-1} /></div>
      <div className="dinfo"><b>{name}{on === key && <span className="badge good">{t('In use')}</span>}</b><small>{note}</small></div>
      <div className="dacts">
        {on !== key && <form action={chooseInvoiceDesign}><input type="hidden" name="design" value={key} /><button className="sm" disabled={!edit}><Icon name="check" />{t('Use this')}</button></form>}
        {allowed && <a href={`/invoice-design/sample?design=${encodeURIComponent(key)}`} target="_blank" rel="noopener" className="btn secondary sm"><Icon name="file" />{t('Sample PDF')}</a>}
        {extra}
      </div>
    </div>;
  return <>
    <PageHead title={t('Invoice design')} sub={t('The PDF receipt parents get with the receipt email after each payment: with the PAID seal, balance and due date.')}>
      {edit && <Link href="/invoice-design/new" className="btn"><Icon name="plus" />{t('Create design')}</Link>}
      <Link href="/fees" className="btn secondary"><Icon name="wallet" />{t('Fees')}</Link></PageHead>
    <Notice sp={sp} />
    {!allowed ? <p className="note warn">{t('PDF invoices come with the Institute and Centre plans. On your plan the receipt is sent as a message, without the PDF.')} {u.role === 'owner' && <Link href="/billing">{t('See plans')}</Link>}</p>
      : u.plan === 'trial' ? <p className="note">{t('Your free trial includes PDF invoices, so you can try them. After the trial they need the Institute or Centre plan.')}</p> : null}
    {edit && <form action={setInvoiceAttach} className="card attachrow"><label className="toggle-row"><input type="checkbox" name="attach" defaultChecked={d.i.invoice_attach} />
      <span><b>{t('Attach the PDF invoice to receipt emails')}</b><small>{t('Parents with an email address get the invoice as a PDF file. Choose the receipt ways in Settings.')}</small></span></label>
      <button className="secondary sm">{t('Save')}</button></form>}
    <h2 className="sechead">{t('Ready-made designs')}</h2>
    <div className="dgrid">{INVOICE_SAMPLES.map((s) => card(`sample:${s.key}`, t(s.name), t(s.note), s.html, edit && <Link href={`/invoice-design/new?from=${s.key}`} className="btn secondary sm"><Icon name="edit" />{t('Copy and edit')}</Link>))}</div>
    <h2 className="sechead">{t('Your designs')}</h2>
    {d.mine.length === 0 ? <p className="muted">{edit ? <>{t('Make your own invoice in HTML, or copy a ready-made one and change it.')} <Link href="/invoice-design/new">{t('Create design')}</Link></> : t('No designs yet.')}</p> :
      <div className="dgrid">{d.mine.map((m) => card(`custom:${m.id}`, m.name, `${t('Changed')} ${new Date(m.updated_at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}`, m.html, edit && <>
        <Link href={`/invoice-design/${m.id}`} className="btn secondary sm"><Icon name="edit" />{t('Edit')}</Link>
        <details className="ddel"><summary className="linkbtn danger-text">{t('Delete')}</summary><form action={deleteInvoiceTemplate}><input type="hidden" name="id" value={m.id} /><button className="danger sm">{t('Yes, delete')}</button></form></details></>))}</div>}
  </>;
}

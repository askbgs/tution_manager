import Link from 'next/link';
import { notFound } from 'next/navigation';
import { can, requireUser } from '@/lib/auth';
import { tenant } from '@/lib/db';
import { getT } from '@/lib/i18n';
import { money, today } from '@/lib/util';
import { Icon } from '../../../icons';
import { Avatar, ChannelIcons } from '../../../student-ui';
import { Notice, type SP } from '../../../ui';
export default async function Page({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: SP }) {
  const u = await requireUser({ perm: 'students' }), { t } = await getT(), id = Number((await params).id) || 0;
  const d = await tenant(u.institute_id, async (q) => ({
    s: (await q('SELECT * FROM student WHERE id=$1', [id]))[0],
    classes: await q('SELECT c.id,c.name,c.schedule,COALESCE(e.fee_cents,c.fee_cents)::bigint AS fee FROM enrolment e JOIN class c ON c.id=e.class_id WHERE e.student_id=$1 AND e.active ORDER BY c.name', [id]),
    fees: await q('SELECT b.*, c.name AS cls FROM invoice_balance b JOIN class c ON c.id=b.class_id WHERE b.student_id=$1 ORDER BY b.period DESC, c.name LIMIT 24', [id]),
    att: await q('SELECT a.day,a.present,c.name AS cls FROM attendance a JOIN class c ON c.id=a.class_id WHERE a.student_id=$1 ORDER BY a.day DESC LIMIT 30', [id]),
  }));
  if (!d.s) notFound();
  const s = d.s, owed = d.fees.reduce((a, f) => a + (f.due_date < today() ? f.balance_cents : 0), 0);
  const pct = d.att.length ? Math.round((100 * d.att.filter((a) => a.present).length) / d.att.length) : null;
  const wa = s.parent_phone ? `https://wa.me/${s.parent_phone.replace('+', '')}` : null;
  return <>
    <Link href="/students" className="backlink"><Icon name="back" />{t('Students')}</Link>
    <Notice sp={await searchParams} />
    <section className="hero card">
      <div className="hero-main"><Avatar name={s.name} size={72} />
        <div className="hero-txt"><div className="row"><h1>{s.name}</h1><span className={`badge ${s.active ? 'good' : ''}`}>{t(s.active ? 'Active' : 'Inactive')}</span></div>
          <p className="muted">{s.parent_name ? `${t('Parent')}: ${s.parent_name}` : t('No parent details')}</p>
          <div className="chips">{d.classes.map((c) => <Link key={c.id} href={`/classes/${c.id}`} className="chip">{c.name}</Link>)}</div></div></div>
      <div className="hero-actions">
        {can(u, 'students.edit') && <Link className="btn" href={`/students/${id}/edit`}><Icon name="edit" />{t('Edit')}</Link>}
        {s.parent_phone && <a className="btn secondary" href={`tel:${s.parent_phone}`}><Icon name="phone" />{t('Call')}</a>}
        {wa && <a className="btn secondary" href={wa} target="_blank" rel="noopener noreferrer"><Icon name="chat" />WhatsApp</a>}
        {s.parent_email && <a className="btn secondary" href={`mailto:${s.parent_email}`}><Icon name="mail" />{t('Email')}</a>}
      </div>
    </section>
    <div className="kpis">
      {can(u, 'fees') && <div className="card kpi"><span className={`ico ${owed ? 'bad' : 'good'}`}><Icon name="wallet" /></span><div><small>{t('Overdue')}</small><b>{money(owed)}</b></div></div>}
      <div className="card kpi"><span className="ico"><Icon name="check" /></span><div><small>{t('Attendance')} ({d.att.length})</small><b>{pct === null ? '—' : `${pct}%`}</b></div></div>
      {can(u, 'fees') && <div className="card kpi"><span className="ico"><Icon name="book" /></span><div><small>{t('Monthly fee (LKR)')}</small><b>{money(d.classes.reduce((a, c) => a + c.fee, 0))}</b></div></div>}
      <div className="card kpi"><span className={`ico ${s.consent ? 'good' : 'bad'}`}><Icon name="shield" /></span><div><small>{t('Messages')}</small><b className="kpi-sm"><ChannelIcons cs={s.channels} />{s.consent ? t('Allowed') : t('No consent')}</b></div></div>
    </div>
    <div className="two-col">
        {can(u, 'fees') && <section className="card"><div className="card-head"><h2>{t('Fee history')}</h2></div>
          {d.fees.length === 0 ? <p className="muted">{t('Nothing here yet.')}</p> : <ul className="feelist">{d.fees.map((f) => {
            const tone = f.balance_cents === 0 ? 'good' : f.due_date < today() ? 'bad' : 'info';
            return <li key={f.id}><span className={`fdot ${tone}`} /><div><b>{new Date(f.period + 'T00:00:00').toLocaleDateString('en-GB', { month: 'long', year: 'numeric' })}</b><small>{f.cls} · {t('Due')} {f.due_date}</small></div>
              <div className="famt"><b>{money(f.amount_cents)}</b>{f.balance_cents === 0 ? <span className="badge good">{t('Paid')}</span> : <span className={`badge ${tone}`}>{money(f.balance_cents)} {t('due')}</span>}</div></li>;
          })}</ul>}</section>}
        <section className="card"><div className="card-head"><h2>{t('Attendance')}</h2><span className="muted small">{t('Last 30 marked')}</span></div>
          {d.att.length === 0 ? <p className="muted">{t('Nothing here yet.')}</p> : <><div className="attstrip">{[...d.att].reverse().map((a, i) => <span key={i} className={a.present ? 'p' : 'a'} title={`${a.day} · ${a.cls} · ${a.present ? t('Present') : t('Absent')}`} />)}</div>
            <div className="legend"><span><i className="p" />{t('Present')}</span><span><i className="a" />{t('Absent')}</span></div></>}</section>
    </div></>;
}

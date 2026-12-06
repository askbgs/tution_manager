import Link from 'next/link';
import { notFound } from 'next/navigation';
import { can, requireUser } from '@/lib/auth';
import { tenant } from '@/lib/db';
import { getT } from '@/lib/i18n';
import { billLabel } from '@/lib/courses';
import { payCourse } from '../../../course-actions';
import { batchState } from '../../../course-ui';
import { money, today } from '@/lib/util';
import { Icon } from '../../../icons';
import { Avatar, ChannelIcons } from '../../../student-ui';
import { Notice, type SP } from '../../../ui';
export default async function Page({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: SP }) {
  const u = await requireUser({ perm: 'students' }), { t } = await getT(), id = Number((await params).id) || 0;
  const d = await tenant(u.institute_id, async (q) => ({
    s: (await q(`SELECT * FROM student s WHERE id=$1 AND ($2::int[] IS NULL OR EXISTS (SELECT 1 FROM enrolment e WHERE e.student_id=s.id AND e.active AND e.class_id = ANY($2)))`, [id, u.ownClasses]))[0],
    courses: await q(`SELECT c.id, c.name, c.starts_on, c.active, k.id AS course_id, k.name AS course, k.months, e.plan, e.status, e.discount_note,
        COALESCE(sum(b.amount_cents),0)::bigint AS billed, COALESCE(sum(b.paid_cents),0)::bigint AS paid, COALESCE(sum(b.balance_cents) FILTER (WHERE b.due_date < $2),0)::bigint AS overdue
      FROM enrolment e JOIN class c ON c.id=e.class_id JOIN course k ON k.id=c.course_id LEFT JOIN invoice_balance b ON b.student_id=e.student_id AND b.class_id=e.class_id
      WHERE e.student_id=$1 GROUP BY c.id, k.id, e.plan, e.status, e.discount_note ORDER BY (e.status='active') DESC, c.starts_on DESC`, [id, today()]),
    classes: await q('SELECT c.id,c.name,c.schedule,c.course_id,COALESCE(e.fee_cents,c.fee_cents)::bigint AS fee FROM enrolment e JOIN class c ON c.id=e.class_id WHERE e.student_id=$1 AND e.active ORDER BY c.name', [id]),
    fees: await q('SELECT b.*, c.name AS cls FROM invoice_balance b JOIN class c ON c.id=b.class_id WHERE b.student_id=$1 ORDER BY b.period DESC, c.name LIMIT 24', [id]),
    att: await q('SELECT a.day,a.present,c.name AS cls FROM attendance a JOIN class c ON c.id=a.class_id WHERE a.student_id=$1 ORDER BY a.day DESC LIMIT 30', [id]),
  }));
  if (!d.s) notFound();
  const s = d.s, owed = d.fees.reduce((a, f) => a + (f.due_date < today() ? f.balance_cents : 0), 0);
  const pct = d.att.length ? Math.round((100 * d.att.filter((a) => a.present).length) / d.att.length) : null;
  const waNo = s.whatsapp || s.parent_phone, wa = waNo ? `https://wa.me/${waNo.replace('+', '')}` : null;
  const age = s.dob ? (() => { const [y, m, dd] = s.dob.split('-').map(Number), [ty, tm, td] = today().split('-').map(Number); return ty - y - (tm < m || (tm === m && td < dd) ? 1 : 0); })() : null;
  const details: [string, string, string][] = [
    ...(s.dob ? [['calendar', t('Date of birth'), `${new Date(s.dob + 'T00:00:00').toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })} · ${age} ${t('years')}`] as [string, string, string]] : []),
    ...(s.student_email ? [['mail', t('Student email'), s.student_email] as [string, string, string]] : []),
    ...(s.whatsapp ? [['chat', t('WhatsApp number'), s.whatsapp] as [string, string, string]] : []),
    ...(s.address || s.city || s.country ? [['home', t('Address'), [s.address, s.city, s.country].filter(Boolean).join(', ')] as [string, string, string]] : []),
  ];
  return <>
    <Link href="/students" className="backlink"><Icon name="back" />{t('Students')}</Link>
    <Notice sp={await searchParams} />
    <section className="hero card">
      <div className="hero-main"><Avatar name={s.name} size={72} />
        <div className="hero-txt"><div className="row"><h1>{s.name}</h1>{s.code && <span className="sid lg" title="Student ID">{s.code}</span>}<span className={`badge ${s.active ? 'good' : ''}`}>{t(s.active ? 'Active' : 'Inactive')}</span></div>
          <p className="muted">{s.parent_name ? `${t('Parent')}: ${s.parent_name}` : t('No parent details')}</p>
          <div className="chips">{d.classes.map((c) => <Link key={c.id} href={`/classes/${c.id}`} className="chip">{c.name}</Link>)}</div></div></div>
      <div className="hero-actions">
        {can(u, 'students.edit') && <Link className="btn" href={`/students/${id}/edit`}><Icon name="edit" />{t('Edit')}</Link>}
        {s.parent_phone && <a className="btn secondary" href={`tel:${s.parent_phone}`}><Icon name="phone" />{t('Call')}</a>}
        {wa && <a className="btn secondary" href={wa} target="_blank" rel="noopener noreferrer"><Icon name="chat" />WhatsApp</a>}
        {s.parent_email && <a className="btn secondary" href={`mailto:${s.parent_email}`}><Icon name="mail" />{t('Email')}</a>}
      </div>
    </section>
    {details.length > 0 && <section className="card sdetails">{details.map(([ic, k, v]) => <div key={k}><span className="ico"><Icon name={ic} /></span><span><small>{k}</small><b>{v}</b></span></div>)}</section>}
    <div className="kpis">
      {can(u, 'fees') && <div className="card kpi"><span className={`ico ${owed ? 'bad' : 'good'}`}><Icon name="wallet" /></span><div><small>{t('Overdue')}</small><b>{money(owed)}</b></div></div>}
      <div className="card kpi"><span className="ico"><Icon name="check" /></span><div><small>{t('Attendance')} ({d.att.length})</small><b>{pct === null ? '—' : `${pct}%`}</b></div></div>
      {can(u, 'fees') && <div className="card kpi"><span className="ico"><Icon name="book" /></span><div><small>{t('Monthly fee (LKR)')}</small><b>{money(d.classes.filter((c) => !c.course_id).reduce((a, c) => a + c.fee, 0))}</b></div></div>}
      <div className="card kpi"><span className={`ico ${s.consent ? 'good' : 'bad'}`}><Icon name="shield" /></span><div><small>{t('Messages')}</small><b className="kpi-sm"><ChannelIcons cs={s.channels} />{s.consent ? t('Allowed') : t('No consent')}</b></div></div>
    </div>
    {d.courses.length > 0 && <section className="card"><div className="card-head"><h2>{t('Courses')}</h2></div><ul className="croster">{d.courses.map((c) => {
      const st = batchState(c, c.months), left = Number(c.billed) - Number(c.paid), pct = Number(c.billed) ? Math.round((100 * Number(c.paid)) / Number(c.billed)) : 0;
      const status = c.status === 'active' ? (st.state === 'upcoming' ? t('Starts soon') : st.state === 'running' ? `${t('Month')} ${st.month} ${t('of')} ${c.months}` : t('Ended')) : c.status === 'completed' ? t('Completed') : c.status === 'moved' ? t('Moved') : t('Left');
      return <li key={c.id}><div className="crtop"><Link href={`/courses/${c.course_id}/batch/${c.id}`} className="who"><span><b>{c.course}</b><small>{c.name.replace(c.course + ' · ', '')} · {c.plan === 'full' ? t('Full payment') : t('Monthly')}{c.discount_note ? ` · ${c.discount_note}` : ''}</small></span></Link>
        <span className={`badge ${c.status === 'active' ? 'good' : c.status === 'completed' ? 'info' : ''}`}>{status}</span></div>
        {can(u, 'fees') && <div className="crpay"><span className="hbar"><i style={{ width: `${pct}%` }} /></span><small>{money(c.paid)} {t('of')} {money(c.billed)}{left > 0 ? ` · ${money(left)} ${t('left')}` : ` · ${t('Fully paid')}`}{Number(c.overdue) > 0 && <b className="danger-text"> · {money(c.overdue)} {t('overdue')}</b>}</small></div>}
        {can(u, 'fees.collect') && left > 0 && <div className="cracts"><details><summary className="linkbtn">{t('Record payment')}</summary><form action={payCourse} className="row">
          <input type="hidden" name="class_id" value={c.id} /><input type="hidden" name="student_id" value={id} /><input type="hidden" name="back" value={`/students/${id}`} />
          <input name="amount" required inputMode="decimal" defaultValue={((Number(c.overdue) || left) / 100).toFixed(2)} aria-label={t('Amount (LKR)')} />
          <select name="method" defaultValue="cash" aria-label={t('Paid by')}><option value="cash">{t('Cash')}</option><option value="bank">{t('Bank')}</option><option value="other">{t('Other')}</option></select>
          <button className="sm">{t('Save')}</button></form><small className="muted">{t('Paid towards the oldest bills first. One receipt per bill.')}</small></details></div>}</li>;
    })}</ul></section>}
    <div className="two-col">
        {can(u, 'fees') && <section className="card"><div className="card-head"><h2>{t('Fee history')}</h2></div>
          {d.fees.length === 0 ? <p className="muted">{t('Nothing here yet.')}</p> : <ul className="feelist">{d.fees.map((f) => {
            const tone = f.balance_cents === 0 ? 'good' : f.due_date < today() ? 'bad' : 'info';
            return <li key={f.id}><span className={`fdot ${tone}`} /><div><b>{billLabel(f, t)}</b><small>{f.cls} · {t('Due')} {f.due_date}</small></div>
              <div className="famt"><b>{money(f.amount_cents)}</b>{f.balance_cents === 0 ? <span className="badge good">{t('Paid')}</span> : <span className={`badge ${tone}`}>{money(f.balance_cents)} {t('due')}</span>}</div></li>;
          })}</ul>}</section>}
        <section className="card"><div className="card-head"><h2>{t('Attendance')}</h2><span className="muted small">{t('Last 30 marked')}</span></div>
          {d.att.length === 0 ? <p className="muted">{t('Nothing here yet.')}</p> : <><div className="attstrip">{[...d.att].reverse().map((a, i) => <span key={i} className={a.present ? 'p' : 'a'} title={`${a.day} · ${a.cls} · ${a.present ? t('Present') : t('Absent')}`} />)}</div>
            <div className="legend"><span><i className="p" />{t('Present')}</span><span><i className="a" />{t('Absent')}</span></div></>}</section>
    </div></>;
}

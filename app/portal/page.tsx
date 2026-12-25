import Link from 'next/link';
import { redirect } from 'next/navigation';
import { tenant } from '@/lib/db';
import { getT } from '@/lib/i18n';
import { studentLearning } from '@/lib/lms';
import { currentPortal } from '@/lib/portal';
import { money, today } from '@/lib/util';
import { fmtDay } from '../course-ui';
import { Icon } from '../icons';
import { Avatar } from '../student-ui';
import { Notice, type SP } from '../ui';
import { PortalTop } from './portal-ui';

export default async function Page({ searchParams }: { searchParams: SP }) {
  const p = await currentPortal(), sp = await searchParams, { t } = await getT();
  if (!p) redirect('/portal/login');
  if (!p.students.length) return <><PortalTop signedIn /><main className="pbox card"><h1>{t('No lessons here')}</h1>
    <p className="muted">{t('No class has this number or email for a student right now, or the class does not use online lessons. Ask your class to check the number they saved.')}</p></main></>;
  const s = p.students.find((x) => x.id === Number(sp.s)) ?? p.students[0], d0 = today();
  const { classes, fees } = await tenant(s.institute_id, async (q) => ({
    classes: await studentLearning(q, s.id, d0),
    fees: (await q(`SELECT COALESCE(sum(balance_cents) FILTER (WHERE due_date < $2),0)::bigint AS overdue, COALESCE(sum(balance_cents),0)::bigint AS owed,
      (SELECT min(due_date) FROM invoice_balance WHERE student_id=$1 AND balance_cents>0 AND due_date >= $2) AS next
      FROM invoice_balance WHERE student_id=$1 AND balance_cents>0`, [s.id, d0]))[0],
  }));
  const all = classes.flatMap((c) => c.lessons), next = all.find((l) => !l.done && !l.locked), locked = classes.filter((c) => c.lessons.some((l) => l.locked));
  const multi = new Set(p.students.map((x) => x.institute_id)).size > 1;
  return <><PortalTop signedIn title={s.institute} />
    <main className="pmain">
      <Notice sp={sp} />
      {p.students.length > 1 && <nav className="pkids" aria-label={t('Children')}>{p.students.map((x) => <Link key={x.id} href={`/portal?s=${x.id}`} className={x.id === s.id ? 'on' : ''}>
        <Avatar name={x.name} size={28} /><span><b>{x.name.split(' ')[0]}</b>{multi && <small>{x.institute}</small>}</span></Link>)}</nav>}
      <section className="card phero"><Avatar name={s.name} size={52} /><div><h1>{t('Hello')}, {s.name.split(' ')[0]}</h1>
        <p className="muted">{s.name}{s.code ? ` · ${s.code}` : ''} · {s.institute}</p></div></section>
      {locked.length > 0 && <div className="note warn plock"><Icon name="lock" /><span><b>{t('New lessons are locked')}</b> {t('because a fee is overdue for')} {locked.map((c) => c.course ?? c.name).join(', ')}.
        {' '}{t('Lessons you already had stay open. Pay the fee at the class to unlock the rest.')}</span></div>}
      {next && <Link href={`/portal/lesson/${next.id}?s=${s.id}`} className="card pnext"><span className="pplay"><Icon name="play" /></span>
        <span><small>{all.some((l) => l.done) ? t('Continue where you left off') : t('Start here')}</small><b>{next.title}</b><small className="muted">{next.module}</small></span><Icon name="chevron" /></Link>}
      {(Number(fees.owed) > 0) && <section className="card pfees"><div><small>{t('Fees to pay')}</small><b>{money(fees.owed)}</b></div>
        {Number(fees.overdue) > 0 ? <span className="badge bad">{money(fees.overdue)} {t('overdue')}</span> : fees.next ? <span className="badge">{t('Next due')} {fmtDay(fees.next)}</span> : null}</section>}
      {classes.length === 0 ? <section className="card empty"><span className="empty-ico"><Icon name="book" /></span><b>{t('No lessons yet')}</b><p>{t('When your teacher adds lessons, they appear here.')}</p></section>
        : classes.map((c) => {
          const done = c.lessons.filter((l) => l.done).length, pct = c.lessons.length ? Math.round((100 * done) / c.lessons.length) : 0;
          return <section key={c.class_id} className="card pclass">
            <div className="pchead"><div><h2>{c.course ?? c.name}</h2>{c.course && <small className="muted">{c.name.replace(c.course + ' · ', '')}</small>}</div>
              <span className="pring" style={{ ['--p' as string]: `${pct}` }}><b>{pct}%</b></span></div>
            <div className="pbar"><span className="hbar"><i style={{ width: `${pct}%` }} /></span><small>{done} {t('of')} {c.lessons.length} {t('lessons finished')}</small></div>
            {c.modules.map((m) => <div key={m.id} className="pmod"><h3>{m.title}</h3>
              {m.lessons.length === 0 ? <p className="muted small">{t('Lessons coming soon.')}</p> : <ul className="plist">{m.lessons.map((l) =>
                <li key={l.id} className={l.locked ? 'locked' : l.done ? 'done' : ''}>{l.locked ? <span className="pl"><span className="pli"><Icon name="lock" /></span><span><b>{l.title}</b><small>{t('Locked until the overdue fee is paid')}</small></span></span>
                  : <Link href={`/portal/lesson/${l.id}?s=${s.id}`} className="pl"><span className="pli">{l.done ? <Icon name="tick" /> : <Icon name={l.video ? 'play' : 'file'} />}</span>
                    <span><b>{l.title}</b><small>{fmtDay(l.publish_on)}{l.video ? ` · ${t('Video')}` : ''}{l.files ? ` · ${l.files} PDF` : ''}</small></span><Icon name="chevron" /></Link>}</li>)}</ul>}
            </div>)}
          </section>;
        })}
    </main></>;
}

import Link from 'next/link';
import { ago, n8nState } from '@/lib/automation';
import { requireUser } from '@/lib/auth';
import { tenant } from '@/lib/db';
import { getT } from '@/lib/i18n';
import { retryMessage, runReminders } from '../../actions';
import { Icon } from '../../icons';
import { Avatar, ChannelIcon } from '../../student-ui';
import { Empty, Kpi, Notice, PageHead, Seg, type SP } from '../../ui';
const TONE: Record<string, string> = { sent: 'good', failed: 'bad', queued: 'info', sending: 'warn', cancelled: '' };
export default async function Page({ searchParams }: { searchParams: SP }) {
  const u = await requireUser({ perm: 'reminders' }), { t } = await getT(), sp = await searchParams;
  const st = ['queued', 'sent', 'failed', 'cancelled'].includes(sp.status ?? '') ? sp.status! : 'all';
  const d = await tenant(u.institute_id, async (q) => ({
    c: (await q(`SELECT count(*)::int AS all, count(*) FILTER (WHERE status IN ('queued','sending'))::int AS queued, count(*) FILTER (WHERE status='sent')::int AS sent,
                        count(*) FILTER (WHERE status='failed')::int AS failed, count(*) FILTER (WHERE status='cancelled')::int AS cancelled FROM message`))[0],
    seen: (await q('SELECT last_seen FROM automation_status WHERE id=1'))[0]?.last_seen as Date | undefined,
    rows: await q(`SELECT m.*, s.name FROM message m LEFT JOIN student s ON s.id=m.student_id
                    WHERE $1='all' OR m.status=$1 OR ($1='queued' AND m.status='sending') ORDER BY m.updated_at DESC, m.id DESC LIMIT 200`, [st]),
  }));
  const kind: Record<string, string> = { before: t('Fee due soon'), overdue: t('Fee overdue'), overdue7: t('Second reminder'), absent: t('Absence alert'), course: t('Course enrolment'), custom: t('Your message'), receipt: t('Receipt'), test: t('Test email'), day_close: t('Day-end summary'), timetable: t('Class times'), timechange: t('Class time change'), security: t('Security alert'), cancelled: t('Class cancelled') };
  return <><PageHead title={t('Reminders')} sub={t('Messages to parents, sent automatically')}>
      <Link href="/reminders/send" className="btn"><Icon name="send" />{t('Send a message')}</Link>
      <Link href="/reminders/wording" className="btn secondary"><Icon name="edit" />{t('Message wording')}</Link>
      <Link href="/email-design" className="btn secondary"><Icon name="palette" />{t('Email design')}</Link>
      <form action={runReminders}><button className="secondary"><Icon name="clock" />{t('Queue due reminders now')}</button></form></PageHead>
    <Notice sp={sp} />
    {(() => {
      const n8n = n8nState(d.seen), mins = n8n.mins, ok = n8n.ok;
      return <div className={`card conn ${ok ? 'on' : 'off'}`}><span className="conn-dot" /><div><b>{n8n.state === 'on' ? t('Automate Workflow is connected') : n8n.state === 'resting' ? t('Messages go out again at 7.00 AM') : t('Automate Workflow is not connected')}</b>
        <small>{mins === null ? t('Automate Workflow has not started yet. Messages wait here until it does.') : `${t('Last checked')} ${mins < 1 ? t('just now') : mins < 90 ? `${mins} ${t('min ago')}` : `${Math.round(mins / 60)} ${t('h ago')}`}${n8n.state === 'resting' ? ` · ${t('Messages are sent from 7.00 AM to 8.00 PM.')}` : ok ? '' : ` · ${t('Messages wait here until Automate Workflow is running again.')}`}`}</small></div></div>;
    })()}
    <div className="kpis">
      <Kpi icon="clock" label={t('Waiting')} value={d.c.queued} tone="" /><Kpi icon="send" label={t('Sent')} value={d.c.sent} tone="good" /><Kpi icon="alert" label={t('Failed')} value={d.c.failed} tone={d.c.failed ? 'bad' : ''} />
    </div>
    <div className="toolbar"><Seg on={st} items={[['all', t('All'), d.c.all, '/reminders'], ['queued', t('Waiting'), d.c.queued, '/reminders?status=queued'], ['sent', t('Sent'), d.c.sent, '/reminders?status=sent'], ['failed', t('Failed'), d.c.failed, '/reminders?status=failed'], ['cancelled', t('Cancelled'), d.c.cancelled, '/reminders?status=cancelled']]} /></div>
    {d.rows.length === 0 ? <Empty icon="bell" title={t('No messages here')} text={t('Reminders appear here when fees fall due or a student is marked absent.')} /> :
    <div className="mlist">{d.rows.map((m) => <div key={m.id} className="mrow card">
      <div className="mtop">{m.name ? <Link href={`/students/${m.student_id}`} className="who"><Avatar name={m.name} size={36} /><span><b>{m.name}</b><small>{kind[m.kind] ?? m.kind}</small></span></Link>
        : <span className="who"><Avatar name={m.kind === 'test' || m.kind === 'day_close' ? u.name : '?'} size={36} /><span><b>{m.kind === 'test' ? t('Test email to you') : m.kind === 'day_close' ? t('To the owner') : m.kind === 'security' ? m.recipient : t('Student removed')}</b><small>{kind[m.kind] ?? m.kind}</small></span></span>}
        <span className="mto"><ChannelIcon c={m.channel} /><span>{m.recipient}</span></span></div>
      <p className={`bubble ${m.channel}`}>{m.body}</p>
      <div className="mfoot"><span className={`badge ${TONE[m.status]}`}>{t(m.status[0].toUpperCase() + m.status.slice(1))}</span>
        <small className="muted">{new Date(m.updated_at).toLocaleString('en-GB', { timeZone: 'Asia/Colombo', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}</small>
        {m.error && <small className="danger-text">{m.error}</small>}
        {(m.status === 'failed' || (m.status === 'sending' && Date.now() - +new Date(m.updated_at) > 6e5)) && <form action={retryMessage}><input type="hidden" name="id" value={m.id} /><button className="secondary sm"><Icon name="refresh" />{t('Retry')}</button></form>}</div>
    </div>)}</div>}</>;
}

import { requireUser } from '@/lib/auth';
import { tenant } from '@/lib/db';
import { getT } from '@/lib/i18n';
import { retryMessage, runReminders } from '../../actions';
import { Badge, Notice, Table, type SP } from '../../ui';
export default async function Page({ searchParams }: { searchParams: SP }) {
  const u = await requireUser(), { t } = await getT();
  const rows = await tenant(u.institute_id, (q) => q('SELECT m.*, s.name FROM message m JOIN student s ON s.id=m.student_id ORDER BY m.updated_at DESC, m.id DESC LIMIT 200'));
  return <><h1>{t('Reminders')}</h1><Notice sp={await searchParams} />
    <form action={runReminders} className="card"><button>{t('Queue due reminders now')}</button></form>
    <Table empty={t('Nothing here yet.')} head={[t('Student'), t('Send by'), t('Message'), t('Status')]}
      rows={rows.map((m) => [m.name, `${m.channel} ${m.recipient}`, m.body,
        <span key="s" className="stack"><Badge tone={({ sent: 'good', failed: 'bad', queued: 'info', sending: 'warn' } as Record<string, string>)[m.status] ?? ''}>{m.status}</Badge>{m.error && <small className="muted"> {m.error}</small>}{(m.status === 'failed' || (m.status === 'sending' && Date.now() - +new Date(m.updated_at) > 6e5)) && <form action={retryMessage}><input type="hidden" name="id" value={m.id} /><button className="link">{t('Retry')}</button></form>}</span>])} /></>;
}

import { can, requireUser } from '@/lib/auth';
import { tenant } from '@/lib/db';
import { getT } from '@/lib/i18n';
import { money, today } from '@/lib/util';
import { closeDay } from '../../expense-actions';
import { Icon } from '../../icons';
import { Field, Notice, PageHead, type SP } from '../../ui';

/** Day-end cash close: cash I took in fees minus cash I paid out today, against what I counted. */
export default async function Page({ searchParams }: { searchParams: SP }) {
  const u = await requireUser(), { t } = await getT(), sp = await searchParams;
  if (!u.finance || (!can(u, 'fees.collect') && !can(u, 'expenses'))) await requireUser({ perm: 'expenses' });
  const all = can(u, 'profit'), d0 = today();
  const d = await tenant(u.institute_id, async (q) => ({
    now: (await q(`SELECT
      (SELECT COALESCE(sum(amount_cents),0) FROM payment WHERE recorded_by=$1 AND paid_on=$2 AND method='cash' AND NOT voided)::bigint AS received,
      (SELECT count(*)::int FROM payment WHERE recorded_by=$1 AND paid_on=$2 AND method='cash' AND NOT voided) AS n_rec,
      (SELECT COALESCE(sum(amount_cents),0) FROM expense WHERE recorded_by=$1 AND spent_on=$2 AND method='cash' AND NOT voided)::bigint AS spent,
      (SELECT count(*)::int FROM expense WHERE recorded_by=$1 AND spent_on=$2 AND method='cash' AND NOT voided) AS n_sp`, [u.id, d0]))[0],
    mine: (await q('SELECT * FROM cash_close WHERE user_id=$1 AND day=$2', [u.id, d0]))[0],
    history: await q(`SELECT c.*, a.name FROM cash_close c JOIN app_user a ON a.id=c.user_id WHERE ($1 OR c.user_id=$2) ORDER BY c.day DESC, a.name LIMIT 60`, [all, u.id]),
  }));
  const expected = Number(d.now.received) - Number(d.now.spent);
  return <div className="formpage"><PageHead title={t('Close the day')} sub={`${new Date(d0 + 'T00:00:00').toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' })} · ${u.name}`} />
    <Notice sp={sp} />
    <section className="card cashsum">
      <div><small>{t('Cash fees I received')}</small><b className="good">{money(d.now.received)}</b><small className="muted">{d.now.n_rec} {t('receipts')}</small></div>
      <span className="op">−</span>
      <div><small>{t('Cash I paid out')}</small><b className="bad">{money(d.now.spent)}</b><small className="muted">{d.now.n_sp} {t('expenses')}</small></div>
      <span className="op">=</span>
      <div><small>{t('Cash I should have')}</small><b>{money(expected)}</b></div>
    </section>
    <form action={closeDay} className="sform"><fieldset className="card"><legend><span className="lico"><Icon name="wallet" /></span><span><b>{d.mine ? t('Day already closed. Close again to update.') : t('Count the cash in hand')}</b><small>{t('Only cash you recorded yourself today. Bank and online payments are not counted.')} {t('The owner gets a summary by email (PDF) and WhatsApp.')}</small></span></legend>
      <div className="fgrid"><Field label={t('Cash counted (LKR)')}><input name="counted" required inputMode="decimal" defaultValue={d.mine ? (Number(d.mine.counted_cents) / 100).toFixed(2) : ''} placeholder="0.00" /></Field>
        <Field label={t('Note')}><input name="note" maxLength={300} defaultValue={d.mine?.note ?? ''} placeholder={t('e.g. handed to the owner')} /></Field></div>
      <div className="savebar inline"><button><Icon name="check" />{t('Close the day')}</button></div></fieldset></form>
    <section className="card"><div className="card-head"><h2>{all ? t('Day-end history (everyone)') : t('My day-end history')}</h2></div>
      {d.history.length === 0 ? <p className="muted">{t('Nothing here yet.')}</p> : <ul className="roster cashlist">{d.history.map((c) => {
        const diff = Number(c.counted_cents) - (Number(c.received_cents) - Number(c.spent_cents));
        return <li key={c.id}><span className="who"><span><b>{c.day}{all ? ` · ${c.name}` : ''}</b><small>{money(c.received_cents)} − {money(c.spent_cents)} · {t('counted')} {money(c.counted_cents)}{c.note ? ` · ${c.note}` : ''}</small></span></span>
          <span className={`badge ${diff === 0 ? 'good' : 'bad'}`}>{diff === 0 ? t('Matches') : `${diff > 0 ? t('Over') : t('Short')} ${money(Math.abs(diff))}`}</span></li>;
      })}</ul>}</section></div>;
}

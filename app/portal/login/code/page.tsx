import Link from 'next/link';
import { redirect } from 'next/navigation';
import { getT } from '@/lib/i18n';
import { requestPortalCode, verifyPortalCode } from '../../../portal-actions';
import { Submit } from '../../../submit';
import { Field, Notice, type SP } from '../../../ui';
import { PortalTop } from '../../portal-ui';

export default async function Page({ searchParams }: { searchParams: SP }) {
  const { t } = await getT(), sp = await searchParams, to = sp.to ?? '';
  if (!to) redirect('/portal/login');
  return <><PortalTop signedIn={false} />
    <main className="pbox card">
      <h1>{t('Enter your code')}</h1>
      <p className="muted">{t('We sent a 6-digit code to')} <b>{to}</b>.</p>
      <Notice sp={sp} />
      <form action={verifyPortalCode} className="aform"><input type="hidden" name="contact" value={to} />
        <Field label={t('6-digit code')}><input name="code" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9 ]{6,7}" maxLength={7} placeholder="123456" required autoFocus /></Field>
        <Submit label={t('Open my lessons')} busy={t('Checking…')} /></form>
      <form action={requestPortalCode} className="resend"><input type="hidden" name="contact" value={to} /><input type="hidden" name="from" value="code" />
        <p className="muted small">{t('No code?')} <button className="linkbtn">{t('Send a new code')}</button></p></form>
      <p className="switch"><Link href={`/portal/login?to=${encodeURIComponent(to)}`}>{t('Use another number or email')}</Link></p>
    </main></>;
}

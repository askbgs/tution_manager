import { redirect } from 'next/navigation';
import { getT } from '@/lib/i18n';
import { currentPortal } from '@/lib/portal';
import { requestPortalCode } from '../../portal-actions';
import { Submit } from '../../submit';
import { Field, Notice, type SP } from '../../ui';
import { PortalTop } from '../portal-ui';

export default async function Page({ searchParams }: { searchParams: SP }) {
  const { t } = await getT(), sp = await searchParams;
  if ((await currentPortal())?.students.length) redirect('/portal');
  return <><PortalTop signedIn={false} />
    <main className="pbox card">
      <span className="pbig"><span className="logo"><svg viewBox="0 0 24 24" aria-hidden><path d="M22 10 12 5 2 10l10 5 10-5z M6 12v5c3 2 9 2 12 0v-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" /></svg></span></span>
      <h1>{t('Sign in to your lessons')}</h1>
      <p className="muted">{t('For students and parents. Use the mobile number or email your class has for you. We send a code, so there is no password to remember.')}</p>
      <Notice sp={sp} />
      <form action={requestPortalCode} className="aform">
        <Field label={t('Mobile number or email')}><input name="contact" required maxLength={200} autoComplete="username" inputMode="email" defaultValue={sp.to ?? ''} placeholder="077 123 4567" autoFocus /></Field>
        <Submit label={t('Send me a code')} busy={t('Sending…')} /></form>
      <p className="muted small">{t('Parents see every child saved with their number.')}</p>
    </main></>;
}

import { redirect } from 'next/navigation';
import { Submit } from '../../submit';
import { getT } from '@/lib/i18n';
import { maskPhone } from '@/lib/activation';
import { RESEND_SECONDS } from '@/lib/mfa';
import { cancelLogin, pendingChallenge, resendLoginCode, verifyLogin } from '../../mfa-actions';
import { AuthShell } from '../../auth-shell';
import { Icon } from '../../icons';
import { ResendButton } from '../../resend-button';
import { Notice, type SP } from '../../ui';

export default async function Page({ searchParams }: { searchParams: SP }) {
  const c = await pendingChallenge();
  if (!c) redirect('/login?err=' + encodeURIComponent('Your sign-in expired. Please sign in again.'));
  const { t } = await getT();
  const sms = c.method === 'sms';
  const wait = c.age != null ? Math.max(0, RESEND_SECONDS - c.age) : 0;
  return <AuthShell title={t('Two-step sign-in')} sub={sms ? `${t('Enter the 6-digit code we sent by SMS to')} ${c.phone ? maskPhone(c.phone) : ''}.` : t('Open your authenticator app (for example Google Authenticator) and enter the 6-digit code for Tuition Class Manager.')}>
    <Notice sp={await searchParams} />
    <form action={verifyLogin} className="aform">
      <label className="field"><span>{sms ? t('SMS code') : t('Authenticator code')}</span>
        <input name="code" className="otp" required inputMode="numeric" autoComplete="one-time-code" pattern="[0-9 ]{6,7}" maxLength={7} placeholder="000000" autoFocus /></label>
      <Submit icon="shield" label={t('Verify and sign in')} busy={t('Checking…')} />
    </form>
    {sms && <form action={resendLoginCode} className="resend"><span className="muted small">{t("Didn't get it?")}</span><ResendButton wait={wait} label={t('Send a new code')} /></form>}
    <details className="fixcontact">
      <summary>{t('Lost your phone? Use a recovery code')}</summary>
      <form action={verifyLogin} className="aform">
        <label className="field"><span>{t('Recovery code')}</span><input name="recovery" required autoComplete="off" placeholder="abcd-efgh" maxLength={20} /></label>
        <Submit className="secondary" label={t('Sign in with recovery code')} busy={t('Checking…')} />
      </form>
    </details>
    <form action={cancelLogin} className="switch"><button className="linkbtn">{t('Back to sign in')}</button></form>
  </AuthShell>;
}

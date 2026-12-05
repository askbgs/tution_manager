import { redirect } from 'next/navigation';
import { Submit } from '../submit';
import { currentUser } from '@/lib/auth';
import { system } from '@/lib/db';
import { getT } from '@/lib/i18n';
import { maskEmail, maskPhone, MAX_TRIES, RESEND_SECONDS } from '@/lib/activation';
import { getSettings } from '@/lib/settings';
import { activateAccount, changeActivationContact, logout, resendActivation } from '../actions';
import { localPhone } from '@/lib/validate';
import { AuthShell } from '../auth-shell';
import { Icon } from '../icons';
import { ResendButton } from '../resend-button';
import { Notice, type SP } from '../ui';

export default async function Page({ searchParams }: { searchParams: SP }) {
  const u = (await currentUser()) ?? redirect('/login');
  if (u.activated) redirect('/');
  const { t } = await getT(), cfg = await getSettings();
  const [a] = await system((q) => q(`SELECT i.mobile, c.sent_via, c.attempts, c.expires_at < now() AS expired, extract(epoch FROM now() - c.last_sent_at)::int AS age
    FROM institute i LEFT JOIN activation_code c ON c.institute_id=i.id WHERE i.id=$1`, [u.institute_id]));
  const via = (a?.sent_via ?? '').split(',').filter(Boolean) as string[];
  const to = [via.includes('email') || !via.length ? maskEmail(u.email) : null, (via.includes('sms') || via.includes('whatsapp')) && a?.mobile ? maskPhone(a.mobile) : null].filter(Boolean);
  const wait = a?.age != null ? Math.max(0, RESEND_SECONDS - a.age) : 0;
  return <AuthShell title={t('Activate your account')} sub={`${t('Enter the 6-digit code we sent to')} ${to.join(` ${t('and')} `)}.`}>
    <Notice sp={await searchParams} />
    <form action={activateAccount} className="aform">
      <label className="field"><span>{t('Activation code')}</span>
        <input name="code" className="otp" required inputMode="numeric" autoComplete="one-time-code" pattern="[0-9 ]{6,7}" maxLength={7} placeholder="000000" aria-describedby="code-hint" autoFocus /></label>
      <small id="code-hint" className="hint">{t('The code works for 15 minutes.')} {a?.expired ? t('This code has expired. Send a new code.') : a && a.attempts >= MAX_TRIES ? t('Too many wrong codes. Send a new code.') : ''}</small>
      <Submit icon="check" label={t('Activate')} busy={t('Activating…')} />
    </form>
    <form action={resendActivation} className="resend">
      <span className="muted small">{t("Didn't get it?")}</span>
      <ResendButton wait={wait} label={t('Send a new code')} />
    </form>
    {cfg.support_contact && <p className="muted small center">{t('Need help?')} {cfg.support_contact}</p>}
    <details className="fixcontact">
      <summary>{t('Wrong email or mobile number? Change it')}</summary>
      <form action={changeActivationContact} className="aform">
        <label className="field"><span>{t('Email')}</span><input name="email" type="email" required defaultValue={u.email} autoComplete="email" /></label>
        <label className="field"><span>{t('Mobile number')}</span><input name="mobile" type="tel" required inputMode="tel" pattern="[0-9 +()-]{9,16}" defaultValue={a?.mobile ? localPhone(a.mobile) : ''} autoComplete="tel" /></label>
        <Submit className="secondary" label={t('Save and send a new code')} busy={t('Sending…')} />
      </form>
    </details>
    <form action={logout} className="switch"><button className="linkbtn">{t('Sign out')}</button></form>
  </AuthShell>;
}

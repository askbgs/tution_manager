import Link from 'next/link';
import { getT } from '@/lib/i18n';
import { setLang } from '../actions';
import { portalLogout } from '../portal-actions';
import { Icon } from '../icons';

/** Top bar of the student and parent portal: name, language and sign-out. Phone-first. */
export async function PortalTop({ signedIn, title }: { signedIn: boolean; title?: string }) {
  const { t, lang } = await getT();
  return <header className="ptop">
    <Link href="/portal" className="pbrand"><span className="logo"><Icon name="grad" /></span><span><b>{title ?? t('Student portal')}</b><small>{t('Lessons, progress and fees')}</small></span></Link>
    <div className="row">
      <form action={setLang}><button name="lang" value={lang === 'ta' ? 'en' : 'ta'} className="pill" title="Language"><Icon name="globe" /><span>{lang === 'ta' ? 'EN' : 'தமிழ்'}</span></button></form>
      {signedIn && <form action={portalLogout}><button className="iconbtn" title={t('Sign out')} aria-label={t('Sign out')}><Icon name="out" /></button></form>}
    </div>
  </header>;
}
/** Plain text with web links made clickable (lesson notes). */
export function Linkify({ text }: { text: string }) {
  return <>{text.split(/(https?:\/\/[^\s<>"]+)/g).map((p, i) => i % 2 ? <a key={i} href={p} target="_blank" rel="noreferrer nofollow">{p}</a> : p)}</>;
}

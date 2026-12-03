import './globals.css';
import { getT } from '@/lib/i18n';
import { setLang } from './actions';
export const metadata = { title: 'Tuition Class Manager', manifest: '/manifest.webmanifest' };
export const viewport = { width: 'device-width', initialScale: 1, themeColor: '#0f766e' };
export default async function Root({ children }: { children: React.ReactNode }) {
  const { lang } = await getT();
  return <html lang={lang}><body>{children}
    <form action={setLang} className="lang"><button name="lang" value={lang === 'ta' ? 'en' : 'ta'}>{lang === 'ta' ? 'English' : 'தமிழ்'}</button></form>
  </body></html>;
}

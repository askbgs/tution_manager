'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { Icon } from './icons';
type A = (f: FormData) => Promise<void>;
export function UserMenu({ name, email, initials, role, items, logout, setLang, lang, l }: { name: string; email: string; initials: string; role: string; items: [string, string, string][]; logout: A; setLang: A; lang: string; l: Record<string, string> }) {
  const [open, setOpen] = useState(false), box = useRef<HTMLDivElement>(null), path = usePathname();
  useEffect(() => setOpen(false), [path]);
  useEffect(() => {
    if (!open) return;
    const away = (e: MouseEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('mousedown', away); document.addEventListener('keydown', esc);
    box.current?.querySelector<HTMLElement>('[role=menuitem]')?.focus();
    return () => { document.removeEventListener('mousedown', away); document.removeEventListener('keydown', esc); };
  }, [open]);
  return <div className="umenu" ref={box}>
    <button type="button" className="ubtn" aria-haspopup="menu" aria-expanded={open} aria-label={`${l.account}: ${name}`} onClick={() => setOpen(!open)}>
      <span className="avatar sm">{initials}</span><span className="uname">{name}</span><Icon name="chevdown" />
    </button>
    {open && <div className="udrop" role="menu">
      <div className="uhead"><span className="avatar">{initials}</span><div><b>{name}</b><small>{email}</small><span className="badge info">{role}</span></div></div>
      <div className="ulist">
        {items.map(([href, icon, label]) => <Link key={href} href={href} role="menuitem" className={path.startsWith(href) ? 'on' : ''}><Icon name={icon} />{label}</Link>)}
        <form action={setLang}><button role="menuitem" name="lang" value={lang === 'ta' ? 'en' : 'ta'}><Icon name="globe" />{l.language}</button></form>
      </div>
      <form action={logout} className="uout"><button role="menuitem"><Icon name="out" />{l.signOut}</button></form>
    </div>}
  </div>;
}

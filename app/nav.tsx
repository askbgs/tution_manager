'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useState } from 'react';
import { Icon } from './icons';
export type L = { href: string; label: string; icon: string; badge?: number };
const isOn = (path: string, href: string) => (href === '/' ? path === '/' : path.startsWith(href));

export function SideNav({ groups }: { groups: { title: string; links: L[] }[] }) {
  const path = usePathname();
  return <nav className="snav" aria-label="Main">{groups.map((g) => <div key={g.title} className="sgroup">
    <p className="stitle">{g.title}</p>
    {g.links.map((l) => { const on = isOn(path, l.href); return <Link key={l.href} href={l.href} className={on ? 'on' : ''} aria-current={on ? 'page' : undefined}>
      <span className="sico"><Icon name={l.icon} /></span><span className="slabel">{l.label}</span>{!!l.badge && <span className="count">{l.badge}</span>}</Link>; })}
  </div>)}</nav>;
}

export function Crumb({ links, home }: { links: L[]; home: string }) {
  const path = usePathname(), cur = links.find((l) => l.href !== '/' && isOn(path, l.href));
  return <div className="crumb"><span>{home}</span>{cur && <><Icon name="chevron" /><b>{cur.label}</b></>}</div>;
}

export function TabBar({ main, all, more }: { main: L[]; all: L[]; more: string }) {
  const path = usePathname(), [open, setOpen] = useState(false);
  useEffect(() => setOpen(false), [path]);
  const moreOn = !main.some((l) => isOn(path, l.href));
  return <>
    {open && <div className="sheet-bg" onClick={() => setOpen(false)}><div className="sheet" onClick={(e) => e.stopPropagation()} role="dialog" aria-label={more}>
      <div className="sheet-head"><b>{more}</b><button type="button" className="iconbtn" aria-label="Close" onClick={() => setOpen(false)}><Icon name="x" /></button></div>
      <div className="sheet-grid">{all.map((l) => <Link key={l.href} href={l.href} className={isOn(path, l.href) ? 'on' : ''}><span className="sico"><Icon name={l.icon} /></span>{l.label}{!!l.badge && <span className="count">{l.badge}</span>}</Link>)}</div>
    </div></div>}
    <nav className="tabbar" aria-label="Main">
      {main.map((l) => <Link key={l.href} href={l.href} className={isOn(path, l.href) ? 'on' : ''}><Icon name={l.icon} /><span>{l.label}</span></Link>)}
      <button type="button" className={moreOn ? 'on' : ''} onClick={() => setOpen(true)}><Icon name="grid" /><span>{more}</span></button>
    </nav></>;
}

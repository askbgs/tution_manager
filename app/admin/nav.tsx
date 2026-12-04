'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Icon } from '../icons';
export function AdminNav({ links }: { links: [string, string, string, number?][] }) {
  const path = usePathname();
  return <nav className="anav">{links.map(([href, label, icon, n]) => {
    const on = href === '/admin' ? path === '/admin' : path.startsWith(href);
    return <Link key={href} href={href} className={on ? 'on' : ''} aria-current={on ? 'page' : undefined}><Icon name={icon} />{label}{!!n && <span className="count">{n}</span>}</Link>;
  })}</nav>;
}

'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Icon } from './icons';
export function Nav({ links }: { links: { href: string; label: string; icon: string }[] }) {
  const path = usePathname();
  return <nav className="nav">{links.map((l) => {
    const on = l.href === '/' ? path === '/' : path.startsWith(l.href);
    return <Link key={l.href} href={l.href} className={on ? 'on' : ''} aria-current={on ? 'page' : undefined}><Icon name={l.icon} />{l.label}</Link>;
  })}</nav>;
}

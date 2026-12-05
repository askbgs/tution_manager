'use client';
import { useFormStatus } from 'react-dom';
import { Icon } from './icons';

/** Form button that shows a spinner, a "working" label and a progress bar at the top while the form is being sent. */
export function Submit({ label, busy, icon, className, name, value }: { label: string; busy: string; icon?: string; className?: string; name?: string; value?: string }) {
  const { pending } = useFormStatus();
  return <>
    <button className={`${className ?? ''} ${pending ? 'busy' : ''}`} disabled={pending} aria-busy={pending} aria-live="polite" name={name} value={value}>
      {pending ? <span className="spin" aria-hidden /> : icon ? <Icon name={icon} /> : null}{pending ? busy : label}</button>
    {pending && <span className="topbar" role="progressbar" aria-label={busy} />}
  </>;
}

'use client';
import { useState } from 'react';
import { Icon } from './icons';

/** Password box with an eye button to show or hide what was typed. */
export function PasswordInput({ show, hide, ...p }: React.InputHTMLAttributes<HTMLInputElement> & { show: string; hide: string }) {
  const [on, setOn] = useState(false);
  return <span className="pwbox"><input {...p} type={on ? 'text' : 'password'} />
    <button type="button" className="pweye" onClick={() => setOn(!on)} aria-label={on ? hide : show} title={on ? hide : show} aria-pressed={on}><Icon name={on ? 'eyeoff' : 'eye'} /></button></span>;
}

'use client';
import { useState } from 'react';
import { Icon } from './icons';

const ALL = [['whatsapp', 'WhatsApp', 'chat'], ['sms', 'SMS', 'phone'], ['email', 'Email', 'mail']] as const;
/** "Send by": any mix of WhatsApp, SMS and email, but never none. The last ticked one cannot be unticked. */
export function ChannelPicker({ initial, hint }: { initial?: string[]; hint: string }) {
  const [on, setOn] = useState<string[]>(initial?.length ? initial : ['whatsapp']);
  return <div className="chanpick" role="group">
    {ALL.map(([v, label, icon]) => {
      const checked = on.includes(v), last = checked && on.length === 1;
      return <label key={v} className={`chanopt ${v} ${checked ? 'on' : ''}`} title={last ? hint : undefined}>
        <input type="checkbox" name="channels" value={v} checked={checked}
          onChange={() => setOn((x) => (checked ? (x.length > 1 ? x.filter((c) => c !== v) : x) : ALL.map((a) => a[0]).filter((c) => c === v || x.includes(c))))} />
        <span className="chan-ico"><Icon name={icon} /></span>{label}{checked && <Icon name="check" />}
      </label>;
    })}
  </div>;
}

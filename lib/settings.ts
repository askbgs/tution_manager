import { system } from './db';
/** Platform-wide settings, edited on the admin Settings page. */
export const DEFAULTS = {
  signup_mode: 'open',          // open | invite | closed
  invite_code: '',
  trial_days: '14',
  billing_note: '',             // payment instructions in English, one point per line
  billing_note_ta: '',          // the same in Tamil, shown when the app is in Tamil
  support_contact: '',
  announcement: '',
  n8n_url: '',
  bank_details: '',             // shown on the pay page and in payment messages
  online_payment_url: '',
  slip_upload_url: '',          // n8n form for uploading the slip; ?code=<request code> is added
  n8n_notify_url: '',           // n8n webhook that emails / WhatsApps / texts clients
  activation_channels: 'email,sms', // how new sign-ups get their activation code
  n8n_activation_url: '',       // n8n webhook that sends activation codes (falls back to n8n_notify_url)
};
export type Settings = typeof DEFAULTS;
export async function getSettings(): Promise<Settings> {
  const rows = await system((q) => q<{ key: string; value: string }>('SELECT key, value FROM platform_setting'));
  const out = { ...DEFAULTS };
  for (const r of rows) if (r.key in out) (out as Record<string, string>)[r.key] = r.value;
  if (!out.billing_note && process.env.BILLING_NOTE) out.billing_note = process.env.BILLING_NOTE;
  if (!out.n8n_notify_url && process.env.N8N_NOTIFY_URL) out.n8n_notify_url = process.env.N8N_NOTIFY_URL;
  if (!out.n8n_activation_url && process.env.N8N_ACTIVATION_URL) out.n8n_activation_url = process.env.N8N_ACTIVATION_URL;
  return out;
}

/** Payment instructions as a list of points: one per line, or "1. … 2. …" written on one line. Number and bullet marks are removed. */
export function notePoints(text: string) {
  return text.replace(/\r/g, '').split('\n').flatMap((l) => l.split(/\s+(?=\d{1,2}[.)]\s)/))
    .map((l) => l.replace(/^\s*(?:\d{1,2}[.)]|[-•*–])\s*/, '').trim()).filter(Boolean);
}

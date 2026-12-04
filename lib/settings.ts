import { system } from './db';
/** Platform-wide settings, edited on the admin Settings page. */
export const DEFAULTS = {
  signup_mode: 'open',          // open | invite | closed
  invite_code: '',
  trial_days: '14',
  billing_note: '',
  support_contact: '',
  announcement: '',
  n8n_url: '',
  bank_details: '',             // shown on the pay page and in payment messages
  online_payment_url: '',
  slip_upload_url: '',          // n8n form for uploading the slip; ?code=<request code> is added
  n8n_notify_url: '',           // n8n webhook that emails / WhatsApps clients
};
export type Settings = typeof DEFAULTS;
export async function getSettings(): Promise<Settings> {
  const rows = await system((q) => q<{ key: string; value: string }>('SELECT key, value FROM platform_setting'));
  const out = { ...DEFAULTS };
  for (const r of rows) if (r.key in out) (out as Record<string, string>)[r.key] = r.value;
  if (!out.billing_note && process.env.BILLING_NOTE) out.billing_note = process.env.BILLING_NOTE;
  return out;
}

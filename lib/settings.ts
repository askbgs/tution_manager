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
};
export type Settings = typeof DEFAULTS;
export async function getSettings(): Promise<Settings> {
  const rows = await system((q) => q<{ key: string; value: string }>('SELECT key, value FROM platform_setting'));
  const out = { ...DEFAULTS };
  for (const r of rows) if (r.key in out) (out as Record<string, string>)[r.key] = r.value;
  if (!out.billing_note && process.env.BILLING_NOTE) out.billing_note = process.env.BILLING_NOTE;
  return out;
}

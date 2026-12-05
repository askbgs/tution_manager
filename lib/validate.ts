import { UserError } from './util';

const squash = (s: string) => s.replace(/\s+/g, ' ').trim();

/** Institute name: 3-80 characters, letters in any script (English, Tamil, Sinhala), digits and . , & ' ( ) - / */
export function instituteName(input: string) {
  const s = squash(input);
  if (s.length < 3) throw new UserError('Enter the institute name (at least 3 characters)');
  if (s.length > 80) throw new UserError('The institute name is too long (80 characters at most)');
  if (!/^[\p{L}\p{M}\p{N} .,&'()\/-]+$/u.test(s)) throw new UserError("The institute name can only use letters, numbers, spaces and . , & ' ( ) - /");
  if ((s.match(/\p{L}/gu) ?? []).length < 2) throw new UserError('The institute name must contain letters');
  if (/https?:|www\.|\.(com|lk|net|org)\b/i.test(s)) throw new UserError('Enter the institute name, not a website address');
  return s;
}
export function personName(input: string) {
  const s = squash(input);
  if (s.length < 2 || s.length > 80) throw new UserError('Enter your name (2 to 80 characters)');
  if (!/^[\p{L}\p{M} .'-]+$/u.test(s)) throw new UserError('Your name can only use letters, spaces and . \' -');
  return s;
}
const TYPOS: Record<string, string> = { 'gmial.com': 'gmail.com', 'gmai.com': 'gmail.com', 'gmail.co': 'gmail.com', 'gmail.con': 'gmail.com', 'gamil.com': 'gmail.com', 'gnail.com': 'gmail.com', 'gmail.cm': 'gmail.com',
  'yahoo.con': 'yahoo.com', 'yaho.com': 'yahoo.com', 'hotmial.com': 'hotmail.com', 'hotmail.con': 'hotmail.com', 'outlook.con': 'outlook.com' };
/** Email: a real-looking address, lower-cased, with common domain typos caught. */
export function signupEmail(input: string) {
  const s = input.trim().toLowerCase();
  if (s.length > 254 || !/^[a-z0-9._%+-]+@[a-z0-9-]+(\.[a-z0-9-]+)*\.[a-z]{2,}$/.test(s) || s.includes('..')) throw new UserError('Enter a valid email address, e.g. name@gmail.com');
  const domain = s.split('@')[1];
  if (TYPOS[domain]) throw new UserError(`Check your email: did you mean ${s.split('@')[0]}@${TYPOS[domain]}?`);
  return s;
}
/** Sri Lankan mobile number (needed for the SMS code): 07X XXX XXXX, +94 7X..., 947X... -> +947XXXXXXXX */
export function mobile(input: string) {
  const s = input.replace(/[\s()-]/g, '');
  const m = /^(?:\+94|0094|94|0)?(7\d{8})$/.exec(s);
  if (!m) throw new UserError('Enter a Sri Lankan mobile number, e.g. 077 123 4567');
  return '+94' + m[1];
}
export const localPhone = (p: string) => p.replace(/^\+94(\d{2})(\d{3})(\d{4})$/, '0$1 $2 $3');

import { UserError } from './util';

export const LOGO_MAX = 300 * 1024;
/** Checks the file really is a PNG, JPEG or WebP image (by its first bytes, not its name) and not too big. */
export async function readLogo(file: File) {
  if (file.size > LOGO_MAX) throw new UserError('The logo must be 300 KB or smaller. Try a smaller PNG or JPG.');
  const b = Buffer.from(await file.arrayBuffer());
  const type = b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) ? 'image/png'
    : b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff ? 'image/jpeg'
    : b.subarray(0, 4).toString('latin1') === 'RIFF' && b.subarray(8, 12).toString('latin1') === 'WEBP' ? 'image/webp' : null;
  if (!type) throw new UserError('The logo must be a PNG, JPG or WebP image');
  return { data: b, type };
}
export const logoSrc = (i: { logo?: Buffer | null; logo_type?: string | null }) =>
  i.logo && i.logo_type ? `data:${i.logo_type};base64,${Buffer.from(i.logo).toString('base64')}` : null;

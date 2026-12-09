import { badRequest } from './errors';
import { sha256 } from './crypto';

const ALLOWED = ['image/jpeg', 'image/png', 'image/webp'] as const;
export type AllowedMime = (typeof ALLOWED)[number];

/** Detect file type from magic bytes – the client-provided MIME type is never trusted. */
export function detectMime(buf: Buffer): AllowedMime | null {
  if (buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'image/jpeg';
  if (buf.length >= 8 && buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])))
    return 'image/png';
  if (buf.length >= 12 && buf.toString('ascii', 0, 4) === 'RIFF' && buf.toString('ascii', 8, 12) === 'WEBP')
    return 'image/webp';
  return null;
}

export const sanitizeFileName = (name: string) =>
  (name || 'upload').replace(/[^\w.\- ]+/g, '_').replace(/\s+/g, ' ').slice(0, 120) || 'upload';

export interface PreparedFile {
  fileName: string;
  mimeType: AllowedMime;
  sizeBytes: number;
  sha256: string;
  data: Buffer;
}

export function prepareUpload(file: Express.Multer.File, label: string): PreparedFile {
  if (!file.buffer?.length) throw badRequest(`${label} is empty`);
  const mime = detectMime(file.buffer);
  if (!mime) throw badRequest(`${label} must be a JPEG, PNG or WebP image`);
  return {
    fileName: sanitizeFileName(file.originalname),
    mimeType: mime,
    sizeBytes: file.size,
    sha256: sha256(file.buffer),
    data: file.buffer,
  };
}

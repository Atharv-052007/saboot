import exifr from 'exifr';
import type { Photo } from '../../types';

export const MAX_FILE_BYTES = 8 * 1024 * 1024;
export const ACCEPTED_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
const DISPLAY_MAX = 960;

export function validateImageFile(file: File): string | null {
  if (!ACCEPTED_TYPES.includes(file.type)) return 'Unsupported file type. Use a JPEG, PNG or WebP photo.';
  if (file.size > MAX_FILE_BYTES) return `Photo is too large (${(file.size / 1048576).toFixed(1)} MB). The limit is 8 MB.`;
  if (file.size === 0) return 'The file is empty.';
  return null;
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('The image could not be decoded. It may be corrupt.'));
    img.src = src;
  });
}

function toHex(buf: ArrayBuffer | Uint8Array) {
  return Array.from(buf instanceof Uint8Array ? buf : new Uint8Array(buf))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function gray(d: Uint8ClampedArray, i: number) {
  return Math.round(0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]);
}

/** Normalizes an image and returns SHA-256 + aHash of the normalized pixels. */
async function fingerprint(img: HTMLImageElement) {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d', { willReadFrequently: true });
  if (!ctx) throw new Error('Canvas is not available in this browser.');
  ctx.drawImage(img, 0, 0, 256, 256);
  const d = ctx.getImageData(0, 0, 256, 256).data;
  const g = new Uint8Array(256 * 256);
  for (let p = 0; p < g.length; p++) g[p] = gray(d, p * 4);
  const sha256 = toHex(await crypto.subtle.digest('SHA-256', g));

  // aHash: 8x8 block means over the normalized grayscale image.
  const blocks: number[] = [];
  for (let by = 0; by < 8; by++)
    for (let bx = 0; bx < 8; bx++) {
      let s = 0;
      for (let y = by * 32; y < by * 32 + 32; y++) for (let x = bx * 32; x < bx * 32 + 32; x++) s += g[y * 256 + x];
      blocks.push(s / 1024);
    }
  const mean = blocks.reduce((a, b) => a + b, 0) / 64;
  let bits = '';
  for (const b of blocks) bits += b >= mean ? '1' : '0';
  let aHash = '';
  for (let i = 0; i < 64; i += 4) aHash += parseInt(bits.slice(i, i + 4), 2).toString(16);
  return { sha256, aHash };
}

function reencode(img: HTMLImageElement) {
  const scale = Math.min(1, DISPLAY_MAX / Math.max(img.naturalWidth, img.naturalHeight));
  const w = Math.max(1, Math.round(img.naturalWidth * scale));
  const h = Math.max(1, Math.round(img.naturalHeight * scale));
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d');
  if (!ctx) throw new Error('Canvas is not available in this browser.');
  ctx.drawImage(img, 0, 0, w, h);
  return { dataUrl: c.toDataURL('image/jpeg', 0.78), width: w, height: h };
}

async function readExifDate(source: Blob | ArrayBuffer): Promise<string | null> {
  try {
    const out = await exifr.parse(source, { pick: ['DateTimeOriginal'] });
    const d = out?.DateTimeOriginal;
    return d instanceof Date && !isNaN(d.getTime()) ? d.toISOString() : null;
  } catch {
    return null;
  }
}

/** Processes an uploaded file into a stored Photo. EXIF is read from the original bytes. */
export async function processFile(file: File, uploadedBy: string): Promise<Photo> {
  const err = validateImageFile(file);
  if (err) throw new Error(err);
  const exifDate = await readExifDate(file);
  const url = URL.createObjectURL(file);
  try {
    const img = await loadImage(url);
    const [fp, enc] = [await fingerprint(img), reencode(img)];
    return {
      id: `ph_${crypto.randomUUID().slice(0, 12)}`,
      ...fp,
      ...enc,
      exifDate,
      uploadedAt: new Date().toISOString(),
      fileName: file.name,
      uploadedBy,
    };
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** Processes a bundled demo image by URL with the same normalization as uploads. */
export async function processUrl(url: string, id: string, uploadedBy: string, uploadedAt: string): Promise<Photo> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Demo image missing: ${url}`);
  const blob = await res.blob();
  const exifDate = await readExifDate(blob);
  const obj = URL.createObjectURL(blob);
  try {
    const img = await loadImage(obj);
    return { id, ...(await fingerprint(img)), ...reencode(img), exifDate, uploadedAt, fileName: url.split('/').pop() ?? id, uploadedBy };
  } finally {
    URL.revokeObjectURL(obj);
  }
}

export async function fileFromUrl(url: string, name: string): Promise<File> {
  const res = await fetch(url);
  if (!res.ok) throw new Error('Sample photo could not be loaded.');
  return new File([await res.blob()], name, { type: 'image/jpeg' });
}

export { hamming } from '../evidence/hamming';

/** Converts a re-encoded data URL back into a JPEG blob for cloud upload. */
export async function dataUrlToBlob(dataUrl: string): Promise<Blob> {
  const res = await fetch(dataUrl);
  return res.blob();
}

import { AdminError } from './session';

const MAX_SIDE = 1600;
const MAX_INPUT = 25 * 1024 * 1024;
const MAX_OUTPUT = 2 * 1024 * 1024; // limit of the storage bucket

/** Shrinks a phone photo to a light WebP (JPEG on browsers that cannot write WebP). */
export async function preparePhoto(file: File): Promise<Blob> {
  if (file.size > MAX_INPUT) throw new AdminError('too_large');
  const image = await createImageBitmap(file).catch(() => {
    throw new AdminError('invalid', 'image');
  });
  const k = Math.min(1, MAX_SIDE / Math.max(image.width, image.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(image.width * k);
  canvas.height = Math.round(image.height * k);
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#fff'; // JPEG has no transparency
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
  image.close();
  const encode = (type: string, quality: number) => new Promise<Blob | null>((r) => canvas.toBlob(r, type, quality));
  for (const quality of [0.82, 0.6]) {
    let blob = await encode('image/webp', quality);
    if (blob?.type !== 'image/webp') blob = await encode('image/jpeg', quality);
    if (blob && blob.size <= MAX_OUTPUT) return blob;
  }
  throw new AdminError('too_large');
}

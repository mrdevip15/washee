/**
 * Mengecilkan foto di perangkat sebelum disimpan atau dikirim. Digambar ulang di kanvas, jadi metadata aslinya
 * (termasuk lokasi GPS) tidak ikut; server membuangnya sekali lagi.
 */
import { PHOTO_MAX_BYTES, PHOTO_SIDE } from '../../../shared/photo';
import { ApiFailure } from './api';

export interface ReadyPhoto {
  data: ArrayBuffer;
  width: number;
  height: number;
}

export async function decode(file: Blob): Promise<ImageBitmap | HTMLImageElement> {
  if ('createImageBitmap' in window) return createImageBitmap(file, { imageOrientation: 'from-image' });
  const image = new Image();
  image.src = URL.createObjectURL(file);
  try {
    await image.decode();
    return image;
  } finally {
    URL.revokeObjectURL(image.src);
  }
}

export async function shrinkPhoto(file: Blob): Promise<ReadyPhoto> {
  try {
    const source = await decode(file);
    const scale = Math.min(1, PHOTO_SIDE / Math.max(source.width, source.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(source.width * scale));
    canvas.height = Math.max(1, Math.round(source.height * scale));
    const pen = canvas.getContext('2d')!;
    // PNG tembus pandang menjadi putih, bukan hitam.
    pen.fillStyle = '#fff';
    pen.fillRect(0, 0, canvas.width, canvas.height);
    pen.drawImage(source, 0, 0, canvas.width, canvas.height);
    if ('close' in source) source.close();
    for (const quality of [0.8, 0.6, 0.4]) {
      const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', quality));
      if (blob?.type === 'image/jpeg' && blob.size <= PHOTO_MAX_BYTES) return { data: await blob.arrayBuffer(), width: canvas.width, height: canvas.height };
    }
  } catch {
    // Bukan gambar, atau jenisnya tidak dikenal browser ini.
  }
  throw new ApiFailure('PHOTO_INVALID');
}

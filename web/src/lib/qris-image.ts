/** Membaca QRIS dari foto atau screenshot. Semuanya di perangkat ini: gambarnya tidak pernah dikirim ke mana pun. */
import { qrisProblem } from '../../../shared/qris';
import { decode } from './image';

export type QrisProblem = 'unreadable' | 'dynamic' | 'other';
export type QrisRead = { payload: string } | { problem: QrisProblem };

/** Pinggir putih di sekeliling gambar; QR yang dipotong mepet tidak terbaca tanpa ini. */
const EDGE = 32;

/** Bagian gambar (dalam pecahan) dan ukuran sisi terpanjangnya. Utuh dulu, lalu diperbesar per bagian untuk QR kecil di foto poster. */
const TRIES: { x: number; y: number; part: number; side: number }[] = [
  { x: 0, y: 0, part: 1, side: 1000 },
  { x: 0, y: 0, part: 1, side: 1700 },
  { x: 0, y: 0, part: 1, side: 560 },
  ...[0.2, 0, 0.4].flatMap((y) => [0.2, 0, 0.4].map((x) => ({ x, y, part: 0.6, side: 1200 }))),
];

export async function readQrisImage(file: Blob): Promise<QrisRead> {
  let source: Awaited<ReturnType<typeof decode>> | undefined;
  try {
    const { default: jsQR } = await import('jsqr');
    source = await decode(file);
    const canvas = document.createElement('canvas');
    const pen = canvas.getContext('2d', { willReadFrequently: true })!;
    for (const { x, y, part, side } of TRIES) {
      const from = { w: source.width * part, h: source.height * part };
      // Gambar kecil tidak dibesarkan lebih dari dua kali; itu hanya membuatnya kabur.
      const scale = Math.min(2, side / Math.max(from.w, from.h));
      const [w, h] = [Math.max(1, Math.round(from.w * scale)), Math.max(1, Math.round(from.h * scale))];
      canvas.width = w + EDGE * 2;
      canvas.height = h + EDGE * 2;
      pen.fillStyle = '#fff';
      pen.fillRect(0, 0, canvas.width, canvas.height);
      pen.drawImage(source, source.width * x, source.height * y, from.w, from.h, EDGE, EDGE, w, h);
      const { data } = pen.getImageData(0, 0, canvas.width, canvas.height);
      const text = jsQR(data, canvas.width, canvas.height, { inversionAttempts: 'attemptBoth' })?.data.trim();
      if (text) {
        const problem = qrisProblem(text);
        return problem ? { problem } : { payload: text };
      }
      // Layar sempat menggambar di antara dua percobaan.
      await new Promise((resolve) => setTimeout(resolve));
    }
  } catch {
    // Bukan gambar, atau jenisnya tidak dikenal browser ini.
  } finally {
    if (source && 'close' in source) source.close();
  }
  return { problem: 'unreadable' };
}

/**
 * Memeriksa bahwa berkasnya memang JPEG, membaca ukurannya, dan membuang semua yang bukan gambar:
 * EXIF (termasuk lokasi GPS), XMP, komentar, gambar mini, dan apa pun yang ditempel sesudah akhir gambar.
 * Gambarnya sendiri tidak dibuka di server.
 */
export interface CleanJpeg {
  data: Buffer;
  width: number;
  height: number;
}

const SOF = new Set([0xc0, 0xc1, 0xc2]);
/** Tabel Huffman, tabel kuantisasi, dan jarak restart: dibutuhkan untuk membuka gambarnya. */
const TABLES = new Set([0xc4, 0xdb, 0xdd]);

export function cleanJpeg(input: Buffer): CleanJpeg | null {
  if (input.length < 4 || input[0] !== 0xff || input[1] !== 0xd8) return null;
  const parts: Buffer[] = [input.subarray(0, 2)];
  let size: { width: number; height: number } | null = null;
  let scans = 0;
  let at = 2;
  while (at < input.length) {
    if (input[at] !== 0xff) return null;
    while (input[at] === 0xff) at++;
    const marker = input[at++];
    if (marker === undefined) return null;
    if (marker === 0xd9) {
      if (!size || !scans) return null;
      parts.push(Buffer.from([0xff, 0xd9]));
      return { data: Buffer.concat(parts), ...size };
    }
    if (at + 2 > input.length) return null;
    const length = input.readUInt16BE(at);
    if (length < 2 || at + length > input.length) return null;
    const body = input.subarray(at + 2, at + length);
    const keep = () => parts.push(Buffer.from([0xff, marker]), input.subarray(at, at + length));
    if (SOF.has(marker)) {
      if (size || body.length < 6) return null;
      size = { height: body.readUInt16BE(1), width: body.readUInt16BE(3) };
      if (!size.width || !size.height) return null;
      keep();
    } else if (TABLES.has(marker)) {
      keep();
    } else if (marker === 0xee && body.length === 12 && body.toString('latin1', 0, 5) === 'Adobe') {
      // Menentukan cara membaca warnanya, tanpa data pribadi.
      keep();
    } else if (marker === 0xda) {
      if (!size) return null;
      keep();
      scans++;
      let end = at + length;
      // Data gambar berakhir di penanda berikutnya; FF 00 dan FF D0-D7 masih bagian dari data.
      while (end < input.length && !(input[end] === 0xff && input[end + 1] !== 0x00 && !(input[end + 1] >= 0xd0 && input[end + 1] <= 0xd7))) end++;
      parts.push(input.subarray(at + length, end));
      at = end;
      continue;
    } else if ((marker >= 0xe0 && marker <= 0xef) || marker === 0xfe) {
      // APPn dan komentar dibuang.
    } else {
      return null;
    }
    at += length;
  }
  return null;
}

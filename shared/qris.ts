/**
 * QRIS dinamis dari kode statis yang dicetak.
 * Cara yang sama dengan UMKM POS: 010211 menjadi 010212, nominal masuk di tag 54, CRC dihitung ulang.
 * Bank tidak memberitahu aplikasi ini, jadi kasir tetap mencatat setelah dana masuk.
 */

const CRC_POLY = 0x1021;

/** CRC-16/CCITT-FALSE, sama dengan tag 63 di QRIS. */
export function qrisCrc16(str: string): string {
  let crc = 0xffff;
  for (let c = 0; c < str.length; c++) {
    crc ^= str.charCodeAt(c) << 8;
    for (let i = 0; i < 8; i++) {
      crc = crc & 0x8000 ? (crc << 1) ^ CRC_POLY : crc << 1;
      crc &= 0xffff;
    }
  }
  return crc.toString(16).toUpperCase().padStart(4, '0');
}

/** Tag tingkat atas. Null bila panjangnya tidak habis atau ada tag ganda. */
export function readQris(payload: string): Record<string, string> | null {
  if (payload.length < 20 || payload.length > 512) return null;
  const fields: Record<string, string> = {};
  let i = 0;
  while (i < payload.length) {
    if (i + 4 > payload.length) return null;
    const tag = payload.slice(i, i + 2);
    const lenText = payload.slice(i + 2, i + 4);
    if (!/^\d{2}$/.test(tag) || !/^\d{2}$/.test(lenText)) return null;
    const len = Number(lenText);
    const value = payload.slice(i + 4, i + 4 + len);
    if (value.length !== len || fields[tag] !== undefined) return null;
    fields[tag] = value;
    i += 4 + len;
  }
  const crc = fields['63'];
  if (!crc || crc.length !== 4 || qrisCrc16(payload.slice(0, -4)) !== crc) return null;
  return fields;
}

/** Kode statis rupiah: belum berisi nominal, dan checksum-nya utuh. */
export function isStaticQris(payload: string): boolean {
  const fields = readQris(payload);
  if (!fields || !fields['59']?.trim() || /[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/.test(payload)) return false;
  return fields['00'] === '01' && fields['01'] === '11' && fields['53'] === '360' && fields['58'] === 'ID' && fields['54'] === undefined;
}

/** Alasan sebuah kode tidak bisa dipasang sebagai QRIS toko. Null = bisa. */
export function qrisProblem(payload: string): 'other' | 'dynamic' | null {
  const fields = readQris(payload);
  if (!fields || fields['58'] !== 'ID') return 'other';
  // QR untuk satu transaksi: sudah berisi nominal, atau memang ditandai sekali pakai.
  if (fields['01'] === '12' || fields['54'] !== undefined) return 'dynamic';
  return dynamicQris(payload, 1) ? null : 'other';
}

export function qrisMerchant(payload: string): { name: string; city: string } | null {
  if (!isStaticQris(payload)) return null;
  const fields = readQris(payload);
  if (!fields) return null;
  return { name: fields['59'].trim(), city: (fields['60'] ?? '').trim() };
}

/** Payload baru untuk satu nominal. String kosong bila kode atau nominalnya tidak bisa dipakai. */
export function dynamicQris(qris: string, nominal: number): string {
  if (!isStaticQris(qris) || !Number.isSafeInteger(nominal) || nominal <= 0 || nominal > 100_000_000) return '';
  const body = qris.slice(0, -4).replace('010211', '010212');
  const parts = body.split('5802ID');
  if (parts.length !== 2) return '';
  const nominalStr = String(nominal);
  const nominalData = `54${String(nominalStr.length).padStart(2, '0')}${nominalStr}`;
  const plain = `${parts[0]}${nominalData}5802ID${parts[1]}`;
  const payload = plain + qrisCrc16(plain);
  const fields = readQris(payload);
  if (!fields || fields['01'] !== '12' || fields['54'] !== nominalStr) return '';
  return payload;
}

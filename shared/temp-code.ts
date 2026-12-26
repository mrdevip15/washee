/**
 * Kode sementara untuk pesanan yang belum mendapat nomor tag dari server.
 * Dihitung dari ID pesanan, jadi sama di semua perangkat dan tetap bisa dicocokkan setelah nomornya keluar.
 */
const ALPHABET = 'ACDEFGHJKLMNPQRTUVWXY34679';

export function tempCode(orderId: string): string {
  let n = Number.parseInt(orderId.replace(/-/g, '').slice(-10), 16);
  let code = '';
  for (let i = 0; i < 4; i++) {
    code += ALPHABET[n % ALPHABET.length];
    n = Math.floor(n / ALPHABET.length);
  }
  return code;
}

/** Tulisan besar di tag: nomor resmi, atau kode sementara selama belum ada. */
export const tagText = (order: { id: string; tagNo: number | null }) => (order.tagNo === null ? tempCode(order.id) : String(order.tagNo).padStart(4, '0'));

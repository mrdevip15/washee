/**
 * Nomor HP Indonesia ke format wa.me: angka saja, diawali 62.
 * Menerima 08..., 8..., 62..., +62..., dengan spasi, strip, titik, atau kurung. Selain itu null.
 */
export function waNumber(phone: string): string | null {
  const compact = phone.replace(/[\s().\-\u2010-\u2015]/g, '');
  if (!/^\+?\d+$/.test(compact)) return null;
  const national = compact.startsWith('+')
    ? compact.startsWith('+62')
      ? compact.slice(3)
      : null
    : compact.startsWith('62')
      ? compact.slice(2)
      : compact;
  const mobile = national?.replace(/^0/, '');
  return mobile && /^8\d{8,11}$/.test(mobile) ? `62${mobile}` : null;
}

/** Bentuk nomor yang diterima sebagai nomor pelanggan atau toko; belum tentu bisa dikirimi WhatsApp. */
export function isPhone(phone: string): boolean {
  const digits = phone.replace(/\D/g, '').length;
  return /^\+?[\d\s().-]+$/.test(phone.trim()) && digits >= 8 && digits <= 15;
}

/** 6281234567890 menjadi 0812-3456-7890, bentuk yang biasa dibaca orang di sini. */
export const localPhone = (number: string) => number.replace(/^62/, '0').replace(/^(\d{4})(\d{4})(\d+)$/, '$1-$2-$3');

/** Kunci pembanding dua nomor: 0812..., +62 812..., dan 62812... dianggap sama. */
export const phoneKey = (phone: string) => waNumber(phone) ?? phone.replace(/\D/g, '');

/** Click-to-chat resmi: https://faq.whatsapp.com/5913398998672934 (hanya membuka chat, tidak mengirim). */
export const waLink = (number: string, text: string) => `https://wa.me/${number}?text=${encodeURIComponent(text)}`;

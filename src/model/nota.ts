/** Isi nota: dipakai bersama oleh pratinjau di layar dan teks WhatsApp agar keduanya selalu sama. */
import { contentsLines, contentsTotal, dateTime, num, orderDue, orderPaid, orderTotal, rp, tagNumber, unitLabel } from './format';
import { BRANCH } from './sample';
import type { Customer, Order, Stage } from './types';

export const SHOP = 'Tag Laundry';
export const SAMPLE_MARK = 'Nota contoh, bukan transaksi asli';
export const THANKS = `Terima kasih sudah mempercayakan cucian Anda ke ${SHOP}.`;

const statusText: Record<Stage, string> = {
  diterima: 'sudah kami terima',
  cuci: 'sedang kami cuci',
  kering: 'sedang kami keringkan',
  setrika: 'sedang kami setrika',
  siap: 'sudah siap diambil',
  diambil: 'sudah diambil',
};

export const statusSentence = (order: Order, name: string) => `Halo ${name}, cucian Anda ${statusText[order.stage]}.`;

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

export function notaText(order: Order, customer: Customer): string {
  const due = orderDue(order);
  const pieces = contentsTotal(order.contents);
  return [
    `*${SHOP.toUpperCase()}*`,
    `${BRANCH.name}, ${BRANCH.address}`,
    `_${SAMPLE_MARK}_`,
    '',
    statusSentence(order, customer.name),
    '',
    `No. tag: *${tagNumber(order.tagNo)}*`,
    `Diterima: ${dateTime(order.createdAt)}`,
    `Perkiraan selesai: ${dateTime(order.dueAt)}`,
    '',
    `*Layanan (${order.speed === 'express' ? 'Express' : 'Reguler'})*`,
    ...order.lines.map((l) => `- ${l.name}: ${num(l.qty)} ${unitLabel[l.unit]} x ${rp(l.price)} = ${rp(Math.round(l.qty * l.price))}`),
    '',
    ...(pieces ? [`*Isi cucian: ${pieces} potong*`, ...contentsLines(order.contents).map((c) => `- ${c.label}: ${c.qty}`), ''] : []),
    `Total: *${rp(orderTotal(order))}*`,
    `Dibayar: ${rp(orderPaid(order))}`,
    due ? `Sisa: *${rp(due)}*` : 'Status: *LUNAS*',
    '',
    THANKS,
  ].join('\n');
}

/** Click-to-chat resmi: https://faq.whatsapp.com/5913398998672934 (hanya membuka chat, tidak mengirim). */
export const waLink = (number: string, text: string) => `https://wa.me/${number}?text=${encodeURIComponent(text)}`;

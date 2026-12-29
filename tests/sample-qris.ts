import { qrisCrc16 } from '../shared/qris';

const field = (tag: string, value: string) => `${tag}${String(value.length).padStart(2, '0')}${value}`;

/** QRIS statis karangan: bentuknya sah, merchant-nya tidak ada, jadi aman tampil di gambar dan hasil tes. */
export function sampleQris(name = 'Laundry Contoh', city = 'Kabupaten Contoh'): string {
  const body = [field('00', '01'), field('01', '11'), field('26', field('00', 'ID.CO.CONTOH.WWW') + field('01', '000000000000000000')), field('52', '7210'), field('53', '360'), field('58', 'ID'), field('59', name), field('60', city)].join('');
  return `${body}6304${qrisCrc16(`${body}6304`)}`;
}

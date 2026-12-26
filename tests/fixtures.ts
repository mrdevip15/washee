/** Bahan yang dipakai beberapa berkas tes API. */
import { randomUUID } from 'node:crypto';
import type { OrderDto } from '../shared/api';
import type { Meta, OrderCreateInput } from '../shared/schemas';
import type { Seeded } from './harness';

export const NO_CONTENTS = { tops: 0, bottoms: 0, underwear: 0, others: 0, othersNote: '' };

export const draftFor = (s: Seeded, over: Partial<OrderCreateInput> = {}): OrderCreateInput => ({
  id: randomUUID(),
  customer: { id: randomUUID(), name: 'Bu Melati (contoh)', phone: '0800-0000-0001' },
  speed: 'regular',
  lines: [{ serviceId: s.kiloan, qtyCenti: 450 }],
  contents: NO_CONTENTS,
  note: '',
  expectedTotal: 36_000,
  payment: null,
  ...over,
});

export const editOf = (o: OrderDto, over: object = {}) => ({
  eventId: randomUUID(),
  baseEdit: o.editRev,
  customer: { id: o.customerId },
  speed: o.speed,
  lines: o.lines.map((l) => ({ serviceId: l.serviceId, qtyCenti: l.qtyCenti })),
  contents: o.contents,
  note: o.note,
  expectedTotal: o.total,
  ...over,
});

export const stageBody = (from: string, to: string, meta?: Meta) => ({ eventId: randomUUID(), from, to, meta });

/** Perubahan yang dibuat `minutesAgo` menit lalu di perangkat yang jamnya meleset `skewMs`. */
export const metaOf = (by: string, minutesAgo: number, { skewMs = 0, after = null as string | null, takeover = undefined as boolean | undefined } = {}): Meta => ({
  by,
  at: new Date(Date.now() + skewMs - minutesAgo * 60_000).toISOString(),
  sentAt: new Date(Date.now() + skewMs).toISOString(),
  after,
  ...(takeover === undefined ? {} : { takeover }),
});

const segment = (marker: number, body: Buffer) => Buffer.concat([Buffer.from([0xff, marker]), Buffer.from([(body.length + 2) >> 8, (body.length + 2) & 0xff]), body]);
/** JPEG kecil dengan struktur yang sah, lengkap dengan EXIF, komentar, dan ekor yang harus dibuang. */
export function jpegWith({ width = 8, height = 8, secret = '', tail = '' } = {}): Buffer {
  const sof = Buffer.from([8, height >> 8, height & 0xff, width >> 8, width & 0xff, 1, 1, 0x11, 0]);
  return Buffer.concat([
    Buffer.from([0xff, 0xd8]),
    ...(secret ? [segment(0xe1, Buffer.from(`Exif\0\0${secret}`)), segment(0xfe, Buffer.from(secret))] : []),
    segment(0xdb, Buffer.alloc(65, 1)),
    segment(0xc0, sof),
    segment(0xc4, Buffer.from([0, 0, 1, ...Array(14).fill(0), 0])),
    segment(0xda, Buffer.from([1, 1, 0, 0, 63, 0])),
    Buffer.from([0x12, 0xff, 0x00, 0x34, 0xff, 0xd0, 0x56]),
    Buffer.from([0xff, 0xd9]),
    Buffer.from(tail),
  ]);
}

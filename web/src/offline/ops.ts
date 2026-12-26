/**
 * Satu perubahan yang menunggu dikirim. `id` sekaligus menjadi ID pesanan, pembayaran, foto, atau kejadian di server,
 * jadi kiriman ulang selalu dikenali server dan tidak pernah tercatat dua kali.
 */
import type { CustomerDto } from '../../../shared/api';
import type { ContactKind, PayMethod, Stage } from '../../../shared/domain';
import type { PricedLine } from '../../../shared/pricing';
import type { ExpenseInput, OrderCreateInput, OrderUpdateInput } from '../../../shared/schemas';
import type { FailureCode, Method } from '../lib/api';

interface OpHead {
  /** Urutan masuk antrean di perangkat ini. */
  seq: number;
  id: string;
  /** Bentuk antrean versi 1. Server versi baru tetap menerimanya. */
  v: 1;
  branchId: string;
  /** Pesanan yang diubah; untuk pengeluaran, ID pengeluarannya sendiri. */
  orderId: string;
  /** Pembuatnya. Perubahan ini hanya terkirim selama orang ini yang masuk, kecuali ada yang sengaja mengirimkannya. */
  by: string;
  byName: string;
  /** Jam perangkat saat kejadian. */
  at: string;
  /** Perkiraan jam server saat kejadian, untuk ditampilkan. */
  shownAt: string;
  /** Jam server terakhir yang dilihat sebelum kejadian. */
  after: string | null;
  /** `check`: ditolak server dan menunggu keputusan orang. */
  state: 'waiting' | 'check';
  code: FailureCode | null;
  tries: number;
  /** Akun yang memutuskan mengirimkan perubahan milik orang lain. */
  takeover: string | null;
}

type Money = { method: PayMethod; amount: number };
/** Yang ditampilkan selama jawaban server belum ada. */
export interface WorkView {
  customer: Pick<CustomerDto, 'id' | 'name' | 'phone'>;
  lines: PricedLine[];
  dueAt: string;
}

export type OpBody =
  | { kind: 'create'; body: Omit<OrderCreateInput, 'meta'>; view: WorkView; configRev: number }
  | { kind: 'update'; body: Omit<OrderUpdateInput, 'meta' | 'eventId' | 'baseVersion'> & { baseEdit: number }; view: WorkView }
  | { kind: 'stage'; body: { from: Stage; to: Stage } }
  | { kind: 'pay'; body: Money & { allowExcess?: boolean } }
  | { kind: 'refund'; body: Money & { reason: string } }
  | { kind: 'drop'; body: Money & { what: 'payment' | 'refund' } }
  | { kind: 'cancel'; body: { reason: string } }
  | { kind: 'contact'; body: { about: ContactKind } }
  | { kind: 'photo'; body: { width: number; height: number } }
  | { kind: 'expense'; body: Omit<ExpenseInput, 'meta'> };
export type Op = OpHead & OpBody;
export type OpKind = OpBody['kind'];
export type OpOf<K extends OpKind> = Extract<Op, { kind: K }>;

const ROUTE = { stage: 'stage', pay: 'payments', refund: 'refunds', drop: 'drops', cancel: 'cancel', contact: 'contacts' } as const;

export interface Request {
  method: Method;
  path: string;
  body?: object;
}

/** Permintaan API untuk satu perubahan. Foto dikirim sebagai berkas, jadi bekalnya lewat alamat. */
export function requestOf(op: Op, sender: string, sentAt: string): Request {
  const orders = `/branches/${op.branchId}/orders`;
  const meta = { by: op.by, at: op.at, sentAt, after: op.after, ...(op.by === sender ? {} : { takeover: true }) };
  switch (op.kind) {
    case 'create':
      return { method: 'POST', path: orders, body: { ...op.body, meta } };
    case 'update':
      return { method: 'PUT', path: `${orders}/${op.orderId}`, body: { eventId: op.id, ...op.body, meta } };
    case 'expense':
      return { method: 'POST', path: `/branches/${op.branchId}/expenses`, body: { ...op.body, meta } };
    case 'photo': {
      const { after, takeover, ...rest } = { takeover: undefined, ...meta };
      const query = new URLSearchParams({ ...rest, ...(after ? { after } : {}), ...(takeover ? { takeover: 'true' } : {}) });
      return { method: 'PUT', path: `${orders}/${op.orderId}/photos/${op.id}?${query}` };
    }
    case 'pay':
    case 'refund':
      return { method: 'POST', path: `${orders}/${op.orderId}/${ROUTE[op.kind]}`, body: { id: op.id, ...op.body, meta } };
    default:
      return { method: 'POST', path: `${orders}/${op.orderId}/${ROUTE[op.kind]}`, body: { eventId: op.id, ...op.body, meta } };
  }
}

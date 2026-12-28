/** Sisa tagihan dan uang yang harus dikembalikan. Satu rumus untuk server, layar, nota, dan laporan. */
import type { MoneyTotals, OrderDto } from './api';

type Balance = Pick<OrderDto, 'total' | 'paid' | 'cancelledAt'>;

/** Yang masih harus dibayar pelanggan. Pesanan batal tidak menagih apa pun. */
export const dueOf = (o: Balance) => (o.cancelledAt ? 0 : Math.max(0, o.total - o.paid));

/** Yang harus dikembalikan ke pelanggan: seluruh uangnya bila batal, atau kelebihannya. */
export const owedBackOf = (o: Balance) => Math.max(0, o.paid - (o.cancelledAt ? 0 : o.total));

/** Laba berbasis uang: hanya yang benar-benar masuk dan keluar. Piutang belum dihitung. */
export const profitOf = (m: Pick<MoneyTotals, 'paidIn' | 'refunded' | 'spent'>) => m.paidIn - m.refunded - m.spent;

/** Nilai rupiah dari jumlah perseratus satuan kali harga per 1 satuan. */
export const supplyValue = (centi: number, unitCost: number) => Math.round((centi * unitCost) / 100);

/**
 * Laba bila bahan dihitung saat kepakai, bukan saat dibeli.
 * Belanja bahan yang sudah ada di pengeluaran tidak dikurangi lagi.
 * Bila angka belanja bahan lebih besar dari seluruh pengeluaran, yang dikecualikan dibatasi supaya tidak menambah laba.
 */
export const profitAfterMaterials = (
  m: Pick<MoneyTotals, 'paidIn' | 'refunded' | 'spent'>,
  materials: { used: number; suppliesSpent: number },
) => m.paidIn - m.refunded - (m.spent - Math.min(Math.max(0, materials.suppliesSpent), m.spent)) - materials.used;

/** Istilah inti yang dipakai bersama oleh server dan web. Nilainya sama dengan enum di prisma/schema.prisma. */
export const ROLES = ['OWNER', 'ADMIN', 'CUSTOMER'] as const;
export type Role = (typeof ROLES)[number];
export const STAFF_ROLES = ['OWNER', 'ADMIN'] as const;
export type StaffRole = (typeof STAFF_ROLES)[number];

export const LANGS = ['id', 'en'] as const;
export type Lang = (typeof LANGS)[number];

export const UNITS = ['kg', 'item', 'm2'] as const;
export type Unit = (typeof UNITS)[number];

export const SPEEDS = ['regular', 'express'] as const;
export type Speed = (typeof SPEEDS)[number];

export const STAGES = ['received', 'washing', 'drying', 'ironing', 'ready', 'picked_up'] as const;
export type Stage = (typeof STAGES)[number];

const SIMPLE_STAGES: readonly Stage[] = ['received', 'ready', 'picked_up'];
/** Tahap yang dipakai toko ini. */
export const stagesFor = (detail: boolean): readonly Stage[] => (detail ? STAGES : SIMPLE_STAGES);
/** Di mode ringkas, cuci, kering, dan setrika masih dihitung "Masuk". */
export const shownStage = (stage: Stage, detail: boolean): Stage => (detail || stage === 'ready' || stage === 'picked_up' ? stage : 'received');

/** Uang sungguhan yang masuk ke atau keluar dari toko. */
export const PAY_METHODS = ['cash', 'transfer', 'qris'] as const;
export type PayMethod = (typeof PAY_METHODS)[number];
/** Pesanan juga bisa dibayar dari saldo titipan; uangnya sudah dihitung masuk saat saldonya diisi. */
export const ORDER_PAY_METHODS = [...PAY_METHODS, 'balance'] as const;
export type OrderPayMethod = (typeof ORDER_PAY_METHODS)[number];
/** Cara yang dipilih saat pesanan dibuat. Bukan tanda uang sudah masuk. */
export const ORDER_INTENTS = ['cash', 'qris', 'balance'] as const;
export type OrderIntent = (typeof ORDER_INTENTS)[number];
/** Stiker di pesanan yang sudah lunas; urutannya sama dengan pilihan di Pengaturan, yang pertama bawaan. */
export const PAID_STICKERS = ['sleep', 'hug', 'wave', 'stamp', 'text'] as const;
export type PaidSticker = (typeof PAID_STICKERS)[number];

/** QRIS sekarang tampil di layar kasir. QRIS nanti ikut nota. Keduanya hilang setelah ditandai lunas. */
export const QRIS_WHEN = ['now', 'later'] as const;
export type QrisWhen = (typeof QRIS_WHEN)[number];

/** Hitungan potong saat cucian diterima, supaya tidak ada barang hilang. Semua 0 = belum dihitung. */
export const GARMENTS = ['tops', 'bottoms', 'underwear', 'others'] as const;
export type Garment = (typeof GARMENTS)[number];
export type Contents = Record<Garment, number> & { othersNote: string };
export const EMPTY_CONTENTS: Contents = { tops: 0, bottoms: 0, underwear: 0, others: 0, othersNote: '' };
export const countPieces = (c: Contents) => GARMENTS.reduce((sum, g) => sum + c[g], 0);

export const TIMEZONES = ['Asia/Jakarta', 'Asia/Makassar', 'Asia/Jayapura'] as const;
export type Timezone = (typeof TIMEZONES)[number];
export const TIMEZONE_ABBR: Record<Timezone, string> = { 'Asia/Jakarta': 'WIB', 'Asia/Makassar': 'WITA', 'Asia/Jayapura': 'WIT' };

export const isDone = (stage: Stage) => stage === 'picked_up';

export const EXPENSE_CATEGORIES = ['supplies', 'utilities', 'salary', 'rent', 'maintenance', 'transport', 'other'] as const;
export type ExpenseCategory = (typeof EXPENSE_CATEGORIES)[number];

/** Satuan sisa bahan. Jumlahnya disimpan dalam perseratus, sama seperti qty layanan. */
export const SUPPLY_UNITS = ['liter', 'kg', 'bottle', 'cylinder', 'pack', 'piece'] as const;
export type SupplyUnit = (typeof SUPPLY_UNITS)[number];
export const SUPPLY_MOVE_KINDS = ['in', 'out', 'count'] as const;
export type SupplyMoveKind = (typeof SUPPLY_MOVE_KINDS)[number];
/** 150 = 1,5 satuan. Batasnya 100.000 satuan. */
export const MAX_SUPPLY_CENTI = 10_000_000;

/** Alasan chat WhatsApp dibuka dari aplikasi. */
export const CONTACT_KINDS = ['nota', 'ready', 'reminder'] as const;
export type ContactKind = (typeof CONTACT_KINDS)[number];

export const PROMO_KINDS = ['percent', 'amount'] as const;
export type PromoKind = (typeof PROMO_KINDS)[number];

/** Alasan saldo, poin, atau kg paket berubah. */
export const WALLET_KINDS = ['topup', 'withdraw', 'pay', 'pay_back', 'points', 'redeem', 'package_bought', 'package_used', 'package_returned', 'package_closed'] as const;
export type WalletKind = (typeof WALLET_KINDS)[number];

export const BOOKING_STATUSES = ['new', 'accepted', 'done', 'rejected', 'cancelled'] as const;
export type BookingStatus = (typeof BOOKING_STATUSES)[number];
export type BookingSource = 'account' | 'public' | 'staff';
export const isOpenBooking = (status: BookingStatus) => status === 'new' || status === 'accepted';

export const TRIP_KINDS = ['pickup', 'delivery'] as const;
export type TripKind = (typeof TRIP_KINDS)[number];
export const TRIP_STATUSES = ['asked', 'planned', 'on_way', 'done', 'failed', 'cancelled'] as const;
export type TripStatus = (typeof TRIP_STATUSES)[number];
/** Perpindahan yang boleh ditekan staf. Permintaan pelanggan menjadi terjadwal lewat pengaturan jadwalnya. */
export const TRIP_NEXT: Record<TripStatus, TripStatus[]> = {
  asked: ['cancelled'],
  planned: ['on_way', 'done', 'cancelled'],
  on_way: ['done', 'failed', 'planned'],
  failed: ['on_way', 'cancelled'],
  done: [],
  cancelled: [],
};
export const isOpenTrip = (status: TripStatus) => status !== 'done' && status !== 'cancelled';
/** Ongkosnya ikut ditagih: sudah disetujui toko dan tidak dibatalkan. */
export const isChargedTrip = (status: TripStatus) => status !== 'asked' && status !== 'cancelled';

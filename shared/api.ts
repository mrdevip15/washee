/** Bentuk jawaban API. */
import type { ContactKind, Contents, ExpenseCategory, Lang, PayMethod, Role, Speed, Stage, StaffRole, Timezone } from './domain';
import type { PricedLine, PricedService } from './pricing';

export interface StatusDto {
  needsSetup: boolean;
  demo: boolean;
  shopName: string | null;
}

export interface MeDto {
  id: string;
  name: string;
  username: string;
  jobTitle: string;
  role: Role;
  tourSeen: boolean;
}

export interface BranchDto {
  id: string;
  name: string;
  address: string;
  phone: string;
  timezone: Timezone;
}

export type ServiceDto = PricedService & { position: number };

export interface BootDto {
  me: MeDto;
  shop: { name: string; noteLang: Lang; demo: boolean; configRev: number };
  branches: BranchDto[];
  services: ServiceDto[];
}

export interface CustomerDto {
  id: string;
  name: string;
  phone: string;
  /** Pesanan terakhir; null = belum pernah. Perangkat hanya menyimpan pelanggan yang masih aktif. */
  lastOrderAt: string | null;
}

export interface PaymentDto {
  id: string;
  method: PayMethod;
  amount: number;
  at: string;
  by: string;
}

/** Isi cucian sebelum dan sesudah, hanya kunci yang berubah. */
export type ContentsDiff = { [K in keyof Contents]?: [before: Contents[K], after: Contents[K]] };

export interface PhotoDto {
  id: string;
  at: string;
  by: string;
  width: number;
  height: number;
}

/** Siapa dan kapan. Tiga kunci terakhir hanya ada bila memang berlaku. */
export interface TraceDto {
  id: string;
  at: string;
  by: string;
  /** Dibuat saat offline: jam masuknya ke server. */
  recordedAt?: string;
  /** Jam perangkatnya tidak masuk akal, jadi `at` hanya perkiraan. */
  doubt?: true;
  /** Dibuat `by`, tetapi dikirimkan orang ini. */
  sentBy?: string;
}

export type OrderEventDto = TraceDto & (
  | { kind: 'created'; data: { pieces: number } }
  | { kind: 'details_edited'; data: { total: [number, number] } }
  | { kind: 'contents_edited'; data: ContentsDiff }
  | { kind: 'stage_changed'; data: { from: Stage; to: Stage } }
  | { kind: 'paid'; data: { method: PayMethod; amount: number } }
  | { kind: 'cancelled'; data: { reason: string } }
  | { kind: 'refunded'; data: { method: PayMethod; amount: number; reason: string } }
  | { kind: 'photo_added'; data: { photoId: string } }
  | { kind: 'photo_removed'; data: { photoId: string } }
  | { kind: 'contacted'; data: { about: ContactKind } }
  | { kind: 'money_dropped'; data: { what: 'payment' | 'refund'; method: PayMethod; amount: number } }
);

export interface OrderDto {
  id: string;
  /** Null = masih di perangkat, belum mendapat nomor dari server. */
  tagNo: number | null;
  customerId: string;
  speed: Speed;
  stage: Stage;
  lines: PricedLine[];
  contents: Contents;
  total: number;
  /** Uang yang benar-benar dipegang toko: pembayaran dikurangi pengembalian. */
  paid: number;
  refunded: number;
  note: string;
  receivedAt: string;
  dueAt: string;
  stageAt: string;
  cancelledAt: string | null;
  cancelReason: string;
  payments: PaymentDto[];
  photos: PhotoDto[];
  events: OrderEventDto[];
  version: number;
  /** Versi rincian dan isi cucian saja. */
  editRev: number;
}

export interface ChangesDto {
  rev: number;
  configRev: number;
  /** Jam server, supaya "terlambat" tidak bergantung pada jam HP yang meleset. */
  now: string;
  /** Total piutang cabang, termasuk pesanan lama yang tidak ikut dikirim. Null = tidak ada perubahan sejak `since`. */
  unpaid: number | null;
  orders: OrderDto[];
  customers: CustomerDto[];
}

/** Jawaban untuk satu pesanan, beserta pelanggannya. */
export interface OrderResultDto {
  order: OrderDto;
  customer: CustomerDto;
}

export interface StaffDto {
  id: string;
  name: string;
  jobTitle: string;
  username: string;
  role: StaffRole;
  active: boolean;
}

export interface CustomerRowDto extends CustomerDto {
  orders: number;
  /** Pesanan yang belum diambil. */
  active: number;
  owed: number;
}

export interface CustomerPageDto {
  customers: CustomerRowDto[];
  more: boolean;
}

export interface CustomerDetailDto {
  customer: CustomerRowDto;
  /** Terbaru dulu, paling banyak 100. */
  orders: OrderDto[];
  /** Pelanggan lain di cabang ini dengan nomor yang sama. */
  sameNumber: CustomerDto[];
}

export interface MoneyRowDto {
  id: string;
  tagNo: number;
  customerId: string;
  name: string;
  phone: string;
  amount: number;
  receivedAt: string;
  stage: Stage;
  cancelled: boolean;
}

/** Keadaan sekarang, bukan per periode. */
export interface ReceivablesDto {
  /** Belum dibayar pelanggan. */
  owed: MoneyRowDto[];
  owedTotal: number;
  /** Harus dikembalikan ke pelanggan: pesanan batal atau lebih bayar. */
  owedBack: MoneyRowDto[];
  owedBackTotal: number;
}

export type ExpenseEventDto = TraceDto & (
  | { kind: 'created'; data: Record<string, never> }
  | { kind: 'edited'; data: { [K in 'category' | 'method' | 'amount' | 'note' | 'day']?: [before: string | number, after: string | number] } }
  | { kind: 'voided'; data: { reason: string } }
);

export interface ExpenseDto {
  id: string;
  category: ExpenseCategory;
  method: PayMethod;
  amount: number;
  note: string;
  spentAt: string;
  by: string;
  accountId: string;
  voidedAt: string | null;
  voidReason: string;
  events: ExpenseEventDto[];
  version: number;
}

export interface MoneyTotals {
  /** Jumlah pesanan yang diterima, tanpa yang batal. */
  orders: number;
  /** Omzet: nilai pesanan yang diterima, dibayar atau belum. */
  revenue: number;
  paidIn: number;
  refunded: number;
  spent: number;
}

export interface ReportDto {
  from: string;
  to: string;
  totals: MoneyTotals;
  days: (MoneyTotals & { day: string })[];
  methods: Record<PayMethod, { paidIn: number; refunded: number; spent: number }>;
  categories: { category: ExpenseCategory; amount: number }[];
  /** Keadaan sekarang. */
  owed: number;
  owedBack: number;
}

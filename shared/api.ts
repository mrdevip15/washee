/** Bentuk jawaban API. */
import type { Cover, OwnedPackage, PromoRule } from './charge';
import type {
  BookingSource,
  BookingStatus,
  ContactKind,
  Contents,
  ExpenseCategory,
  Lang,
  SupplyMoveKind,
  SupplyUnit,
  OrderIntent,
  OrderPayMethod,
  PaidSticker,
  PayMethod,
  QrisWhen,
  Role,
  Speed,
  Stage,
  StaffRole,
  Timezone,
  TripKind,
  TripStatus,
  Unit,
  WalletKind,
} from './domain';
import type { PricedLine, PricedService } from './pricing';
import type { Slot } from './slots';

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
  /** Owner sudah menutup petunjuk letak Pengaturan. */
  guideSeen: boolean;
  /** Owner demo yang PIN-nya masih PIN contoh: QRIS dan WhatsApp toko dikunci server sampai PIN-nya diganti. */
  demoPin: boolean;
}

export interface BranchDto {
  id: string;
  name: string;
  address: string;
  phone: string;
  timezone: Timezone;
}

export type ServiceDto = PricedService & { position: number };

/** Aturan yang diatur Owner untuk sisi pelanggan. */
export interface RulesDto {
  /** Null = poin tidak dipakai. */
  pointsEvery: number | null;
  pointValue: number;
  redeemMin: number;
  bookingOpen: boolean;
  bookingPublic: boolean;
  tripFee: number;
  detailStages: boolean;
  /** False = nomor tag tidak ditampilkan di mana pun, termasuk ke pelanggan. */
  tagNumbers: boolean;
  paidSticker: PaidSticker;
}

export interface PromoDto extends PromoRule {
  id: string;
  title: string;
  titleEn: string;
  quota: number | null;
  perCustomer: number | null;
  listed: boolean;
}
/** Untuk Owner. `used` tidak menghitung pesanan batal. */
export interface PromoRowDto extends PromoDto {
  used: number;
  given: number;
}

export interface PlanDto {
  id: string;
  serviceId: string;
  name: string;
  nameEn: string;
  qtyCenti: number;
  price: number;
  validDays: number | null;
  active: boolean;
}

export interface PersonDto {
  id: string;
  name: string;
  jobTitle: string;
}

export interface BootDto {
  me: MeDto;
  shop: { name: string; noteLang: Lang; demo: boolean; configRev: number; qrisStatic: string; waGateway: boolean; pricesChecked: boolean };
  branches: BranchDto[];
  services: ServiceDto[];
  rules: RulesDto;
  /** Yang masih bisa dipakai hari ini atau nanti, dan yang masih menempel di pesanan berjalan. */
  promos: PromoDto[];
  plans: PlanDto[];
  /** Staf aktif, untuk memilih kurir. */
  people: PersonDto[];
}

export interface PackageDto extends OwnedPackage {
  name: string;
  nameEn: string;
  qtyCenti: number;
}

export interface CustomerDto {
  id: string;
  name: string;
  phone: string;
  address: string;
  /** Titik rumah. Null = kurir mencari dari tulisan alamat. Tidak ada di link lacak. */
  pin: { lat: number; lng: number } | null;
  /** Uang titipan. */
  balance: number;
  points: number;
  pointHold: number;
  /** Paket yang masih ada isinya. */
  packages: PackageDto[];
  /** Pesanan terakhir; null = belum pernah. Perangkat hanya menyimpan pelanggan yang masih aktif. */
  lastOrderAt: string | null;
}

export interface PaymentDto {
  id: string;
  method: OrderPayMethod;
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
  | { kind: 'paid'; data: { method: OrderPayMethod; amount: number } }
  | { kind: 'cancelled'; data: { reason: string } }
  | { kind: 'refunded'; data: { method: OrderPayMethod; amount: number; reason: string } }
  | { kind: 'photo_added'; data: { photoId: string } }
  | { kind: 'photo_removed'; data: { photoId: string } }
  | { kind: 'contacted'; data: { about: ContactKind; digest?: string } }
  | { kind: 'money_dropped'; data: { what: 'payment' | 'refund'; method: OrderPayMethod; amount: number } }
  | { kind: 'track_link'; data: { on: boolean } }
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
  /** total = subtotal - covered - discount + fee */
  subtotal: number;
  covered: number;
  discount: number;
  fee: number;
  total: number;
  promoCode: string | null;
  /** Kg yang dibayar paket, per layanan. Kosong lagi setelah pesanannya batal. */
  cover: Cover[];
  /** Uang yang benar-benar dipegang toko: pembayaran dikurangi pengembalian. */
  paid: number;
  refunded: number;
  /** Bagian dari `paid` yang berasal dari saldo pelanggan. */
  paidByBalance: number;
  /** Kunci link lacak untuk pelanggan. Null = dimatikan, atau pesanannya belum sampai ke server. */
  track: string | null;
  note: string;
  /** Cara bayar yang dipilih. Null pada pesanan lama. Bukan tanda lunas. */
  payMethod: OrderIntent | null;
  /** now = QR di layar kasir. later = QR di nota. Null bila bukan QRIS. */
  qrisWhen: QrisWhen | null;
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
  bookings: BookingDto[];
  trips: TripDto[];
}

/** Permintaan dari rumah. */
export interface BookingDto {
  id: string;
  source: BookingSource;
  status: BookingStatus;
  /** Null = nomornya belum dicocokkan dengan buku pelanggan. */
  customerId: string | null;
  name: string;
  phone: string;
  address: string;
  /** Salinan titik rumah bila alamatnya sama. */
  pin: { lat: number; lng: number } | null;
  speed: Speed;
  items: { serviceId: string; qtyCenti: number | null }[];
  note: string;
  promoCode: string | null;
  pickup: boolean;
  delivery: boolean;
  day: string | null;
  slot: Slot | null;
  tripFee: number;
  reason: string;
  orderId: string | null;
  handledBy: string | null;
  handledAt: string | null;
  createdAt: string;
  track: string | null;
  version: number;
}

export interface TripEventDto extends TraceDto {
  status: TripStatus;
  note: string;
}

export interface TripDto {
  id: string;
  kind: TripKind;
  status: TripStatus;
  bookingId: string | null;
  orderId: string | null;
  customerId: string | null;
  name: string;
  phone: string;
  address: string;
  /** Salinan titik rumah bila alamatnya sama. */
  pin: { lat: number; lng: number } | null;
  day: string | null;
  slot: Slot | null;
  fee: number;
  note: string;
  courierId: string | null;
  statusAt: string;
  events: TripEventDto[];
  version: number;
}

/** Jawaban untuk perubahan antar-jemput; pesanannya ikut bila ongkos atau tahapnya berubah. */
export interface TripResultDto {
  trips: TripDto[];
  booking: BookingDto | null;
  order: OrderDto | null;
  customer: CustomerDto | null;
}

/** Jawaban untuk satu pesanan, beserta pelanggannya. */
export interface OrderResultDto {
  order: OrderDto;
  customer: CustomerDto;
}

/** Jawaban Kirim Nota. `link` = WhatsApp belum dipasang di server, jadi perangkat membuka chat sekali. */
/** `none` belum ditautkan, `lost` pernah tertaut tapi terputus, `down` layanan WhatsApp di server tidak menjawab. */
export interface WaStatusDto {
  state: 'connected' | 'lost' | 'none' | 'down';
  /** Nomor toko, angka saja diawali 62. */
  phone: string | null;
}

/** Jawaban saat menyambung. `connected` tanpa kode berarti nomornya ternyata sudah tertaut. */
export interface WaPairDto extends WaStatusDto {
  code?: string;
  image?: string;
  /** Berapa detik gambar QR-nya masih bisa dipindai. */
  seconds?: number;
}

export interface NotaSendDto extends OrderResultDto {
  status: 'sent' | 'already' | 'link';
  text?: string;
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
  sameNumber: { id: string; name: string; phone: string }[];
  wallet: WalletEntryDto[];
  access: AccessDto;
}

/** Satu baris buku saldo. Angka nol berarti tidak berubah. */
export interface WalletEntryDto extends TraceDto {
  kind: WalletKind;
  balance: number;
  points: number;
  pointHold: number;
  qtyCenti: number;
  cash: number;
  method: PayMethod | null;
  note: string;
  orderId: string | null;
  tagNo: number | null;
  packageName: string | null;
  packageNameEn: string | null;
}

/** Keadaan akun aplikasi pelanggan. */
export interface AccessDto {
  state: 'none' | 'active' | 'closed';
  /** Link aktivasi yang masih bisa dipakai. */
  invitedUntil: string | null;
  activeSince: string | null;
}

export interface AccessLinkDto {
  token: string;
  expiresAt: string;
  detail: CustomerDetailDto;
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

export interface SupplyMoveDto {
  id: string;
  kind: SupplyMoveKind;
  /** Perseratus satuan. */
  qty: number;
  delta: number;
  onHandAfter: number;
  note: string;
  /** Harga beli per 1 satuan saat gerakan ini. 0 = belum diisi. */
  unitCost: number;
  by: string;
  at: string;
}

/** Sisa bahan sekarang. `low` sudah memperhitungkan bahan yang dihentikan. */
export interface SupplyDto {
  id: string;
  name: string;
  unit: SupplyUnit;
  onHand: number;
  lowAt: number;
  /** Harga beli terakhir per 1 satuan, dalam rupiah. 0 = belum diisi. */
  unitCost: number;
  /** Sisa dikali harga beli terakhir. */
  value: number;
  note: string;
  active: boolean;
  low: boolean;
  /** Pernah ada gerakan, jadi satuannya tidak boleh diganti. */
  moved: boolean;
  version: number;
  /** Paling baru di depan, paling banyak 20. */
  moves: SupplyMoveDto[];
}

export interface MoneyTotals {
  /** Jumlah pesanan yang diterima, tanpa yang batal. */
  orders: number;
  /** Omzet: nilai pesanan yang diterima, dibayar atau belum, ditambah paket yang terjual dan dikurangi paket yang dikembalikan. */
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
  /** Bagian dari uang masuk yang berasal dari isi saldo dan penjualan paket. */
  topups: number;
  packages: number;
  /** Poin yang ditukar menjadi saldo: potongan yang diberikan toko, belum mengurangi omzet. */
  redeemed: number;
  /** Potongan promo pada pesanan yang tidak batal. */
  discounts: number;
  /** Keadaan sekarang. */
  owed: number;
  owedBack: number;
  /** Saldo pelanggan yang masih dititipkan di toko. */
  held: number;
  /** HPP bahan. Bukan bagian dari laba kas. */
  materials: MaterialTotals;
}

/** Nilai bahan yang kepakai, terpisah dari uang yang keluar saat belanja. */
export interface MaterialTotals {
  /** Nilai pemakaian (`out`) pada rentang laporan. Hitung ulang tidak masuk. */
  used: number;
  /** Pemakaian yang harganya masih 0, jadi belum masuk `used`. */
  unpriced: number;
  /** Sisa seluruh bahan sekarang, dikali harga beli terakhir. */
  stockValue: number;
  /** Pengeluaran jenis bahan pada rentang yang sama. Sudah termasuk di `spent`. */
  suppliesSpent: number;
}

/** ---- Aplikasi pelanggan: hanya data miliknya, tanpa nama staf, catatan dalam, atau pelanggan lain. ---- */

export interface PublicTripDto {
  id: string;
  kind: TripKind;
  status: TripStatus;
  address: string;
  day: string | null;
  slot: Slot | null;
  fee: number;
  statusAt: string;
}

export type PublicOrderDto = Pick<
  OrderDto,
  | 'id' | 'tagNo' | 'speed' | 'stage' | 'lines' | 'contents' | 'subtotal' | 'covered' | 'discount' | 'fee' | 'total' | 'promoCode' | 'cover' | 'paid' | 'refunded'
  | 'receivedAt' | 'dueAt' | 'stageAt' | 'cancelledAt'
> & {
  /** Kapan tiap tahap terakhir kali tercapai. */
  reached: Partial<Record<Stage, string>>;
  trips: PublicTripDto[];
  /** Payload QRIS untuk sisa tagihan ini. Kosong bila toko belum punya kode atau tagihannya sudah lunas. */
  qrisPay: string;
};

export interface PublicBookingDto {
  id: string;
  status: BookingStatus;
  speed: Speed;
  items: { name: string; nameEn: string; unit: Unit; qtyCenti: number | null }[];
  note: string;
  promoCode: string | null;
  pickup: boolean;
  delivery: boolean;
  address: string;
  day: string | null;
  slot: Slot | null;
  tripFee: number;
  reason: string;
  createdAt: string;
  /** Belum terlambat untuk dibatalkan sendiri. */
  canCancel: boolean;
  trips: PublicTripDto[];
}

export interface PublicShopDto {
  name: string;
  demo: boolean;
  lang: Lang;
  bookingOpen: boolean;
  bookingPublic: boolean;
  tripFee: number;
  branches: BranchDto[];
  services: ServiceDto[];
  now: string;
}

/** Isi link lacak: satu pesanan, atau permintaan yang belum menjadi pesanan. */
export interface TrackDto {
  shop: { name: string; demo: boolean; lang: Lang; detailStages: boolean; tagNumbers: boolean; paidSticker: PaidSticker };
  branch: BranchDto;
  customerName: string;
  order: PublicOrderDto | null;
  booking: PublicBookingDto | null;
  now: string;
}

export interface ActivationDto {
  shopName: string;
  name: string;
  /** Akunnya sudah pernah aktif: link ini mengganti PIN. */
  renewing: boolean;
}

export type MyEntryDto = Pick<WalletEntryDto, 'id' | 'at' | 'kind' | 'balance' | 'points' | 'pointHold' | 'qtyCenti' | 'cash' | 'orderId' | 'tagNo' | 'packageName' | 'packageNameEn'>;

/** Semua yang dibutuhkan aplikasi pelanggan dalam satu jawaban. */
export interface MyDto {
  shop: { name: string; demo: boolean; lang: Lang };
  branch: BranchDto;
  me: { name: string; phone: string; address: string; pin: { lat: number; lng: number } | null };
  balance: number;
  points: number;
  pointHold: number;
  packages: PackageDto[];
  rules: RulesDto;
  services: ServiceDto[];
  promos: PromoDto[];
  /** Yang berjalan, ditambah beberapa yang terakhir selesai. */
  orders: PublicOrderDto[];
  moreOrders: boolean;
  bookings: PublicBookingDto[];
  now: string;
}

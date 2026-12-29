/** Bentuk permintaan API. Dipakai server untuk menolak input aneh, dan web untuk tipe serta cek awal. */
import { z } from 'zod';
import { PROMO_CODE_PATTERN, promoCode } from './charge';
import { CONTACT_KINDS, EXPENSE_CATEGORIES, GARMENTS, LANGS, MAX_SUPPLY_CENTI, ORDER_INTENTS, ORDER_PAY_METHODS, PAID_STICKERS, PAY_METHODS, PROMO_KINDS, QRIS_WHEN, SPEEDS, STAFF_ROLES, STAGES, SUPPLY_MOVE_KINDS, SUPPLY_UNITS, TIMEZONES, TRIP_STATUSES, UNITS } from './domain';
import { TOKEN_PATTERN } from './links';
import { isPhone, waNumber } from './phone';
import { PIN_PATTERN, USERNAME_PATTERN } from './pin';
import { MAX_TOTAL } from './pricing';
import { qrisProblem } from './qris';
import { SLOTS } from './slots';

/** Teks satu baris: spasi dirapikan, karakter kendali ditolak. */
const text = (max: number, min = 0) =>
  z
    .string()
    .transform((s) => s.replace(/\s+/g, ' ').trim())
    // eslint-disable-next-line no-control-regex
    .pipe(z.string().min(min).max(max).regex(/^[^\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]*$/));

const multiline = (max: number) =>
  z
    .string()
    .transform((s) => s.replace(/\r\n?/g, '\n').trim())
    // eslint-disable-next-line no-control-regex
    .pipe(z.string().max(max).regex(/^[^\u0000-\u0009\u000b-\u001f\u007f\u202a-\u202e\u2066-\u2069]*$/));

const id = z.uuid().transform((s) => s.toLowerCase());
const rupiah = z.int().min(0).max(100_000_000);
const hours = z.int().min(1).max(24 * 60);
export const phoneSchema = text(24, 1).pipe(z.string().refine(isPhone));
const pin = z.string().regex(PIN_PATTERN);

export const usernameSchema = z
  .string()
  .transform((s) => s.trim().toLowerCase())
  .pipe(z.string().regex(USERNAME_PATTERN));

/** Untuk login, bentuk yang salah pun dijawab sama dengan PIN salah, jadi batasnya hanya panjang. */
export const loginSchema = z.strictObject({ username: z.string().max(100), pin: z.string().max(20) });

export const profileSchema = z.strictObject({
  shopName: text(80, 1),
  address: text(200, 1),
  phone: phoneSchema,
  timezone: z.enum(TIMEZONES),
});

const serviceFields = {
  name: text(60, 1),
  nameEn: text(60),
  unit: z.enum(UNITS),
  priceRegular: rupiah,
  hoursRegular: hours,
  priceExpress: rupiah.nullable(),
  hoursExpress: hours.nullable(),
};
const expressPaired = (s: { priceExpress: number | null; hoursExpress: number | null }) => (s.priceExpress === null) === (s.hoursExpress === null);
export const serviceSchema = z.strictObject({ id, ...serviceFields }).refine(expressPaired, { path: ['priceExpress'] });
export const serviceUpdateSchema = z.strictObject({ ...serviceFields, active: z.boolean() }).refine(expressPaired, { path: ['priceExpress'] });

const staffFields = { name: text(60, 1), jobTitle: text(60), role: z.enum(STAFF_ROLES), username: usernameSchema };
export const staffCreateSchema = z.strictObject({ id, ...staffFields, pin });
export const staffUpdateSchema = z.strictObject({ ...staffFields, active: z.boolean() });
export const pinResetSchema = z.strictObject({ pin });
export const pinChangeSchema = z.strictObject({ currentPin: z.string().max(20), newPin: pin });

export const setupCodeSchema = z.strictObject({ code: z.string().max(40) });
export const setupSchema = z.strictObject({
  code: z.string().max(40),
  lang: z.enum(LANGS),
  profile: profileSchema,
  services: z
    .array(serviceSchema)
    .min(1)
    .max(50)
    .refine((list) => new Set(list.map((s) => s.id)).size === list.length),
  owner: z.strictObject({ name: text(60, 1), username: usernameSchema, pin }),
  staff: z.array(staffCreateSchema).max(20),
});

export const shopUpdateSchema = z.strictObject({ ...profileSchema.shape, noteLang: z.enum(LANGS) });
/** Kode statis toko, dibaca perangkat dari gambarnya. */
export const qrisUpdateSchema = z.strictObject({ payload: z.string().max(512).refine((s) => qrisProblem(s) === null) });
/** Nomor yang bisa dibuka di WhatsApp: nomor toko saat menyambung, atau penerima pesan uji. */
export const waPhoneSchema = z.strictObject({ phone: phoneSchema.pipe(z.string().refine((s) => waNumber(s) !== null)) });

const count = z.int().min(0).max(999);
export const contentsSchema = z
  .strictObject({ ...(Object.fromEntries(GARMENTS.map((g) => [g, count])) as Record<(typeof GARMENTS)[number], typeof count>), othersNote: text(100) })
  .transform((c) => (c.others ? c : { ...c, othersNote: '' }));

const lines = z
  .array(z.strictObject({ serviceId: id, qtyCenti: z.int().min(1).max(999_999) }))
  .min(1)
  .max(50)
  .refine((list) => new Set(list.map((l) => l.serviceId)).size === list.length);

export const customerSchema = z.strictObject({ id, name: text(60, 1), phone: phoneSchema });
/** Pelanggan lama cukup ID; pelanggan baru membawa nama dan nomor. */
const customerRef = z.union([customerSchema, z.strictObject({ id })]);

const time = z.iso.datetime();
/**
 * Bekal untuk perubahan yang lewat antrean perangkat: siapa yang membuatnya dan kapan.
 * `at` dan `sentAt` memakai jam perangkat, sehingga server cukup menghitung selisihnya; jam yang meleset tidak ikut terbawa.
 */
export const metaSchema = z.strictObject({
  by: id,
  at: time,
  sentAt: time,
  /** Jam server terakhir yang dilihat perangkat sebelum kejadian; kejadiannya tidak mungkin lebih awal. */
  after: time.nullable(),
  /** Orang lain sengaja mengirimkan perubahan ini; keduanya tercatat. */
  takeover: z.boolean().optional(),
});
const meta = metaSchema.optional();

const qty = z.int().min(1).max(999_999);
const code = z.string().max(40).transform(promoCode).pipe(z.string().regex(PROMO_CODE_PATTERN));
/**
 * `cover` dan `promoCode` sengaja opsional tanpa nilai bawaan: isi antrean lama yang belum mengenalnya harus tetap
 * menghasilkan sidik yang sama. Saat mengubah pesanan, tidak dikirim berarti tidak diubah.
 */
const work = {
  customer: customerRef,
  speed: z.enum(SPEEDS),
  lines,
  contents: contentsSchema,
  note: multiline(500),
  /** Setelah paket dan promo, sebelum ongkos antar-jemput: ongkosnya bisa berubah dari layar kurir kapan saja. */
  expectedTotal: z.int().min(0).max(MAX_TOTAL),
  /** Kg yang dibayar dengan paket, per layanan. */
  cover: z
    .array(z.strictObject({ serviceId: id, qtyCenti: qty }))
    .max(50)
    .refine((list) => new Set(list.map((c) => c.serviceId)).size === list.length)
    .optional(),
  promoCode: code.nullable().optional(),
};

/** Cara bayar yang dipilih. QRIS wajib menyebut sekarang atau nanti. Ini tidak mencatat uang. */
const orderIntent = z
  .strictObject({ method: z.enum(ORDER_INTENTS), when: z.enum(QRIS_WHEN).optional() })
  .refine((v) => (v.method === 'qris') === (v.when !== undefined), { path: ['when'] });

export const orderCreateSchema = z.strictObject({
  id,
  ...work,
  /** `amount: null` berarti lunas penuh menurut hitungan server. */
  payment: z.strictObject({ id, method: z.enum(ORDER_PAY_METHODS), amount: z.int().min(1).max(MAX_TOTAL).nullable() }).nullable(),
  /** Tidak dikirim pada antrean lama. Memilih cara bayar tidak membuat pesanan lunas. */
  intent: orderIntent.optional(),
  /** Pakai harga yang berlaku pada configRev ini, untuk pesanan yang terlanjur disepakati saat offline. */
  pricesAt: z.int().min(0).optional(),
  /** Pesanan online yang cuciannya sekarang ditimbang. */
  bookingId: id.optional(),
  meta,
});
export const orderUpdateSchema = z
  .strictObject({
    eventId: id,
    /** Aplikasi versi pertama mengirim baseVersion; sesudahnya baseEdit. */
    baseVersion: z.int().min(1).optional(),
    baseEdit: z.int().min(1).optional(),
    ...work,
    /** Total boleh di bawah uang yang sudah dibayar; kelebihannya harus dikembalikan. */
    allowExcess: z.boolean().optional(),
    meta,
  })
  .refine((o) => o.baseVersion !== undefined || o.baseEdit !== undefined, { path: ['baseEdit'] });
export const stageSchema = z.strictObject({ eventId: id, from: z.enum(STAGES), to: z.enum(STAGES), meta });
const amount = z.int().min(1).max(MAX_TOTAL);
const cash = { method: z.enum(PAY_METHODS), amount };
const money = { method: z.enum(ORDER_PAY_METHODS), amount };
/** `allowExcess`: uangnya sudah telanjur diterima, jadi tetap dicatat walau melebihi tagihan atau pesanannya batal. */
export const paymentSchema = z.strictObject({ id, ...money, customerId: id.optional(), allowExcess: z.boolean().optional(), meta });
export const refundSchema = z.strictObject({ id, ...money, customerId: id.optional(), reason: text(200), meta });
export const dropSchema = z.strictObject({ eventId: id, what: z.enum(['payment', 'refund']), ...money, meta });
export const contactSchema = z.strictObject({ eventId: id, about: z.enum(CONTACT_KINDS), meta });
/** Kirim nota. `again` hanya setelah staf mengiyakan kiriman kedua. */
export const notaSendSchema = z.strictObject({ eventId: id, lang: z.enum(LANGS), qris: z.boolean(), again: z.boolean().optional(), meta });
export const cancelSchema = z.strictObject({ eventId: id, reason: text(200), meta });

const day = z.iso.date();
const expenseFields = {
  category: z.enum(EXPENSE_CATEGORIES),
  ...cash,
  note: text(200),
  /** Tanggal pengeluaran menurut zona waktu cabang. Null = hari kejadiannya. */
  day: day.nullable(),
};
export const expenseSchema = z.strictObject({ id, ...expenseFields, meta });
export const expenseUpdateSchema = z.strictObject({ eventId: id, baseVersion: z.int().min(1), ...expenseFields });
export const expenseVoidSchema = z.strictObject({ eventId: id, reason: text(200, 1) });
export const rangeSchema = z.object({ from: day, to: day });

const supplyQty = z.int().min(0).max(MAX_SUPPLY_CENTI);
const supplyFields = { name: text(60, 1), unit: z.enum(SUPPLY_UNITS), lowAt: supplyQty, note: text(200), unitCost: rupiah };
export const supplySchema = z.strictObject({ id, ...supplyFields });
export const supplyUpdateSchema = z.strictObject({ baseVersion: z.int().min(1), ...supplyFields, active: z.boolean() });
/** Hitung ulang boleh nol (rak kosong). Masuk dan pakai minimal 0,01 satuan. Harga hanya dibaca saat barang masuk. */
export const supplyMoveSchema = z
  .strictObject({ id, kind: z.enum(SUPPLY_MOVE_KINDS), qty: supplyQty, note: text(200), unitCost: rupiah.optional() })
  .refine((m) => m.kind === 'count' || m.qty >= 1, { path: ['qty'] });

export const customerUpdateSchema = z.strictObject({ name: text(60, 1), phone: phoneSchema, address: text(200).optional() });
export const trackLinkSchema = z.strictObject({ eventId: id, on: z.boolean(), meta });

export const topupSchema = z.strictObject({ id, ...cash, note: text(200).optional(), meta });
export const withdrawSchema = z.strictObject({ id, ...cash, reason: text(200) });
export const buyPackageSchema = z.strictObject({ id, planId: id, method: z.enum(PAY_METHODS), expectedPrice: rupiah });
export const closePackageSchema = z.strictObject({ id, method: z.enum(PAY_METHODS), amount: rupiah, reason: text(200) });
export const redeemSchema = z.strictObject({ id, points: z.int().min(1).max(MAX_TOTAL), expectedAmount: rupiah });

const promoFields = {
  title: text(80, 1),
  titleEn: text(80),
  kind: z.enum(PROMO_KINDS),
  value: z.int().min(1).max(100_000_000),
  maxDiscount: z.int().min(1).max(100_000_000).nullable(),
  minSpend: rupiah,
  startsOn: day,
  endsOn: day.nullable(),
  quota: z.int().min(1).max(1_000_000).nullable(),
  perCustomer: z.int().min(1).max(1000).nullable(),
  listed: z.boolean(),
};
const sensiblePromo = (p: { kind: string; value: number; startsOn: string; endsOn: string | null }) => (p.kind !== 'percent' || p.value <= 100) && (p.endsOn === null || p.endsOn >= p.startsOn);
export const promoSchema = z.strictObject({ id, code, ...promoFields }).refine(sensiblePromo, { path: ['value'] });
export const promoUpdateSchema = z.strictObject({ ...promoFields, active: z.boolean() }).refine(sensiblePromo, { path: ['value'] });

const planFields = { serviceId: id, name: text(60, 1), nameEn: text(60), qtyCenti: qty, price: rupiah, validDays: z.int().min(1).max(3650).nullable() };
export const planSchema = z.strictObject({ id, ...planFields });
export const planUpdateSchema = z.strictObject({ ...planFields, active: z.boolean() });
export const rulesSchema = z.strictObject({
  pointsEvery: z.int().min(1).max(100_000_000).nullable(),
  pointValue: rupiah,
  redeemMin: z.int().min(0).max(1_000_000),
  bookingOpen: z.boolean(),
  bookingPublic: z.boolean(),
  tripFee: rupiah,
  /** Tidak dikirim = tidak diubah. */
  detailStages: z.boolean().optional(),
});
/** Pilihan tampilan toko. Setiap layar mengirim satu pilihan saja, jadi yang lain tidak ikut tertimpa. */
export const displaySchema = z
  .strictObject({ detailStages: z.boolean().optional(), tagNumbers: z.boolean().optional(), paidSticker: z.enum(PAID_STICKERS).optional() })
  .refine((input) => Object.values(input).some((value) => value !== undefined));

const schedule = { day: day.nullable(), slot: z.enum(SLOTS).nullable() };
const bothOrNone = (s: { day: string | null; slot: string | null }) => (s.day === null) === (s.slot === null);
const bookingWork = {
  speed: z.enum(SPEEDS),
  /** Perkiraan pelanggan. `null` = belum tahu beratnya. */
  items: z
    .array(z.strictObject({ serviceId: id, qtyCenti: qty.nullable() }))
    .min(1)
    .max(20)
    .refine((list) => new Set(list.map((l) => l.serviceId)).size === list.length),
  note: multiline(300),
  promoCode: code.nullable(),
  pickup: z.boolean(),
  delivery: z.boolean(),
  address: text(200),
  ...schedule,
};
const fullBooking = (b: { pickup: boolean; delivery: boolean; address: string; day: string | null; slot: string | null }) => bothOrNone(b) && b.pickup === (b.day !== null) && (!(b.pickup || b.delivery) || b.address !== '');
export const myBookingSchema = z.strictObject({ id, ...bookingWork }).refine(fullBooking, { path: ['address'] });
export const publicBookingSchema = z.strictObject({ id, branchId: id, name: text(60, 1), phone: phoneSchema, ...bookingWork }).refine(fullBooking, { path: ['address'] });
export const staffBookingSchema = z.strictObject({ id, customer: customerRef, ...bookingWork, fee: rupiah, courierId: id.nullable() }).refine(fullBooking, { path: ['address'] });
export const acceptBookingSchema = z.strictObject({ customer: customerRef, ...schedule, fee: rupiah, courierId: id.nullable() }).refine(bothOrNone, { path: ['slot'] });
/** Tindakan tanpa isian. */
export const emptySchema = z.strictObject({});
export const reasonSchema = z.strictObject({ reason: text(200) });

const tripPlan = { address: text(200, 1), ...schedule, fee: rupiah, note: multiline(300), courierId: id.nullable() };
/** Jemputan selalu berasal dari permintaan; yang dibuat langsung dari pesanan hanya antaran. */
export const tripSchema = z.strictObject({ id, orderId: id, ...tripPlan }).refine(bothOrNone, { path: ['slot'] });
export const tripPlanSchema = z.strictObject({ baseVersion: z.int().min(1), ...tripPlan }).refine(bothOrNone, { path: ['slot'] });
export const tripStatusSchema = z.strictObject({ eventId: id, from: z.enum(TRIP_STATUSES), to: z.enum(TRIP_STATUSES), note: text(200), meta });

/** Aplikasi pelanggan. */
export const tokenSchema = z.strictObject({ token: z.string().regex(TOKEN_PATTERN) });
export const trackReadSchema = tokenSchema.extend({ paymentLink: z.boolean().optional() });
export const activateSchema = z.strictObject({ token: z.string().regex(TOKEN_PATTERN), pin });
export const customerLoginSchema = z.strictObject({ phone: z.string().max(40), pin: z.string().max(20) });
export const myPaymentSchema = z.strictObject({ id, amount });
export const myDeliverySchema = z.strictObject({ id, address: text(200, 1), day, slot: z.enum(SLOTS) });
const axis = (min: number, max: number) => z.number().finite().min(min).max(max).transform((n) => Math.round(n * 1e6) / 1e6);
/** Keduanya kosong (hapus titik) atau keduanya dalam jangkauan peta. */
export const placeSchema = z.union([z.strictObject({ lat: z.null(), lng: z.null() }), z.strictObject({ lat: axis(-90, 90), lng: axis(-180, 180) })]);
export const beforeSchema = z.object({ before: time.optional() });
export const customerSearchSchema = z.object({ q: text(60).default(''), offset: z.coerce.number().int().min(0).max(100_000).default(0) });
/** Foto dikirim sebagai isi permintaan, jadi bekalnya lewat alamat. */
export const photoQuerySchema = z.strictObject({ ...metaSchema.shape, after: time.optional(), takeover: z.stringbool().optional() });
export const removePhotoSchema = z.strictObject({ eventId: id });
export const sinceSchema = z.object({ since: z.coerce.number().int().min(0).max(2_147_483_647).default(0) });
export const idSchema = id;

export type LoginInput = z.input<typeof loginSchema>;
export type ProfileInput = z.input<typeof profileSchema>;
export type ServiceInput = z.input<typeof serviceSchema>;
export type ServiceUpdateInput = z.input<typeof serviceUpdateSchema>;
export type StaffCreateInput = z.input<typeof staffCreateSchema>;
export type StaffUpdateInput = z.input<typeof staffUpdateSchema>;
export type SetupInput = z.input<typeof setupSchema>;
export type ShopUpdateInput = z.input<typeof shopUpdateSchema>;
export type OrderCreateInput = z.input<typeof orderCreateSchema>;
export type OrderUpdateInput = z.input<typeof orderUpdateSchema>;
export type StageInput = z.input<typeof stageSchema>;
export type PaymentInput = z.input<typeof paymentSchema>;
export type CancelInput = z.input<typeof cancelSchema>;
export type RefundInput = z.input<typeof refundSchema>;
export type DropInput = z.input<typeof dropSchema>;
export type ContactInput = z.input<typeof contactSchema>;
export type ExpenseInput = z.input<typeof expenseSchema>;
export type ExpenseUpdateInput = z.input<typeof expenseUpdateSchema>;
export type TopupInput = z.input<typeof topupSchema>;
export type BuyPackageInput = z.input<typeof buyPackageSchema>;
export type PromoInput = z.input<typeof promoSchema>;
export type PromoUpdateInput = z.input<typeof promoUpdateSchema>;
export type PlanInput = z.input<typeof planSchema>;
export type PlanUpdateInput = z.input<typeof planUpdateSchema>;
export type RulesInput = z.input<typeof rulesSchema>;
export type DisplayInput = z.input<typeof displaySchema>;
export type MyBookingInput = z.input<typeof myBookingSchema>;
export type PublicBookingInput = z.input<typeof publicBookingSchema>;
export type StaffBookingInput = z.input<typeof staffBookingSchema>;
export type AcceptBookingInput = z.input<typeof acceptBookingSchema>;
export type TripInput = z.input<typeof tripSchema>;
export type TripPlanInput = z.input<typeof tripPlanSchema>;
export type TripStatusInput = z.input<typeof tripStatusSchema>;
export type Meta = z.output<typeof metaSchema>;

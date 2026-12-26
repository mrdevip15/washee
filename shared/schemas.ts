/** Bentuk permintaan API. Dipakai server untuk menolak input aneh, dan web untuk tipe serta cek awal. */
import { z } from 'zod';
import { CONTACT_KINDS, EXPENSE_CATEGORIES, GARMENTS, LANGS, PAY_METHODS, SPEEDS, STAFF_ROLES, STAGES, TIMEZONES, UNITS } from './domain';
import { isPhone } from './phone';
import { PIN_PATTERN, USERNAME_PATTERN } from './pin';
import { MAX_TOTAL } from './pricing';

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

const work = { customer: customerRef, speed: z.enum(SPEEDS), lines, contents: contentsSchema, note: multiline(500), expectedTotal: z.int().min(0).max(MAX_TOTAL) };

export const orderCreateSchema = z.strictObject({
  id,
  ...work,
  /** `amount: null` berarti lunas penuh menurut hitungan server. */
  payment: z.strictObject({ id, method: z.enum(PAY_METHODS), amount: z.int().min(1).max(MAX_TOTAL).nullable() }).nullable(),
  /** Pakai harga yang berlaku pada configRev ini, untuk pesanan yang terlanjur disepakati saat offline. */
  pricesAt: z.int().min(0).optional(),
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
const money = { method: z.enum(PAY_METHODS), amount: z.int().min(1).max(MAX_TOTAL) };
/** `allowExcess`: uangnya sudah telanjur diterima, jadi tetap dicatat walau melebihi tagihan atau pesanannya batal. */
export const paymentSchema = z.strictObject({ id, ...money, allowExcess: z.boolean().optional(), meta });
export const refundSchema = z.strictObject({ id, ...money, reason: text(200), meta });
export const dropSchema = z.strictObject({ eventId: id, what: z.enum(['payment', 'refund']), ...money, meta });
export const contactSchema = z.strictObject({ eventId: id, about: z.enum(CONTACT_KINDS), meta });
export const cancelSchema = z.strictObject({ eventId: id, reason: text(200), meta });

const day = z.iso.date();
const expenseFields = {
  category: z.enum(EXPENSE_CATEGORIES),
  ...money,
  note: text(200),
  /** Tanggal pengeluaran menurut zona waktu cabang. Null = hari kejadiannya. */
  day: day.nullable(),
};
export const expenseSchema = z.strictObject({ id, ...expenseFields, meta });
export const expenseUpdateSchema = z.strictObject({ eventId: id, baseVersion: z.int().min(1), ...expenseFields });
export const expenseVoidSchema = z.strictObject({ eventId: id, reason: text(200, 1) });
export const rangeSchema = z.object({ from: day, to: day });

export const customerUpdateSchema = z.strictObject({ name: text(60, 1), phone: phoneSchema });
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
export type Meta = z.output<typeof metaSchema>;

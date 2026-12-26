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

export const PAY_METHODS = ['cash', 'transfer', 'qris'] as const;
export type PayMethod = (typeof PAY_METHODS)[number];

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

/** Alasan chat WhatsApp dibuka dari aplikasi. */
export const CONTACT_KINDS = ['nota', 'ready', 'reminder'] as const;
export type ContactKind = (typeof CONTACT_KINDS)[number];

/** Daftar layanan umum untuk setup awal. Harga hanya titik awal dan bisa diubah sebelum disimpan. */
import type { Unit } from './domain';

export interface ServicePreset {
  name: string;
  nameEn: string;
  unit: Unit;
  priceRegular: number;
  hoursRegular: number;
  priceExpress: number | null;
  hoursExpress: number | null;
  /** Dicentang sejak awal di layar setup. */
  common: boolean;
}

export const SERVICE_PRESETS: ServicePreset[] = [
  { name: 'Cuci setrika', nameEn: 'Wash & iron', unit: 'kg', priceRegular: 8000, hoursRegular: 48, priceExpress: 13000, hoursExpress: 8, common: true },
  { name: 'Cuci lipat', nameEn: 'Wash & fold', unit: 'kg', priceRegular: 6000, hoursRegular: 48, priceExpress: 10000, hoursExpress: 6, common: true },
  { name: 'Setrika saja', nameEn: 'Iron only', unit: 'kg', priceRegular: 5000, hoursRegular: 24, priceExpress: 8000, hoursExpress: 6, common: true },
  { name: 'Bed cover', nameEn: 'Bed cover', unit: 'item', priceRegular: 30000, hoursRegular: 72, priceExpress: 45000, hoursExpress: 24, common: true },
  { name: 'Selimut', nameEn: 'Blanket', unit: 'item', priceRegular: 20000, hoursRegular: 72, priceExpress: 30000, hoursExpress: 24, common: false },
  { name: 'Jas / blazer', nameEn: 'Suit / blazer', unit: 'item', priceRegular: 25000, hoursRegular: 72, priceExpress: 40000, hoursExpress: 24, common: false },
  { name: 'Gaun / kebaya', nameEn: 'Dress / kebaya', unit: 'item', priceRegular: 35000, hoursRegular: 72, priceExpress: null, hoursExpress: null, common: false },
  { name: 'Cuci sepatu', nameEn: 'Shoe cleaning', unit: 'item', priceRegular: 35000, hoursRegular: 72, priceExpress: 50000, hoursExpress: 24, common: false },
  { name: 'Boneka', nameEn: 'Stuffed toy', unit: 'item', priceRegular: 15000, hoursRegular: 72, priceExpress: null, hoursExpress: null, common: false },
  { name: 'Karpet', nameEn: 'Carpet', unit: 'm2', priceRegular: 15000, hoursRegular: 96, priceExpress: null, hoursExpress: null, common: false },
  { name: 'Gorden', nameEn: 'Curtain', unit: 'm2', priceRegular: 8000, hoursRegular: 72, priceExpress: null, hoursExpress: null, common: false },
];

/**
 * Model data siap offline, banyak cabang, dan tiga peran.
 * ID dibuat di perangkat (UUID), setiap baris membawa cabang dan jejak waktu,
 * dan setiap perubahan bisa masuk antrean sinkron.
 */
export type Id = string;
export type Role = 'owner' | 'admin' | 'pelanggan';
export type Rupiah = number;

export interface SyncMeta {
  id: Id;
  branchId: Id;
  createdAt: string;
  updatedAt: string;
  deletedAt?: string;
  syncStatus: 'lokal' | 'terkirim';
}

export interface SyncOp {
  id: Id;
  entity: 'order' | 'customer' | 'payment' | 'service';
  entityId: Id;
  action: 'create' | 'update' | 'delete';
  payload: unknown;
  createdAt: string;
  attempts: number;
}

export interface Staff {
  id: Id;
  name: string;
  role: Exclude<Role, 'pelanggan'>;
  jobTitle: string;
  branchIds: Id[];
}

export interface Customer extends SyncMeta {
  name: string;
  phone: string;
}

export type Unit = 'kg' | 'item' | 'm2';
export type Speed = 'reguler' | 'express';

export interface Service {
  id: Id;
  name: string;
  unit: Unit;
  price: Record<Speed, Rupiah>;
  hours: Record<Speed, number>;
}

export interface OrderLine {
  serviceId: Id;
  name: string;
  unit: Unit;
  qty: number;
  price: Rupiah;
}

/** Kategori hitungan potong saat cucian diterima. */
export const GARMENTS = ['baju', 'celana', 'dalam', 'lain'] as const;
export type Garment = (typeof GARMENTS)[number];

/**
 * Isi cucian per potong, supaya tidak ada barang hilang. Opsional: semua 0 berarti belum dihitung.
 * Tidak memengaruhi harga. `otherNote` menjelaskan kategori "lain" (kaos kaki, scarf, dll.).
 */
export interface Contents {
  counts: Record<Garment, number>;
  otherNote: string;
}

export const STAGES = ['diterima', 'cuci', 'kering', 'setrika', 'siap', 'diambil'] as const;
export type Stage = (typeof STAGES)[number];

export type PayMethod = 'tunai' | 'transfer' | 'qris';

export interface Payment {
  id: Id;
  method: PayMethod;
  amount: Rupiah;
  at: string;
  byStaffId: Id;
}

export interface AuditEntry {
  id: Id;
  at: string;
  byStaffId: Id;
  text: string;
}

export interface Order extends SyncMeta {
  tagNo: number;
  customerId: Id;
  speed: Speed;
  lines: OrderLine[];
  contents: Contents;
  stage: Stage;
  dueAt: string;
  payments: Payment[];
  note: string;
  photo?: string;
  cancelledAt?: string;
  cancelReason?: string;
  history: AuditEntry[];
}

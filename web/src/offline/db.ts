/**
 * Yang tersimpan di perangkat ini:
 * - antrean perubahan yang belum terkirim (`ops`, `blobs`): hanya hilang setelah diterima server atau dibuang dengan sengaja;
 * - salinan data cabang yang masih berjalan (`orders`, `customers`, `bookings`, `trips`, `kv`): dihapus saat keluar atau akses dicabut.
 */
import Dexie, { type EntityTable, type Table } from 'dexie';
import type { BookingDto, BootDto, CustomerDto, OrderDto, TripDto } from '../../../shared/api';
import type { Op } from './ops';

/** Keadaan terakhir yang diterima dari server untuk satu cabang. */
export interface Cursor {
  branchId: string;
  rev: number;
  unpaid: number;
  /** Jam server pada kontak terakhir. */
  serverNow: string;
  /** Jam server dikurangi jam perangkat, dalam milidetik. */
  offset: number;
}
interface Stored {
  boot: { boot: BootDto; at: number };
  cursor: Cursor;
  /** Tab yang sedang mengirim antrean. */
  lease: { owner: string; until: number };
  /** Sudah keluar di perangkat ini, tetapi server belum diberi tahu. */
  signedOut: true;
}
export interface PhotoBlob {
  id: string;
  orderId: string;
  data: ArrayBuffer;
}

export class DeviceDb extends Dexie {
  ops!: EntityTable<Op, 'seq'>;
  blobs!: EntityTable<PhotoBlob, 'id'>;
  orders!: EntityTable<OrderDto, 'id'>;
  customers!: EntityTable<CustomerDto, 'id'>;
  bookings!: EntityTable<BookingDto, 'id'>;
  trips!: EntityTable<TripDto, 'id'>;
  kv!: Table<{ key: string; value: unknown }, string>;

  constructor(name = 'tag-laundry') {
    super(name);
    this.version(1).stores({ ops: '++seq, id, orderId', blobs: 'id, orderId', orders: 'id', customers: 'id', kv: 'key' });
    // Salinan dari versi 1 belum mengenal saldo, promo, dan antar-jemput, jadi dimuat ulang dari server. Antreannya tetap.
    this.version(2)
      .stores({ bookings: 'id', trips: 'id' })
      .upgrade(async (tx) => {
        await tx.table('orders').clear();
        await tx.table('customers').clear();
        await tx.table('kv').bulkDelete(['boot', 'cursor']);
      });
  }

  async recall<K extends keyof Stored>(key: K): Promise<Stored[K] | undefined> {
    return (await this.kv.get(key))?.value as Stored[K] | undefined;
  }
  async keep<K extends keyof Stored>(key: K, value: Stored[K]): Promise<void> {
    await this.kv.put({ key, value });
  }
  async forget(...keys: (keyof Stored)[]): Promise<void> {
    await this.kv.bulkDelete(keys);
  }

  /** Tabel yang terlibat setiap kali salinan data cabang ditulis. */
  get copies(): Table[] {
    return [this.orders, this.customers, this.bookings, this.trips, this.kv];
  }
  async emptyCopies(): Promise<void> {
    await Promise.all([this.orders.clear(), this.customers.clear(), this.bookings.clear(), this.trips.clear()]);
  }

  /** Menghapus salinan data toko. Antrean yang belum terkirim tidak ikut terhapus. */
  async clearCopies(): Promise<void> {
    await this.transaction('rw', this.copies, async () => {
      await this.emptyCopies();
      await this.forget('boot', 'cursor');
    });
  }

  /** Satu tab mengirim pada satu waktu. Tab yang ditutup di tengah jalan melepas gilirannya setelah waktunya habis. */
  async takeLease(owner: string, ms: number): Promise<boolean> {
    return this.transaction('rw', this.kv, async () => {
      const now = Date.now();
      const held = await this.recall('lease');
      // Batas atas menjaga dari jam perangkat yang dimundurkan setelah giliran diambil.
      if (held && held.owner !== owner && held.until > now && held.until < now + 120_000) return false;
      await this.keep('lease', { owner, until: now + ms });
      return true;
    });
  }
  async dropLease(owner: string): Promise<void> {
    await this.transaction('rw', this.kv, async () => {
      if ((await this.recall('lease'))?.owner === owner) await this.forget('lease');
    });
  }
}

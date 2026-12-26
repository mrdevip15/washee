/** Satu HP dalam tes: penyimpanan perangkat sungguhan (IndexedDB tiruan) di depan server sungguhan. */
import 'fake-indexeddb/auto';
import { randomUUID } from 'node:crypto';
import type { BootDto, OrderDto } from '../shared/api';
import { dueFrom, priceLines } from '../shared/pricing';
import { ApiFailure, type Call } from '../web/src/lib/api';
import { DeviceDb } from '../web/src/offline/db';
import { pull } from '../web/src/offline/mirror';
import type { Op, OpOf } from '../web/src/offline/ops';
import { Outbox, type NewOp } from '../web/src/offline/outbox';
import { project, type OrderView } from '../web/src/offline/project';
import { NO_CONTENTS } from './fixtures';
import type { Client } from './harness';

export class Device {
  readonly db: DeviceDb;
  /** false = tidak ada sinyal. `lost` = server menerima, tetapi jawabannya hilang di jalan. */
  link: boolean | 'lost' = true;
  boot!: BootDto;
  outbox!: Outbox;
  accessLost = 0;
  /** Permintaan yang benar-benar sampai ke server. */
  readonly sent: string[] = [];

  constructor(
    public client: Client,
    name: string = randomUUID(),
  ) {
    this.db = new DeviceDb(name);
  }

  call: Call = async <T,>(method: string, path: string, body?: object | Blob): Promise<T> => {
    if (!this.link) throw new ApiFailure('NETWORK');
    const reply =
      body instanceof Blob
        ? await this.client.raw(method, path, new Uint8Array(await body.arrayBuffer()), 'image/jpeg')
        : await this.client.send(method, path, body);
    if (method !== 'GET') this.sent.push(`${method} ${path.replace(/\?.*/, '')}`);
    if (this.link === 'lost' && method !== 'GET') throw new ApiFailure('NETWORK');
    if (reply.status >= 400) throw new ApiFailure(reply.code ?? 'INTERNAL');
    return reply.body as T;
  };

  /** Masuk di HP ini, seperti layar masuk: salinan milik orang sebelumnya dibersihkan. */
  async enter(client = this.client): Promise<this> {
    this.client = client;
    this.boot = await this.call<BootDto>('GET', '/me');
    await this.db.clearCopies();
    await this.db.keep('boot', { boot: this.boot, at: Date.now() });
    this.outbox = this.openTab();
    await this.pull();
    return this;
  }
  get branchId() {
    return this.boot.branches[0].id;
  }
  /** Tab lain di perangkat yang sama: penyimpanannya sama, ingatannya tidak. */
  openTab(): Outbox {
    return new Outbox(this.db, this.call, { id: this.boot.me.id, name: this.boot.me.name }, this.branchId, { onAccessLost: () => void this.accessLost++ });
  }
  pull = () => pull(this.db, this.call, this.branchId);
  ops = (): Promise<Op[]> => this.db.ops.orderBy('seq').toArray();

  /** Semua yang terlihat di layar HP ini. */
  async look() {
    const { orders, customers, bookings, trips } = this.db;
    return project({ orders: await orders.toArray(), customers: await customers.toArray(), bookings: await bookings.toArray(), trips: await trips.toArray() }, await this.ops());
  }
  async view(id: string): Promise<OrderView> {
    const view = (await this.look()).orders.get(id);
    if (!view) throw new Error('Pesanan tidak ada di layar.');
    return view;
  }

  /** Isi yang sama dengan formulir Pesanan Baru. */
  newOrder(serviceId: string, { kg = 450, paid = false, payment = randomUUID() } = {}): NewOp & { op: OpOf<'create'> } {
    const id = randomUUID();
    const customer = { id: randomUUID(), name: 'Bu Melati (contoh)', phone: '0800-0000-0001' };
    const work = [{ serviceId, qtyCenti: kg }];
    const priced = priceLines(work, 'regular', this.boot.services);
    if (!priced.ok) throw new Error(priced.error);
    const body = { id, customer, speed: 'regular' as const, lines: work, contents: NO_CONTENTS, note: '', expectedTotal: priced.total, payment: paid ? { id: payment, method: 'cash' as const, amount: priced.total } : null };
    return { orderId: id, id, op: { kind: 'create', body, view: { customer, lines: priced.lines, dueAt: dueFrom(new Date(), priced.lines).toISOString() }, configRev: this.boot.shop.configRev } as OpOf<'create'> };
  }
  /** Isi yang sama dengan formulir Ubah Pesanan. */
  edit(order: OrderDto, change: { note?: string; kg?: number }): NewOp & { op: OpOf<'update'> } {
    const kg = change.kg ?? order.lines[0].qtyCenti;
    const work = [{ serviceId: order.lines[0].serviceId, qtyCenti: kg }];
    const priced = priceLines(work, order.speed, this.boot.services, order);
    if (!priced.ok) throw new Error(priced.error);
    const customer = { id: order.customerId, name: 'Bu Melati (contoh)', phone: '0800-0000-0001' };
    return {
      orderId: order.id,
      op: {
        kind: 'update',
        body: { baseEdit: order.editRev, customer: { id: customer.id }, speed: order.speed, lines: work, contents: order.contents, note: change.note ?? order.note, expectedTotal: priced.total },
        view: { customer, lines: priced.lines, dueAt: order.dueAt },
      } as OpOf<'update'>,
    };
  }
}

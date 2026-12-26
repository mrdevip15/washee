/**
 * Antrean perubahan. Semua perubahan pesanan lewat sini, juga saat tersambung: disimpan di perangkat dulu, lalu dikirim
 * berurutan. Yang ditolak server tidak dibuang, tetapi menunggu keputusan orang (state `check`).
 */
import type { BootDto, OrderResultDto } from '../../../shared/api';
import { ApiFailure, type Call, type FailureCode } from '../lib/api';
import { newId } from '../lib/id';
import { keepStorage } from '../lib/storage';
import type { DeviceDb, PhotoBlob } from './db';
import { saveCopies } from './mirror';
import { requestOf, type Op, type OpBody, type OpKind, type OpOf, type WorkView } from './ops';

/** Gagal yang bukan salah isinya: coba lagi nanti. */
const LATER: FailureCode[] = ['NETWORK', 'UNAVAILABLE'];
/** Galat server yang berulang untuk satu perubahan tidak boleh menahan antrean selamanya. */
const MAX_TRIES = 5;
const LEASE_MS = 20_000;
const PHOTO_LEASE_MS = 65_000;

/** Kenapa pengiriman berhenti. `busy`: tab lain sedang mengirim. */
export type FlushResult = 'done' | 'offline' | 'ended' | 'busy';

export interface NewOp {
  orderId: string;
  id?: string;
  op: OpBody;
  /** Berkas foto; hanya untuk `photo`. */
  data?: ArrayBuffer;
}

export interface Sender {
  id: string;
  name: string;
}

export interface OutboxHooks {
  /** Sesi berakhir, orang lain yang masuk, atau cabangnya dicabut: periksa ulang siapa yang masuk. */
  onAccessLost: () => void;
}

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

export class Outbox {
  private readonly tabId = newId();
  private running: Promise<FlushResult> | null = null;

  constructor(
    private readonly db: DeviceDb,
    private readonly call: Call,
    private readonly me: Sender,
    private readonly branchId: string,
    private readonly hooks: OutboxHooks,
  ) {}

  /** Menyimpan perubahan di perangkat. Setelah ini selesai, perubahannya aman walau aplikasi ditutup. */
  async add(...items: NewOp[]): Promise<string[]> {
    try {
      const cursor = await this.db.recall('cursor');
      const at = new Date();
      const rows = items.map(({ orderId, id = newId(), op }, i) => ({
        ...op,
        id,
        v: 1 as const,
        branchId: this.branchId,
        orderId,
        by: this.me.id,
        byName: this.me.name,
        at: at.toISOString(),
        shownAt: new Date(at.getTime() + (cursor?.offset ?? 0) + i).toISOString(),
        after: cursor?.serverNow ?? null,
        state: 'waiting' as const,
        code: null,
        tries: 0,
        takeover: null,
      }));
      const blobs = items.flatMap((item, i): PhotoBlob[] => (item.data ? [{ id: rows[i].id, orderId: item.orderId, data: item.data }] : []));
      await this.db.transaction('rw', this.db.ops, this.db.blobs, async () => {
        await this.db.ops.bulkAdd(rows);
        await this.db.blobs.bulkAdd(blobs);
      });
      keepStorage();
      return rows.map((r) => r.id);
    } catch {
      throw new ApiFailure('STORAGE');
    }
  }

  /**
   * Untuk orang yang sedang menunggu di layar: simpan, lalu tunggu jawabannya sebentar.
   * Bila server langsung menolak, perubahannya dicabut lagi dan galatnya dilempar, karena isiannya masih terbuka.
   */
  async submit(items: NewOp[], patience = 6_000): Promise<{ queued: boolean }> {
    const ids = await this.add(...items);
    const deadline = Date.now() + patience;
    for (;;) {
      const result = await Promise.race([this.flush(), wait(Math.max(0, deadline - Date.now())).then(() => 'late' as const)]);
      const op = await this.db.ops.where('id').equals(ids[0]).first();
      if (!op) return { queued: false };
      if (op.state === 'check') {
        await this.remove((x) => ids.includes(x.id));
        throw new ApiFailure(op.code ?? 'INTERNAL');
      }
      if (result === 'offline' || result === 'ended' || Date.now() >= deadline) return { queued: true };
      // Tab lain sedang mengirim, atau perubahan ini masuk tepat saat putaran sebelumnya selesai.
      await wait(150);
    }
  }

  /** Mengirim semua yang boleh dikirim oleh orang yang sedang masuk. */
  flush(): Promise<FlushResult> {
    this.running ??= this.run().finally(() => {
      this.running = null;
    });
    return this.running;
  }

  private async run(): Promise<FlushResult> {
    const skip = new Set<number>();
    try {
      for (;;) {
        const op = await this.next(skip);
        if (!op) return 'done';
        if (!(await this.db.takeLease(this.tabId, op.kind === 'photo' ? PHOTO_LEASE_MS : LEASE_MS))) return 'busy';
        // Tab lain bisa saja menyelesaikannya tepat sebelum giliran ini didapat.
        const fresh = await this.db.ops.get(op.seq);
        if (fresh?.state !== 'waiting') continue;
        const stop = await this.send(fresh, skip);
        if (stop) return stop;
      }
    } finally {
      await this.db.dropLease(this.tabId).catch(() => {});
    }
  }

  /** Urut menurut kejadian. Yang menempel pada pesanan yang belum sampai ke server menunggu; foto paling akhir. */
  private async next(skip: Set<number>): Promise<Op | undefined> {
    const ops = await this.db.ops.orderBy('seq').toArray();
    const unborn = new Set<string>();
    let photo: Op | undefined;
    for (const op of ops) {
      const held = unborn.has(op.orderId);
      if (op.kind === 'create') unborn.add(op.orderId);
      if (held || op.branchId !== this.branchId || op.state !== 'waiting' || skip.has(op.seq)) continue;
      if (op.by !== this.me.id && op.takeover !== this.me.id) continue;
      if (op.kind !== 'photo') return op;
      photo ??= op;
    }
    return photo;
  }

  private async send(op: Op, skip: Set<number>): Promise<FlushResult | null> {
    const { method, path, body } = requestOf(op, this.me.id, new Date().toISOString());
    let result: OrderResultDto | null;
    try {
      if (op.kind === 'photo') {
        const blob = await this.db.blobs.get(op.id);
        if (!blob) throw new ApiFailure('PHOTO_INVALID');
        result = await this.call<OrderResultDto>(method, path, new Blob([blob.data], { type: 'image/jpeg' }));
      } else {
        const reply = await this.call<unknown>(method, path, body);
        result = op.kind === 'expense' ? null : (reply as OrderResultDto);
      }
    } catch (error) {
      return this.failed(op, error instanceof ApiFailure ? error.code : 'INTERNAL', skip);
    }
    await this.db.transaction('rw', this.db.ops, this.db.blobs, this.db.orders, this.db.customers, this.db.kv, async () => {
      if (result) await saveCopies(this.db, [result.order], [result.customer]);
      await this.db.ops.delete(op.seq);
      await this.db.blobs.delete(op.id);
      // Pemindahan lama yang bentrok sudah tidak berarti setelah pemindahan berikutnya diterima.
      if (op.kind === 'stage') await this.db.ops.where('orderId').equals(op.orderId).filter((x) => x.kind === 'stage' && x.state === 'check' && x.seq < op.seq).delete();
    });
    return null;
  }

  private async failed(op: Op, code: FailureCode, skip: Set<number>): Promise<FlushResult | null> {
    const again = () => this.db.ops.update(op.seq, { tries: op.tries + 1 });
    if (LATER.includes(code)) {
      await again();
      return 'offline';
    }
    if (code === 'UNAUTHENTICATED') return 'ended';
    if (code === 'ACTOR_MISMATCH' && op.takeover !== this.me.id) {
      // Akun lain masuk lewat tab lain. Antreannya tetap menunggu pemiliknya.
      this.hooks.onAccessLost();
      return 'ended';
    }
    if ((code === 'INTERNAL' || code === 'TOO_MANY_ATTEMPTS') && op.tries + 1 < MAX_TRIES) {
      await again();
      skip.add(op.seq);
      return null;
    }
    if (code === 'NOT_FOUND') {
      // Bedakan pesanan yang tidak ada dari cabang yang sudah tidak boleh dibuka.
      const boot = await this.call<BootDto>('GET', '/me').catch(() => null);
      if (!boot) return 'offline';
      if (!boot.branches.some((b) => b.id === this.branchId)) {
        this.hooks.onAccessLost();
        return 'ended';
      }
    }
    await this.reject(op, code);
    return null;
  }

  private async reject(op: Op, code: FailureCode): Promise<void> {
    await this.db.transaction('rw', this.db.ops, async () => {
      const later = (await this.db.ops.where('orderId').equals(op.orderId).toArray()).filter((x) => x.seq > op.seq && x.kind === op.kind && x.state === 'waiting');
      // Catatan "chat dibuka" tidak perlu keputusan siapa pun, dan tahap terakhir yang dipilih sudah mewakili yang sebelumnya.
      if (op.kind === 'contact' || (op.kind === 'stage' && later.length)) return void (await this.db.ops.delete(op.seq));
      await this.db.ops.update(op.seq, { state: 'check', code, tries: 0 });
      // Ubahan sesudahnya dibuat di atas ubahan yang ditolak, jadi tidak boleh lolos sendiri dan menimpa milik orang lain.
      if (op.kind === 'update') for (const x of later) await this.db.ops.update(x.seq, { state: 'check', code: 'STALE', tries: 0 });
    });
    if (op.kind === 'create' || op.kind === 'expense') return;
    // Versi server terbaru, untuk ditampilkan berdampingan.
    const latest = await this.call<OrderResultDto>('GET', `/branches/${op.branchId}/orders/${op.orderId}`).catch(() => null);
    if (latest) await saveCopies(this.db, [latest.order], [latest.customer]);
  }

  /** Mengirim lagi, bila perlu dengan isi yang sudah diputuskan. */
  async retry<K extends OpKind>(op: OpOf<K>, change: { body?: OpOf<K>['body']; view?: WorkView } = {}): Promise<void> {
    await this.db.ops.update(op.seq, { ...change, state: 'waiting', code: null, tries: 0 } as object);
    void this.flush();
  }

  /** Pesanan offline dengan harga baru: uang yang telanjur diterima dicatat sendiri bila melebihi total barunya. */
  async retryCreate(op: OpOf<'create'>, body: OpOf<'create'>['body'], lines: OpOf<'create'>['view']['lines']): Promise<void> {
    const paid = body.payment && (body.payment.amount ?? op.body.expectedTotal);
    const excess = paid !== null && paid > body.expectedTotal;
    await this.db.transaction('rw', this.db.ops, async () => {
      const next = { ...body, payment: excess || !body.payment ? null : { ...body.payment, amount: paid } };
      await this.db.ops.update(op.seq, { body: next, view: { ...op.view, lines }, state: 'waiting', code: null, tries: 0 } as object);
      if (!excess || !body.payment) return;
      const { seq: _, view: __, configRev: ___, ...head } = op;
      await this.db.ops.add({ ...head, id: body.payment.id, kind: 'pay', body: { method: body.payment.method, amount: paid, allowExcess: true }, state: 'waiting', code: null, tries: 0 });
    });
    void this.flush();
  }

  /** Membuang perubahan dengan sengaja. Membuang pesanan baru berarti membuang semua yang menempel padanya. */
  async discard(op: Op): Promise<void> {
    await this.remove((x) => x.seq === op.seq || (op.kind === 'create' && x.orderId === op.orderId));
  }

  /** Uang yang tidak jadi dicatat tetap meninggalkan jejak di pesanannya. */
  async dropMoney(op: OpOf<'pay'> | OpOf<'refund'>): Promise<void> {
    const body = { what: op.kind === 'pay' ? 'payment' : 'refund', method: op.body.method, amount: op.body.amount } as const;
    await this.db.ops.update(op.seq, { kind: 'drop', body, state: 'waiting', code: null, tries: 0 } as object);
    void this.flush();
  }

  /** Mengirimkan perubahan milik orang lain atas izin orang yang sedang masuk. Keduanya tercatat di server. */
  async takeOver(by: string): Promise<void> {
    await this.db.ops.filter((op) => op.by === by && op.branchId === this.branchId).modify({ takeover: this.me.id });
    void this.flush();
  }

  /** Pembuat aslinya sudah tidak punya akses ke cabang ini, jadi dicatat atas nama orang yang sedang masuk. */
  async adopt(op: Op): Promise<void> {
    await this.db.ops.update(op.seq, { by: this.me.id, byName: this.me.name, takeover: null, state: 'waiting', code: null, tries: 0 });
    void this.flush();
  }

  private async remove(match: (op: Op) => boolean): Promise<void> {
    await this.db.transaction('rw', this.db.ops, this.db.blobs, async () => {
      const gone = await this.db.ops.filter(match).toArray();
      await this.db.ops.bulkDelete(gone.map((op) => op.seq));
      await this.db.blobs.bulkDelete(gone.filter((op) => op.kind === 'photo').map((op) => op.id));
    });
  }
}

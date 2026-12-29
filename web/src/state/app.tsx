/**
 * Pintu masuk aplikasi: setup, login, atau aplikasi.
 * Setelah masuk, layar membaca salinan di perangkat (web/src/offline) yang diperbarui dari server, ditambah antrean
 * perubahan yang belum terkirim. Karena itu aplikasi tetap bisa dibuka dan dipakai tanpa sambungan.
 */
import { liveQuery } from 'dexie';
import { useLiveQuery } from 'dexie-react-hooks';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { BookingDto, BootDto, BranchDto, CustomerDto, OrderDto, OrderResultDto, StatusDto, TripResultDto } from '../../../shared/api';
import type { ContactKind, Stage } from '../../../shared/domain';
import { formatters, type Formatters } from '../../../shared/i18n';
import { rememberAccount } from '../lib/accounts';
import { api, failedWith, type Call } from '../lib/api';
import { go } from '../lib/router';
import { DeviceDb } from '../offline/db';
import { prune, pull, saveCopies } from '../offline/mirror';
import type { Op } from '../offline/ops';
import { Outbox, tripCopies, type NewOp } from '../offline/outbox';
import { project, type Copies, type OrderView, type TripView } from '../offline/project';
import { useLanguage } from './language';
import { displayOf, DisplayProvider } from '../ui/display';

export const deviceDb = new DeviceDb();

/** Tanpa kontak dengan server selama ini, data di perangkat tidak dibuka lagi. Sama dengan umur sesi terpanjang. */
const OFFLINE_LIMIT = 7 * 24 * 3_600_000;
const AWAY = ['NETWORK', 'UNAVAILABLE'] as const;

export type Phase =
  | { kind: 'loading' }
  | { kind: 'unreachable' }
  /** Browser menolak menyimpan apa pun, jadi antrean tidak bisa dijamin. */
  | { kind: 'blocked' }
  | { kind: 'setup' }
  | { kind: 'login'; status: StatusDto; ended: boolean }
  | { kind: 'ready'; boot: BootDto };

interface AppState {
  phase: Phase;
  start: () => Promise<void>;
  enter: (boot: BootDto) => Promise<void>;
  /** Sesi sudah tidak berlaku: bersihkan salinan data, lalu ke layar masuk. Antrean tetap disimpan. */
  leave: (ended: boolean) => Promise<void>;
  /** Keluar atas permintaan sendiri, juga tanpa sambungan. */
  logout: () => Promise<void>;
  setBoot: (boot: BootDto) => void;
}
const AppCtx = createContext<AppState | null>(null);

/** Kontak terakhir dengan server, menurut jam perangkat. */
async function lastContact(savedAt: number): Promise<number> {
  const cursor = await deviceDb.recall('cursor');
  return cursor ? Math.max(savedAt, Date.parse(cursor.serverNow) - cursor.offset) : savedAt;
}

export function AppProvider({ children }: { children: ReactNode }) {
  const [phase, setPhase] = useState<Phase>({ kind: 'loading' });
  const current = useRef(phase);
  current.current = phase;

  const toLogin = useCallback(async (ended: boolean, known?: BootDto) => {
    try {
      const status = await api<StatusDto>('GET', '/status');
      setPhase(status.needsSetup ? { kind: 'setup' } : { kind: 'login', status, ended });
    } catch {
      setPhase(known ? { kind: 'login', status: { needsSetup: false, demo: known.shop.demo, shopName: known.shop.name }, ended } : { kind: 'unreachable' });
    }
  }, []);

  const enter = useCallback(async (boot: BootDto) => {
    const before = (await deviceDb.recall('boot'))?.boot;
    if (before && (before.me.id !== boot.me.id || before.branches[0]?.id !== boot.branches[0]?.id)) await deviceDb.clearCopies();
    await deviceDb.keep('boot', { boot, at: Date.now() });
    await deviceDb.forget('signedOut');
    rememberAccount(boot.me);
    setPhase({ kind: 'ready', boot });
  }, []);

  const leave = useCallback(
    async (ended: boolean) => {
      if (current.current.kind !== 'ready') return;
      const { boot } = current.current;
      current.current = { kind: 'loading' };
      setPhase({ kind: 'loading' });
      await deviceDb.clearCopies();
      await toLogin(ended, boot);
    },
    [toLogin],
  );

  const start = useCallback(async () => {
    let cached: { boot: BootDto; at: number } | undefined;
    try {
      if (await deviceDb.recall('signedOut')) {
        // Dulu keluar tanpa sambungan: matikan sesinya di server sebelum apa pun.
        try {
          await api('POST', '/auth/logout');
          await deviceDb.forget('signedOut');
        } catch {
          return await toLogin(false);
        }
      }
      cached = await deviceDb.recall('boot');
      if (cached && Date.now() - (await lastContact(cached.at)) > OFFLINE_LIMIT) cached = undefined;
    } catch {
      return setPhase({ kind: 'blocked' });
    }
    // Langsung terbuka dari salinan di perangkat; pemeriksaannya menyusul.
    if (cached) setPhase({ kind: 'ready', boot: cached.boot });
    try {
      await enter(await api<BootDto>('GET', '/me'));
    } catch (error) {
      if (failedWith(error, 'UNAUTHENTICATED', 'FORBIDDEN')) {
        await deviceDb.clearCopies();
        await toLogin(!!cached);
      } else if (!cached) setPhase({ kind: 'unreachable' });
    }
  }, [enter, toLogin]);

  const logout = useCallback(async () => {
    try {
      await api('POST', '/auth/logout');
    } catch (error) {
      if (!failedWith(error, ...AWAY)) throw error;
      // Sesi di server masih hidup; dimatikan begitu tersambung, sebelum aplikasi bisa dibuka lagi.
      await deviceDb.keep('signedOut', true);
    }
    go('/');
    await leave(false);
  }, [leave]);

  useEffect(() => void start(), [start]);

  // Tab lain keluar, berganti orang, atau memuat pengaturan baru.
  useEffect(() => {
    const watching = liveQuery(() => deviceDb.recall('boot')).subscribe({
      next: (stored) => {
        const now = current.current;
        if (now.kind !== 'ready') return;
        if (!stored) void leave(false);
        else if (JSON.stringify(stored.boot) !== JSON.stringify(now.boot)) setPhase({ kind: 'ready', boot: stored.boot });
      },
      error: () => {},
    });
    return () => watching.unsubscribe();
  }, [leave]);

  // Jawaban yang baru tiba setelah keluar tidak boleh membuka aplikasi lagi.
  const setBoot = useCallback((boot: BootDto) => {
    if (current.current.kind !== 'ready') return;
    setPhase({ kind: 'ready', boot });
    void deviceDb.keep('boot', { boot, at: Date.now() });
  }, []);

  const value = useMemo<AppState>(() => ({ phase, start, enter, leave, logout, setBoot }), [phase, start, enter, leave, logout, setBoot]);
  return <AppCtx.Provider value={value}>{children}</AppCtx.Provider>;
}

export function useApp() {
  const value = useContext(AppCtx);
  if (!value) throw new Error('AppProvider');
  return value;
}

/** Hasil simpan. `queued`: baru tersimpan di perangkat ini, menunggu sambungan. */
export interface Saved {
  queued: boolean;
}

interface Session {
  boot: BootDto;
  branch: BranchDto;
  isOwner: boolean;
  f: Formatters;
  /** Jam server; ikut maju walau layar dibiarkan terbuka. */
  now: Date;
  /** false hanya saat perangkat ini belum pernah memuat data cabang. */
  loaded: boolean;
  online: boolean;
  /** Total piutang cabang, termasuk perubahan di perangkat ini. */
  unpaid: number;
  orders: OrderView[];
  customers: CustomerDto[];
  bookings: BookingDto[];
  trips: TripView[];
  order: (id: string) => OrderView | undefined;
  customer: (id: string) => CustomerDto | undefined;
  /** Mengambil pesanan lama yang tidak ikut tersimpan di perangkat. */
  fetchOrder: (id: string) => Promise<OrderDto>;
  /** Semua perubahan di perangkat ini yang belum diterima server, siapa pun pembuatnya. */
  ops: Op[];
  outbox: Outbox;
  /** Menyimpan jawaban server untuk pesanan online dan antar-jemput, lalu menyusulkan yang ikut berubah. */
  keepTrips: (result: TripResultDto) => Promise<void>;
  /** Menyimpan jawaban server lainnya sebagai salinan di perangkat. */
  keep: (copies: Partial<Copies>) => Promise<void>;
  save: (...items: NewOp[]) => Promise<Saved>;
  moveTo: (order: OrderDto, to: Stage) => Promise<Saved>;
  contacted: (order: OrderDto, about: ContactKind) => void;
  /** Naik setiap ada perubahan apa pun di cabang ini, termasuk pengeluaran dan stok: tanda bagi layar untuk memuat ulang. */
  rev: number;
  /** Mengirim antrean lalu memuat keadaan terbaru sekarang juga. */
  refresh: () => Promise<void>;
  /** Panggilan API langsung, untuk yang memang butuh server; sesi yang berakhir membawa pengguna ke layar masuk. */
  call: Call;
  setBoot: (boot: BootDto) => void;
}
const SessionCtx = createContext<Session | null>(null);

const POLL_MS = 15_000;

export function SessionProvider({ boot, children }: { boot: BootDto; children: ReactNode }) {
  const { leave, start, setBoot } = useApp();
  const { lang } = useLanguage();
  const branch = boot.branches[0];
  const { id: myId, name: myName } = boot.me;

  const [online, setOnline] = useState(navigator.onLine);
  const [clock, setClock] = useState(Date.now);
  const configRev = useRef(boot.shop.configRev);
  configRev.current = boot.shop.configRev;

  const call = useCallback<Call>(
    async (...args) => {
      try {
        const result = await api(...args);
        setOnline(true);
        return result as never;
      } catch (error) {
        setOnline(!failedWith(error, ...AWAY));
        if (failedWith(error, 'UNAUTHENTICATED')) void leave(true);
        throw error;
      }
    },
    [leave],
  );

  const outbox = useMemo(
    () => new Outbox(deviceDb, call, { id: myId, name: myName }, branch.id, { onAccessLost: () => void start() }),
    [call, myId, myName, branch.id, start],
  );

  const update = useCallback(async () => {
    const latest = await pull(deviceDb, call, branch.id);
    if (latest.configRev !== configRev.current) setBoot(await call<BootDto>('GET', '/me'));
  }, [branch.id, call, setBoot]);

  useEffect(() => void prune(deviceDb).catch(() => {}), []);
  useEffect(() => {
    let busy = false;
    let again = false;
    let closed = false;
    const tick = async () => {
      if (busy || closed) return;
      busy = true;
      try {
        // Kegagalan sudah tercermin di `online` atau di layar masuk; putaran berikutnya mencoba lagi.
        const sent = (await deviceDb.ops.count()) ? await outbox.flush() : 'done';
        if (!document.hidden && (sent === 'done' || sent === 'busy')) await update();
      } catch {
        // Lihat keterangan di atas.
      } finally {
        setClock(Date.now());
        busy = false;
        if (again) {
          again = false;
          void tick();
        }
      }
    };
    void tick();
    const timer = setInterval(tick, POLL_MS);
    // Sambungan yang kembali di tengah putaran lama tidak boleh terlewat: putaran itu mungkin sudah telanjur gagal.
    const wake = () => {
      again = busy || outbox.sending;
      void tick();
    };
    const lost = () => setOnline(false);
    document.addEventListener('visibilitychange', wake);
    window.addEventListener('online', wake);
    window.addEventListener('offline', lost);
    return () => {
      closed = true;
      clearInterval(timer);
      document.removeEventListener('visibilitychange', wake);
      window.removeEventListener('online', wake);
      window.removeEventListener('offline', lost);
    };
  }, [outbox, update]);

  const local = useLiveQuery(async () => {
    const [orders, customers, bookings, trips, ops, cursor] = await Promise.all([
      deviceDb.orders.toArray(),
      deviceDb.customers.toArray(),
      deviceDb.bookings.toArray(),
      deviceDb.trips.toArray(),
      deviceDb.ops.orderBy('seq').toArray(),
      deviceDb.recall('cursor'),
    ]);
    return { orders, customers, bookings, trips, ops, cursor: cursor?.branchId === branch.id ? cursor : undefined };
  }, [branch.id]);
  const view = useMemo(() => {
    const ops = (local?.ops ?? []).filter((op) => op.branchId === branch.id);
    return project(local ?? { orders: [], customers: [], bookings: [], trips: [] }, ops);
  }, [local, branch.id]);

  const offset = local?.cursor?.offset ?? 0;
  // Data baru ikut memajukannya, supaya kejadian barusan tidak terlihat di masa depan.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const now = useMemo(() => new Date(Date.now() + offset), [clock, offset, local]);

  const value = useMemo<Session>(() => {
    const save = async (...items: NewOp[]): Promise<Saved> => {
      const saved = await outbox.submit(items, online && navigator.onLine ? undefined : 0);
      // Menyusulkan angka yang hanya dihitung server, seperti total piutang.
      if (!saved.queued) void update().catch(() => {});
      return saved;
    };
    const keep = async (copies: Partial<Copies>) => {
      await saveCopies(deviceDb, copies);
      void update().catch(() => {});
    };
    return {
      boot,
      branch,
      isOwner: boot.me.role === 'OWNER',
      f: formatters(lang, branch.timezone),
      now,
      loaded: !!local?.cursor,
      online,
      unpaid: (local?.cursor?.unpaid ?? 0) + view.unpaidDelta,
      orders: [...view.orders.values()],
      customers: [...view.customers.values()].sort((a, b) => a.name.localeCompare(b.name)),
      bookings: [...view.bookings.values()].sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
      trips: [...view.trips.values()],
      order: (id) => view.orders.get(id),
      customer: (id) => view.customers.get(id),
      fetchOrder: async (id) => {
        const { order, customer } = await call<OrderResultDto>('GET', `/branches/${branch.id}/orders/${encodeURIComponent(id)}`);
        await saveCopies(deviceDb, { orders: [order], customers: [customer] });
        return order;
      },
      ops: local?.ops ?? [],
      outbox,
      keep,
      keepTrips: (result) => keep(tripCopies(result)),
      save,
      moveTo: (order, to) => save({ orderId: order.id, op: { kind: 'stage', body: { from: order.stage, to } } }),
      contacted: (order, about) => void save({ orderId: order.id, op: { kind: 'contact', body: { about } } }).catch(() => {}),
      rev: local?.cursor?.rev ?? 0,
      refresh: async () => {
        await outbox.flush();
        setBoot(await call<BootDto>('GET', '/me'));
        await update();
      },
      call,
      setBoot,
    };
  }, [boot, branch, lang, now, local, view, online, outbox, call, update, setBoot]);

  const display = useMemo(() => displayOf(boot.rules), [boot.rules]);
  return (
    <SessionCtx.Provider value={value}>
      <DisplayProvider value={display}>{children}</DisplayProvider>
    </SessionCtx.Provider>
  );
}

export function useSession() {
  const value = useContext(SessionCtx);
  if (!value) throw new Error('SessionProvider');
  return value;
}

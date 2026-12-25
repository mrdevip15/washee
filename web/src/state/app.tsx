/**
 * Pintu masuk aplikasi: memeriksa server, lalu memilih setup, login, atau aplikasi.
 * Setelah masuk, data cabang disimpan di memori dan diperbarui lewat kursor perubahan.
 */
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { BootDto, BranchDto, ChangesDto, CustomerDto, OrderDto, OrderResultDto, StatusDto } from '../../../shared/api';
import type { PayMethod, Stage } from '../../../shared/domain';
import { formatters, type Formatters } from '../../../shared/i18n';
import type { OrderCreateInput, OrderUpdateInput } from '../../../shared/schemas';
import { rememberAccount } from '../lib/accounts';
import { api, failedWith } from '../lib/api';
import { newId } from '../lib/id';
import { useLanguage } from './language';

export type Phase =
  | { kind: 'loading' }
  | { kind: 'unreachable' }
  | { kind: 'setup' }
  | { kind: 'login'; status: StatusDto; ended: boolean }
  | { kind: 'ready'; boot: BootDto };

interface AppState {
  phase: Phase;
  start: () => Promise<void>;
  enter: (boot: BootDto) => void;
  leave: (ended: boolean) => Promise<void>;
  setBoot: (boot: BootDto) => void;
}
const AppCtx = createContext<AppState | null>(null);

export function AppProvider({ children }: { children: ReactNode }) {
  const [phase, setPhase] = useState<Phase>({ kind: 'loading' });

  const toLogin = useCallback(async (ended: boolean) => {
    const status = await api<StatusDto>('GET', '/status');
    setPhase(status.needsSetup ? { kind: 'setup' } : { kind: 'login', status, ended });
  }, []);

  const enter = useCallback((boot: BootDto) => {
    rememberAccount(boot.me);
    setPhase({ kind: 'ready', boot });
  }, []);

  const start = useCallback(async () => {
    try {
      enter(await api<BootDto>('GET', '/me'));
    } catch (error) {
      try {
        if (!failedWith(error, 'UNAUTHENTICATED')) throw error;
        await toLogin(false);
      } catch {
        setPhase({ kind: 'unreachable' });
      }
    }
  }, [enter, toLogin]);

  const leave = useCallback(
    async (ended: boolean) => {
      try {
        await toLogin(ended);
      } catch {
        setPhase({ kind: 'unreachable' });
      }
    },
    [toLogin],
  );

  useEffect(() => void start(), [start]);

  // Jawaban yang baru tiba setelah keluar tidak boleh membuka aplikasi lagi.
  const setBoot = useCallback((boot: BootDto) => setPhase((p) => (p.kind === 'ready' ? { kind: 'ready', boot } : p)), []);

  const value = useMemo<AppState>(() => ({ phase, start, enter, leave, setBoot }), [phase, start, enter, leave, setBoot]);
  return <AppCtx.Provider value={value}>{children}</AppCtx.Provider>;
}

export function useApp() {
  const value = useContext(AppCtx);
  if (!value) throw new Error('AppProvider');
  return value;
}

interface BranchData {
  orders: Map<string, OrderDto>;
  customers: Map<string, CustomerDto>;
}

interface Session {
  boot: BootDto;
  branch: BranchDto;
  isOwner: boolean;
  f: Formatters;
  /** Jam server; ikut maju walau layar dibiarkan terbuka. */
  now: Date;
  loaded: boolean;
  online: boolean;
  /** Total piutang cabang menurut server. */
  unpaid: number;
  orders: OrderDto[];
  customers: CustomerDto[];
  order: (id: string) => OrderDto | undefined;
  customer: (id: string) => CustomerDto | undefined;
  /** Memanggil API cabang ini dan memasukkan hasilnya ke data di layar. */
  fetchOrder: (id: string) => Promise<OrderDto>;
  createOrder: (input: OrderCreateInput) => Promise<OrderDto>;
  updateOrder: (id: string, input: OrderUpdateInput) => Promise<OrderDto>;
  moveTo: (order: OrderDto, to: Stage) => Promise<OrderDto>;
  pay: (order: OrderDto, payment: { id: string; method: PayMethod; amount: number }) => Promise<OrderDto>;
  cancelOrder: (order: OrderDto, reason: string) => Promise<OrderDto>;
  /** Memuat ulang harga, profil, dan pesanan sekarang juga. */
  refresh: () => Promise<void>;
  /** Panggilan API umum; sesi yang berakhir membawa pengguna ke layar masuk. */
  call: typeof api;
  setBoot: (boot: BootDto) => void;
}
const SessionCtx = createContext<Session | null>(null);

const POLL_MS = 15_000;

export function SessionProvider({ boot, children }: { boot: BootDto; children: ReactNode }) {
  const { leave, setBoot } = useApp();
  const { lang } = useLanguage();
  const branch = boot.branches[0];
  const base = `/branches/${branch.id}`;

  const [data, setData] = useState<BranchData>({ orders: new Map(), customers: new Map() });
  const [loaded, setLoaded] = useState(false);
  const [online, setOnline] = useState(true);
  const [now, setNow] = useState(() => new Date());
  const [unpaid, setUnpaid] = useState(0);
  const rev = useRef(0);
  const clockOffset = useRef(0);
  const configRev = useRef(boot.shop.configRev);
  configRev.current = boot.shop.configRev;

  const merge = useCallback((orders: OrderDto[], customers: CustomerDto[]) => {
    if (!orders.length && !customers.length) return;
    setData((before) => {
      const next: BranchData = { orders: new Map(before.orders), customers: new Map(before.customers) };
      for (const c of customers) next.customers.set(c.id, c);
      for (const o of orders) {
        // Jawaban yang datang terlambat tidak boleh menimpa versi yang lebih baru.
        const have = next.orders.get(o.id);
        if (!have || have.version <= o.version) next.orders.set(o.id, o);
      }
      return next;
    });
  }, []);

  const call = useCallback(
    async <T,>(...args: Parameters<typeof api>): Promise<T> => {
      try {
        const result = await api<T>(...args);
        setOnline(true);
        return result;
      } catch (error) {
        if (failedWith(error, 'NETWORK')) setOnline(false);
        if (failedWith(error, 'UNAUTHENTICATED')) void leave(true);
        throw error;
      }
    },
    [leave],
  );

  const pull = useCallback(async () => {
    const changes = await call<ChangesDto>('GET', `${base}/changes?since=${rev.current}`);
    rev.current = Math.max(rev.current, changes.rev);
    clockOffset.current = Date.parse(changes.now) - Date.now();
    merge(changes.orders, changes.customers);
    if (changes.unpaid !== null) setUnpaid(changes.unpaid);
    setNow(new Date(changes.now));
    setLoaded(true);
    if (changes.configRev !== configRev.current) setBoot(await call<BootDto>('GET', '/me'));
  }, [base, call, merge, setBoot]);

  useEffect(() => {
    let busy = false;
    const tick = async () => {
      if (busy || document.hidden) return;
      busy = true;
      // Kegagalan sudah tercermin di `online` atau di layar masuk; putaran berikutnya mencoba lagi.
      await pull().catch(() => setNow(new Date(Date.now() + clockOffset.current)));
      busy = false;
    };
    void tick();
    const timer = setInterval(tick, POLL_MS);
    const wake = () => void tick();
    document.addEventListener('visibilitychange', wake);
    window.addEventListener('online', wake);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', wake);
      window.removeEventListener('online', wake);
    };
  }, [pull]);

  const value = useMemo<Session>(() => {
    const send = async (method: 'GET' | 'POST' | 'PUT', path: string, body?: object) => {
      const { order, customer } = await call<OrderResultDto>(method, `${base}/orders${path}`, body);
      merge([order], [customer]);
      // Menyusulkan angka yang hanya dihitung server, seperti total piutang.
      if (method !== 'GET') void pull().catch(() => {});
      return order;
    };
    return {
      boot,
      branch,
      isOwner: boot.me.role === 'OWNER',
      f: formatters(lang, branch.timezone),
      now,
      loaded,
      online,
      unpaid,
      orders: [...data.orders.values()],
      customers: [...data.customers.values()].sort((a, b) => a.name.localeCompare(b.name)),
      order: (id) => data.orders.get(id),
      customer: (id) => data.customers.get(id),
      fetchOrder: (id) => send('GET', `/${encodeURIComponent(id)}`),
      createOrder: (input) => send('POST', '', input),
      updateOrder: (id, input) => send('PUT', `/${id}`, input),
      moveTo: (order, to) => send('POST', `/${order.id}/stage`, { eventId: newId(), from: order.stage, to }),
      pay: (order, payment) => send('POST', `/${order.id}/payments`, payment),
      cancelOrder: (order, reason) => send('POST', `/${order.id}/cancel`, { eventId: newId(), reason }),
      refresh: async () => {
        setBoot(await call<BootDto>('GET', '/me'));
        await pull();
      },
      call,
      setBoot,
    };
  }, [boot, branch, base, lang, now, loaded, online, unpaid, data, call, merge, pull, setBoot]);

  return <SessionCtx.Provider value={value}>{children}</SessionCtx.Provider>;
}

export function useSession() {
  const value = useContext(SessionCtx);
  if (!value) throw new Error('SessionProvider');
  return value;
}

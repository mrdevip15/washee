/** Siapa pelanggan yang masuk, dan data miliknya yang terakhir diterima dari server. */
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { MyDto, PublicOrderDto, PublicShopDto } from '../../../shared/api';
import { formatters, type Formatters } from '../../../shared/i18n';
import { api, failedWith } from '../lib/api';
import { usePolling } from '../lib/poll';
import { useLanguage } from '../state/language';
import { displayOf, DisplayProvider } from '../ui/display';

type Phase = { kind: 'loading' } | { kind: 'unreachable' } | { kind: 'guest'; ended: boolean } | { kind: 'mine'; my: MyDto };

interface Customer {
  phase: Phase;
  /** Tanpa sambungan: yang tampil adalah jawaban server terakhir. */
  stale: boolean;
  load: () => Promise<void>;
  enter: (my: MyDto) => void;
  logout: () => Promise<void>;
  /** Satu tindakan; server menjawab dengan keadaan terbaru. */
  act: (path: string, body?: object) => Promise<void>;
  /** Riwayat yang dimuat menyusul. */
  older: { orders: PublicOrderDto[]; more: boolean } | null;
  loadOlder: (before: string) => Promise<void>;
}
const Ctx = createContext<Customer | null>(null);

export function CustomerProvider({ children }: { children: ReactNode }) {
  const { suggest } = useLanguage();
  const [phase, setPhase] = useState<Phase>({ kind: 'loading' });
  const [stale, setStale] = useState(false);
  const [older, setOlder] = useState<Customer['older']>(null);
  // Jawaban lama yang datang terlambat tidak boleh menimpa yang lebih baru, atau menampilkan data setelah keluar.
  const asked = useRef(0);
  const shown = useRef(0);
  /** Berganti setiap ada yang masuk atau keluar. */
  const visit = useRef(0);

  const show = useCallback(
    (turn: number, my: MyDto) => {
      if (turn < shown.current) return;
      shown.current = turn;
      suggest(my.shop.lang);
      setPhase({ kind: 'mine', my });
      setStale(false);
    },
    [suggest],
  );
  const end = useCallback((ended?: boolean) => {
    shown.current = ++asked.current;
    visit.current++;
    setPhase((p) => (p.kind === 'guest' ? p : { kind: 'guest', ended: ended ?? p.kind === 'mine' }));
    setOlder(null);
    setStale(false);
  }, []);
  const ask = useCallback(
    async (request: () => Promise<MyDto>) => {
      const turn = ++asked.current;
      show(turn, await request());
    },
    [show],
  );

  const load = useCallback(async () => {
    try {
      await ask(() => api<MyDto>('GET', '/my'));
    } catch (error) {
      if (failedWith(error, 'UNAUTHENTICATED', 'FORBIDDEN')) return end();
      setStale(true);
      setPhase((p) => (p.kind === 'mine' ? p : { kind: 'unreachable' }));
    }
  }, [ask, end]);

  const act = useCallback(
    async (path: string, body: object = {}) => {
      try {
        await ask(() => api<MyDto>('POST', `/my${path}`, body));
      } catch (error) {
        if (failedWith(error, 'UNAUTHENTICATED')) end(true);
        // Ditolak karena keadaannya sudah berubah: tampilkan dulu keadaan yang sekarang.
        else if (!failedWith(error, 'NETWORK')) void load();
        throw error;
      }
    },
    [ask, end, load],
  );
  const loadOlder = useCallback(async (before: string) => {
    const during = visit.current;
    const next = await api<{ orders: PublicOrderDto[]; more: boolean }>('GET', `/my/orders?before=${encodeURIComponent(before)}`);
    if (during === visit.current) setOlder((o) => ({ orders: [...(o?.orders ?? []), ...next.orders], more: next.more }));
  }, []);
  const enter = useCallback(
    (my: MyDto) => {
      visit.current++;
      setOlder(null);
      show(++asked.current, my);
    },
    [show],
  );
  const logout = useCallback(async () => {
    await api('POST', '/customer/logout');
    end(false);
  }, [end]);

  usePolling(() => {
    if (phase.kind === 'mine' || phase.kind === 'unreachable') void load();
  });
  const value = useMemo<Customer>(() => ({ phase, stale, load, enter, logout, act, older, loadOlder }), [phase, stale, load, enter, logout, act, older, loadOlder]);
  return (
    <Ctx.Provider value={value}>
      <DisplayProvider value={displayOf(phase.kind === 'mine' ? phase.my.rules : null)}>{children}</DisplayProvider>
    </Ctx.Provider>
  );
}

export function useCustomer(): Customer {
  const value = useContext(Ctx);
  if (!value) throw new Error('CustomerProvider');
  return value;
}

interface Mine extends Customer {
  my: MyDto;
  f: Formatters;
  now: Date;
  /** Yang berjalan dulu, lalu riwayat yang sudah termuat. */
  orders: PublicOrderDto[];
  more: boolean;
}
/** Hanya untuk layar yang tampil setelah masuk. */
export function useMine(): Mine {
  const customer = useCustomer();
  const { lang } = useLanguage();
  const { phase, older } = customer;
  if (phase.kind !== 'mine') throw new Error('Belum masuk.');
  const { my } = phase;
  return useMemo(() => {
    const extra = older?.orders.filter((o) => !my.orders.some((m) => m.id === o.id)) ?? [];
    return { ...customer, my, f: formatters(lang, my.branch.timezone), now: new Date(my.now), orders: [...my.orders, ...extra], more: older?.more ?? my.moreOrders };
  }, [customer, my, older, lang]);
}

export const loadShop = () => api<PublicShopDto>('GET', '/public/shop');

/** Data untuk pengunjung yang belum masuk, dimuat ulang bila sambungannya kembali. */
export function usePublic<T>(load: () => Promise<T>) {
  const [state, setState] = useState<{ data?: T; failure: unknown }>({ failure: null });
  const ask = useRef(load);
  const reload = useCallback(() => {
    ask.current().then(
      (data) => setState({ data, failure: null }),
      (failure: unknown) => setState((s) => ({ data: failedWith(failure, 'NETWORK', 'UNAVAILABLE') ? s.data : undefined, failure })),
    );
  }, []);
  useEffect(reload, [reload]);
  usePolling(reload);
  return { ...state, reload, put: (data: T) => setState({ data, failure: null }) };
}

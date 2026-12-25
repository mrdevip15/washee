/**
 * Penyimpanan preview: di memori + sessionStorage (hilang saat tab ditutup).
 * Versi asli akan memakai Dexie + antrean SyncOp ke server.
 */
import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { contentsChange, contentsTotal, stageLabel } from './format';
import { BRANCH, sampleData, SERVICES, STAFF } from './sample';
import { STAGES, type Contents, type Customer, type Order, type OrderLine, type PayMethod, type Speed, type Stage } from './types';

export function newId(): string {
  const b = crypto.getRandomValues(new Uint8Array(16));
  return Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
}

export interface OrderDraft {
  customerId?: string;
  newCustomer?: { name: string; phone: string };
  speed: Speed;
  lines: OrderLine[];
  contents: Contents;
  note: string;
  photo?: string;
  payment?: { method: PayMethod; amount: number };
}

interface State {
  customers: Customer[];
  orders: Order[];
  staffId: string | null;
}

const KEY = 'tag-laundry-preview-v2';

const fresh = (): State => ({ ...sampleData(), staffId: null });

function load(): State {
  try {
    const raw = sessionStorage.getItem(KEY);
    if (raw) return JSON.parse(raw) as State;
  } catch {
    // Data rusak atau penyimpanan diblokir: mulai dari data contoh.
  }
  return fresh();
}

export function dueFor(lines: OrderLine[], speed: Speed, from = new Date()) {
  const hours = Math.max(0, ...lines.map((l) => SERVICES.find((s) => s.id === l.serviceId)?.hours[speed] ?? 0));
  return new Date(from.getTime() + hours * 3_600_000).toISOString();
}

const workKey = (lines: OrderLine[], speed: Speed) =>
  [speed, ...lines.map((l) => `${l.serviceId}:${l.qty}:${l.price}`).sort()].join('|');

/** Tenggat hanya dihitung ulang bila layanan atau kecepatannya berubah, bukan saat isi cucian atau catatan diubah. */
export function dueAfterEdit(order: Order, lines: OrderLine[], speed: Speed) {
  return workKey(lines, speed) === workKey(order.lines, order.speed) ? order.dueAt : dueFor(lines, speed, new Date(order.createdAt));
}

function useStoreValue() {
  const [state, setState] = useState<State>(load);

  useEffect(() => {
    try {
      sessionStorage.setItem(KEY, JSON.stringify(state));
    } catch {
      // Foto besar bisa melewati kuota; preview tetap jalan dari memori.
    }
  }, [state]);

  return useMemo(() => {
    const staff = STAFF.find((s) => s.id === state.staffId) ?? null;
    const now = () => new Date().toISOString();
    const log = (text: string) => ({ id: newId(), at: now(), byStaffId: state.staffId ?? '-', text });

    const patch = (id: string, fn: (o: Order) => Partial<Order>, ...texts: string[]) => {
      const entries = texts.map(log);
      setState((s) => ({
        ...s,
        orders: s.orders.map((o) =>
          o.id === id ? { ...o, ...fn(o), updatedAt: entries[0].at, history: [...o.history, ...entries] } : o,
        ),
      }));
    };

    const resolveCustomer = (draft: OrderDraft) => {
      if (draft.customerId) return { customerId: draft.customerId, added: [] as Customer[] };
      const customer: Customer = {
        id: newId(),
        branchId: BRANCH.id,
        createdAt: now(),
        updatedAt: now(),
        syncStatus: 'lokal',
        name: draft.newCustomer!.name.trim(),
        phone: draft.newCustomer!.phone.trim(),
      };
      return { customerId: customer.id, added: [customer] };
    };

    return {
      ...state,
      staff,
      login: (staffId: string) => setState((s) => ({ ...s, staffId })),
      logout: () => setState((s) => ({ ...s, staffId: null })),
      reset: () => setState((s) => ({ ...fresh(), staffId: s.staffId })),

      createOrder(draft: OrderDraft): string {
        const { customerId, added } = resolveCustomer(draft);
        const id = newId();
        const at = now();
        const pieces = contentsTotal(draft.contents);
        const order: Order = {
          id,
          branchId: BRANCH.id,
          createdAt: at,
          updatedAt: at,
          syncStatus: 'lokal',
          tagNo: Math.max(0, ...state.orders.map((o) => o.tagNo)) + 1,
          customerId,
          speed: draft.speed,
          lines: draft.lines,
          contents: draft.contents,
          stage: 'diterima',
          dueAt: dueFor(draft.lines, draft.speed),
          note: draft.note.trim(),
          photo: draft.photo,
          payments: draft.payment ? [{ id: newId(), at, byStaffId: state.staffId ?? '-', ...draft.payment }] : [],
          history: [log(`Pesanan diterima${pieces ? `, isi cucian ${pieces} potong` : ''}`)],
        };
        setState((s) => ({ ...s, customers: [...s.customers, ...added], orders: [order, ...s.orders] }));
        return id;
      },

      updateOrder(id: string, draft: OrderDraft) {
        const before = state.orders.find((o) => o.id === id);
        if (!before) return;
        const { customerId, added } = resolveCustomer(draft);
        const note = draft.note.trim();
        const detailsChanged =
          customerId !== before.customerId ||
          workKey(draft.lines, draft.speed) !== workKey(before.lines, before.speed) ||
          note !== before.note ||
          draft.photo !== before.photo;
        const changes = [detailsChanged ? 'Rincian pesanan diubah' : null, contentsChange(before.contents, draft.contents)].filter((t) => t !== null);
        if (changes.length === 0) return;

        setState((s) => ({ ...s, customers: [...s.customers, ...added] }));
        patch(
          id,
          (o) => ({
            customerId,
            speed: draft.speed,
            lines: draft.lines,
            contents: draft.contents,
            note,
            photo: draft.photo,
            dueAt: dueAfterEdit(o, draft.lines, draft.speed),
          }),
          ...changes,
        );
      },

      setStage(id: string, stage: Stage) {
        patch(id, () => ({ stage }), `Tahap diubah ke ${stageLabel[stage]}`);
      },

      advance(order: Order) {
        const next = STAGES[STAGES.indexOf(order.stage) + 1];
        if (next) patch(order.id, () => ({ stage: next }), `Tahap diubah ke ${stageLabel[next]}`);
      },

      pay(id: string, method: PayMethod, amount: number) {
        const payment = { id: newId(), method, amount, at: now(), byStaffId: state.staffId ?? '-' };
        patch(id, (o) => ({ payments: [...o.payments, payment] }), `Pembayaran ${method} dicatat`);
      },

      cancel(id: string, reason: string) {
        patch(id, () => ({ cancelledAt: now(), cancelReason: reason }), `Pesanan dibatalkan${reason ? `: ${reason}` : ''}`);
      },
    };
  }, [state]);
}

type Store = ReturnType<typeof useStoreValue>;
const Ctx = createContext<Store | null>(null);

export function StoreProvider({ children }: { children: ReactNode }) {
  return <Ctx.Provider value={useStoreValue()}>{children}</Ctx.Provider>;
}

export function useStore() {
  const store = useContext(Ctx);
  if (!store) throw new Error('StoreProvider belum dipasang');
  return store;
}

export const staffName = (id: string) => STAFF.find((s) => s.id === id)?.name ?? 'Staf';

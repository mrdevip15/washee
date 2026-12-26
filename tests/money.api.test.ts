/** Pengembalian, pengeluaran, piutang, dan laporan. */
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, beforeEach, describe, expect, test } from 'vitest';
import type { ChangesDto, ExpenseDto, OrderDto, ReceivablesDto, ReportDto } from '../shared/api';
import { addDays, addMonths, calendarDays, dayOf, dayStart, monthOf } from '../shared/days';
import { dayKey } from '../shared/i18n';
import { TIMEZONES } from '../shared/domain';
import { dueOf, owedBackOf, profitOf } from '../shared/money';
import { draftFor, editOf, metaOf } from './fixtures';
import { seedShop, startServer, type Client, type Seeded, type TestServer } from './harness';

let server: TestServer;
let s: Seeded;
let owner: Client;
let adminA: Client;
let adminB: Client;
let base: string;
beforeAll(async () => {
  server = await startServer();
});
beforeEach(async () => {
  await server.reset();
  s = await seedShop(server.db);
  owner = await server.signIn(s.owner);
  adminA = await server.signIn(s.adminA);
  adminB = await server.signIn(s.adminB);
  base = `/branches/${s.branchA}`;
});
afterAll(() => server.close());

const create = async (over: Parameters<typeof draftFor>[1] = {}): Promise<OrderDto> => (await adminA.post(`${base}/orders`, draftFor(s, over))).body.order;
const paidOrder = () => create({ payment: { id: randomUUID(), method: 'cash', amount: null } });
const refund = (id: string, amount: number, over: object = {}) => adminA.post(`${base}/orders/${id}/refunds`, { id: randomUUID(), method: 'cash', amount, reason: '', ...over });
const expense = (over: object = {}) => ({ id: randomUUID(), category: 'supplies', method: 'cash', amount: 20_000, note: 'sabun', day: null, ...over });
const report = async (from: string, to = from) => (await owner.get<ReportDto>(`${base}/reports?from=${from}&to=${to}`)).body;
const today = () => dayOf(new Date(), 'Asia/Jakarta');

describe('pengembalian', () => {
  test('catatan baru, tidak mengubah pembayaran, dan ikut di sisa bayar', async () => {
    const order = await paidOrder();
    const after = (await refund(order.id, 10_000, { reason: 'kelebihan' })).body.order as OrderDto;
    expect(after).toMatchObject({ paid: 26_000, refunded: 10_000, total: 36_000 });
    expect(after.payments.map((p) => p.amount)).toEqual([36_000]);
    expect(dueOf(after)).toBe(10_000);
    expect(after.events.at(-1)).toMatchObject({ kind: 'refunded', data: { amount: 10_000, reason: 'kelebihan' } });
    // Sisa yang muncul lagi bisa dibayar, tidak lebih.
    expect((await adminA.post(`${base}/orders/${order.id}/payments`, { id: randomUUID(), method: 'cash', amount: 10_001 })).code).toBe('PAYMENT_TOO_LARGE');
    expect((await adminA.post(`${base}/orders/${order.id}/payments`, { id: randomUUID(), method: 'cash', amount: 10_000 })).body.order.paid).toBe(36_000);
  });

  test('tidak melebihi uang yang diterima, juga saat dua kasir mengembalikan bersamaan', async () => {
    const order = await paidOrder();
    expect((await refund(order.id, 36_001)).code).toBe('REFUND_TOO_LARGE');
    const race = await Promise.all([refund(order.id, 30_000), refund(order.id, 30_000)]);
    expect(race.map((r) => r.status).sort()).toEqual([200, 409]);
    expect((await refund((await create()).id, 1)).code).toBe('REFUND_TOO_LARGE');
  });

  test('kiriman ulang satu catatan; isi yang berbeda ditolak', async () => {
    const order = await paidOrder();
    const body = { id: randomUUID(), method: 'qris', amount: 5_000, reason: '' };
    const twice = await Promise.all([1, 2].map(() => adminA.post(`${base}/orders/${order.id}/refunds`, body)));
    expect(twice.map((r) => r.body.order.refunded)).toEqual([5_000, 5_000]);
    expect((await adminA.post(`${base}/orders/${order.id}/refunds`, { ...body, amount: 1 })).code).toBe('ID_CONFLICT');
  });

  test('pesanan batal: seluruh uangnya harus dikembalikan, lalu selesai', async () => {
    const order = await paidOrder();
    const cancelled = (await adminA.post(`${base}/orders/${order.id}/cancel`, { eventId: randomUUID(), reason: '' })).body.order as OrderDto;
    expect([dueOf(cancelled), owedBackOf(cancelled)]).toEqual([0, 36_000]);
    expect(((await adminA.get<ReceivablesDto>(`${base}/receivables`)).body).owedBack).toMatchObject([{ id: order.id, amount: 36_000, cancelled: true }]);
    const done = (await refund(order.id, 36_000)).body.order as OrderDto;
    expect(owedBackOf(done)).toBe(0);
    expect((await adminA.get<ReceivablesDto>(`${base}/receivables`)).body).toMatchObject({ owedBack: [], owedBackTotal: 0 });
  });

  test('total boleh turun di bawah yang dibayar bila disetujui, dan selisihnya jadi hak pelanggan', async () => {
    const order = await paidOrder();
    const less = editOf(order, { lines: [{ serviceId: s.kiloan, qtyCenti: 400 }], expectedTotal: 32_000 });
    expect((await adminA.put(`${base}/orders/${order.id}`, less)).code).toBe('TOTAL_BELOW_PAID');
    const after = (await adminA.put(`${base}/orders/${order.id}`, { ...less, allowExcess: true })).body.order as OrderDto;
    expect([dueOf(after), owedBackOf(after)]).toEqual([0, 4_000]);
  });
});

test('piutang: lebih bayar di satu pesanan tidak menutupi utang di pesanan lain', async () => {
  const owed = await create({ payment: { id: randomUUID(), method: 'cash', amount: 6_000 } });
  const over = await paidOrder();
  await adminA.post(`${base}/orders/${over.id}/payments`, { id: randomUUID(), method: 'cash', amount: 36_000, allowExcess: true });
  const body = (await adminA.get<ReceivablesDto>(`${base}/receivables`)).body;
  expect(body).toMatchObject({ owedTotal: 30_000, owedBackTotal: 36_000 });
  expect(body.owed).toMatchObject([{ id: owed.id, tagNo: owed.tagNo, amount: 30_000, name: 'Bu Melati (contoh)' }]);
  expect((await adminA.get<ChangesDto>(`${base}/changes`)).body.unpaid).toBe(30_000);
});

describe('batas hari', () => {
  test('hitungan tanggal sama dengan Intl di ketiga zona', () => {
    for (const zone of TIMEZONES) {
      for (const iso of ['2026-12-25T14:59:59Z', '2026-12-25T15:00:00Z', '2026-12-25T16:00:00Z', '2026-12-25T17:00:00Z', '2026-12-31T23:00:00Z', '2028-02-28T20:00:00Z']) {
        expect(dayOf(new Date(iso), zone), `${zone} ${iso}`).toBe(dayKey(new Date(iso), zone));
      }
      expect(dayOf(dayStart('2026-12-26', zone), zone)).toBe('2026-12-26');
      expect(dayOf(new Date(dayStart('2026-12-26', zone).getTime() - 1), zone)).toBe('2026-12-25');
    }
    expect(monthOf('2028-02-10')).toEqual({ from: '2028-02-01', to: '2028-02-29' });
    expect([addDays('2026-12-31', 1), addMonths('2026-12-31', 1), addMonths('2026-03-31', -1)]).toEqual(['2027-01-01', '2027-01-01', '2026-02-01']);
    expect(calendarDays(new Date('2026-12-25T16:30:00Z'), new Date('2026-12-25T17:30:00Z'), 'Asia/Jakarta')).toBe(1);
  });

  test('pukul 23.59 dan 00.00 waktu cabang masuk hari yang berbeda', async () => {
    const late = await paidOrder();
    const early = await paidOrder();
    const set = async (id: string, at: Date) => {
      await server.db.order.update({ where: { id }, data: { receivedAt: at } });
      await server.db.payment.updateMany({ where: { orderId: id }, data: { paidAt: at } });
    };
    // Jakarta: 00.00 = 17.00 UTC hari sebelumnya.
    await set(late.id, new Date('2026-12-20T16:59:59Z'));
    await set(early.id, new Date('2026-12-20T17:00:00Z'));
    expect((await report('2026-12-20')).totals).toMatchObject({ orders: 1, revenue: 36_000, paidIn: 36_000 });
    expect((await report('2026-12-21')).totals).toMatchObject({ orders: 1, revenue: 36_000, paidIn: 36_000 });
    const both = await report('2026-12-19', '2026-12-22');
    expect(both.days.map((d) => [d.day, d.paidIn])).toEqual([['2026-12-19', 0], ['2026-12-20', 36_000], ['2026-12-21', 36_000], ['2026-12-22', 0]]);
  });

  test('uang yang dicatat offline kemarin masuk laporan kemarin', async () => {
    const minutes = 24 * 60;
    const order = await create({ meta: metaOf(s.adminA, minutes) });
    await adminA.post(`${base}/orders/${order.id}/payments`, { id: randomUUID(), method: 'cash', amount: 36_000, meta: metaOf(s.adminA, minutes) });
    await adminA.post(`${base}/expenses`, { ...expense(), meta: metaOf(s.adminA, minutes) });
    const yesterday = addDays(today(), -1);
    expect((await report(yesterday)).totals).toMatchObject({ orders: 1, paidIn: 36_000, spent: 20_000 });
    expect((await report(today())).totals).toMatchObject({ orders: 0, paidIn: 0, spent: 0 });
  });
});

describe('laporan', () => {
  test('omzet dibedakan dari uang masuk; laba = masuk - kembali - keluar', async () => {
    await create();
    const paid = await create({ payment: { id: randomUUID(), method: 'qris', amount: null } });
    await refund(paid.id, 6_000, { method: 'cash' });
    const cancelled = await create({ payment: { id: randomUUID(), method: 'cash', amount: 10_000 } });
    await adminA.post(`${base}/orders/${cancelled.id}/cancel`, { eventId: randomUUID(), reason: '' });
    await adminA.post(`${base}/expenses`, expense());
    const voided = (await adminA.post<ExpenseDto>(`${base}/expenses`, expense({ amount: 99_000 }))).body;
    await adminA.post(`${base}/expenses/${voided.id}/void`, { eventId: randomUUID(), reason: 'salah catat' });

    const body = await report(today());
    expect(body.totals).toEqual({ orders: 2, revenue: 72_000, paidIn: 46_000, refunded: 6_000, spent: 20_000 });
    expect(profitOf(body.totals)).toBe(20_000);
    expect(body.methods).toEqual({ cash: { paidIn: 10_000, refunded: 6_000, spent: 20_000 }, transfer: { paidIn: 0, refunded: 0, spent: 0 }, qris: { paidIn: 36_000, refunded: 0, spent: 0 } });
    expect(body.categories).toEqual([{ category: 'supplies', amount: 20_000 }]);
    expect(body).toMatchObject({ owed: 42_000, owedBack: 10_000 });
  });

  test('hanya Owner; rentang yang aneh ditolak', async () => {
    expect((await adminA.get(`${base}/reports?from=${today()}&to=${today()}`)).code).toBe('FORBIDDEN');
    expect((await server.client().get(`${base}/reports?from=${today()}&to=${today()}`)).code).toBe('UNAUTHENTICATED');
    for (const q of ['', '?from=2026-12-02&to=2026-12-01', '?from=2026-01-01&to=2026-12-31', '?from=2026-02-31&to=2026-03-01', "?from=2026-12-01'--&to=2026-12-01"]) {
      expect((await owner.get(`${base}/reports${q}`)).code, q).toBe('VALIDATION');
    }
  });
});

describe('pengeluaran', () => {
  test('koreksi dan pembatalan meninggalkan jejak; catatannya tidak pernah hilang', async () => {
    const body = expense();
    const made = (await Promise.all([1, 2].map(() => adminA.post<ExpenseDto>(`${base}/expenses`, body))))[1].body;
    expect(await server.db.expense.count()).toBe(1);
    expect((await adminA.post(`${base}/expenses`, { ...body, amount: 1 })).code).toBe('ID_CONFLICT');
    const url = `${base}/expenses/${made.id}`;
    const fields = { category: 'supplies', method: 'cash', note: 'sabun', day: addDays(today(), -2) };
    const fixed = (await adminA.put<ExpenseDto>(url, { eventId: randomUUID(), baseVersion: 1, ...fields, amount: 25_000 })).body;
    expect(fixed).toMatchObject({ amount: 25_000, version: 2 });
    expect(dayOf(new Date(fixed.spentAt), 'Asia/Jakarta')).toBe(addDays(today(), -2));
    expect(fixed.events.at(-1)).toMatchObject({ kind: 'edited', by: 'admin.a', data: { amount: [20_000, 25_000], day: [today(), addDays(today(), -2)] } });
    expect((await adminA.put(url, { eventId: randomUUID(), baseVersion: 1, ...fields, amount: 1 })).code).toBe('STALE');
    expect((await adminA.post(`${url}/void`, { eventId: randomUUID(), reason: '' })).code).toBe('VALIDATION');
    const voided = (await adminA.post<ExpenseDto>(`${url}/void`, { eventId: randomUUID(), reason: 'dobel' })).body;
    expect(voided).toMatchObject({ amount: 25_000, voidReason: 'dobel' });
    expect((await adminA.put(url, { eventId: randomUUID(), baseVersion: 3, ...fields, amount: 1 })).code).toBe('EXPENSE_CLOSED');
    expect(voided.events).toHaveLength(3);
  });

  test('tanggal di masa depan dan jumlah nol ditolak', async () => {
    expect((await adminA.post(`${base}/expenses`, expense({ day: addDays(today(), 1) }))).code).toBe('VALIDATION');
    expect((await adminA.post(`${base}/expenses`, expense({ amount: 0 }))).code).toBe('VALIDATION');
  });

  test('Admin hanya melihat dan mengoreksi miliknya; cabang lain tidak melihat apa pun', async () => {
    const mine = (await adminA.post<ExpenseDto>(`${base}/expenses`, expense())).body;
    const salary = (await owner.post<ExpenseDto>(`${base}/expenses`, expense({ category: 'salary', amount: 1_500_000 }))).body;
    const list = `${base}/expenses?from=${today()}&to=${today()}`;
    expect((await adminA.get<ExpenseDto[]>(list)).body.map((e) => e.id)).toEqual([mine.id]);
    expect((await owner.get<ExpenseDto[]>(list)).body).toHaveLength(2);
    const edit = { eventId: randomUUID(), baseVersion: 1, category: 'other', method: 'cash', amount: 1, note: '', day: null };
    expect((await adminA.put(`${base}/expenses/${salary.id}`, edit)).code).toBe('NOT_FOUND');
    expect((await adminA.post(`${base}/expenses/${salary.id}/void`, { eventId: randomUUID(), reason: 'x' })).code).toBe('NOT_FOUND');
    for (const reply of [
      await adminB.get(list),
      await adminB.post(`${base}/expenses`, expense()),
      await adminB.get(`${base}/receivables`),
      await adminB.put(`/branches/${s.branchB}/expenses/${mine.id}`, edit),
      await adminB.post(`/branches/${s.branchB}/expenses/${mine.id}/void`, { eventId: randomUUID(), reason: 'x' }),
    ]) expect(reply.code).toBe('NOT_FOUND');
  });
});

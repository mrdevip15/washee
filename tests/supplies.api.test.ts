/** Stok bahan: sisa barang, terpisah dari uang pengeluaran. */
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, beforeEach, describe, expect, test } from 'vitest';
import type { ReportDto, SupplyDto } from '../shared/api';
import { dayOf } from '../shared/days';
import { profitAfterMaterials, profitOf, supplyValue } from '../shared/money';
import { draftFor } from './fixtures';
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

const supply = (over: object = {}) => ({ id: randomUUID(), name: 'Sabun cair', unit: 'liter', lowAt: 500, note: '', unitCost: 0, ...over });
const make = async (over: object = {}) => (await adminA.post<SupplyDto>(`${base}/supplies`, supply(over))).body;
const move = (id: string, over: object = {}) => adminA.post<SupplyDto>(`${base}/supplies/${id}/moves`, { id: randomUUID(), kind: 'in', qty: 100, note: '', ...over });

describe('stok bahan', () => {
  test('barang masuk, pakai, dan peringatan saat sisa menyentuh batas', async () => {
    const made = await make();
    expect(made).toMatchObject({ onHand: 0, low: false, moved: false, active: true });
    const stocked = (await move(made.id, { qty: 2000, note: 'beli' })).body;
    expect(stocked).toMatchObject({ onHand: 2000, low: false, moved: true });
    expect(stocked.moves[0]).toMatchObject({ kind: 'in', qty: 2000, delta: 2000, note: 'beli' });
    const used = (await move(made.id, { kind: 'out', qty: 1500 })).body;
    expect(used).toMatchObject({ onHand: 500, low: true });
    const listed = (await owner.get<SupplyDto[]>(`${base}/supplies`)).body;
    expect(listed.map((x) => x.name)).toEqual(['Sabun cair']);
    expect(await server.db.expense.count()).toBe(0);
  });

  test('pakai melebihi sisa ditolak dan sisanya tidak berubah, juga saat dua kasir bersamaan', async () => {
    const made = await make();
    await move(made.id, { qty: 100 });
    expect((await move(made.id, { kind: 'out', qty: 101 })).code).toBe('STOCK_TOO_LOW');
    const race = await Promise.all([move(made.id, { kind: 'out', qty: 100 }), move(made.id, { kind: 'out', qty: 100 })]);
    expect(race.map((r) => r.status).sort()).toEqual([201, 409]);
    expect(race.find((r) => r.status === 409)?.code).toBe('STOCK_TOO_LOW');
    expect((await adminA.get<SupplyDto[]>(`${base}/supplies`)).body[0].onHand).toBe(0);
  });

  test('hitung ulang mengganti sisa, termasuk rak kosong', async () => {
    const made = await make({ lowAt: 0 });
    const counted = (await move(made.id, { kind: 'count', qty: 250, note: 'rak' })).body;
    expect(counted).toMatchObject({ onHand: 250, low: false });
    expect(counted.moves[0]).toMatchObject({ kind: 'count', delta: 250, onHandAfter: 250 });
    const empty = (await move(made.id, { kind: 'count', qty: 0 })).body;
    expect(empty).toMatchObject({ onHand: 0, low: true });
  });

  test('kiriman ulang satu gerakan; isi yang berbeda ditolak', async () => {
    const made = await make();
    const body = { id: randomUUID(), kind: 'in', qty: 100, note: 'awal' };
    const twice = await Promise.all([1, 2].map(() => adminA.post<SupplyDto>(`${base}/supplies/${made.id}/moves`, body)));
    expect(twice.map((r) => r.body.onHand)).toEqual([100, 100]);
    expect((await adminA.post(`${base}/supplies/${made.id}/moves`, { ...body, qty: 1 })).code).toBe('ID_CONFLICT');
  });

  test('bahan yang dihentikan tidak bisa dikurangi, dan satuan terkunci setelah ada gerakan', async () => {
    const made = await make();
    await move(made.id, { qty: 100 });
    const edit = { baseVersion: 2, name: 'Sabun cair', unit: 'liter', lowAt: 500, note: '', unitCost: 0, active: false };
    expect((await adminA.put<SupplyDto>(`${base}/supplies/${made.id}`, { ...edit, unit: 'kg', active: true })).code).toBe('VALIDATION');
    const stopped = (await adminA.put<SupplyDto>(`${base}/supplies/${made.id}`, edit)).body;
    expect(stopped).toMatchObject({ active: false, low: false, onHand: 100 });
    expect((await move(made.id, { kind: 'out', qty: 1 })).code).toBe('SUPPLY_INACTIVE');
    const back = (await adminA.put<SupplyDto>(`${base}/supplies/${made.id}`, { ...edit, baseVersion: stopped.version, active: true })).body;
    expect(back.active).toBe(true);
  });

  test('cabang lain tidak melihat dan tidak mengubah stok ini', async () => {
    const made = await make({ name: 'Tabung gas' });
    expect((await adminB.get(`${base}/supplies`)).code).toBe('NOT_FOUND');
    expect((await adminB.post(`/branches/${s.branchB}/supplies/${made.id}/moves`, { id: randomUUID(), kind: 'out', qty: 1, note: '' })).code).toBe('NOT_FOUND');
    expect((await adminB.get<SupplyDto[]>(`/branches/${s.branchB}/supplies`)).body).toEqual([]);
    expect((await owner.get<SupplyDto[]>(`${base}/supplies`)).body.map((x) => x.name)).toEqual(['Tabung gas']);
  });

  test('yang hampir habis di atas, dan bahan baru belum disebut habis', async () => {
    const fresh = await make({ name: 'Baru', lowAt: 0 });
    const gas = await make({ name: 'Tabung gas', unit: 'cylinder', lowAt: 100 });
    const soap = await make({ name: 'Sabun', lowAt: 100 });
    await move(gas.id, { qty: 100 });
    await move(soap.id, { qty: 500 });
    const names = (await adminA.get<SupplyDto[]>(`${base}/supplies`)).body.map((x) => [x.name, x.low]);
    expect(names).toEqual([
      ['Tabung gas', true],
      ['Baru', false],
      ['Sabun', false],
    ]);
    expect(fresh.low).toBe(false);
  });

  test('harga terakhir menghitung nilai sisa, dan harga baru tidak menimpa jejak lama', async () => {
    expect(supplyValue(1650, 12_000)).toBe(198_000);
    expect(supplyValue(1, 50)).toBe(1);
    expect(supplyValue(1, 1)).toBe(0);
    const made = await make({ name: 'Deterjen', unit: 'kg', lowAt: 0, unitCost: 0 });
    const first = (await move(made.id, { qty: 200, unitCost: 18_000 })).body;
    expect(first).toMatchObject({ onHand: 200, unitCost: 18_000, value: 36_000 });
    expect(first.moves[0]).toMatchObject({ unitCost: 18_000 });
    const used = (await move(made.id, { kind: 'out', qty: 50, unitCost: 1 })).body;
    expect(used.moves[0]).toMatchObject({ kind: 'out', unitCost: 18_000 });
    const rest = (await move(made.id, { qty: 100, unitCost: 20_000 })).body;
    expect(rest).toMatchObject({ onHand: 250, unitCost: 20_000, value: 50_000 });
    expect(rest.moves.map((m) => m.unitCost)).toEqual([20_000, 18_000, 18_000]);
    const kept = (await move(made.id, { qty: 10 })).body;
    expect(kept.unitCost).toBe(20_000);
    expect((await adminA.post(`${base}/supplies`, supply({ unitCost: 100_000_001 }))).code).toBe('VALIDATION');
  });

  test('harga yang diisi kemudian mengisi pemakaian yang masih kosong', async () => {
    const made = await make({ unitCost: 0 });
    const stocked = (await move(made.id, { qty: 100 })).body;
    const used = (await move(made.id, { kind: 'out', qty: 40 })).body;
    expect(used.moves[0].unitCost).toBe(0);
    expect(stocked.value).toBe(0);
    const priced = (
      await adminA.put<SupplyDto>(`${base}/supplies/${made.id}`, {
        baseVersion: used.version,
        name: made.name,
        unit: 'liter',
        lowAt: 500,
        note: '',
        unitCost: 10_000,
        active: true,
      })
    ).body;
    expect(priced).toMatchObject({ unitCost: 10_000, value: supplyValue(60, 10_000) });
    expect(priced.moves.find((m) => m.kind === 'out')?.unitCost).toBe(10_000);
    const later = (await move(made.id, { qty: 10, unitCost: 12_000 })).body;
    expect(later.moves.find((m) => m.kind === 'out')?.unitCost).toBe(10_000);
    expect(later.unitCost).toBe(12_000);
  });

  test('HPP bahan mengikuti pemakaian, bukan uang belanja', async () => {
    const made = await make({ unit: 'kg', lowAt: 0, unitCost: 18_000 });
    await move(made.id, { qty: 500, unitCost: 18_000 });
    await move(made.id, { kind: 'count', qty: 400 });
    await move(made.id, { kind: 'out', qty: 150 });
    await adminA.post(`${base}/expenses`, { id: randomUUID(), category: 'supplies', method: 'cash', amount: 90_000, note: 'deterjen', day: null });
    await adminA.post(`${base}/expenses`, { id: randomUUID(), category: 'salary', method: 'cash', amount: 50_000, note: 'gaji', day: null });
    const day = dayOf(new Date(), 'Asia/Jakarta');
    const body = (await owner.get<ReportDto>(`${base}/reports?from=${day}&to=${day}`)).body;
    const used = supplyValue(150, 18_000);
    expect(body.materials).toMatchObject({ used, unpriced: 0, stockValue: supplyValue(250, 18_000), suppliesSpent: 90_000 });
    expect(profitOf(body.totals)).toBe(-140_000);
    expect(profitAfterMaterials(body.totals, body.materials)).toBe(-50_000 - used);
    expect(await server.db.expense.count()).toBe(2);
  });

  test('stok tidak ikut ke pesanan', async () => {
    await make();
    const order = (await adminA.post(`${base}/orders`, draftFor(s))).body;
    expect(JSON.stringify(order)).not.toContain('Sabun');
  });
});

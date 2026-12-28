/** Pesanan online dan antar-jemput. */
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, beforeEach, expect, test } from 'vitest';
import type { AccessLinkDto, BookingDto, ChangesDto, CustomerDetailDto, MyDto, OrderDto, OrderResultDto, TrackDto, TripDto, TripResultDto } from '../shared/api';
import type { MyBookingInput, PublicBookingInput } from '../shared/schemas';
import { draftFor, metaOf, stageBody } from './fixtures';
import { PIN, seedShop, startServer, type Client, type Reply, type Seeded, type TestServer } from './harness';

let server: TestServer;
let s: Seeded;
let owner: Client;
let kasir: Client;
let adminB: Client;
let base: string;
const RULES = { pointsEvery: null, pointValue: 0, redeemMin: 0, bookingOpen: true, bookingPublic: true, tripFee: 10_000 };
const rini = { id: '', name: 'Bu Rini (contoh)', phone: '0812-0000-0001' };
const tomorrow = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta' }).format(new Date(Date.now() + 86_400_000));
beforeAll(async () => {
  server = await startServer();
});
afterAll(() => server.close());
beforeEach(async () => {
  await server.reset();
  s = await seedShop(server.db);
  owner = await server.signIn(s.owner);
  kasir = await server.signIn(s.adminA);
  adminB = await server.signIn(s.adminB);
  base = `/branches/${s.branchA}`;
  rini.id = randomUUID();
  await owner.put('/settings/rules', RULES);
});

const work = (over: Partial<MyBookingInput> = {}): MyBookingInput => ({ id: randomUUID(), speed: 'regular', items: [{ serviceId: s.kiloan, qtyCenti: null }], note: '', promoCode: null, pickup: true, delivery: true, address: 'Jl. Contoh 5', day: tomorrow(), slot: '08-11', ...over });
const form = (over: Partial<PublicBookingInput> = {}, ip?: string) => server.client(ip).post<{ token: string }>('/public/bookings', { ...work(), branchId: s.branchA, name: 'Tamu (contoh)', phone: '0812-0000-0077', ...over });
const order = async (over: object = {}): Promise<OrderDto> => (await kasir.post<OrderResultDto>(`${base}/orders`, draftFor(s, { customer: rini, ...over }))).body.order;
const account = async (): Promise<Client> => {
  await order();
  const { token } = (await kasir.post<AccessLinkDto>(`${base}/customers/${rini.id}/access-link`, {})).body;
  const phone = server.client();
  await phone.post('/activation', { token, pin: PIN.other });
  return phone;
};
const changes = async (since = 0) => (await kasir.get<ChangesDto>(`${base}/changes?since=${since}`)).body;
const bookingOf = async (id: string): Promise<BookingDto> => (await changes()).bookings.find((b) => b.id === id)!;
const accept = (id: string, over: object = {}, client = kasir) => client.post<TripResultDto>(`${base}/bookings/${id}/accept`, { customer: rini, day: tomorrow(), slot: '08-11', fee: 10_000, courierId: null, ...over });
const status = (trip: Pick<TripDto, 'id' | 'status'>, to: string, over: object = {}) => kasir.post<TripResultDto>(`${base}/trips/${trip.id}/status`, { eventId: randomUUID(), from: trip.status, to, note: '', ...over });
const codes = (replies: Reply[]) => replies.map((r) => r.code ?? 'ok').sort();

test('dari rumah sampai diantar kembali: jemput, timbang, siap, antar, dan ongkosnya ikut tertagih', async () => {
  const phone = await account();
  const input = work();
  await Promise.all([1, 2].map(() => phone.post('/my/bookings', input)));
  const my = (await phone.get<MyDto>('/my')).body;
  expect(my.bookings).toMatchObject([{ id: input.id, status: 'new', tripFee: 10_000, canCancel: true, items: [{ name: 'Cuci setrika', qtyCenti: null }] }]);
  expect(my.me.address).toBe('Jl. Contoh 5');

  const accepted = await Promise.all([accept(input.id, { customer: { id: rini.id }, courierId: s.adminA }), accept(input.id, { customer: { id: rini.id }, courierId: s.adminA }, owner)]);
  expect(codes(accepted)).toEqual(['ok', 'ok']);
  const [pickup, delivery] = accepted[0].body.trips;
  expect(accepted[0].body.trips).toMatchObject([{ kind: 'pickup', status: 'planned', day: tomorrow(), courierId: s.adminA, fee: 10_000 }, { kind: 'delivery', status: 'planned', day: null, fee: 10_000 }]);

  const onWay = (await status(pickup, 'on_way')).body.trips[0];
  expect((await phone.post(`/my/bookings/${input.id}/cancel`)).code).toBe('BOOKING_CLOSED');
  await status(onWay, 'done');
  expect((await status(delivery, 'on_way')).code).toBe('ORDER_NOT_READY');

  const booking = await bookingOf(input.id);
  const o = await order({ customer: { id: rini.id }, bookingId: input.id });
  expect(o).toMatchObject({ subtotal: 36_000, fee: 20_000, total: 56_000, track: booking.track });
  expect(await bookingOf(input.id)).toMatchObject({ status: 'done', orderId: o.id });
  expect((await kasir.post(`${base}/orders`, draftFor(s, { customer: { id: rini.id }, bookingId: input.id }))).code).toBe('BOOKING_CLOSED');
  // Link yang dipegang pelanggan sejak memesan sekarang menampilkan pesanannya.
  expect((await server.client().post<TrackDto>('/public/track', { token: booking.track })).body).toMatchObject({ order: { id: o.id, fee: 20_000 }, booking: null });

  await kasir.post(`${base}/orders/${o.id}/stage`, stageBody('received', 'ready'));
  const done = await status(delivery, 'done');
  expect(done.body).toMatchObject({ order: { stage: 'picked_up', total: 56_000 }, booking: { status: 'done' } });
  expect(done.body.trips.map((t) => t.status)).toEqual(['done', 'done']);
  expect((await phone.get<MyDto>('/my')).body).toMatchObject({ bookings: [], orders: [{}, { id: o.id, stage: 'picked_up' }] });
});

test('formulir umum: hanya bila dibuka Owner, dan isinya diperiksa', async () => {
  await owner.put('/settings/rules', { ...RULES, bookingPublic: false });
  expect((await form()).code).toBe('BOOKING_OFF');
  expect((await server.client().get('/public/shop')).body).toMatchObject({ name: 'Laundry Tes', bookingOpen: true, bookingPublic: false });
  await owner.put('/settings/rules', RULES);
  const ip = () => `198.51.100.${Math.floor(Math.random() * 250)}`;
  expect((await form({ address: '' }, ip())).code).toBe('VALIDATION');
  expect((await form({ day: '2020-01-01' }, ip())).code).toBe('SLOT_CLOSED');
  expect((await form({ items: [{ serviceId: randomUUID(), qtyCenti: 100 }] }, ip())).code).toBe('SERVICE_NOT_FOUND');
  expect((await form({ speed: 'express', items: [{ serviceId: s.carpet, qtyCenti: 100 }] }, ip())).code).toBe('EXPRESS_NOT_AVAILABLE');
  expect((await form({ promoCode: 'NGARANG' }, ip())).code).toBe('PROMO_NOT_FOUND');
  expect((await form({ branchId: randomUUID() }, ip())).code).toBe('NOT_FOUND');
  expect((await form({ name: '<b>x</b>\u202e' }, ip())).code).toBe('VALIDATION');
  expect(await server.db.booking.count()).toBe(0);
});

test('formulir umum tidak bisa dipakai membanjiri toko', async () => {
  // Satu nomor: tiga permintaan terbuka.
  for (let i = 0; i < 3; i++) expect((await form({}, `198.51.100.${i}`)).status).toBe(201);
  expect((await form({ phone: '+62 812 0000 0077' }, '198.51.100.9')).code).toBe('BOOKING_LIMIT');
  // Satu alamat: sepuluh kiriman per jam, berhasil atau tidak.
  const replies = [];
  for (let i = 0; i < 11; i++) replies.push(await form({ phone: `0812-0000-01${10 + i}` }, '203.0.113.50'));
  expect(replies.slice(0, 10).every((r) => r.status === 201)).toBe(true);
  expect(replies[10].code).toBe('TOO_MANY_ATTEMPTS');
  // Banyak alamat sekaligus: satu cabang empat puluh per jam.
  let refused = 0;
  for (let i = 0; i < 40; i++) if ((await form({ phone: `0813-0000-01${10 + i}` }, `192.0.2.${i}`)).code === 'TOO_MANY_ATTEMPTS') refused++;
  expect(refused).toBeGreaterThan(5);
  expect(await server.db.booking.count()).toBeLessThanOrEqual(41);
  // Pelanggan yang punya akun tidak ikut terhalang.
  const phone = await account();
  expect((await phone.post('/my/bookings', work())).status).toBe(200);
});

test('akun: paling banyak tiga permintaan terbuka, dan membatalkan membebaskannya', async () => {
  const phone = await account();
  const sent = [work(), work(), work()];
  for (const b of sent) expect((await phone.post('/my/bookings', b)).status).toBe(200);
  expect((await phone.post('/my/bookings', work())).code).toBe('BOOKING_LIMIT');
  const my = (await phone.post<MyDto>(`/my/bookings/${sent[0].id}/cancel`)).body;
  expect(my.bookings.find((b) => b.id === sent[0].id)).toMatchObject({ status: 'cancelled', canCancel: false });
  expect((await phone.post('/my/bookings', work())).status).toBe(200);
  // Kiriman umum atas nomor yang sama tidak menghabiskan jatah akunnya, dan tidak bisa dibatalkan dari sana.
  await phone.post(`/my/bookings/${sent[1].id}/cancel`);
  await form({ phone: rini.phone });
  expect((await phone.post('/my/bookings', work())).status).toBe(200);
  await owner.put('/settings/rules', { ...RULES, bookingOpen: false });
  expect((await phone.post('/my/bookings', work())).code).toBe('BOOKING_OFF');
});

test('link permintaan umum: bisa dibatalkan selama belum ditanggapi, dan tidak membocorkan pemilik nomornya', async () => {
  await order();
  const { token } = (await form({ phone: rini.phone, name: 'Penebak (contoh)' })).body;
  const ask = (path: string) => server.client().post<TrackDto>(path, { token });
  expect((await ask('/public/track')).body).toMatchObject({ customerName: 'Penebak (contoh)', booking: { status: 'new', address: '', canCancel: true } });
  const [{ id }] = (await changes()).bookings;
  await accept(id, { customer: { id: rini.id } });
  expect((await ask('/public/track/cancel')).code).toBe('BOOKING_CLOSED');
  await order({ customer: { id: rini.id }, bookingId: id });
  const seen = (await ask('/public/track')).body;
  expect(seen).toMatchObject({ customerName: 'Penebak (contoh)', order: { total: 56_000 } });
  expect(JSON.stringify(seen)).not.toContain(rini.name);

  const other = (await form({ phone: '0812-0000-0078' })).body.token;
  const cancelled = await server.client().post<TrackDto>('/public/track/cancel', { token: other });
  expect(cancelled.body.booking).toMatchObject({ status: 'cancelled', canCancel: false });
});

test('staf bisa mencabut link sebelum timbang dan kiriman ulang tidak menghidupkan link lama', async () => {
  const id = randomUUID();
  const { token } = (await form({ id })).body;
  const track = (token: string) => server.client().post('/public/track', { token });
  const change = (on: boolean, client = kasir) => client.post<TripResultDto>(`${base}/bookings/${id}/track`, { on, eventId: randomUUID() });
  expect((await change(false, adminB)).code).toBe('NOT_FOUND');
  expect((await track(token)).status).toBe(200);
  expect((await change(false)).body.booking?.track).toBeNull();
  expect((await track(token)).code).toBe('LINK_INVALID');
  expect((await form({ id })).code).toBe('LINK_INVALID');
  const other = (await change(true)).body.booking!.track!;
  expect(other).not.toBe(token);
  expect((await track(other)).status).toBe(200);
  expect((await form({ id })).code).toBe('LINK_INVALID');
  await change(false);
  const weighed = await order({ bookingId: id });
  expect(weighed.track).toBeNull();
  expect((await track(other)).code).toBe('LINK_INVALID');
  expect((await change(true)).code).toBe('BOOKING_CLOSED');
});

test('menolak dan membatalkan: jemputannya ikut batal, dan pelanggan membaca alasannya', async () => {
  const phone = await account();
  const [a, b] = [work(), work()];
  for (const input of [a, b]) await phone.post('/my/bookings', input);
  const close = (id: string, client = kasir) => client.post<TripResultDto>(`${base}/bookings/${id}/close`, { reason: 'di luar jangkauan' });
  expect((await close(a.id)).body.booking).toMatchObject({ status: 'rejected', reason: 'di luar jangkauan' });
  await accept(b.id, { customer: { id: rini.id } });
  const closed = (await close(b.id)).body;
  expect(closed.booking).toMatchObject({ status: 'cancelled' });
  expect(closed.trips.map((t) => t.status)).toEqual(['cancelled', 'cancelled']);
  expect((await accept(b.id, { customer: { id: rini.id } })).code).toBe('BOOKING_CLOSED');
  expect((await phone.get<MyDto>('/my')).body.bookings.map((x) => x.reason)).toEqual(['di luar jangkauan', 'di luar jangkauan']);
});

test('permintaan lewat akun tidak bisa dialihkan ke pelanggan lain; cabang lain tidak melihat apa pun', async () => {
  const phone = await account();
  const input = work();
  await phone.post('/my/bookings', input);
  const orang = { id: randomUUID(), name: 'Orang lain (contoh)', phone: '0812-0000-0005' };
  expect((await accept(input.id, { customer: orang })).code).toBe('VALIDATION');
  expect((await kasir.post(`${base}/orders`, draftFor(s, { customer: orang, bookingId: input.id }))).code).toBe('VALIDATION');
  const inB = `/branches/${s.branchB}`;
  expect((await adminB.get(`${inB}/bookings/${input.id}`)).code).toBe('NOT_FOUND');
  expect((await adminB.post(`${inB}/bookings/${input.id}/close`, { reason: '' })).code).toBe('NOT_FOUND');
  expect((await adminB.get<ChangesDto>(`${inB}/changes?since=0`)).body).toMatchObject({ bookings: [], trips: [] });
  // Kurir harus staf aktif di cabang ini.
  expect((await accept(input.id, { customer: { id: rini.id }, courierId: s.adminB })).code).toBe('VALIDATION');
  expect((await accept(input.id, { customer: { id: rini.id }, courierId: s.customerAccount })).code).toBe('VALIDATION');
});

test('staf mencatat pesanan lewat telepon: langsung diterima dan terjadwal', async () => {
  const input = { ...work({ delivery: false }), customer: rini, fee: 5_000, courierId: s.owner };
  const replies = await Promise.all([1, 2].map(() => kasir.post<TripResultDto>(`${base}/bookings`, input)));
  expect(replies.map((r) => r.status)).toEqual([201, 201]);
  expect(replies[0].body).toMatchObject({ booking: { status: 'accepted', source: 'staff', customerId: rini.id, handledBy: 'admin.a' }, trips: [{ kind: 'pickup', fee: 5_000, address: 'Jl. Contoh 5' }] });
  expect(await server.db.booking.count()).toBe(1);
});

test('antaran yang diminta pelanggan baru ditagih setelah disetujui; antaran batal menghapus ongkosnya', async () => {
  const phone = await account();
  const o = await order({ customer: { id: rini.id } });
  const wish = { id: randomUUID(), address: 'Jl. Baru 9', day: tomorrow(), slot: '14-17' };
  await phone.post(`/my/orders/${o.id}/delivery`, wish);
  await phone.post(`/my/orders/${o.id}/delivery`, wish);
  const read = async () => (await kasir.get<OrderResultDto>(`${base}/orders/${o.id}`)).body.order;
  expect(await read()).toMatchObject({ fee: 0, total: 36_000 });
  expect((await phone.post(`/my/orders/${o.id}/delivery`, { ...wish, id: randomUUID() })).code).toBe('TRIP_OPEN');

  const plan = (over: object = {}) => ({ baseVersion: 1, address: 'Jl. Baru 9', day: tomorrow(), slot: '14-17', fee: 8_000, note: '', courierId: null, ...over });
  const approved = await kasir.put<TripResultDto>(`${base}/trips/${wish.id}`, plan());
  expect(approved.body).toMatchObject({ trips: [{ status: 'planned', fee: 8_000 }], order: { fee: 8_000, total: 44_000 } });
  expect((await kasir.put(`${base}/trips/${wish.id}`, plan())).code).toBe('STALE');
  expect((await phone.post(`/my/trips/${wish.id}/cancel`)).code).toBe('TRIP_CLOSED');
  await status({ id: wish.id, status: 'planned' }, 'cancelled');
  expect(await read()).toMatchObject({ fee: 0, total: 36_000 });
  expect((await read()).events.filter((e) => e.kind === 'details_edited').map((e) => e.data)).toEqual([{ total: [36_000, 44_000] }, { total: [44_000, 36_000] }]);

  const again = { ...wish, id: randomUUID() };
  await phone.post(`/my/orders/${o.id}/delivery`, again);
  expect((await phone.post<MyDto>(`/my/trips/${again.id}/cancel`)).body.orders.find((x) => x.id === o.id)!.trips).toEqual([]);
});

test('dua kurir menekan bersamaan, dan kiriman ulang dari HP yang sempat offline: satu perpindahan', async () => {
  const o = await order();
  await kasir.post(`${base}/orders/${o.id}/stage`, stageBody('received', 'ready'));
  const trip = { id: randomUUID(), orderId: o.id, address: 'Jl. A', day: null, slot: null, fee: 7_000, note: '', courierId: s.adminA };
  await Promise.all([1, 2].map(() => kasir.post(`${base}/trips`, trip)));
  expect(await server.db.trip.count()).toBe(1);
  const event = { eventId: randomUUID(), from: 'planned', to: 'done', note: 'dititip satpam', meta: metaOf(s.adminA, 20) };
  const send = () => kasir.post<TripResultDto>(`${base}/trips/${trip.id}/status`, { ...event, meta: metaOf(s.adminA, 20) });
  expect(codes(await Promise.all([send(), send(), status({ id: trip.id, status: 'planned' }, 'done')]))).toEqual(['ok', 'ok', 'ok']);
  const { trips, order: after } = (await send()).body;
  expect(trips[0].events.filter((e) => e.status === 'done')).toHaveLength(1);
  expect(after).toMatchObject({ stage: 'picked_up', fee: 7_000, total: 43_000 });
  expect((await status({ id: trip.id, status: 'done' }, 'cancelled')).code).toBe('TRIP_CLOSED');
});

test('cucian diambil sendiri atau pesanannya batal: antaran yang menunggu ikut batal', async () => {
  const [a, b] = [await order(), await order()];
  for (const o of [a, b]) await kasir.post(`${base}/trips`, { id: randomUUID(), orderId: o.id, address: 'Jl. A', day: null, slot: null, fee: 7_000, note: '', courierId: null });
  const taken = (await kasir.post<OrderResultDto>(`${base}/orders/${a.id}/stage`, stageBody('received', 'picked_up'))).body.order;
  expect(taken).toMatchObject({ fee: 0, total: 36_000 });
  await kasir.post(`${base}/orders/${b.id}/cancel`, { eventId: randomUUID(), reason: '' });
  expect((await changes()).trips.map((t) => t.status)).toEqual(['cancelled', 'cancelled']);
  expect((await kasir.post(`${base}/trips`, { id: randomUUID(), orderId: b.id, address: 'Jl. A', day: null, slot: null, fee: 0, note: '', courierId: null })).code).toBe('ORDER_CLOSED');
});

test('jemputan gagal bisa dijadwalkan ulang; cucian yang akhirnya diantar sendiri tidak kena ongkos jemput', async () => {
  const phone = await account();
  const input = work({ delivery: false });
  await phone.post('/my/bookings', input);
  const [trip] = (await accept(input.id, { customer: { id: rini.id } })).body.trips;
  const failed = (await status((await status(trip, 'on_way')).body.trips[0], 'failed', { note: 'rumah kosong' })).body.trips[0];
  expect(failed).toMatchObject({ status: 'failed' });
  const o = await order({ customer: { id: rini.id }, bookingId: input.id });
  expect(o).toMatchObject({ fee: 0, total: 36_000 });
  expect((await changes()).trips).toMatchObject([{ status: 'cancelled', orderId: o.id }]);
});

test('titik rumah ikut ke kurir hanya bila alamatnya sama, dan tidak ikut ke link lacak', async () => {
  const phone = await account();
  const pin = { lat: -5.14766549, lng: 119.4327316 };
  const rounded = { lat: -5.147665, lng: 119.432732 };
  expect((await phone.post('/my/place', { lat: 91, lng: 0 })).code).toBe('VALIDATION');
  expect((await phone.post('/my/place', { lat: 1, lng: null })).code).toBe('VALIDATION');
  expect((await phone.post<MyDto>('/my/place', pin)).body.me).toMatchObject({ address: '', pin: rounded });

  const home = work();
  await phone.post('/my/bookings', home);
  expect((await phone.get<MyDto>('/my')).body.me).toMatchObject({ address: 'Jl. Contoh 5', pin: rounded });
  const accepted = await accept(home.id, { customer: { id: rini.id } });
  expect(accepted.body.booking?.pin).toEqual(rounded);
  expect(accepted.body.trips.every((t) => t.pin?.lat === rounded.lat && t.pin.lng === rounded.lng)).toBe(true);

  const seen = (await server.client().post<TrackDto>('/public/track', { token: accepted.body.booking!.track })).body;
  expect(seen.booking?.address).toBe('');
  const dumped = JSON.stringify(seen);
  expect(dumped).not.toContain('-5.147665');
  expect(dumped).not.toContain('119.432732');

  const other = work({ address: 'Jl. Lain 9' });
  await phone.post('/my/bookings', other);
  expect((await phone.get<MyDto>('/my')).body.me).toMatchObject({ address: 'Jl. Contoh 5', pin: rounded });
  const elsewhere = await accept(other.id, { customer: { id: rini.id } });
  expect(elsewhere.body.booking?.pin).toBeNull();
  expect(elsewhere.body.trips.every((t) => t.pin === null)).toBe(true);

  const pickup = accepted.body.trips[0];
  const plan = (version: number, address: string) => ({ baseVersion: version, address, day: pickup.day, slot: pickup.slot, fee: pickup.fee, note: '', courierId: null });
  const moved = await kasir.put<TripResultDto>(`${base}/trips/${pickup.id}`, plan(pickup.version, 'Jl. Sekali 2'));
  expect(moved.body.trips.find((t) => t.id === pickup.id)?.pin).toBeNull();
  const back = await kasir.put<TripResultDto>(`${base}/trips/${pickup.id}`, plan(pickup.version + 1, 'Jl. Contoh 5'));
  expect(back.body.trips.find((t) => t.id === pickup.id)?.pin).toEqual(rounded);

  expect((await phone.post<MyDto>('/my/place', { lat: null, lng: null })).body.me.pin).toBeNull();
  expect((await changes()).trips.find((t) => t.id === pickup.id)?.pin).toBeNull();
  await phone.post('/my/place', pin);
  expect((await changes()).trips.find((t) => t.id === pickup.id)?.pin).toEqual(rounded);

  const detail = await kasir.put<CustomerDetailDto>(`${base}/customers/${rini.id}`, { name: rini.name, phone: rini.phone, address: 'Jl. Pindah 1' });
  expect(detail.body.customer.pin).toBeNull();
  expect((await changes()).trips.find((t) => t.id === pickup.id)?.pin).toEqual(rounded);
});

test('perangkat staf menerima permintaan dan perjalanan lewat kursor yang sama', async () => {
  const { rev } = await changes();
  await form();
  const after = await changes(rev);
  expect(after.bookings).toHaveLength(1);
  await accept(after.bookings[0].id);
  const next = await changes(after.rev);
  expect(next).toMatchObject({ bookings: [{ status: 'accepted' }], customers: [{ id: rini.id, address: 'Jl. Contoh 5' }] });
  expect(next.trips).toHaveLength(2);
  expect((await changes(next.rev)).trips).toEqual([]);
});

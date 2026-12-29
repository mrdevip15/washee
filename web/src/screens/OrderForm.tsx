import ArrowForward from '@mui/icons-material/ArrowForward';
import Check from '@mui/icons-material/Check';
import AccessTime from '@mui/icons-material/AccessTime';
import ChevronRight from '@mui/icons-material/ChevronRight';
import PersonOutlineOutlined from '@mui/icons-material/PersonOutlineOutlined';
import PhotoCamera from '@mui/icons-material/PhotoCamera';
import PhotoCameraOutlined from '@mui/icons-material/PhotoCameraOutlined';
import Payments from '@mui/icons-material/Payments';
import QrCode2 from '@mui/icons-material/QrCode2';
import Wallet from '@mui/icons-material/Wallet';
import { Alert, Box, Button, FormControlLabel, MenuItem, Stack, Switch, TextField, ToggleButton, ToggleButtonGroup, Typography, useMediaQuery } from '@mui/material';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import type { BookingDto, CustomerDto, OrderDto } from '../../../shared/api';
import { bestCover, bookingFee, chargeOf, promoProblem } from '../../../shared/charge';
import { dayOf } from '../../../shared/days';
import { countPieces, EMPTY_CONTENTS, GARMENTS, ORDER_INTENTS, QRIS_WHEN, SPEEDS, type Contents, type Garment, type OrderIntent, type QrisWhen, type Speed, type Unit } from '../../../shared/domain';
import { localName } from '../../../shared/i18n';
import { chargeRows } from '../../../shared/nota';
import { isPhone, phoneKey } from '../../../shared/phone';
import { dueFrom, parseQty, priceLines, sameWork } from '../../../shared/pricing';
import { failedWith } from '../lib/api';
import { newId } from '../lib/id';
import { useLand } from '../lib/layout';
import { still } from '../lib/motion';
import { replace, useLeaveGuard } from '../lib/router';
import { tab } from '../lib/storage';
import type { OpOf } from '../offline/ops';
import { deviceDb, useSession } from '../state/app';
import { useLanguage } from '../state/language';
import { useToast } from '../state/toast';
import { Block, ConfirmDialog, Dock, Facts, LeaveDialog, PageHead, Row as MenuRow, Sheet, StepBar, Tip } from '../ui/common';
import { CustomerPicker, CustomerStep, isWhoReady, type Who } from '../ui/CustomerPicker';
import { useDisplay } from '../ui/display';
import { LandHead } from '../ui/LandHead';
import { useOrderName } from '../ui/orderName';
import { PhotoDrafts, photoOp, type DraftPhoto } from '../ui/Photos';
import { serviceIcon } from '../ui/serviceIcon';
import { Stepper } from '../ui/Stepper';

const STEP: Record<Unit, number> = { kg: 50, item: 100, m2: 100 };
const MAX_PIECES = 999;

interface Row {
  id: string;
  name: string;
  unit: Unit;
  /** Null = layanan ini tidak menerima kecepatan yang dipilih. */
  offer: { price: number; hours: number; kept: boolean } | null;
}

/** Pemilik permintaan online: dari buku pelanggan bila sudah dicocokkan, atau nomornya sudah dikenal di perangkat ini. */
const bookedBy = (booking: BookingDto, find: (id: string) => CustomerDto | undefined, nearby: CustomerDto[]): CustomerDto | undefined => {
  const { customerId: id, name, phone, address } = booking;
  if (!id) return nearby.find((c) => phoneKey(c.phone) === phoneKey(phone));
  return find(id) ?? { id, name, phone, address, pin: booking.pin, balance: 0, points: 0, pointHold: 0, packages: [], lastOrderAt: null };
};

/** Satu bagian bernomor di tablet mendatar, dengan kesalahannya tepat di bawah judulnya. */
function Part({ n, title, problem, children }: { n?: number; title: string; problem?: ReactNode; children: ReactNode }) {
  return (
    <section className="part" data-problem={problem ? '' : undefined}>
      <h2>
        {n && <i>{n}</i>}
        {title}
      </h2>
      {problem}
      {children}
    </section>
  );
}

export function OrderForm({ editing, customerId, booking }: { editing?: OrderDto; customerId?: string; booking?: BookingDto }) {
  const { boot, branch, customers: nearby, customer: findCustomer, trips, f, now, online, save: send, refresh } = useSession();
  const { t, lang } = useLanguage();
  const { notify, notifyError } = useToast();
  const nameOf = useOrderName();
  const side = useMediaQuery('(min-width:700px)');
  const land = useLand();
  const { tags } = useDisplay();
  const decimal = lang === 'id' ? ',' : '.';
  const showQty = (centi: number) => (centi ? String(centi / 100).replace('.', decimal) : '');

  // ID dibuat sekali per formulir: menekan Simpan lagi setelah sambungan putus tidak menggandakan pesanan.
  const [ids] = useState(() => ({ order: newId(), customer: newId() }));
  // Versi yang dibuka pertama kali; perubahan dari perangkat lain sesudahnya ditolak server, bukan ditimpa.
  const [before] = useState(editing);

  const [who, setWho] = useState<Who>(() => {
    const customer = (booking ? bookedBy(booking, findCustomer, nearby) : findCustomer(before?.customerId ?? customerId ?? '')) ?? null;
    return { customer, isNew: !!booking && !customer, name: booking?.name ?? '', phone: booking?.phone ?? '' };
  });
  const { customer, isNew, name, phone } = who;
  /** Orang baru yang masih diketik di lembarnya, di layar yang memakai langkah. */
  const [draft, setDraft] = useState<Who | null>(null);
  /** Kartu pelanggan di tablet mendatar sedang dibuka untuk diganti. */
  const [swap, setSwap] = useState<'open' | 'done' | null>(null);
  const card = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (swap === 'done') card.current?.focus();
  }, [swap]);
  const [speed, setSpeed] = useState<Speed>(before?.speed ?? booking?.speed ?? 'regular');
  const [qty, setQty] = useState<Record<string, string>>(() => Object.fromEntries((before?.lines ?? []).map((l) => [l.serviceId, showQty(l.qtyCenti)])));
  const [contents, setContents] = useState<Contents>(before?.contents ?? EMPTY_CONTENTS);
  const [note, setNote] = useState(before?.note ?? booking?.note ?? '');
  const [usePackage, setUsePackage] = useState(!before || before.cover.length > 0);
  const [promo, setPromo] = useState(before?.promoCode ?? booking?.promoCode ?? '');
  const [method, setMethod] = useState<OrderIntent>('cash');
  // Selama belum dipilih sendiri: QRIS biasanya langsung dibayar, tunai biasanya saat diambil.
  const [when, setWhen] = useState<QrisWhen | null>(null);
  const payWhen = when ?? (method === 'qris' ? 'now' : 'later');
  // Di HP formulirnya dibagi tiga langkah. Mengubah pesanan tetap satu halaman, karena yang diubah biasanya satu hal.
  const steps = !side && !before;
  const [step, setStep] = useState(() => (isWhoReady(who) ? 1 : 0));
  const [extras, setExtras] = useState(false);
  /** Total sebelum harganya diperbarui server; pertanyaannya terbuka selama ini terisi. */
  const [oldTotal, setOldTotal] = useState<number | null>(null);
  const [shakes, setShakes] = useState(0);
  const [photos, setPhotos] = useState<DraftPhoto[]>([]);
  const [tried, setTried] = useState(false);
  const [busy, setBusy] = useState(false);

  // Layanan yang ditawarkan, ditambah layanan lama yang memang ada di pesanan ini.
  const rows: Row[] = boot.services
    .filter((s) => s.active || before?.lines.some((l) => l.serviceId === s.id))
    .map((s) => {
      const kept = before?.speed === speed ? before.lines.find((l) => l.serviceId === s.id) : undefined;
      const price = speed === 'express' ? s.priceExpress : s.priceRegular;
      const hours = speed === 'express' ? s.hoursExpress : s.hoursRegular;
      return {
        id: s.id,
        name: localName(kept ?? s, lang),
        unit: kept?.unit ?? s.unit,
        offer: kept ? { price: kept.price, hours: kept.hours, kept: kept.price !== price } : price === null || hours === null ? null : { price, hours, kept: false },
      };
    });

  const centi = (id: string) => (qty[id] ? parseQty(qty[id]) : 0);
  const badQty = (row: Row) => {
    const n = centi(row.id);
    return n === null || (row.unit === 'item' && n % 100 !== 0);
  };
  const input = rows.map((r) => ({ serviceId: r.id, qtyCenti: centi(r.id) ?? 0 })).filter((l) => l.qtyCenti > 0);
  const wrongQty = rows.find(badQty);
  const noExpress = rows.find((r) => !r.offer && (centi(r.id) ?? 0) > 0);

  // Pratinjau dengan hitungan yang sama seperti server; server tetap menghitung ulang.
  const priced = priceLines(wrongQty || noExpress ? input.filter((l) => l.serviceId !== wrongQty?.id && l.serviceId !== noExpress?.id) : input, speed, boot.services, before);
  const lines = priced.ok ? priced.lines : [];
  // Paket dan promo dihitung dengan rumus server, dari salinan pelanggan di perangkat ini.
  const owner = isNew ? null : customer;
  const best = owner ? bestCover(lines, speed, owner.packages, now, before && owner.id === before.customerId ? before.cover : []) : [];
  const cover = usePackage ? best : [];
  const rule = promo ? boot.promos.find((p) => p.code === promo) : undefined;
  const worth = chargeOf(lines, { cover }).total;
  const today = dayOf(now, branch.timezone);
  // Promo yang sudah menempel tetap berlaku walau kemudian berakhir, asal nilai minimumnya terpenuhi.
  const keptPromo = !!rule && promo === before?.promoCode;
  const promoError = !promo ? null : !rule ? 'PROMO_NOT_FOUND' : keptPromo ? (worth < rule.minSpend ? 'PROMO_MIN_SPEND' : null) : promoProblem(rule, today, worth);
  const offered = boot.promos.filter((p) => p.code === before?.promoCode || promoProblem(p, today, Infinity) === null);
  const fee = before?.fee ?? (booking ? bookingFee(booking, trips.filter((x) => x.bookingId === booking.id)) : 0);
  const charge = chargeOf(lines, { cover, promo: promoError ? null : rule, fee });
  const { total } = charge;
  const [startCover] = useState(() => JSON.stringify(cover));
  const dueAt = before && sameWork(before, { speed, lines }) ? before.dueAt : dueFrom(before ? new Date(before.receivedAt) : now, lines).toISOString();
  const pieces = countPieces(contents);

  const whoError = !customer && !isNew ? t.orderForm.errCustomer : isNew && (!name.trim() || !isPhone(phone)) ? t.orderForm.errNewCustomer : null;
  const workError = wrongQty ? t.orderForm.errQty(wrongQty.name) : noExpress ? t.orderForm.errExpress(noExpress.name) : input.length === 0 ? t.orderForm.errService : !priced.ok ? t.errors[priced.error] : null;
  const error = whoError ?? workError ?? (promoError ? t.errors[promoError] : null);
  // Total di bawah uang yang sudah dibayar boleh, asal kasir tahu kelebihannya harus dikembalikan.
  const excess = before ? Math.max(0, before.paid - total) : 0;

  const setCount = (g: Garment, n: number) => setContents((c) => ({ ...c, [g]: Math.min(MAX_PIECES, Math.max(0, n)) }));
  const bump = (row: Row, direction: 1 | -1) => {
    const next = Math.min(999_900, Math.max(0, (centi(row.id) ?? 0) + direction * STEP[row.unit]));
    setQty((q) => ({ ...q, [row.id]: showQty(next) }));
  };

  const dirty = before
    ? isNew || customer?.id !== before.customerId || note !== before.note || promo !== (before.promoCode ?? '') || JSON.stringify(cover) !== startCover || JSON.stringify(contents) !== JSON.stringify(before.contents) || !sameWork(before, { speed, lines })
    : input.length > 0 || pieces > 0 || photos.length > 0 || (!booking && (!!name || !!phone || !!note || (!!customer && customer.id !== customerId)));
  const guard = useLeaveGuard(dirty);
  // Layar diputar di tengah mengisi: isian pelanggan pindah antara lembar langkah dan formulir satu halaman.
  const wasSteps = useRef(steps);
  useEffect(() => {
    if (wasSteps.current === steps) return;
    wasSteps.current = steps;
    if (!steps && draft) {
      setWho(draft);
      setDraft(null);
    } else if (steps) {
      if (isWhoReady(who)) setStep((at) => Math.max(1, at));
      else if (isNew && (name || phone)) setDraft(who);
    }
  }, [steps, draft, who, isNew, name, phone]);
  const goStep = (next: number) => {
    setTried(false);
    setStep(next);
    window.scrollTo(0, 0);
  };
  // Tombol Kembali HP mundur satu langkah dulu; baru dari langkah pertama ia menutup formulirnya.
  const stepBack = steps && step > 0 && guard.target !== null;
  useEffect(() => {
    if (!stepBack) return;
    guard.stay();
    goStep(step - 1);
  }, [stepBack, guard, step]);
  const opened = async (id: string, queued: boolean) => {
    const saved = await deviceDb.orders.get(id);
    // Pesanan baru diterangkan di layar "tersimpan", jadi tidak diulang di sini.
    if (before) notify(queued ? t.sync.savedHere : t.orderForm.saved(nameOf({ id, tagNo: saved?.tagNo ?? before.tagNo, customerId: saved?.customerId ?? before.customerId })));
    guard.release();
    replace(`/order/${id}`);
  };

  const save = async () => {
    setTried(true);
    if (error && land) setShakes((n) => n + 1);
    if (error || busy) return;
    // Tidak ada yang berubah, jadi tidak ada yang perlu dikirim.
    if (before && !dirty) return replace(`/order/${before.id}`);
    setBusy(true);
    const person = isNew ? { id: ids.customer, name: name.trim(), phone: phone.trim() } : customer!;
    const work = { customer: isNew ? person : { id: person.id }, speed, lines: input, contents, note: note.trim(), expectedTotal: total - fee };
    const view = { customer: { id: person.id, name: person.name, phone: person.phone }, lines, dueAt, charge };
    try {
      if (before) {
        const op: OpOf<'update'>['body'] = { baseEdit: before.editRev, ...work, cover, promoCode: promo || null, ...(excess ? { allowExcess: true } : {}) };
        const { queued } = await send({ orderId: before.id, op: { kind: 'update', body: op, view } });
        return await opened(before.id, queued);
      }
      // Cara bayar tidak mencatat uang. Lunas hanya lewat tombol Bayar, setelah dana benar-benar masuk.
      const intent = { method, ...(method === 'qris' ? { when: payWhen } : {}) };
      const extra = { ...(cover.length ? { cover } : {}), ...(promo ? { promoCode: promo } : {}), ...(booking ? { bookingId: booking.id } : {}) };
      const { queued } = await send(
        { orderId: ids.order, id: ids.order, op: { kind: 'create', body: { id: ids.order, ...work, ...extra, payment: null, intent }, view, configRev: boot.shop.configRev } },
        ...photos.map((p) => photoOp(ids.order, p)),
      );
      tab.set('fresh', ids.order);
      // QRIS ditampilkan dari pesanannya sendiri; tunai dan saldo membuka lembar bayar sekali.
      tab.set('fresh-pay', method !== 'qris' && payWhen === 'now' && total > 0 ? method : null);
      return await opened(ids.order, queued);
    } catch (failure) {
      if (failedWith(failure, 'STALE')) notify(t.orderForm.stale, 'error');
      else if (failedWith(failure, 'PRICE_CHANGED')) setOldTotal(total);
      else notifyError(failure);
      if (failedWith(failure, 'PRICE_CHANGED', 'SERVICE_INACTIVE', 'SERVICE_NOT_FOUND', 'EXPRESS_NOT_AVAILABLE', 'STALE', 'ORDER_CLOSED', 'PACKAGE_TOO_LOW', 'BALANCE_TOO_LOW', 'BOOKING_CLOSED', 'PROMO_NOT_ACTIVE')) await refresh().catch(() => {});
    }
    setBusy(false);
  };

  // Di tablet mendatar tiap kesalahan ada di bagiannya sendiri, jadi yang pertama dibawa ke layar.
  const form = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (shakes) form.current?.querySelector('[data-problem]')?.scrollIntoView({ block: 'center', behavior: still() ? 'auto' : 'smooth' });
  }, [shakes]);
  const errorBar = (text: string | null) =>
    tried &&
    text && (
      <Alert key={shakes} severity="error" className="shake" sx={{ mb: 1.5 }}>
        {text}
      </Alert>
    );
  const speedPicker = (
    <ToggleButtonGroup exclusive fullWidth value={speed} onChange={(_, v: Speed | null) => v && setSpeed(v)} aria-label={t.orderForm.speed}>
      {SPEEDS.map((s) => (
        <ToggleButton key={s} value={s}>
          {t.speeds[s]}
        </ToggleButton>
      ))}
    </ToggleButtonGroup>
  );
  const servicePicker = (
    <Box className="cards">
      {rows.map((r) => {
        const used = (centi(r.id) ?? 1) > 0;
        const wrong = badQty(r) || (!r.offer && used);
        const asked = booking?.items.find((i) => i.serviceId === r.id);
        return (
          <div key={r.id} className={`pick-row${wrong ? ' wrong' : used ? ' on' : ''}`}>
            <span className="row-icon">{serviceIcon(r)}</span>
            <span className="row-text">
              <span className="row-title">{r.name}</span>
              <span className="row-sub" style={!r.offer && used ? { color: '#b3261e' } : undefined}>
                {r.offer ? t.service.per(f.money(r.offer.price), t.units[r.unit]) : t.orderForm.noExpress}
              </span>
              {asked && (
                <span className="row-sub">
                  <b>{asked.qtyCenti ? t.orderForm.asked(`${f.qty(asked.qtyCenti)} ${t.units[r.unit]}`) : t.orderForm.askedUnknown}</b>
                </span>
              )}
              {r.offer?.kept && <span className="row-sub">{t.orderForm.keptPrice}</span>}
            </span>
            {(r.offer || used) && (
              <Stepper
                name={r.name}
                value={qty[r.id] ?? ''}
                empty={!used}
                unit={t.units[r.unit]}
                inputMode={r.unit === 'item' ? 'numeric' : 'decimal'}
                error={wrong}
                onType={(text) => setQty((q) => ({ ...q, [r.id]: text.replace(/[^\d.,]/g, '').slice(0, 7) }))}
                onBump={(direction) => bump(r, direction)}
              />
            )}
          </div>
        );
      })}
    </Box>
  );
  const extrasPart = (
    <>
      <Block title={t.orderForm.contents}>
        <Typography color="textSecondary" sx={{ mb: 1, fontSize: '0.8125rem' }}>
          {t.orderForm.contentsHint}
        </Typography>
        <Box sx={{ border: 1, borderColor: pieces ? 'primary.main' : 'divider', borderRadius: 2, bgcolor: 'background.paper', pl: 1.75, pr: 0.75, py: 0.5 }}>
          {GARMENTS.map((g) => (
            <Box key={g} sx={{ display: 'flex', alignItems: 'center', gap: 1, minHeight: 52 }}>
              <Typography sx={{ fontWeight: 700, minWidth: 0 }}>{t.garments[g]}</Typography>
              <Stepper
                name={t.garments[g]}
                value={contents[g] ? String(contents[g]) : ''}
                empty={!contents[g]}
                inputMode="numeric"
                onType={(text) => setCount(g, Number(text.replace(/\D/g, '')))}
                onBump={(direction) => setCount(g, contents[g] + direction)}
              />
            </Box>
          ))}
          {contents.others > 0 && (
            <TextField
              label={t.orderForm.othersNote}
              placeholder={t.orderForm.othersExample}
              value={contents.othersNote}
              onChange={(e) => setContents((c) => ({ ...c, othersNote: e.target.value }))}
              fullWidth
              sx={{ my: 1, pr: 1 }}
              slotProps={{ htmlInput: { maxLength: 100 } }}
            />
          )}
          <Box sx={{ display: 'flex', justifyContent: 'space-between', borderTop: '2px dashed', borderColor: 'divider', py: 1.25, pr: 1, mt: 0.5 }} aria-live="polite">
            <Typography sx={{ fontWeight: 800 }}>{t.orderForm.total}</Typography>
            <Typography sx={{ fontWeight: 800 }}>{t.pieces(pieces)}</Typography>
          </Box>
        </Box>
      </Block>
      {!before && (
        <Block title={t.orderForm.photos}>
          <PhotoDrafts value={photos} onChange={setPhotos} />
        </Block>
      )}
      <Box sx={{ mt: 2.5 }}>
        <TextField label={t.orderForm.noteLabel} value={note} onChange={(e) => setNote(e.target.value)} fullWidth multiline minRows={2} slotProps={{ htmlInput: { maxLength: 500 } }} />
      </Box>
    </>
  );
  const totals = (
    <Facts
      rows={[
        ...lines.map((l) => ({ label: `${f.qty(l.qtyCenti)} ${t.units[l.unit]} ${localName(l, lang)}`, value: f.money(l.amount) })),
        ...chargeRows({ ...charge, promoCode: promo || null }, t, f),
        { label: t.orderForm.total, value: f.money(total), strong: true },
      ]}
    />
  );
  const savings = (best.length > 0 || offered.length > 0 || !!promo) && (
    <Stack spacing={1.5}>
      {best.length > 0 && (
        <FormControlLabel
          control={<Switch checked={usePackage} onChange={(_, on) => setUsePackage(on)} />}
          label={t.orderForm.usePackage(best.map((c) => `${f.qty(c.qtyCenti)} kg ${rows.find((r) => r.id === c.serviceId)?.name ?? ''}`).join(', '))}
          sx={{ minHeight: 48, mr: 0 }}
        />
      )}
      {(offered.length > 0 || !!promo) && (
        <TextField
          select
          label={t.orderForm.promo}
          value={promo}
          onChange={(e) => setPromo(e.target.value)}
          error={!!promoError && lines.length > 0}
          helperText={promoError && lines.length > 0 ? t.errors[promoError] : rule?.minSpend ? t.promo.minimum(f.money(rule.minSpend)) : undefined}
          fullWidth
          slotProps={{ select: { displayEmpty: true } }}
        >
          <MenuItem value="">{t.orderForm.noPromo}</MenuItem>
          {[...offered.map((p) => ({ code: p.code, title: localName({ name: p.title, nameEn: p.titleEn }, lang) })), ...(promo && !offered.some((p) => p.code === promo) ? [{ code: promo, title: '' }] : [])].map((p) => (
            <MenuItem key={p.code} value={p.code} sx={{ whiteSpace: 'normal' }}>
              {[p.code, p.title].filter(Boolean).join(' · ')}
            </MenuItem>
          ))}
        </TextField>
      )}
    </Stack>
  );
  const balance = owner?.balance ?? 0;
  const payHint =
    method === 'qris'
      ? payWhen === 'later'
        ? t.orderForm.qrisLaterHint
        : null
      : payWhen === 'later'
        ? t.orderForm.payLaterHint
        : method === 'cash'
          ? t.orderForm.cashNow
          : balance >= total
            ? t.orderForm.balanceEnough(f.money(total), f.money(balance - total))
            : t.orderForm.balanceShort(f.money(balance), f.money(total - balance));
  const payIcon: Record<OrderIntent, ReactNode> = { cash: <Payments />, qris: <QrCode2 />, balance: <Wallet /> };
  const payment = (
    <>
      <Block title={t.orderForm.howToPay}>
        <div className="tiles" role="group" aria-label={t.orderForm.howToPay}>
          {ORDER_INTENTS.map((m) => (
            <button key={m} type="button" className="tile" aria-pressed={method === m} disabled={m === 'balance' && balance <= 0} onClick={() => setMethod(m)}>
              {payIcon[m]}
              {t.payMethods[m]}
              {m === 'balance' && <small>{balance > 0 ? f.money(balance) : t.orderForm.noBalance}</small>}
            </button>
          ))}
        </div>
      </Block>
      <Block title={t.orderForm.when}>
        <ToggleButtonGroup exclusive fullWidth value={payWhen} onChange={(_, v: QrisWhen | null) => v && setWhen(v)} aria-label={t.orderForm.when}>
          {QRIS_WHEN.map((w) => (
            <ToggleButton key={w} value={w}>
              {w === 'now' ? t.orderForm.payNow : t.orderForm.payLater}
            </ToggleButton>
          ))}
        </ToggleButtonGroup>
        {payHint && (
          <Alert severity="info" sx={{ mt: 1.5 }}>
            {payHint}
          </Alert>
        )}
      </Block>
    </>
  );
  const saveLabel = before ? t.orderForm.saveEdit : payWhen === 'later' || total === 0 ? t.orderForm.saveNew : method === 'qris' ? t.orderForm.saveQr : t.orderForm.savePay;
  const saveButton = (
    <Tip title={before ? t.orderForm.saveEditTip : t.orderForm.saveNewTip}>
      <Button fullWidth variant="contained" size="large" startIcon={!before && payWhen === 'now' && method === 'qris' && total > 0 ? <QrCode2 /> : <Check />} loading={busy} loadingPosition="start" onClick={() => void save()}>
        {saveLabel}
      </Button>
    </Tip>
  );
  const running = lines.length ? t.orderForm.runningTotal(f.money(total), f.mid(f.when(dueAt, now))) : t.orderForm.noService;
  const from = booking && (
    <Alert severity="info" sx={{ mb: 2 }}>
      {t.orderForm.fromBooking(booking.name)}
    </Alert>
  );
  const dialogs = (
    <>
      <ConfirmDialog open={oldTotal !== null && !busy} danger={false} title={t.orderForm.repriced} confirmLabel={t.orderForm.saveAt(f.money(total))} stayLabel={t.orderForm.checkFirst} onClose={() => setOldTotal(null)} onConfirm={() => void save()}>
        {t.orderForm.repricedBody(f.money(oldTotal ?? 0), f.money(total))}
      </ConfirmDialog>
      {!(steps && step > 0) && <LeaveDialog guard={guard} />}
    </>
  );
  const back = () => guard.leaveTo(before ? `/order/${before.id}` : booking ? `/bookings/${booking.id}` : '/');

  const person = isNew ? name : customer?.name;
  const extraText = [...(pieces ? [t.pieces(pieces)] : []), ...(photos.length ? [t.orderForm.extraPhotos(photos.length)] : []), ...(note.trim() ? [t.orderForm.extraNote] : [])].join(' · ');
  const extrasSheet = extras && (
    <Sheet
      form
      title={t.orderForm.extras}
      onClose={() => setExtras(false)}
      footer={
        <Tip title={t.orderForm.extrasDone}>
          <Button fullWidth variant="contained" size="large" startIcon={<Check />} onClick={() => setExtras(false)}>
            {t.orderForm.extrasDone}
          </Button>
        </Tip>
      }
    >
      {extrasPart}
    </Sheet>
  );

  if (steps) {
    const sub = t.orderForm.stepOf(step + 1, 3);
    const toPay = () => {
      setTried(true);
      if (!workError) return goStep(2);
      setShakes((n) => n + 1);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    };
    return (
      <Box>
        <PageHead
          title={[t.orderForm.who, t.orderForm.what, t.orderForm.how][step]}
          sub={step > 0 && person ? t.orderForm.stepFor(sub, person) : sub}
          onBack={() => (step > 0 ? goStep(step - 1) : back())}
        />
        <StepBar at={step + 1} of={3} />
        {step === 0 && (
          <CustomerStep
            value={who}
            draft={draft}
            onDraft={setDraft}
            onPick={(next) => {
              setWho(next);
              goStep(1);
            }}
          />
        )}
        {step === 1 && (
          <>
            {from}
            {errorBar(workError)}
            <Box sx={{ mb: 1.5 }}>{speedPicker}</Box>
            {servicePicker}
            <Box sx={{ mt: 1.25 }}>
              <MenuRow icon={<PhotoCamera />} title={t.orderForm.extras} sub={extraText || t.orderForm.optional} onClick={() => setExtras(true)} />
            </Box>
            <Dock note={<span style={{ margin: '0 auto' }} aria-live="polite">{running}</span>}>
              <Tip title={t.orderForm.toPayTip}>
                <Button fullWidth variant="contained" size="large" startIcon={<ArrowForward />} onClick={toPay} sx={workError ? { bgcolor: '#d9d3c7', color: 'text.secondary', '&:hover': { bgcolor: '#cfc8ba' } } : undefined}>
                  {t.orderForm.toPay}
                </Button>
              </Tip>
            </Dock>
          </>
        )}
        {step === 2 && (
          <>
            {errorBar(error)}
            {totals}
            {savings && <Block title={t.orderForm.savings}>{savings}</Block>}
            {payment}
            <Dock note={payWhen === 'now' && total > 0 ? <span style={{ margin: '0 auto' }}>{t.orderForm.unpaidYet}</span> : undefined}>{saveButton}</Dock>
          </>
        )}
        {extrasSheet}
        {dialogs}
      </Box>
    );
  }

  if (land) {
    // Tanpa sambungan pesanannya tetap tersimpan, jadi tombolnya mengatakan di mana.
    const local = !online && !before;
    const notes = [...(payHint && !before ? [payHint] : payWhen === 'now' && total > 0 && !before ? [t.orderForm.unpaidYet] : []), ...(local ? [tags ? t.orderForm.tagLater : t.sync.savedHere] : [])];
    const picked = customer && !isNew && swap !== 'open';
    const money = f.money(total);
    const rows = [...lines.map((l) => ({ label: `${f.qty(l.qtyCenti)} ${t.units[l.unit]} ${localName(l, lang)}`, value: f.money(l.amount) })), ...chargeRows({ ...charge, promoCode: promo || null }, t, f)];
    return (
      <div className="order" ref={form}>
        <LandHead
          title={before ? t.orderForm.editTitle(nameOf(before)) : t.orderForm.newTitle}
          sub={before ? (person ?? '') : booking ? t.nav.online : t.orderForm.inShop}
          onBack={before || booking ? back : undefined}
        />
        <div className="order-cols">
          <div className="order-form">
            {from}
            <Part n={1} title={t.orderForm.customer} problem={errorBar(whoError)}>
              {picked ? (
                <Tip title={t.orderForm.changeCustomer}>
                  <button type="button" className="menu-row" aria-label={`${customer.name}. ${t.orderForm.changeCustomer}`} ref={card} onClick={() => setSwap('open')}>
                    <PersonOutlineOutlined />
                    <span className="row-text">
                      <span className="row-title">{customer.name}</span>
                      <span className="row-sub">{[customer.phone, ...(customer.balance ? [t.wallet.balanceOf(f.money(customer.balance))] : [])].join(' · ')}</span>
                    </span>
                    <ChevronRight />
                  </button>
                </Tip>
              ) : (
                <CustomerPicker value={who} onChange={setWho} tried={tried} focus={swap === 'open'} onDone={() => setSwap('done')} />
              )}
            </Part>
            <Part n={2} title={t.orderForm.laundry} problem={errorBar(workError)}>
              {speedPicker}
              {servicePicker}
              {before ? extrasPart : <MenuRow icon={<PhotoCameraOutlined />} title={t.orderForm.extras} sub={extraText || t.orderForm.optional} onClick={() => setExtras(true)} />}
            </Part>
            {(!before || savings) && (
              <Part n={3} title={before ? t.orderForm.savings : t.orderForm.pay} problem={tried && promoError ? <span className="unseen">{t.errors[promoError]}</span> : null}>
                {!before && (
                  <>
                    <ToggleButtonGroup exclusive fullWidth value={payWhen} onChange={(_, v: QrisWhen | null) => v && setWhen(v)} aria-label={t.orderForm.when}>
                      {QRIS_WHEN.map((w) => (
                        <ToggleButton key={w} value={w}>
                          {w === 'now' ? t.orderForm.payNow : t.orderForm.payLater}
                        </ToggleButton>
                      ))}
                    </ToggleButtonGroup>
                    <ToggleButtonGroup exclusive fullWidth value={method} onChange={(_, m: OrderIntent | null) => m && setMethod(m)} aria-label={t.orderForm.howToPay}>
                      {ORDER_INTENTS.map((m) => (
                        <ToggleButton key={m} value={m} disabled={m === 'balance' && balance <= 0}>
                          <span>
                            {t.payMethods[m]}
                            {m === 'balance' && balance > 0 && <small>{f.money(balance)}</small>}
                          </span>
                        </ToggleButton>
                      ))}
                    </ToggleButtonGroup>
                  </>
                )}
                {savings}
              </Part>
            )}
          </div>
          <aside className="order-sum" aria-label={t.orderForm.summary}>
            <h2>{t.orderForm.summary}</h2>
            <p className="sum-who">{person?.trim() || t.orderForm.noCustomer}</p>
            <div className="sum-scroll" aria-live="polite">
              <dl>
                {rows.map((r, i) => (
                  <div key={i}>
                    <dt>{r.label}</dt>
                    <dd>{r.value}</dd>
                  </div>
                ))}
                {lines.length === 0 && <div>{t.orderForm.noService}</div>}
                <div className={money.length > 12 ? 'sum-total long' : 'sum-total'}>
                  <dt>{t.orderForm.total}</dt>
                  <dd key={total}>{money}</dd>
                </div>
              </dl>
              {lines.length > 0 && (
                <div className="sum-due">
                  <AccessTime />
                  <p>
                    {t.orderForm.ready}
                    <b>{f.when(dueAt, now)}</b>
                  </p>
                </div>
              )}
            </div>
            <div className="sum-foot">
              {excess > 0 && !error && <Alert severity="warning">{t.orderForm.excess(f.money(excess))}</Alert>}
              {tried && error && <p className="sum-problem">{error}</p>}
              {notes.map((text) => (
                <p key={text}>{text}</p>
              ))}
              <Tip title={before ? t.orderForm.saveEditTip : t.orderForm.saveNewTip}>
                <Button fullWidth variant="contained" startIcon={!before && payWhen === 'now' && method === 'qris' && total > 0 ? <QrCode2 /> : <Check />} loading={busy} loadingPosition="start" onClick={() => void save()}>
                  {local && (payWhen === 'later' || total === 0) ? t.orderForm.saveHere : saveLabel}
                </Button>
              </Tip>
            </div>
          </aside>
        </div>
        {extrasSheet}
        {dialogs}
      </div>
    );
  }

  return (
    <Box sx={{ maxWidth: 1080, mx: 'auto' }}>
      <PageHead title={before ? t.orderForm.editTitle(nameOf(before)) : t.orderForm.newTitle} onBack={back} />
      {from}
      <Box sx={{ display: 'grid', gridTemplateColumns: { xs: 'minmax(0, 1fr)', lg: 'minmax(0, 1fr) minmax(0, 1fr)' }, columnGap: 4, alignItems: 'start' }}>
        <Box sx={{ minWidth: 0 }}>
          <Block title={t.orderForm.customer}>
            <CustomerPicker value={who} onChange={setWho} tried={tried} />
          </Block>
          <Block title={t.orderForm.speed}>{speedPicker}</Block>
          <Block title={t.orderForm.services}>{servicePicker}</Block>
          {savings && <Block title={t.orderForm.savings}>{savings}</Block>}
          {!before && payment}
        </Box>
        <Box sx={{ minWidth: 0 }}>
          {extrasPart}
          {lines.length > 0 && <Box sx={{ mt: 2.5 }}>{totals}</Box>}
        </Box>
      </Box>
      <Dock note={<span aria-live="polite">{running}</span>}>
        {errorBar(error)}
        {excess > 0 && !error && (
          <Alert severity="warning" sx={{ mb: 1.5 }}>
            {t.orderForm.excess(f.money(excess))}
          </Alert>
        )}
        {saveButton}
      </Dock>
      {dialogs}
    </Box>
  );
}

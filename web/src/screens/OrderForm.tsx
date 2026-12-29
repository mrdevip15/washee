import ArrowBack from '@mui/icons-material/ArrowBack';
import { tab } from '../lib/storage';
import CheckRounded from '@mui/icons-material/CheckRounded';
import { Alert, Box, Button, FormControlLabel, MenuItem, Stack, Switch, TextField, ToggleButton, ToggleButtonGroup, Typography } from '@mui/material';
import { useState } from 'react';
import type { BookingDto, CustomerDto, OrderDto } from '../../../shared/api';
import { bestCover, bookingFee, chargeOf, promoProblem } from '../../../shared/charge';
import { dayOf } from '../../../shared/days';
import { countPieces, EMPTY_CONTENTS, GARMENTS, ORDER_INTENTS, QRIS_WHEN, SPEEDS, type Contents, type Garment, type OrderIntent, type QrisWhen, type Speed, type Unit } from '../../../shared/domain';
import { localName } from '../../../shared/i18n';
import { isPhone, phoneKey } from '../../../shared/phone';
import { dueFrom, parseQty, priceLines, sameWork } from '../../../shared/pricing';
import { tagText } from '../../../shared/temp-code';
import { failedWith } from '../lib/api';
import { newId } from '../lib/id';
import { replace, useLeaveGuard } from '../lib/router';
import type { OpOf } from '../offline/ops';
import { deviceDb, useSession } from '../state/app';
import { useLanguage } from '../state/language';
import { useToast } from '../state/toast';
import { ChargeRows } from '../ui/ChargeRows';
import { Block, IconAction, LeaveDialog, Tip } from '../ui/common';
import { CustomerPicker, type Who } from '../ui/CustomerPicker';
import { PhotoDrafts, photoOp, type DraftPhoto } from '../ui/Photos';
import { QrisCode } from '../ui/QrisCode';
import { Stepper } from '../ui/Stepper';
import { numberFont } from '../ui/theme';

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

export function OrderForm({ editing, customerId, booking }: { editing?: OrderDto; customerId?: string; booking?: BookingDto }) {
  const { boot, branch, customers: nearby, customer: findCustomer, trips, f, now, save: send, refresh } = useSession();
  const { t, lang } = useLanguage();
  const { notify, notifyError } = useToast();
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
  const [speed, setSpeed] = useState<Speed>(before?.speed ?? booking?.speed ?? 'regular');
  const [qty, setQty] = useState<Record<string, string>>(() => Object.fromEntries((before?.lines ?? []).map((l) => [l.serviceId, showQty(l.qtyCenti)])));
  const [contents, setContents] = useState<Contents>(before?.contents ?? EMPTY_CONTENTS);
  const [note, setNote] = useState(before?.note ?? booking?.note ?? '');
  const [usePackage, setUsePackage] = useState(!before || before.cover.length > 0);
  const [promo, setPromo] = useState(before?.promoCode ?? booking?.promoCode ?? '');
  const [method, setMethod] = useState<OrderIntent>('cash');
  const [qrisWhen, setQrisWhen] = useState<QrisWhen>('now');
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

  const error =
    !customer && !isNew
      ? t.orderForm.errCustomer
      : isNew && (!name.trim() || !isPhone(phone))
        ? t.orderForm.errNewCustomer
        : wrongQty
          ? t.orderForm.errQty(wrongQty.name)
          : noExpress
            ? t.orderForm.errExpress(noExpress.name)
            : input.length === 0
              ? t.orderForm.errService
              : !priced.ok
                ? t.errors[priced.error]
                : promoError
                  ? t.errors[promoError]
                  : null;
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
  const opened = async (id: string, queued: boolean) => {
    const saved = await deviceDb.orders.get(id);
    // Pesanan baru yang langsung sampai server sudah diterangkan di halamannya, jadi tidak diulang di sini.
    if (queued) notify(before ? t.sync.savedHere : t.orderForm.savedOffline(tagText({ id, tagNo: null })));
    else if (before) notify(t.orderForm.saved(tagText({ id, tagNo: saved?.tagNo ?? before.tagNo })));
    guard.release();
    replace(`/order/${id}`);
  };

  const save = async () => {
    setTried(true);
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
      const intent = { method, ...(method === 'qris' ? { when: qrisWhen } : {}) };
      const extras = { ...(cover.length ? { cover } : {}), ...(promo ? { promoCode: promo } : {}), ...(booking ? { bookingId: booking.id } : {}) };
      const { queued } = await send(
        { orderId: ids.order, id: ids.order, op: { kind: 'create', body: { id: ids.order, ...work, ...extras, payment: null, intent }, view, configRev: boot.shop.configRev } },
        ...photos.map((p) => photoOp(ids.order, p)),
      );
      tab.set('fresh', ids.order);
      return await opened(ids.order, queued);
    } catch (failure) {
      if (failedWith(failure, 'STALE')) notify(t.orderForm.stale, 'error');
      else notifyError(failure);
      if (failedWith(failure, 'PRICE_CHANGED', 'SERVICE_INACTIVE', 'SERVICE_NOT_FOUND', 'EXPRESS_NOT_AVAILABLE', 'STALE', 'ORDER_CLOSED', 'PACKAGE_TOO_LOW', 'BALANCE_TOO_LOW', 'BOOKING_CLOSED', 'PROMO_NOT_ACTIVE')) await refresh().catch(() => {});
    }
    setBusy(false);
  };

  return (
    <Box sx={{ maxWidth: 1080, mx: 'auto' }}>
      <Stack direction="row" spacing={1} sx={{ alignItems: 'center' }}>
        <IconAction label={t.common.back} onClick={() => guard.leaveTo(before ? `/order/${before.id}` : booking ? `/bookings/${booking.id}` : '/')}>
          <ArrowBack />
        </IconAction>
        <Typography variant="h1">{before ? t.orderForm.editTitle(tagText(before)) : t.orderForm.newTitle}</Typography>
      </Stack>

      {booking && (
        <Alert severity="info" sx={{ mt: 2 }}>
          {t.orderForm.fromBooking(booking.name)}
        </Alert>
      )}
      <Box sx={{ display: 'grid', gridTemplateColumns: { xs: 'minmax(0, 1fr)', lg: 'minmax(0, 1fr) minmax(0, 1fr)' }, columnGap: 4, alignItems: 'start' }}>
      <Box sx={{ minWidth: 0 }}>
      <Block title={t.orderForm.customer}>
        <CustomerPicker value={who} onChange={setWho} tried={tried} />
      </Block>

      <Block title={t.orderForm.speed}>
        <ToggleButtonGroup exclusive fullWidth color="primary" value={speed} onChange={(_, v: Speed | null) => v && setSpeed(v)} aria-label={t.orderForm.speed}>
          {SPEEDS.map((s) => (
            <ToggleButton key={s} value={s} sx={{ display: 'block', lineHeight: 1.25 }}>
              {t.speeds[s]}
              {s === 'express' && (
                <Typography component="span" variant="caption" sx={{ display: 'block' }}>
                  {t.orderForm.expressHint}
                </Typography>
              )}
            </ToggleButton>
          ))}
        </ToggleButtonGroup>
      </Block>

      <Block title={t.orderForm.services}>
        <Box className="cards">
          {rows.map((r) => {
            const used = (centi(r.id) ?? 1) > 0;
            const wrong = badQty(r) || (!r.offer && used);
            const asked = booking?.items.find((i) => i.serviceId === r.id);
            return (
              <Box
                key={r.id}
                sx={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 1, p: 1.25, border: 2, borderColor: wrong ? 'error.main' : used ? 'primary.main' : 'divider', borderRadius: 2, bgcolor: 'background.paper' }}
              >
                <Box sx={{ flex: '1 1 96px', minWidth: 0 }}>
                  <Typography sx={{ fontWeight: 800 }}>{r.name}</Typography>
                  <Typography variant="body2" color={!r.offer && used ? 'error' : 'text.secondary'}>
                    {r.offer ? t.service.price(f.money(r.offer.price), t.units[r.unit], t.hours(r.offer.hours)) : t.orderForm.noExpress}
                  </Typography>
                  {asked && (
                    <Typography variant="body2" sx={{ fontWeight: 700 }}>
                      {asked.qtyCenti ? t.orderForm.asked(`${f.qty(asked.qtyCenti)} ${t.units[r.unit]}`) : t.orderForm.askedUnknown}
                    </Typography>
                  )}
                  {r.offer?.kept && (
                    <Typography variant="body2" color="text.secondary">
                      {t.orderForm.keptPrice}
                    </Typography>
                  )}
                </Box>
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
              </Box>
            );
          })}
        </Box>
      </Block>
      </Box>
      <Box sx={{ minWidth: 0 }}>

      <Block title={t.orderForm.contents}>
        <Typography variant="body2" color="text.secondary" sx={{ mb: 1 }}>
          {t.orderForm.contentsHint}
        </Typography>
        <Box sx={{ border: 2, borderColor: pieces ? 'primary.main' : 'divider', borderRadius: 2, bgcolor: 'background.paper', px: 1.25, py: 0.5 }}>
          {GARMENTS.map((g) => (
            <Box key={g} sx={{ display: 'flex', alignItems: 'center', gap: 1, py: 0.5 }}>
              <Typography sx={{ fontWeight: 800, minWidth: 0 }}>{t.garments[g]}</Typography>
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
              sx={{ my: 1 }}
              slotProps={{ htmlInput: { maxLength: 100 } }}
            />
          )}
          <Box sx={{ display: 'flex', justifyContent: 'space-between', borderTop: '2px dashed', borderColor: 'divider', py: 1.25, mt: 0.5 }} aria-live="polite">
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

      <Block title={t.orderForm.note}>
        <TextField label={t.orderForm.noteLabel} value={note} onChange={(e) => setNote(e.target.value)} fullWidth multiline minRows={2} slotProps={{ htmlInput: { maxLength: 500 } }} />
      </Block>

      {(best.length > 0 || offered.length > 0 || !!promo || fee > 0) && (
        <Block title={t.orderForm.savings}>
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
              >
                <MenuItem value="">{t.orderForm.noPromo}</MenuItem>
                {[...offered.map((p) => ({ code: p.code, title: localName({ name: p.title, nameEn: p.titleEn }, lang) })), ...(promo && !offered.some((p) => p.code === promo) ? [{ code: promo, title: '' }] : [])].map((p) => (
                  <MenuItem key={p.code} value={p.code} sx={{ whiteSpace: 'normal' }}>
                    {[p.code, p.title].filter(Boolean).join(' · ')}
                  </MenuItem>
                ))}
              </TextField>
            )}
            {lines.length > 0 && (
              <Box sx={{ bgcolor: 'background.paper', border: 1, borderColor: 'divider', borderRadius: 2, px: 1.5, py: 1 }}>
                <ChargeRows of={{ ...charge, promoCode: promo || null }} f={f} />
                <Box className="receipt-row" sx={{ fontWeight: 800 }}>
                  <span>{t.orderForm.total}</span>
                  <span>{f.money(total)}</span>
                </Box>
              </Box>
            )}
          </Stack>
        </Block>
      )}

      {!before && (
        <Block title={t.orderForm.payment}>
          <ToggleButtonGroup
            exclusive
            color="primary"
            value={method}
            onChange={(_, v: OrderIntent | null) => v && setMethod(v)}
            aria-label={t.orderForm.howToPay}
            sx={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 1, '& .MuiToggleButtonGroup-grouped': { border: '1px solid', borderColor: 'divider', borderRadius: '10px !important', m: 0 } }}
          >
            {ORDER_INTENTS.map((m) => (
              <ToggleButton key={m} value={m}>
                {t.payMethods[m]}
              </ToggleButton>
            ))}
          </ToggleButtonGroup>
          {method === 'qris' && (
            <Stack spacing={1.5} sx={{ mt: 1.5 }}>
              <ToggleButtonGroup
                exclusive
                fullWidth
                color="primary"
                value={qrisWhen}
                onChange={(_, v: QrisWhen | null) => v && setQrisWhen(v)}
                aria-label={t.orderForm.qrisWhen}
              >
                {QRIS_WHEN.map((w) => (
                  <ToggleButton key={w} value={w}>
                    {w === 'now' ? t.orderForm.payNow : t.orderForm.payLater}
                  </ToggleButton>
                ))}
              </ToggleButtonGroup>
              {qrisWhen === 'now' ? <QrisCode amount={total} /> : <Alert severity="info">{t.orderForm.qrisLaterHint}</Alert>}
            </Stack>
          )}
          {method === 'cash' && (
            <Alert severity="info" sx={{ mt: 1.5 }}>
              {t.orderForm.cashHint}
            </Alert>
          )}
          {method === 'balance' && (
            <Alert severity="info" sx={{ mt: 1.5 }}>
              {t.orderForm.balanceLater}
            </Alert>
          )}
        </Block>
      )}

      </Box>
      </Box>

      {/* Total berjalan dan pesan galat selalu terlihat di bawah. */}
      <Box
        sx={{ position: 'sticky', bottom: 0, zIndex: 2, mt: 3, mx: -2, px: 2, pt: 1.5, pb: 'calc(12px + env(safe-area-inset-bottom))', bgcolor: 'background.paper', borderTop: 2, borderColor: 'divider', display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 1.5 }}
      >
        {tried && error && (
          <Alert severity="error" sx={{ flex: '1 0 100%', py: 0.25 }}>
            {error}
          </Alert>
        )}
        {excess > 0 && !error && (
          <Alert severity="warning" sx={{ flex: '1 0 100%', py: 0.25 }}>
            {t.orderForm.excess(f.money(excess))}
          </Alert>
        )}
        <Box sx={{ flex: '1 1 96px', minWidth: 0 }} aria-live="polite">
          <Typography sx={{ fontFamily: numberFont, fontWeight: 700, fontSize: '2rem', lineHeight: 1 }}>{f.money(total)}</Typography>
          <Typography variant="body2" color="text.secondary">
            {lines.length ? t.orderForm.readyBy(f.when(dueAt, now)) : t.orderForm.noService}
          </Typography>
          {!before && lines.length > 0 && (
            <Typography variant="body2" color="text.secondary">
              {t.flow.afterSave}
            </Typography>
          )}
        </Box>
        <Tip title={before ? t.orderForm.saveEditTip : t.orderForm.saveNewTip}>
          <Button variant="contained" size="large" startIcon={<CheckRounded />} loading={busy} loadingPosition="start" onClick={() => void save()} sx={{ flex: '1 1 160px', minHeight: 56, whiteSpace: 'nowrap' }}>
            {before ? t.orderForm.saveEdit : t.orderForm.saveNew}
          </Button>
        </Tip>
      </Box>

      <LeaveDialog guard={guard} />
    </Box>
  );
}

import Add from '@mui/icons-material/Add';
import ArrowBack from '@mui/icons-material/ArrowBack';
import CheckRounded from '@mui/icons-material/CheckRounded';
import { Alert, Autocomplete, Box, Button, Stack, TextField, ToggleButton, ToggleButtonGroup, Typography } from '@mui/material';
import { useEffect, useState } from 'react';
import type { CustomerDto, CustomerPageDto, OrderDto } from '../../../shared/api';
import { countPieces, EMPTY_CONTENTS, GARMENTS, PAY_METHODS, SPEEDS, type Contents, type Garment, type PayMethod, type Speed, type Unit } from '../../../shared/domain';
import { localName } from '../../../shared/i18n';
import { isPhone, phoneKey, waNumber } from '../../../shared/phone';
import { dueFrom, parseQty, priceLines, sameWork } from '../../../shared/pricing';
import { tagText } from '../../../shared/temp-code';
import { failedWith } from '../lib/api';
import { newId } from '../lib/id';
import { replace, useLeaveGuard } from '../lib/router';
import type { OpOf } from '../offline/ops';
import { deviceDb, useSession } from '../state/app';
import { useLanguage } from '../state/language';
import { useToast } from '../state/toast';
import { Block, IconAction, LeaveDialog, Tip } from '../ui/common';
import { MoneyField } from '../ui/MoneyField';
import { PhotoDrafts, photoOp, type DraftPhoto } from '../ui/Photos';
import { Stepper } from '../ui/Stepper';
import { condensed } from '../ui/theme';
import { MethodPicker } from './OrderDialogs';

type PayChoice = 'later' | PayMethod | 'deposit';

const STEP: Record<Unit, number> = { kg: 50, item: 100, m2: 100 };
const MAX_PIECES = 999;

interface Row {
  id: string;
  name: string;
  unit: Unit;
  /** Null = layanan ini tidak menerima kecepatan yang dipilih. */
  offer: { price: number; hours: number; kept: boolean } | null;
}

/** Pelanggan yang cocok menurut server, termasuk yang lama tidak datang dan tidak tersimpan di perangkat. */
function useCustomerSearch(query: string): CustomerDto[] {
  const { call, branch, online } = useSession();
  const [found, setFound] = useState<CustomerDto[]>([]);
  useEffect(() => {
    const q = query.trim();
    if (!online || q.length < 2) return setFound([]);
    let active = true;
    const timer = setTimeout(() => {
      call<CustomerPageDto>('GET', `/branches/${branch.id}/customers?q=${encodeURIComponent(q.slice(0, 60))}`).then(
        ({ customers }) => active && setFound(customers.map(({ id, name, phone, lastOrderAt }) => ({ id, name, phone, lastOrderAt }))),
        () => {},
      );
    }, 300);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [query, online, call, branch.id]);
  return found;
}

const matching = (customers: CustomerDto[], text: string) => {
  const q = text.trim().toLowerCase();
  const digits = q.replace(/\D/g, '').replace(/^(62|0)/, '');
  return customers.filter((c) => `${c.name} · ${c.phone}`.toLowerCase().includes(q) || (digits.length >= 3 && phoneKey(c.phone).includes(digits)));
};

export function OrderForm({ editing, customerId }: { editing?: OrderDto; customerId?: string }) {
  const { boot, customers: nearby, customer: findCustomer, f, now, save: send, refresh } = useSession();
  const { t, lang } = useLanguage();
  const { notify, notifyError } = useToast();
  const decimal = lang === 'id' ? ',' : '.';
  const showQty = (centi: number) => (centi ? String(centi / 100).replace('.', decimal) : '');

  // ID dibuat sekali per formulir: menekan Simpan lagi setelah sambungan putus tidak menggandakan pesanan.
  const [ids] = useState(() => ({ order: newId(), customer: newId(), payment: newId() }));
  // Versi yang dibuka pertama kali; perubahan dari perangkat lain sesudahnya ditolak server, bukan ditimpa.
  const [before] = useState(editing);

  const [customer, setCustomer] = useState<CustomerDto | null>(findCustomer(before?.customerId ?? customerId ?? '') ?? null);
  const [isNew, setIsNew] = useState(false);
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [speed, setSpeed] = useState<Speed>(before?.speed ?? 'regular');
  const [qty, setQty] = useState<Record<string, string>>(() => Object.fromEntries((before?.lines ?? []).map((l) => [l.serviceId, showQty(l.qtyCenti)])));
  const [contents, setContents] = useState<Contents>(before?.contents ?? EMPTY_CONTENTS);
  const [note, setNote] = useState(before?.note ?? '');
  const [choice, setChoice] = useState<PayChoice>('later');
  const [deposit, setDeposit] = useState('');
  const [depositMethod, setDepositMethod] = useState<PayMethod>('cash');
  const [photos, setPhotos] = useState<DraftPhoto[]>([]);
  const [query, setQuery] = useState('');
  const found = useCustomerSearch(isNew ? phone : query);
  const customers = found.length ? [...nearby, ...found.filter((c) => !nearby.some((n) => n.id === c.id))] : nearby;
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
  const total = priced.ok ? priced.total : 0;
  const dueAt = before && sameWork(before, { speed, lines }) ? before.dueAt : dueFrom(before ? new Date(before.receivedAt) : now, lines).toISOString();
  const depositValue = Number(deposit) || 0;
  const pieces = countPieces(contents);
  const known = isNew && isPhone(phone) ? customers.find((c) => phoneKey(c.phone) === phoneKey(phone)) : undefined;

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
                : !before && choice === 'deposit' && (depositValue <= 0 || depositValue >= total)
                  ? t.orderForm.errDeposit
                  : null;
  // Total di bawah uang yang sudah dibayar boleh, asal kasir tahu kelebihannya harus dikembalikan.
  const excess = before ? Math.max(0, before.paid - total) : 0;

  const setCount = (g: Garment, n: number) => setContents((c) => ({ ...c, [g]: Math.min(MAX_PIECES, Math.max(0, n)) }));
  const bump = (row: Row, direction: 1 | -1) => {
    const next = Math.min(999_900, Math.max(0, (centi(row.id) ?? 0) + direction * STEP[row.unit]));
    setQty((q) => ({ ...q, [row.id]: showQty(next) }));
  };

  const dirty = before
    ? isNew || customer?.id !== before.customerId || note !== before.note || JSON.stringify(contents) !== JSON.stringify(before.contents) || !sameWork(before, { speed, lines })
    : input.length > 0 || pieces > 0 || !!name || !!phone || !!note || photos.length > 0 || (!!customer && customer.id !== customerId);
  const guard = useLeaveGuard(dirty);
  const opened = async (id: string, queued: boolean) => {
    const saved = await deviceDb.orders.get(id);
    notify(queued ? (before ? t.sync.savedHere : t.orderForm.savedOffline(tagText({ id, tagNo: null }))) : t.orderForm.saved(tagText({ id, tagNo: saved?.tagNo ?? before?.tagNo ?? null })));
    guard.release();
    replace(`/order/${id}`);
  };

  const save = async () => {
    setTried(true);
    if (error || busy) return;
    // Tidak ada yang berubah, jadi tidak ada yang perlu dikirim.
    if (before && !dirty) return replace(`/order/${before.id}`);
    setBusy(true);
    const who = isNew ? { id: ids.customer, name: name.trim(), phone: phone.trim() } : customer!;
    const work = { customer: isNew ? who : { id: who.id }, speed, lines: input, contents, note: note.trim(), expectedTotal: total };
    const view = { customer: { id: who.id, name: who.name, phone: who.phone }, lines, dueAt };
    try {
      if (before) {
        const op: OpOf<'update'>['body'] = { baseEdit: before.editRev, ...work, ...(excess ? { allowExcess: true } : {}) };
        const { queued } = await send({ orderId: before.id, op: { kind: 'update', body: op, view } });
        return await opened(before.id, queued);
      }
      // Jumlahnya selalu ditulis, supaya uang yang diterima tidak ikut berubah bila harganya ternyata sudah berganti.
      const payment = choice === 'later' || total === 0 ? null : { id: ids.payment, ...(choice === 'deposit' ? { method: depositMethod, amount: depositValue } : { method: choice, amount: total }) };
      const { queued } = await send(
        { orderId: ids.order, id: ids.order, op: { kind: 'create', body: { id: ids.order, ...work, payment }, view, configRev: boot.shop.configRev } },
        ...photos.map((p) => photoOp(ids.order, p)),
      );
      return await opened(ids.order, queued);
    } catch (failure) {
      if (failedWith(failure, 'STALE')) notify(t.orderForm.stale, 'error');
      else notifyError(failure);
      if (failedWith(failure, 'PRICE_CHANGED', 'SERVICE_INACTIVE', 'SERVICE_NOT_FOUND', 'EXPRESS_NOT_AVAILABLE', 'STALE', 'ORDER_CLOSED')) await refresh().catch(() => {});
    }
    setBusy(false);
  };

  return (
    <Box sx={{ maxWidth: 720, mx: 'auto' }}>
      <Stack direction="row" spacing={1} sx={{ alignItems: 'center' }}>
        <IconAction label={t.common.back} onClick={() => guard.leaveTo(before ? `/order/${before.id}` : '/')}>
          <ArrowBack />
        </IconAction>
        <Typography variant="h1">{before ? t.orderForm.editTitle(tagText(before)) : t.orderForm.newTitle}</Typography>
      </Stack>

      <Block title={t.orderForm.customer}>
        {isNew ? (
          <Stack spacing={1.5}>
            <TextField label={t.orderForm.name} value={name} onChange={(e) => setName(e.target.value)} error={tried && !name.trim()} fullWidth slotProps={{ htmlInput: { maxLength: 60, autoComplete: 'off' } }} />
            <TextField
              label={t.orderForm.phone}
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              error={tried && !isPhone(phone)}
              helperText={isPhone(phone) && !waNumber(phone) ? t.orderForm.phoneNotWa : tried && !isPhone(phone) ? t.profile.phoneInvalid : ' '}
              fullWidth
              slotProps={{ htmlInput: { inputMode: 'tel', maxLength: 24, autoComplete: 'off' } }}
            />
            {known && (
              <Alert
                severity="info"
                action={
                  <Button
                    color="inherit"
                    onClick={() => {
                      setCustomer(known);
                      setIsNew(false);
                    }}
                  >
                    {t.orderForm.useKnown}
                  </Button>
                }
              >
                {t.orderForm.phoneKnown(known.name)}
              </Alert>
            )}
            {nearby.length > 0 && (
              <Button variant="text" onClick={() => setIsNew(false)}>
                {t.orderForm.pickExisting}
              </Button>
            )}
          </Stack>
        ) : (
          <Stack spacing={1}>
            {customers.length > 0 && (
              <Autocomplete
                options={customers}
                value={customer}
                onChange={(_, v) => setCustomer(v)}
                onInputChange={(_, text, reason) => setQuery(reason === 'input' ? text : '')}
                getOptionLabel={(c) => `${c.name} · ${c.phone}`}
                getOptionKey={(c) => c.id}
                isOptionEqualToValue={(a, b) => a.id === b.id}
                renderOption={({ key, ...props }, c) => (
                  <li key={key} {...props}>
                    <Box>
                      <Typography sx={{ fontWeight: 700 }}>{c.name}</Typography>
                      <Typography variant="body2" color="text.secondary">
                        {c.phone}
                      </Typography>
                    </Box>
                  </li>
                )}
                noOptionsText={t.orderForm.notFound}
                // Nomornya dicari dalam bentuk penulisan apa pun: 0812, +62 812, atau 62812.
                filterOptions={(all, { inputValue }) => matching(all, inputValue).slice(0, 50)}
                openText={t.orderForm.openList}
                closeText={t.orderForm.closeList}
                clearText={t.orderForm.clear}
                renderInput={(params) => <TextField {...params} label={t.orderForm.searchCustomer} error={tried && !customer} />}
              />
            )}
            <Tip title={t.orderForm.newCustomerTip}>
              <Button variant={customers.length ? 'text' : 'outlined'} startIcon={<Add />} onClick={() => setIsNew(true)}>
                {t.orderForm.newCustomer}
              </Button>
            </Tip>
          </Stack>
        )}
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
        <Stack spacing={1}>
          {rows.map((r) => {
            const used = (centi(r.id) ?? 1) > 0;
            const wrong = badQty(r) || (!r.offer && used);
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
        </Stack>
      </Block>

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

      {!before && (
        <Block title={t.orderForm.payment}>
          <ToggleButtonGroup
            exclusive
            color="primary"
            value={choice}
            onChange={(_, v: PayChoice | null) => v && setChoice(v)}
            aria-label={t.orderForm.howToPay}
            sx={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(96px, 1fr))', gap: 1, '& .MuiToggleButtonGroup-grouped': { border: '1px solid', borderColor: 'divider', borderRadius: '10px !important', m: 0 } }}
          >
            <ToggleButton value="later">{t.orderForm.payLater}</ToggleButton>
            {PAY_METHODS.map((m) => (
              <ToggleButton key={m} value={m}>
                {t.payMethods[m]}
              </ToggleButton>
            ))}
            <ToggleButton value="deposit">{t.orderForm.deposit}</ToggleButton>
          </ToggleButtonGroup>
          {choice === 'deposit' && (
            <Stack spacing={1.5} sx={{ mt: 1.5 }}>
              <MoneyField label={t.orderForm.depositAmount} value={deposit} onValue={setDeposit} error={tried && (depositValue <= 0 || depositValue >= total)} />
              <MethodPicker value={depositMethod} onChange={setDepositMethod} label={t.orderForm.depositMethod} />
            </Stack>
          )}
        </Block>
      )}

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
          <Typography sx={{ fontFamily: condensed, fontWeight: 700, fontSize: '2rem', lineHeight: 1 }}>{f.money(total)}</Typography>
          <Typography variant="body2" color="text.secondary">
            {lines.length ? t.orderForm.readyBy(f.when(dueAt, now)) : t.orderForm.noService}
          </Typography>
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

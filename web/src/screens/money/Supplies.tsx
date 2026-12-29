import Add from '@mui/icons-material/Add';
import BlockIcon from '@mui/icons-material/Block';
import CheckRounded from '@mui/icons-material/CheckRounded';
import CloudOff from '@mui/icons-material/CloudOff';
import Edit from '@mui/icons-material/Edit';
import FactCheck from '@mui/icons-material/FactCheck';
import History from '@mui/icons-material/History';
import Inventory2 from '@mui/icons-material/Inventory2';
import PropaneTank from '@mui/icons-material/PropaneTank';
import Remove from '@mui/icons-material/Remove';
import { Alert, Box, Button, InputAdornment, Stack, TextField, ToggleButton, ToggleButtonGroup, Typography } from '@mui/material';
import { useState, type FormEvent, type ReactNode } from 'react';
import type { SupplyDto, SupplyMoveDto } from '../../../../shared/api';
import { SUPPLY_UNITS, type SupplyMoveKind, type SupplyUnit } from '../../../../shared/domain';
import { supplyValue } from '../../../../shared/money';
import { errorText } from '../../lib/api';
import { newId } from '../../lib/id';
import { useRemote } from '../../lib/remote';
import { go } from '../../lib/router';
import { tab } from '../../lib/storage';
import { useSession } from '../../state/app';
import { useT } from '../../state/language';
import { useToast } from '../../state/toast';
import { Chips } from '../../ui/Chips';
import { ConfirmDialog, Empty, Facts, IconAction, Row, Sheet, Tip } from '../../ui/common';
import { MoneyField } from '../../ui/MoneyField';
import { Remote } from '../../ui/Remote';
import { soft } from '../../ui/theme';

/** Contoh yang mengisi nama dan satuannya sekaligus. */
const KINDS = ['detergent', 'softener', 'plastic', 'gas', 'hanger', 'other'] as const;
type Kind = (typeof KINDS)[number];
const KIND_UNIT: Record<Exclude<Kind, 'other'>, SupplyUnit> = { detergent: 'liter', softener: 'liter', plastic: 'pack', gas: 'cylinder', hanger: 'piece' };

const picture = (name: string) => <img src={`/img/${name}.webp`} alt="" />;
/** Gambar ditebak dari nama bahannya. */
function artOf(name: string): ReactNode {
  if (/pewangi|parfum|pelembut|softener|perfume|fragrance/i.test(name)) return picture('pewangi');
  if (/deterjen|sabun|detergent|soap|pemutih|bleach/i.test(name)) return picture('deterjen');
  if (/plastik|plastic|kantong|bag/i.test(name)) return picture('plastik');
  if (/hanger|gantungan/i.test(name)) return picture('hanger');
  if (/gas|lpg|elpiji/i.test(name)) return <PropaneTank />;
  return <Inventory2 />;
}

type Tone = 'out' | 'low' | 'ok' | 'off';
const toneOf = (item: SupplyDto): Tone => (!item.active ? 'off' : item.low && item.onHand === 0 ? 'out' : item.low ? 'low' : 'ok');
const TONE: Record<Tone, string> = { out: 'due-late', low: 'due-today', ok: 'due-ready', off: 'due-plain' };

const MAX_PRICE = 100_000_000;
const priceOk = (raw: string) => raw === '' || (Number.isSafeInteger(Number(raw)) && Number(raw) <= MAX_PRICE);

/** Kolom angka memakai titik atau koma. Kosong dan bentuk aneh ditolak. */
function fieldToCenti(raw: string): number | null {
  const s = raw.trim().replace(',', '.');
  if (!/^\d{1,6}(\.\d{1,2})?$/.test(s)) return null;
  const [whole, frac = ''] = s.split('.');
  const centi = Number(whole) * 100 + Number(frac.padEnd(2, '0'));
  return centi <= 10_000_000 ? centi : null;
}

function centiToField(centi: number): string {
  const whole = Math.trunc(centi / 100);
  const frac = Math.abs(centi) % 100;
  if (frac === 0) return String(whole);
  if (frac % 10 === 0) return `${whole}.${frac / 10}`;
  return `${whole}.${String(frac).padStart(2, '0')}`;
}

function SupplyDialog({ item, start, onClose, onSaved }: { item?: SupplyDto; start?: 'in'; onClose: () => void; onSaved: () => void }) {
  const { branch, call, f, online } = useSession();
  const t = useT();
  const { notify } = useToast();
  const [mode, setMode] = useState<'detail' | 'edit' | 'move'>(start ? 'move' : item ? 'detail' : 'edit');
  const [kind, setKind] = useState<SupplyMoveKind>('in');
  const [moveId, setMoveId] = useState(newId);
  const [createId] = useState(newId);
  const [countId] = useState(newId);
  const [sort, setSort] = useState<Kind | null>(null);
  const [left, setLeft] = useState('');
  const [name, setName] = useState(item?.name ?? '');
  const [unit, setUnit] = useState<SupplyUnit>(item?.unit ?? 'liter');
  const [lowAt, setLowAt] = useState(item ? centiToField(item.lowAt) : '');
  const [price, setPrice] = useState(item?.unitCost ? String(item.unitCost) : '');
  const [note, setNote] = useState(item?.note ?? '');
  const [qty, setQty] = useState('');
  const [movePrice, setMovePrice] = useState(start && item?.unitCost ? String(item.unitCost) : '');
  const [moveNote, setMoveNote] = useState('');
  const [stopping, setStopping] = useState(false);
  const [tried, setTried] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<unknown>(null);
  const unitName = t.stock.units[item?.unit ?? unit];
  const lowCenti = lowAt.trim() === '' ? 0 : fieldToCenti(lowAt);
  const moveCenti = fieldToCenti(qty);
  const leftCenti = left.trim() === '' ? 0 : fieldToCenti(left);

  // Setelah barang masuk, uang belanjanya ditawarkan untuk dicatat sekalian.
  const [spend, setSpend] = useState<{ amount: string; note: string; qty: string } | null>(null);
  const run = async (work: () => Promise<string>, then: () => void = onClose) => {
    setBusy(true);
    setFailure(null);
    try {
      notify(await work());
      onSaved();
      then();
    } catch (error) {
      setFailure(error);
      setBusy(false);
      onSaved();
    }
  };

  const saveItem = (e: FormEvent) => {
    e.preventDefault();
    setTried(true);
    const unitCost = price === '' ? 0 : Number(price);
    if (!name.trim() || lowCenti === null || leftCenti === null || !priceOk(price) || busy) return;
    const fields = { name: name.trim(), unit, lowAt: lowCenti, note: note.trim(), unitCost };
    void run(async () => {
      if (item) await call('PUT', `/branches/${branch.id}/supplies/${item.id}`, { baseVersion: item.version, ...fields, active: item.active });
      else {
        await call('POST', `/branches/${branch.id}/supplies`, { id: createId, ...fields });
        // Sisa awal dicatat sebagai hitungan pertama, jadi tidak terbaca sebagai belanja.
        if (leftCenti) await call('POST', `/branches/${branch.id}/supplies/${createId}/moves`, { id: countId, kind: 'count', qty: leftCenti, note: '' });
      }
      return t.stock.saved;
    });
  };

  const saveMove = (e: FormEvent) => {
    e.preventDefault();
    setTried(true);
    if (!item || moveCenti === null || (kind !== 'count' && moveCenti < 1) || (kind === 'in' && !priceOk(movePrice)) || busy) return;
    const amount = moveCenti;
    const typedPrice = movePrice === '' ? undefined : Number(movePrice);
    const cost = Math.round((amount / 100) * (typedPrice ?? item.unitCost));
    const bought = kind === 'in' && cost > 0 ? { amount: String(cost), note: `${item.name} ${f.qty(amount)} ${unitName}`, qty: `${f.qty(amount)} ${unitName}` } : null;
    void run(async () => {
      await call('POST', `/branches/${branch.id}/supplies/${item.id}/moves`, {
        id: moveId,
        kind,
        qty: amount,
        note: moveNote.trim(),
        ...(kind === 'in' && typedPrice !== undefined ? { unitCost: typedPrice } : {}),
      });
      return t.stock.moved;
    }, bought ? () => (setBusy(false), setSpend(bought)) : onClose);
  };

  const setActive = (active: boolean) =>
    void run(async () => {
      await call('PUT', `/branches/${branch.id}/supplies/${item!.id}`, {
        baseVersion: item!.version,
        name: item!.name,
        unit: item!.unit,
        lowAt: item!.lowAt,
        unitCost: item!.unitCost,
        note: item!.note,
        active,
      });
      return active ? t.stock.resumed : t.stock.stopped;
    });

  const startMove = (next: SupplyMoveKind) => {
    setKind(next);
    setMoveId(newId());
    setQty('');
    setMovePrice(item?.unitCost ? String(item.unitCost) : '');
    setMoveNote('');
    setTried(false);
    setFailure(null);
    setMode('move');
  };

  const moveTitle = kind === 'in' ? t.stock.inTitle : kind === 'out' ? t.stock.outTitle : t.stock.countTitle;
  const title = mode === 'edit' ? (item ? t.stock.editTitle : t.stock.newTitle) : mode === 'move' ? t.stock.moveTitle(moveTitle, item!.name) : item!.name;
  const pick = (next: Kind) => {
    setSort(next);
    if (next === 'other') return setName('');
    setName(t.stock.kindNames[next]);
    setUnit(KIND_UNIT[next]);
  };
  const amountField = (label: string, value: string, onValue: (text: string) => void, wrong: boolean) => (
    <TextField
      label={label}
      value={value}
      onChange={(e) => onValue(e.target.value.replace(/[^\d.,]/g, '').slice(0, 9))}
      error={tried && wrong}
      helperText={tried && wrong ? t.stock.qtyMissing : undefined}
      fullWidth
      slotProps={{ htmlInput: { inputMode: 'decimal', autoComplete: 'off' }, input: { endAdornment: <InputAdornment position="end">{unitName}</InputAdornment> } }}
    />
  );

  return (
    <Sheet
      form={mode !== 'detail'}
      title={title}
      onClose={onClose}
      footer={
        mode === 'detail' ? undefined : (
          <>
            {failure !== null && (
              <Alert severity="error" sx={{ mb: 1.5 }}>
                {errorText(t, failure)}
              </Alert>
            )}
            <Tip title={mode === 'edit' ? t.stock.addTip : t.stock[`${kind}Tip`]}>
              <Button type="submit" form="supply" fullWidth variant="contained" size="large" startIcon={<CheckRounded />} loading={busy} loadingPosition="start" disabled={!online}>
                {mode === 'edit' ? t.stock.save : t.stock.saveMove}
              </Button>
            </Tip>
          </>
        )
      }
    >
      {mode === 'detail' && item && (
        <Stack spacing={1.25}>
          <Box sx={{ textAlign: 'center', pb: 1 }}>
            <Typography className={TONE[toneOf(item)]} sx={{ fontSize: '2.25rem', fontWeight: 800, lineHeight: 1.15 }}>
              {f.qty(item.onHand)} {unitName}
            </Typography>
            <Typography color="textSecondary" sx={{ mt: 0.75, fontSize: '0.8125rem' }}>
              {item.active ? t.stock.remindAt(`${f.qty(item.lowAt)} ${unitName}`) : t.stock.inactive}
            </Typography>
            {item.note && <Typography sx={{ mt: 0.75, fontSize: '0.875rem' }}>{item.note}</Typography>}
          </Box>
          {!online && <NeedsLine />}
          {item.active ? (
            <>
              <Tip title={t.stock.inTip}>
                <Button variant="contained" size="large" startIcon={<Add />} disabled={!online} onClick={() => startMove('in')}>
                  {t.stock.in}
                </Button>
              </Tip>
              <Tip title={t.stock.outTip}>
                <Button variant="outlined" size="large" startIcon={<Remove />} disabled={!online} onClick={() => startMove('out')}>
                  {t.stock.out}
                </Button>
              </Tip>
              <Tip title={t.stock.countTip}>
                <Button variant="outlined" size="large" startIcon={<FactCheck />} disabled={!online} onClick={() => startMove('count')}>
                  {t.stock.count}
                </Button>
              </Tip>
            </>
          ) : (
            <Button variant="outlined" size="large" disabled={busy || !online} onClick={() => setActive(true)}>
              {t.stock.resume}
            </Button>
          )}
          {failure !== null && <Alert severity="error">{errorText(t, failure)}</Alert>}
          {item.moves.length > 0 && <MoveList moves={item.moves} unit={unitName} />}
          <Facts
            rows={[
              { label: t.stock.price, value: item.unitCost > 0 ? f.money(item.unitCost) : t.stock.priceMissing },
              ...(item.unitCost > 0 ? [{ label: t.stock.value, value: f.money(item.value) }] : []),
            ]}
          />
          <Stack direction="row" sx={{ justifyContent: 'space-between' }}>
            <Tip title={t.stock.editTitle}>
              <Button startIcon={<Edit />} disabled={!online} onClick={() => setMode('edit')}>
                {t.common.edit}
              </Button>
            </Tip>
            {item.active && (
              <Tip title={t.stock.stopTip}>
                <Button color="error" startIcon={<BlockIcon />} disabled={busy || !online} onClick={() => setStopping(true)}>
                  {t.stock.stop}
                </Button>
              </Tip>
            )}
          </Stack>
        </Stack>
      )}
      {mode === 'edit' && (
        <Stack component="form" id="supply" noValidate spacing={2} onSubmit={saveItem}>
          {!item && <Chips label={t.stock.kind} options={KINDS.map((x) => ({ value: x, label: t.stock.kinds[x] }))} value={sort} onChange={pick} />}
          <TextField
            label={t.stock.name}
            placeholder={t.stock.nameExample}
            value={name}
            onChange={(e) => setName(e.target.value)}
            error={tried && !name.trim()}
            fullWidth
            slotProps={{ htmlInput: { maxLength: 60 }, input: { startAdornment: <InputAdornment position="start"><Inventory2 /></InputAdornment> } }}
          />
          <div>
            <Typography variant="h2" sx={{ mb: 1 }}>
              {t.stock.unit}
            </Typography>
            <ToggleButtonGroup exclusive fullWidth value={unit} disabled={!!item?.moved} onChange={(_, v: SupplyUnit | null) => v && setUnit(v)} aria-label={t.stock.unit} sx={{ '& .MuiToggleButton-root': { px: 0.25, fontSize: '0.8rem' } }}>
              {SUPPLY_UNITS.map((u) => (
                <ToggleButton key={u} value={u}>
                  {t.stock.units[u]}
                </ToggleButton>
              ))}
            </ToggleButtonGroup>
            {item?.moved && (
              <Typography variant="body2" color="textSecondary" sx={{ mt: 0.75 }}>
                {t.stock.unitLocked}
              </Typography>
            )}
          </div>
          {!item && amountField(t.stock.now, left, setLeft, leftCenti === null)}
          {amountField(t.stock.lowAt, lowAt, setLowAt, lowCenti === null)}
          <details className="more" open={(tried && !priceOk(price)) || !!item || undefined}>
            <summary>{t.stock.extra}</summary>
            <Stack spacing={2} sx={{ pt: 0.5 }}>
              <MoneyField label={t.stock.price} value={price} onValue={setPrice} error={tried && !priceOk(price)} helperText={tried && !priceOk(price) ? t.stock.priceTooHigh : t.stock.priceHint} />
              <TextField label={t.stock.note} value={note} onChange={(e) => setNote(e.target.value)} fullWidth slotProps={{ htmlInput: { maxLength: 200 } }} />
            </Stack>
          </details>
        </Stack>
      )}
      {mode === 'move' && (
        <Stack component="form" id="supply" noValidate spacing={2} onSubmit={saveMove}>
          {amountField(kind === 'count' ? t.stock.counted : t.stock.qty, qty, setQty, moveCenti === null || (kind !== 'count' && moveCenti < 1))}
          {kind === 'in' && (
            <MoneyField label={t.stock.movePrice} value={movePrice} onValue={setMovePrice} error={tried && !priceOk(movePrice)} helperText={tried && !priceOk(movePrice) ? t.stock.priceTooHigh : t.stock.movePriceHint} />
          )}
          <TextField label={t.stock.moveNote} placeholder={t.stock.moveNoteExample} value={moveNote} onChange={(e) => setMoveNote(e.target.value)} fullWidth slotProps={{ htmlInput: { maxLength: 200 } }} />
        </Stack>
      )}
      <ConfirmDialog
        open={spend !== null}
        danger={false}
        title={t.flow.spendTitle}
        confirmLabel={t.flow.spendConfirm(f.money(Number(spend?.amount ?? 0)))}
        stayLabel={t.flow.spendLater}
        onClose={onClose}
        onConfirm={() => {
          tab.set('expense-draft', spend && { amount: spend.amount, note: spend.note });
          go('/money/expenses');
        }}
      >
        {spend && t.flow.spendBody(spend.qty, f.money(Number(spend.amount)))}
      </ConfirmDialog>
      <ConfirmDialog open={stopping} title={t.stock.stopTitle} confirmLabel={t.stock.stop} stayLabel={t.common.dontCancel} onClose={() => setStopping(false)} onConfirm={() => setActive(false)}>
        {t.stock.stopBody}
      </ConfirmDialog>
    </Sheet>
  );
}

function MoveList({ moves, unit }: { moves: SupplyMoveDto[]; unit: string }) {
  const { f, now } = useSession();
  const t = useT();
  const line = (m: SupplyMoveDto) => {
    const amount = `${f.qty(m.kind === 'count' ? m.onHandAfter : m.qty)} ${unit}`;
    const worth = m.unitCost > 0 && m.kind === 'in' ? ` · ${t.stock.perUnit(f.money(m.unitCost), unit)}` : m.unitCost > 0 && m.kind === 'out' ? ` · ${f.money(supplyValue(m.qty, m.unitCost))}` : '';
    if (m.kind === 'in') return t.stock.movedIn(amount) + worth;
    if (m.kind === 'out') return t.stock.movedOut(amount) + worth;
    return t.stock.movedCount(amount);
  };
  const row = (m: SupplyMoveDto) => <Row key={m.id} icon={<History />} title={line(m)} sub={[f.brief(m.at, now), m.by, m.note].filter(Boolean).join(' · ')} />;
  return (
    <div className="rows">
      {moves.slice(0, 2).map(row)}
      {moves.length > 2 && (
        <details className="more">
          <summary>{t.flow.older(moves.length - 2)}</summary>
          <div className="rows">{moves.slice(2).map(row)}</div>
        </details>
      )}
    </div>
  );
}

const NeedsLine = () => {
  const t = useT();
  return (
    <Alert severity="warning" icon={<CloudOff />}>
      <b>{t.stock.needsLine}</b>
      <br />
      {t.stock.needsLineBody}
    </Alert>
  );
};

/** Satu bahan: gambarnya, sisanya, dan tombol barang masuk. */
function SupplyCard({ item, online, onOpen, onIn }: { item: SupplyDto; online: boolean; onOpen: () => void; onIn: () => void }) {
  const { f } = useSession();
  const t = useT();
  const tone = toneOf(item);
  const left = t.stock.left(`${f.qty(item.onHand)} ${t.stock.units[item.unit]}`);
  // Penuh = isi terbanyak yang pernah tercatat belakangan ini, paling sedikit tiga kali batas ingatnya.
  const full = Math.max(1, item.onHand, item.lowAt * 3, ...item.moves.map((m) => m.onHandAfter));
  return (
    <div className={`supply supply-${tone}`}>
      <button type="button" className="supply-open" onClick={onOpen}>
        <span className="supply-art">{artOf(item.name)}</span>
        <span className="row-text">
          <span className="row-title">{item.name}</span>
          <span className={`supply-left ${TONE[tone]}`}>{!item.active ? `${left} · ${t.stock.inactive}` : tone === 'out' ? t.stock.emptyMark : [left, tone === 'low' && t.stock.low, !online && `(${t.stock.lastKnown})`].filter(Boolean).join(' · ')}</span>
          <span className="supply-bar">
            <span style={{ width: `${(item.onHand / full) * 100}%` }} />
          </span>
        </span>
      </button>
      {item.active && (
        <IconAction label={t.stock.inFor(item.name)} disabled={!online} onClick={onIn}>
          <span className="round-soft">
            <Add fontSize="small" />
          </span>
        </IconAction>
      )}
    </div>
  );
}

export function Supplies() {
  const { branch, online } = useSession();
  const t = useT();
  const remote = useRemote<SupplyDto[]>(`/branches/${branch.id}/supplies`);
  const [open, setOpen] = useState<{ item?: SupplyDto; start?: 'in' } | null>(null);
  const [showStopped, setShowStopped] = useState(false);
  const { data } = remote;
  const stopped = data?.filter((s) => !s.active).length ?? 0;
  // Yang perlu dibeli di atas.
  const shown = (data?.filter((s) => s.active || showStopped) ?? []).sort((a, b) => Number(b.active && b.low) - Number(a.active && a.low));
  const add = (main: boolean) => (
    <Tip title={t.stock.addTip}>
      <Button fullWidth variant={main ? 'contained' : 'text'} size="large" startIcon={<Add />} disabled={!online} onClick={() => setOpen({})} sx={main ? undefined : { ...soft, '&.Mui-disabled': { bgcolor: '#d9d3c7' } }}>
        {t.stock.add}
      </Button>
    </Tip>
  );
  const list = (
    <>
      {shown.length === 0 ? (
        <Empty art="bahan" title={t.stock.empty} body={t.stock.emptyHint}>
          {add(true)}
        </Empty>
      ) : (
        <Box className="cards">
          {shown.map((item) => (
            <SupplyCard key={item.id} item={item} online={online} onOpen={() => setOpen({ item })} onIn={() => setOpen({ item, start: 'in' })} />
          ))}
        </Box>
      )}
      {stopped > 0 && (
        <Button onClick={() => setShowStopped((v) => !v)} sx={{ mt: 1 }}>
          {showStopped ? t.stock.hideStopped : t.stock.showStopped(stopped)}
        </Button>
      )}
    </>
  );

  return (
    <Box sx={{ mt: 1.5 }}>
      {!online && (
        <Box sx={{ mb: 1.25 }}>
          <NeedsLine />
        </Box>
      )}
      {shown.length > 0 && <Box sx={{ mb: 1.25, maxWidth: { sm: 420 } }}>{add(false)}</Box>}
      {!online && data ? list : <Remote of={remote}>{() => list}</Remote>}
      {open && <SupplyDialog key={open.item?.id ?? 'new'} item={open.item} start={open.start} onClose={() => setOpen(null)} onSaved={remote.reload} />}
    </Box>
  );
}

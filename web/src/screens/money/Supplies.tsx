import Add from '@mui/icons-material/Add';
import { tab } from '../../lib/storage';
import { go } from '../../lib/router';
import ArrowBack from '@mui/icons-material/ArrowBack';
import BlockIcon from '@mui/icons-material/Block';
import ChevronRight from '@mui/icons-material/ChevronRight';
import FactCheckOutlined from '@mui/icons-material/FactCheckOutlined';
import Remove from '@mui/icons-material/Remove';
import { Alert, Box, Button, Chip, InputAdornment, MenuItem, Stack, TextField, Typography } from '@mui/material';
import { useState, type FormEvent, type ReactNode } from 'react';
import type { SupplyDto, SupplyMoveDto } from '../../../../shared/api';
import { SUPPLY_UNITS, type SupplyMoveKind, type SupplyUnit } from '../../../../shared/domain';
import { supplyValue } from '../../../../shared/money';
import { errorText } from '../../lib/api';
import { newId } from '../../lib/id';
import { useRemote } from '../../lib/remote';
import { useSession } from '../../state/app';
import { useT } from '../../state/language';
import { useToast } from '../../state/toast';
import { Block, ConfirmDialog, IconAction, Sheet, Tip } from '../../ui/common';
import { MoneyField } from '../../ui/MoneyField';
import { Remote } from '../../ui/Remote';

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

function SupplyDialog({ item, onClose, onSaved }: { item?: SupplyDto; onClose: () => void; onSaved: () => void }) {
  const { branch, call, f } = useSession();
  const t = useT();
  const { notify } = useToast();
  const [mode, setMode] = useState<'detail' | 'edit' | 'move'>(item ? 'detail' : 'edit');
  const [kind, setKind] = useState<SupplyMoveKind>('in');
  const [moveId, setMoveId] = useState(newId);
  const [createId] = useState(newId);
  const [name, setName] = useState(item?.name ?? '');
  const [unit, setUnit] = useState<SupplyUnit>(item?.unit ?? 'liter');
  const [lowAt, setLowAt] = useState(item ? centiToField(item.lowAt) : '');
  const [price, setPrice] = useState(item?.unitCost ? String(item.unitCost) : '');
  const [note, setNote] = useState(item?.note ?? '');
  const [qty, setQty] = useState('');
  const [movePrice, setMovePrice] = useState('');
  const [moveNote, setMoveNote] = useState('');
  const [stopping, setStopping] = useState(false);
  const [tried, setTried] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<unknown>(null);
  const unitName = t.stock.units[item?.unit ?? unit];
  const lowCenti = lowAt.trim() === '' ? 0 : fieldToCenti(lowAt);
  const moveCenti = fieldToCenti(qty);

  // Setelah barang masuk, uang belanjanya ditawarkan untuk dicatat sekalian.
  const [spend, setSpend] = useState<{ amount: string; note: string } | null>(null);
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
    if (!name.trim() || lowCenti === null || !priceOk(price) || busy) return;
    const fields = { name: name.trim(), unit, lowAt: lowCenti, note: note.trim(), unitCost };
    void run(async () => {
      if (item) await call('PUT', `/branches/${branch.id}/supplies/${item.id}`, { baseVersion: item.version, ...fields, active: item.active });
      else await call('POST', `/branches/${branch.id}/supplies`, { id: createId, ...fields });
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
    const bought = kind === 'in' && cost > 0 ? { amount: String(cost), note: `${item.name} ${f.qty(amount)} ${unitName}` } : null;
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
  const title = mode === 'edit' ? (item ? t.stock.editTitle : t.stock.newTitle) : mode === 'move' ? moveTitle : item?.name ?? t.stock.editTitle;

  return (
    <Sheet
      form={mode !== 'detail'}
      title={title}
      onClose={onClose}
      footer={
        mode === 'detail' ? undefined : (
          <Button type="submit" form="supply" fullWidth variant="contained" size="large" loading={busy} sx={{ minHeight: 56 }}>
            {mode === 'edit' ? t.stock.save : t.stock.saveMove}
          </Button>
        )
      }
    >
      {item && mode !== 'detail' && (
        <IconAction label={t.common.back} onClick={() => setMode('detail')} sx={{ mb: 1 }}>
          <ArrowBack />
        </IconAction>
      )}
      {mode === 'detail' && item && (
        <Stack spacing={2}>
          <Box>
            <Typography variant="h2">
              {f.qty(item.onHand)} {unitName}
            </Typography>
            <Typography sx={{ mt: 0.5 }} color={item.unitCost > 0 ? 'text.primary' : 'text.secondary'}>
              {item.unitCost > 0 ? t.stock.perUnit(f.money(item.unitCost), unitName) : t.stock.priceMissing}
            </Typography>
            {item.unitCost > 0 && (
              <Typography variant="body2" color="text.secondary">
                {t.stock.value}: {f.money(item.value)}
              </Typography>
            )}
            <Stack direction="row" spacing={1} sx={{ mt: 1, flexWrap: 'wrap' }}>
              {item.low && <Chip size="small" color="warning" label={item.onHand === 0 ? t.stock.emptyMark : t.stock.low} />}
              {!item.active && <Chip size="small" variant="outlined" label={t.stock.inactive} />}
            </Stack>
            {item.note && (
              <Typography sx={{ mt: 1 }} color="text.secondary">
                {item.note}
              </Typography>
            )}
            <Typography variant="body2" color="text.secondary" sx={{ mt: 1 }}>
              {t.stock.lowAt}: {f.qty(item.lowAt)} {unitName}
            </Typography>
          </Box>
          {item.active && (
            <Stack spacing={1}>
              <Tip title={t.stock.inTip}>
                <Button variant="contained" size="large" startIcon={<Add />} onClick={() => startMove('in')} sx={{ minHeight: 56 }}>
                  {t.stock.in}
                </Button>
              </Tip>
              <Tip title={t.stock.outTip}>
                <Button variant="outlined" size="large" startIcon={<Remove />} onClick={() => startMove('out')} sx={{ minHeight: 48 }}>
                  {t.stock.out}
                </Button>
              </Tip>
              <Tip title={t.stock.countTip}>
                <Button variant="outlined" size="large" startIcon={<FactCheckOutlined />} onClick={() => startMove('count')} sx={{ minHeight: 48 }}>
                  {t.stock.count}
                </Button>
              </Tip>
            </Stack>
          )}
          <Button variant="text" onClick={() => setMode('edit')} sx={{ minHeight: 44, alignSelf: 'flex-start' }}>
            {t.common.edit}
          </Button>
          {item.active ? (
            <Tip title={t.stock.stopTip}>
              <Button color="error" startIcon={<BlockIcon />} disabled={busy} onClick={() => setStopping(true)} sx={{ minHeight: 44, alignSelf: 'flex-start' }}>
                {t.stock.stop}
              </Button>
            </Tip>
          ) : (
            <Tip title={t.stock.resumeTip}>
              <Button variant="outlined" disabled={busy} onClick={() => setActive(true)} sx={{ minHeight: 44, alignSelf: 'flex-start' }}>
                {t.stock.resume}
              </Button>
            </Tip>
          )}
          {item.moves.length > 0 && <MoveList moves={item.moves} unit={unitName} />}
        </Stack>
      )}
      {mode === 'edit' && (
        <Stack component="form" id="supply" noValidate spacing={2} onSubmit={saveItem}>
          <TextField label={t.stock.name} placeholder={t.stock.nameExample} value={name} onChange={(e) => setName(e.target.value)} error={tried && !name.trim()} fullWidth slotProps={{ htmlInput: { maxLength: 60 } }} />
          <TextField select label={t.stock.unit} value={unit} disabled={!!item?.moved} helperText={item?.moved ? t.stock.unitLocked : ' '} onChange={(e) => setUnit(e.target.value as SupplyUnit)} fullWidth>
            {SUPPLY_UNITS.map((u) => (
              <MenuItem key={u} value={u} sx={{ minHeight: 48 }}>
                {t.stock.units[u]}
              </MenuItem>
            ))}
          </TextField>
          <TextField
            label={t.stock.lowAt}
            value={lowAt}
            onChange={(e) => setLowAt(e.target.value.replace(/[^\d.,]/g, '').slice(0, 9))}
            error={tried && lowCenti === null}
            helperText={tried && lowCenti === null ? t.stock.qtyMissing : t.stock.lowAtHint}
            fullWidth
            slotProps={{ htmlInput: { inputMode: 'decimal', autoComplete: 'off' }, input: { endAdornment: <InputAdornment position="end">{t.stock.units[unit]}</InputAdornment> } }}
          />
          <MoneyField label={t.stock.price} value={price} onValue={setPrice} error={tried && !priceOk(price)} helperText={tried && !priceOk(price) ? t.stock.priceTooHigh : t.stock.priceHint} />
          <TextField label={t.stock.note} value={note} onChange={(e) => setNote(e.target.value)} fullWidth slotProps={{ htmlInput: { maxLength: 200 } }} />
        </Stack>
      )}
      {mode === 'move' && (
        <Stack component="form" id="supply" noValidate spacing={2} onSubmit={saveMove}>
          <TextField
            label={kind === 'count' ? t.stock.counted : t.stock.qty}
            value={qty}
            onChange={(e) => setQty(e.target.value.replace(/[^\d.,]/g, '').slice(0, 9))}
            error={tried && (moveCenti === null || (kind !== 'count' && moveCenti < 1))}
            helperText={tried && (moveCenti === null || (kind !== 'count' && moveCenti < 1)) ? t.stock.qtyMissing : ' '}
            fullWidth
            slotProps={{ htmlInput: { inputMode: 'decimal', autoComplete: 'off' }, input: { endAdornment: <InputAdornment position="end">{unitName}</InputAdornment> } }}
          />
          {kind === 'in' && (
            <MoneyField label={t.stock.movePrice} value={movePrice} onValue={setMovePrice} error={tried && !priceOk(movePrice)} helperText={tried && !priceOk(movePrice) ? t.stock.priceTooHigh : t.stock.movePriceHint} />
          )}
          <TextField label={t.stock.moveNote} placeholder={t.stock.moveNoteExample} value={moveNote} onChange={(e) => setMoveNote(e.target.value)} fullWidth slotProps={{ htmlInput: { maxLength: 200 } }} />
        </Stack>
      )}
      {failure !== null && (
        <Alert severity="error" sx={{ mt: 2 }}>
          {errorText(t, failure)}
        </Alert>
      )}
      <ConfirmDialog
        open={spend !== null}
        danger={false}
        title={t.flow.spendTitle}
        confirmLabel={t.flow.spendConfirm}
        stayLabel={t.flow.spendLater}
        onClose={onClose}
        onConfirm={() => {
          tab.set('expense-draft', spend);
          go('/money/expenses');
        }}
      >
        <Typography>{spend && t.flow.spendBody(f.money(Number(spend.amount)))}</Typography>
      </ConfirmDialog>
      <ConfirmDialog open={stopping} title={t.stock.stopTitle} confirmLabel={t.stock.stop} stayLabel={t.common.dontCancel} onClose={() => setStopping(false)} onConfirm={() => setActive(false)}>
        <Typography>{t.stock.stopBody}</Typography>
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
  return (
    <Block title={t.stock.history}>
      {moves.map((m) => (
        <Box key={m.id} sx={{ mb: 1 }}>
          <Typography variant="body2" sx={{ fontWeight: 700, overflowWrap: 'anywhere' }}>
            {line(m)}
            {m.note ? ` · ${m.note}` : ''}
          </Typography>
          <Typography variant="caption" color="text.secondary">
            {m.by} · {f.when(m.at, now)}
          </Typography>
        </Box>
      ))}
    </Block>
  );
}

function Rows({ list, onOpen }: { list: SupplyDto[]; onOpen: (item: SupplyDto) => void }) {
  const { f } = useSession();
  const t = useT();
  return (
    <Box className="cards">
      {list.map((item) => (
        <button key={item.id} type="button" className="menu-row" onClick={() => onOpen(item)}>
          <Box component="span" sx={{ flex: 1, minWidth: 0 }}>
            <Typography component="span" sx={{ display: 'block', fontWeight: 800, overflowWrap: 'anywhere' }}>
              {item.name}
            </Typography>
            {item.note && (
              <Typography component="span" variant="body2" color="text.secondary" sx={{ display: 'block', overflowWrap: 'anywhere' }}>
                {item.note}
              </Typography>
            )}
            {item.low && <Chip component="span" size="small" color="warning" label={item.onHand === 0 ? t.stock.emptyMark : t.stock.low} sx={{ mt: 0.5 }} />}
            {!item.active && <Chip component="span" size="small" variant="outlined" label={t.stock.inactive} sx={{ mt: 0.5 }} />}
          </Box>
          <Typography component="b" sx={{ fontWeight: 800, textAlign: 'right' }}>
            {f.qty(item.onHand)}
            <Box component="span" sx={{ display: 'block', fontWeight: 600, color: 'text.secondary' }}>
              {t.stock.units[item.unit]}
            </Box>
            {item.unitCost > 0 && (
              <Box component="span" sx={{ display: 'block', fontWeight: 700, fontSize: '0.8rem' }}>
                {f.money(item.value)}
              </Box>
            )}
          </Typography>
          <ChevronRight />
        </button>
      ))}
    </Box>
  );
}

export function Supplies() {
  const { branch, online, f } = useSession();
  const t = useT();
  const remote = useRemote<SupplyDto[]>(`/branches/${branch.id}/supplies`);
  const [open, setOpen] = useState<SupplyDto | 'new' | null>(null);
  const [showStopped, setShowStopped] = useState(false);
  const data = remote.data;
  const stopped = data?.filter((s) => !s.active).length ?? 0;
  const low = data?.filter((s) => s.low).length ?? 0;
  const shown = data?.filter((s) => s.active || showStopped) ?? [];
  const stockValue = data?.reduce((sum, item) => sum + item.value, 0) ?? 0;
  const unpriced = data?.filter((item) => item.active && item.onHand > 0 && item.unitCost === 0).length ?? 0;

  let list: ReactNode = null;
  if (data && shown.length === 0) {
    list = (
      <Typography color="text.secondary" sx={{ mt: 2 }}>
        {t.stock.empty}
      </Typography>
    );
  }

  return (
    <Box sx={{ mt: 2 }}>
      {!online && (
        <Alert severity="warning" sx={{ mb: 2 }}>
          {t.stock.needsLine}
        </Alert>
      )}
      {low > 0 && (
        <Alert severity="warning" sx={{ mb: 2 }}>
          {t.stock.lowBanner(low)}
        </Alert>
      )}
      <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
        {t.stock.separate}
      </Typography>
      {data && data.length > 0 && (
        <Typography sx={{ mb: 0.5, fontWeight: 800 }}>{t.stock.valueNow(f.money(stockValue))}</Typography>
      )}
      {unpriced > 0 && (
        <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
          {t.stock.unpriced(unpriced)}
        </Typography>
      )}
      <Tip title={t.stock.addTip}>
        <Button variant="contained" size="large" startIcon={<Add />} onClick={() => setOpen('new')} sx={{ minHeight: 56, mb: 2, width: { xs: '100%', sm: 320 }, display: 'flex' }}>
          {t.stock.add}
        </Button>
      </Tip>
      <Remote of={remote}>
        {() => (
          <>
            {list}
            {shown.length > 0 && <Rows list={shown} onOpen={setOpen} />}
            {stopped > 0 && (
              <Button variant="text" onClick={() => setShowStopped((v) => !v)} sx={{ mt: 1, minHeight: 44 }}>
                {showStopped ? t.stock.hideStopped : t.stock.showStopped(stopped)}
              </Button>
            )}
          </>
        )}
      </Remote>
      <Typography variant="body2" color="text.secondary" sx={{ mt: 2 }}>
        {t.stock.emptyHint}
      </Typography>
      {open && <SupplyDialog key={open === 'new' ? 'new' : open.id} item={open === 'new' ? undefined : open} onClose={() => setOpen(null)} onSaved={remote.reload} />}
    </Box>
  );
}

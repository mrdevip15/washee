import Add from '@mui/icons-material/Add';
import { tab } from '../../lib/storage';
import BlockIcon from '@mui/icons-material/Block';
import ChevronRight from '@mui/icons-material/ChevronRight';
import CloudOffOutlined from '@mui/icons-material/CloudOffOutlined';
import { Alert, Box, Button, Chip, MenuItem, Stack, TextField, Typography } from '@mui/material';
import { useState, type FormEvent, useEffect } from 'react';
import type { ExpenseDto, ExpenseEventDto } from '../../../../shared/api';
import { dayOf, dayStart } from '../../../../shared/days';
import { EXPENSE_CATEGORIES, type ExpenseCategory, type PayMethod } from '../../../../shared/domain';
import type { Dictionary, Formatters } from '../../../../shared/i18n';
import { errorText } from '../../lib/api';
import { newId } from '../../lib/id';
import { useRemote } from '../../lib/remote';
import type { OpOf } from '../../offline/ops';
import { useSession } from '../../state/app';
import { useT } from '../../state/language';
import { useToast } from '../../state/toast';
import { Block, ConfirmDialog, Sheet, Tip } from '../../ui/common';
import { traceText } from '../../ui/events';
import { MoneyField } from '../../ui/MoneyField';
import { Remote } from '../../ui/Remote';
import { PeriodNav, usePeriod } from '../Money';
import { MethodPicker } from '../OrderDialogs';

/** `local`: masih di perangkat ini, belum diterima server. */
type ExpenseView = ExpenseDto & { local?: 'waiting' | 'check' };

function changeText(e: ExpenseEventDto, t: Dictionary, f: Formatters): string {
  if (e.kind === 'created') return t.expense.created;
  if (e.kind === 'voided') return t.expense.voidedReason(e.data.reason);
  const show = (key: string, value: string | number) =>
    key === 'category' ? t.expense.categories[value as ExpenseCategory] : key === 'method' ? t.payMethods[value as PayMethod] : key === 'amount' ? f.money(Number(value)) : key === 'note' ? `“${value}”` : f.date(`${value}T05:00:00Z`);
  return t.expense.edited(
    Object.entries(e.data)
      .map(([key, [before, after]]) => `${show(key, before)} → ${show(key, after)}`)
      .join(', '),
  );
}

type ExpenseDraft = { amount: string; note: string };

function ExpenseDialog({ expense, draft, day: startDay, onClose, onSaved }: { expense?: ExpenseDto; draft?: ExpenseDraft | null; day: string; onClose: () => void; onSaved: () => void }) {
  const { branch, now, f, save, call } = useSession();
  const t = useT();
  const { notify } = useToast();
  const today = dayOf(now, branch.timezone);
  const oldDay = expense && dayOf(new Date(expense.spentAt), branch.timezone);
  const [id] = useState(newId);
  const [category, setCategory] = useState<ExpenseCategory>(expense?.category ?? 'supplies');
  const [method, setMethod] = useState<PayMethod>(expense?.method ?? 'cash');
  const [amount, setAmount] = useState(expense ? String(expense.amount) : (draft?.amount ?? ''));
  const [note, setNote] = useState(expense?.note ?? draft?.note ?? '');
  const [day, setDay] = useState(oldDay ?? startDay);
  const [reason, setReason] = useState('');
  const [voiding, setVoiding] = useState(false);
  const [tried, setTried] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<unknown>(null);
  const value = Number(amount) || 0;
  const badDay = !/^20\d\d-\d\d-\d\d$/.test(day) || day > today;

  const run = async (work: () => Promise<string>) => {
    setBusy(true);
    setFailure(null);
    try {
      notify(await work());
      onSaved();
      onClose();
    } catch (error) {
      setFailure(error);
      setBusy(false);
      // Diubah dari perangkat lain: daftar di belakangnya ikut diperbarui.
      onSaved();
    }
  };
  const submit = (e: FormEvent) => {
    e.preventDefault();
    setTried(true);
    if (!value || badDay || busy) return;
    const fields = { category, method, amount: value, note: note.trim() };
    void run(async () => {
      if (expense) {
        await call('PUT', `/branches/${branch.id}/expenses/${expense.id}`, { eventId: id, baseVersion: expense.version, ...fields, day: day === oldDay ? null : day });
        return t.expense.saved;
      }
      // Hari ini ditulis sebagai kosong, supaya jam sebenarnya yang tercatat.
      const { queued } = await save({ orderId: id, id, op: { kind: 'expense', body: { id, ...fields, day: day === today ? null : day } } });
      return queued ? t.sync.savedHere : t.expense.saved;
    });
  };
  const cancel = () =>
    void run(async () => {
      await call('POST', `/branches/${branch.id}/expenses/${expense!.id}/void`, { eventId: newId(), reason: reason.trim() });
      return t.expense.voided;
    });

  const closed = !!expense?.voidedAt;
  return (
    <Sheet
      form={!closed}
      title={expense ? t.expense.editTitle : t.expense.newTitle}
      onClose={onClose}
      footer={
        closed ? undefined : (
          <Button type="submit" form="expense" fullWidth variant="contained" size="large" loading={busy} sx={{ minHeight: 56 }}>
            {t.expense.save(f.money(value))}
          </Button>
        )
      }
    >
      {closed ? (
        <Stack spacing={1}>
          <Typography variant="h2" sx={{ textDecoration: 'line-through' }}>
            {f.money(expense.amount)}
          </Typography>
          <Typography>
            {t.expense.categories[expense.category]} · {t.payMethods[expense.method]}
          </Typography>
          <Typography>{expense.note}</Typography>
        </Stack>
      ) : (
        <Stack component="form" id="expense" noValidate spacing={2} onSubmit={submit}>
          <TextField select label={t.expense.category} value={category} onChange={(e) => setCategory(e.target.value as ExpenseCategory)} fullWidth>
            {EXPENSE_CATEGORIES.map((c) => (
              <MenuItem key={c} value={c} sx={{ minHeight: 48 }}>
                {t.expense.categories[c]}
              </MenuItem>
            ))}
          </TextField>
          <MoneyField label={t.expense.amount} value={amount} onValue={setAmount} error={tried && !value} helperText={tried && !value ? t.expense.amountMissing : ' '} />
          <MethodPicker value={method} onChange={setMethod} label={t.expense.method} />
          <TextField label={t.expense.note} placeholder={t.expense.noteExample} value={note} onChange={(e) => setNote(e.target.value)} fullWidth slotProps={{ htmlInput: { maxLength: 200 } }} />
          <TextField
            type="date"
            label={t.expense.day}
            value={day}
            onChange={(e) => setDay(e.target.value)}
            error={badDay}
            helperText={badDay ? t.expense.dayWrong : ' '}
            fullWidth
            slotProps={{ htmlInput: { max: today }, inputLabel: { shrink: true } }}
          />
        </Stack>
      )}
      {failure !== null && (
        <Alert severity="error" sx={{ mt: 2 }}>
          {errorText(t, failure)}
        </Alert>
      )}
      {expense && (
        <Block title={t.order.history}>
          {[...expense.events].reverse().map((e) => (
            <Box key={e.id} sx={{ mb: 1 }}>
              <Typography variant="body2" sx={{ fontWeight: 700, overflowWrap: 'anywhere' }}>
                {changeText(e, t, f)}
              </Typography>
              <Typography variant="caption" color="text.secondary">
                {traceText(e, t, f, now)}
              </Typography>
            </Box>
          ))}
          {!closed && (
            <Tip title={t.expense.voidTip}>
              <Button color="error" startIcon={<BlockIcon />} disabled={busy} onClick={() => setVoiding(true)}>
                {t.expense.void}
              </Button>
            </Tip>
          )}
        </Block>
      )}
      <ConfirmDialog open={voiding} title={t.expense.voidTitle} confirmLabel={t.expense.void} stayLabel={t.common.dontCancel} blocked={!reason.trim()} onClose={() => setVoiding(false)} onConfirm={cancel}>
        <Typography sx={{ mb: 2 }}>{t.expense.voidBody}</Typography>
        <TextField label={t.expense.voidReason} value={reason} onChange={(e) => setReason(e.target.value)} fullWidth slotProps={{ htmlInput: { maxLength: 200 } }} />
      </ConfirmDialog>
    </Sheet>
  );
}

const asView = (op: OpOf<'expense'>, dayTime: (day: string) => string): ExpenseView => ({
  id: op.id,
  category: op.body.category,
  method: op.body.method,
  amount: op.body.amount,
  note: op.body.note,
  spentAt: op.body.day ? dayTime(op.body.day) : op.shownAt,
  by: op.byName,
  accountId: op.by,
  voidedAt: null,
  voidReason: '',
  events: [],
  version: 0,
  local: op.state,
});

function Rows({ list, onOpen }: { list: ExpenseView[]; onOpen: (e: ExpenseView) => void }) {
  const { f, branch } = useSession();
  const t = useT();
  const total = list.reduce((sum, e) => (e.voidedAt ? sum : sum + e.amount), 0);
  if (!list.length) return <Typography color="text.secondary">{t.expense.empty}</Typography>;
  const byDay = Map.groupBy(list, (e) => dayOf(new Date(e.spentAt), branch.timezone));
  return (
    <>
      <Typography sx={{ fontWeight: 800 }}>{t.expense.total(f.money(total))}</Typography>
      {[...byDay].map(([day, rows]) => (
        <Box key={day} sx={{ mt: 2 }}>
          <Typography variant="body2" color="text.secondary" sx={{ fontWeight: 700, mb: 0.5 }}>
            {f.date(rows[0].spentAt)}
          </Typography>
          <Box className="cards">
            {rows.map((e) => (
              <button key={e.id} type="button" className="menu-row" onClick={() => onOpen(e)}>
                <Box component="span" sx={{ flex: 1, minWidth: 0 }}>
                  <Typography component="span" sx={{ display: 'block', fontWeight: 800 }}>
                    {t.expense.categories[e.category]}
                  </Typography>
                  <Typography component="span" variant="body2" color="text.secondary" sx={{ display: 'block', overflowWrap: 'anywhere' }}>
                    {[e.note, t.payMethods[e.method], e.by].filter(Boolean).join(' · ')}
                  </Typography>
                  {e.voidedAt && <Chip component="span" size="small" color="error" variant="outlined" label={t.expense.voidedMark} sx={{ mt: 0.5 }} />}
                  {e.local && <Chip component="span" size="small" color={e.local === 'check' ? 'error' : 'default'} icon={<CloudOffOutlined />} label={e.local === 'check' ? t.tag.check : t.tag.waiting} sx={{ mt: 0.5 }} />}
                </Box>
                <Typography component="b" sx={{ fontWeight: 800, textDecoration: e.voidedAt ? 'line-through' : undefined }}>
                  {f.money(e.amount)}
                </Typography>
                <ChevronRight />
              </button>
            ))}
          </Box>
        </Box>
      ))}
    </>
  );
}

export function Expenses({ period: key }: { period?: string }) {
  const { branch, isOwner, ops, now } = useSession();
  const t = useT();
  const period = usePeriod(key, 'month');
  const remote = useRemote<ExpenseDto[]>(`/branches/${branch.id}/expenses?from=${period.from}&to=${period.to}`);
  const [draft, setDraft] = useState(() => (tab.get('expense-draft') as ExpenseDraft | null | undefined) ?? null);
  const [open, setOpen] = useState<ExpenseView | 'new' | null>(draft ? 'new' : null);
  useEffect(() => tab.set('expense-draft', null), []);
  const today = dayOf(now, branch.timezone);

  const inPeriod = (e: ExpenseView) => {
    const day = dayOf(new Date(e.spentAt), branch.timezone);
    return day >= period.from && day <= period.to;
  };
  const local = ops
    .filter((op): op is OpOf<'expense'> => op.kind === 'expense' && op.branchId === branch.id && !remote.data?.some((e) => e.id === op.id))
    .map((op) => asView(op, (day) => new Date(dayStart(day, branch.timezone).getTime() + 12 * 3_600_000).toISOString()))
    .filter(inPeriod);

  return (
    <>
      <PeriodNav period={period} base="/money/expenses" />
      <Tip title={t.expense.addTip}>
        <Button variant="contained" size="large" startIcon={<Add />} onClick={() => setOpen('new')} sx={{ minHeight: 56, mb: 2, width: { xs: '100%', sm: 320 }, display: 'flex' }}>
          {t.expense.add}
        </Button>
      </Tip>
      {!isOwner && (
        <Typography variant="body2" color="text.secondary" sx={{ mb: 1 }}>
          {t.expense.ownOnly}
        </Typography>
      )}
      {local.length > 0 && !remote.data && <Rows list={local} onOpen={() => (location.hash = '/sync')} />}
      <Remote of={remote}>
        {(data) => <Rows list={[...local, ...data].sort((a, b) => b.spentAt.localeCompare(a.spentAt))} onOpen={(e) => (e.local ? (location.hash = '/sync') : setOpen(e))} />}
      </Remote>
      {open && <ExpenseDialog key={open === 'new' ? 'new' : `${open.id}`} expense={open === 'new' ? undefined : open} day={period.to < today ? period.to : today} draft={open === 'new' ? draft : null} onClose={() => (setOpen(null), setDraft(null))} onSaved={remote.reload} />}
    </>
  );
}

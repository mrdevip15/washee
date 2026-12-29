import Add from '@mui/icons-material/Add';
import Badge from '@mui/icons-material/Badge';
import BlockIcon from '@mui/icons-material/Block';
import Bolt from '@mui/icons-material/Bolt';
import Build from '@mui/icons-material/Build';
import CheckRounded from '@mui/icons-material/CheckRounded';
import MoreHoriz from '@mui/icons-material/MoreHoriz';
import Sanitizer from '@mui/icons-material/Sanitizer';
import Storefront from '@mui/icons-material/Storefront';
import TwoWheeler from '@mui/icons-material/TwoWheeler';
import { Alert, Box, Button, Stack, TextField, Typography } from '@mui/material';
import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import type { ExpenseDto, ExpenseEventDto } from '../../../../shared/api';
import { dayOf, dayStart } from '../../../../shared/days';
import { EXPENSE_CATEGORIES, type ExpenseCategory, type PayMethod } from '../../../../shared/domain';
import type { Dictionary, Formatters } from '../../../../shared/i18n';
import { errorText } from '../../lib/api';
import { newId } from '../../lib/id';
import { useRemote } from '../../lib/remote';
import { go } from '../../lib/router';
import { tab } from '../../lib/storage';
import type { OpOf } from '../../offline/ops';
import { useSession } from '../../state/app';
import { useT } from '../../state/language';
import { useToast } from '../../state/toast';
import { Chips } from '../../ui/Chips';
import { Block, ConfirmDialog, Empty, Facts, Row, Sheet, Tip } from '../../ui/common';
import { traceText } from '../../ui/events';
import { MoneyField } from '../../ui/MoneyField';
import { Remote } from '../../ui/Remote';
import { PeriodNav, usePeriod } from '../Money';
import { MethodPicker } from '../../ui/PayDialog';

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

function ExpenseDialog({ expense, draft, day: startDay, onClose, onSaved }: { expense?: ExpenseDto; draft?: ExpenseDraft | null; day: string; onClose: () => void; onSaved: (id?: string) => void }) {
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
      onSaved(id);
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
          <Tip title={t.expense.addTip}>
          <Button type="submit" form="expense" fullWidth variant="contained" size="large" startIcon={<CheckRounded />} loading={busy} loadingPosition="start">
            {t.expense.save(f.money(value))}
          </Button>
          </Tip>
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
          <MoneyField label={t.expense.amount} value={amount} onValue={setAmount} error={tried && !value} helperText={tried && !value ? t.expense.amountMissing : undefined} />
          <div>
            <Typography variant="h2" sx={{ mb: 0.5 }}>
              {t.expense.category}
            </Typography>
            <Chips label={t.expense.category} options={EXPENSE_CATEGORIES.map((c) => ({ value: c, label: t.expense.categories[c] }))} value={category} onChange={setCategory} />
          </div>
          <MethodPicker value={method} onChange={setMethod} label={t.expense.method} />
          <TextField label={t.expense.note} placeholder={t.expense.noteExample} value={note} onChange={(e) => setNote(e.target.value)} fullWidth slotProps={{ htmlInput: { maxLength: 200 } }} />
          <details className="more" open={badDay || undefined}>
            <summary>{t.expense.on(badDay ? day : f.day(day, now))}</summary>
            <TextField
              type="date"
              label={t.expense.day}
              value={day}
              onChange={(e) => setDay(e.target.value)}
              error={badDay}
              helperText={badDay ? t.expense.dayWrong : undefined}
              fullWidth
              slotProps={{ htmlInput: { max: today }, inputLabel: { shrink: true } }}
            />
          </details>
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
              <Typography variant="caption" color="textSecondary">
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

const CATEGORY_ICON: Record<ExpenseCategory, ReactNode> = { supplies: <Sanitizer />, utilities: <Bolt />, salary: <Badge />, rent: <Storefront />, maintenance: <Build />, transport: <TwoWheeler />, other: <MoreHoriz /> };

function Rows({ list, fresh, onOpen }: { list: ExpenseView[]; fresh: string | null; onOpen: (e: ExpenseView) => void }) {
  const { f, isOwner } = useSession();
  const t = useT();
  const total = list.reduce((sum, e) => (e.voidedAt ? sum : sum + e.amount), 0);
  if (!list.length) return <Empty art="kosong-cari" title={t.expense.empty} body={t.expense.emptyBody} />;
  return (
    <>
      <Box sx={{ maxWidth: 560, mb: 1.25 }}>
        <Facts rows={[{ label: t.expense.total, value: f.money(total) }]} />
      </Box>
      <Box className="cards">
        {list.map((e) => (
          <div key={e.id} className={e.id === fresh ? 'glow' : undefined}>
            <Row
              icon={CATEGORY_ICON[e.category]}
              tint={e.voidedAt ? 'plain' : undefined}
              title={e.note || t.expense.categories[e.category]}
              sub={[
                f.dayMonth(new Date(e.spentAt)),
                e.note && t.expense.categories[e.category],
                isOwner && e.by,
                e.voidedAt && t.expense.voidedMark,
                e.local && (e.local === 'check' ? t.tag.check : t.tag.waiting),
              ]
                .filter(Boolean)
                .join(' · ')}
              value={<span style={e.voidedAt ? { textDecoration: 'line-through', color: '#665d73' } : undefined}>{f.money(e.amount)}</span>}
              onClick={() => onOpen(e)}
            />
          </div>
        ))}
      </Box>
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
  const [fresh, setFresh] = useState<string | null>(null);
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

  const rows = (data: ExpenseDto[]) => (
    <Rows list={[...local, ...data].sort((a, b) => b.spentAt.localeCompare(a.spentAt))} fresh={fresh} onOpen={(e) => (e.local ? go('/sync') : setOpen(e))} />
  );
  const saved = (id?: string) => {
    if (id) setFresh(id);
    remote.reload();
  };
  return (
    <>
      <PeriodNav period={period} base="/money/expenses" />
      {!isOwner && (
        <Typography variant="body2" color="textSecondary" sx={{ mb: 1 }}>
          {t.expense.ownOnly}
        </Typography>
      )}
      {local.length > 0 && !remote.data && rows([])}
      <Remote of={remote}>{rows}</Remote>
      <div className="list-action">
        <Tip title={t.expense.addTip}>
          <Button fullWidth variant="contained" size="large" startIcon={<Add />} onClick={() => setOpen('new')}>
            {t.expense.add}
          </Button>
        </Tip>
      </div>
      {open && <ExpenseDialog key={open === 'new' ? 'new' : `${open.id}`} expense={open === 'new' ? undefined : open} day={period.to < today ? period.to : today} draft={open === 'new' ? draft : null} onClose={() => (setOpen(null), setDraft(null))} onSaved={saved} />}
    </>
  );
}

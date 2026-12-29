import ChevronLeft from '@mui/icons-material/ChevronLeft';
import ChevronRight from '@mui/icons-material/ChevronRight';
import { Alert, Box, Stack, Typography } from '@mui/material';
import type { ReactNode } from 'react';
import { addDays, addMonths, dayOf, dayStart, monthOf } from '../../../shared/days';
import { replace } from '../lib/router';
import { useSession } from '../state/app';
import { useT } from '../state/language';
import { IconAction } from '../ui/common';
import { Expenses } from './money/Expenses';
import { Receivables } from './money/Receivables';
import { Report } from './money/Report';
import { Supplies } from './money/Supplies';

export interface Period {
  /** 2026-12-26 untuk satu hari, 2026-12 untuk satu bulan. */
  key: string;
  month: boolean;
  from: string;
  to: string;
  label: string;
}

/** Periode dari alamat halaman; yang tidak masuk akal atau belum terjadi kembali ke hari atau bulan ini. */
export function usePeriod(key: string | undefined, fallback: 'day' | 'month'): Period {
  const { branch, now, f } = useSession();
  const today = dayOf(now, branch.timezone);
  const isDay = !!key && /^20\d\d-\d\d-\d\d$/.test(key) && !Number.isNaN(Date.parse(key));
  const isMonth = !!key && /^20\d\d-(0[1-9]|1[0-2])$/.test(key);
  const noon = (day: string) => new Date(dayStart(day, branch.timezone).getTime() + 12 * 3_600_000);
  if (isMonth || (!isDay && fallback === 'month')) {
    const range = monthOf(isMonth && key <= today ? `${key}-01` : today);
    return { key: range.from.slice(0, 7), month: true, ...range, label: f.month(noon(range.from)) };
  }
  const day = isDay && key <= today ? key : today;
  return { key: day, month: false, from: day, to: day, label: f.date(noon(day).toISOString()) };
}

/** Mundur dan maju satu hari atau satu bulan, tidak sampai ke masa depan. */
export function PeriodNav({ period, base, children }: { period: Period; base: string; children?: ReactNode }) {
  const { branch, now } = useSession();
  const t = useT();
  const today = dayOf(now, branch.timezone);
  const step = (n: 1 | -1) => replace(`${base}/${period.month ? addMonths(period.from, n).slice(0, 7) : addDays(period.from, n)}`);
  return (
    <Stack direction="row" spacing={1} sx={{ alignItems: 'center', my: 2, maxWidth: 560 }}>
      <IconAction label={period.month ? t.money.previousMonth : t.money.previousDay} onClick={() => step(-1)} sx={{ border: 1, borderColor: 'divider' }}>
        <ChevronLeft />
      </IconAction>
      <Box sx={{ flex: 1, textAlign: 'center' }} aria-live="polite">
        <Typography variant="h2" component="p">
          {period.label}
        </Typography>
        {children}
      </Box>
      <IconAction label={period.month ? t.money.nextMonth : t.money.nextDay} disabled={period.to >= today} onClick={() => step(1)} sx={{ border: 1, borderColor: 'divider' }}>
        <ChevronRight />
      </IconAction>
    </Stack>
  );
}

/** Owner: laporan, pengeluaran, piutang. Admin: pengeluaran yang dicatatnya sendiri dan piutang. */
export function Money({ tab, period }: { tab?: string; period?: string }) {
  const { isOwner } = useSession();
  const t = useT();
  const tabs = [
    ...(isOwner ? [{ id: 'report', label: t.money.report }] : []),
    { id: 'expenses', label: t.money.expenses },
    { id: 'owed', label: t.money.owed },
    { id: 'stock', label: t.money.stock },
  ];
  const wanted = tab ?? tabs[0].id;
  const current = tabs.some((x) => x.id === wanted) ? wanted : null;
  return (
    <Box sx={{ maxWidth: 1080, mx: 'auto' }}>
      <Typography variant="h1">{t.money.title}</Typography>
      <nav className="sub-tabs" aria-label={t.money.title} style={{ gridTemplateColumns: `repeat(${tabs.length}, auto)`, justifyContent: 'space-between' }}>
        {tabs.map((x) => (
          <a key={x.id} href={`#/money/${x.id}`} aria-current={x.id === current ? 'page' : undefined}>
            {x.label}
          </a>
        ))}
      </nav>
      {current === 'report' && <Report period={period} />}
      {current === 'expenses' && <Expenses period={period} />}
      {current === 'owed' && <Receivables />}
      {current === 'stock' && <Supplies />}
      {current === null && (
        <Alert severity="warning" sx={{ mt: 2 }}>
          {t.settings.ownerOnly}
        </Alert>
      )}
    </Box>
  );
}

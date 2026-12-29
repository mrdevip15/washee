import { Alert, Box, Button, Stack, ToggleButton, ToggleButtonGroup, Typography } from '@mui/material';
import type { ReactNode } from 'react';
import type { MoneyTotals, ReportDto } from '../../../../shared/api';
import { dayStart } from '../../../../shared/days';
import { PAY_METHODS } from '../../../../shared/domain';
import { profitAfterMaterials, profitOf } from '../../../../shared/money';
import { useRemote } from '../../lib/remote';
import { replace } from '../../lib/router';
import { useSession } from '../../state/app';
import { useT } from '../../state/language';
import { Block } from '../../ui/common';
import { Remote } from '../../ui/Remote';
import { numberFont, stampPurple } from '../../ui/theme';
import { PeriodNav, usePeriod, type Period } from '../Money';

const card = { bgcolor: 'background.paper', border: 1, borderColor: 'divider', borderRadius: 2, p: 2 } as const;

function Line({ label, value, strong, hint }: { label: ReactNode; value: ReactNode; strong?: boolean; hint?: string }) {
  return (
    <Box className="receipt-row" sx={{ py: 0.5, fontWeight: strong ? 800 : undefined, alignItems: 'baseline' }}>
      <span>
        {label}
        {hint && (
          <Typography component="span" variant="body2" color="text.secondary" sx={{ display: 'block' }}>
            {hint}
          </Typography>
        )}
      </span>
      <span>{value}</span>
    </Box>
  );
}

/** Laba satu-satunya angka besar. Rumusnya dibuka kalau perlu. */
export function ProfitCard({ totals }: { totals: MoneyTotals }) {
  const { f } = useSession();
  const t = useT();
  const profit = profitOf(totals);
  return (
    <Box sx={card}>
      <Typography variant="body2" color="text.secondary">
        {t.money.profit}
      </Typography>
      <Typography sx={{ fontFamily: numberFont, fontWeight: 800, fontSize: '2.25rem', lineHeight: 1.15, color: profit < 0 ? 'error.main' : 'success.main' }}>{f.money(profit)}</Typography>
      <Box sx={{ borderTop: '2px dashed', borderColor: 'divider', mt: 1, pt: 0.5 }}>
        <Line label={t.money.paidIn} value={f.money(totals.paidIn)} />
        {totals.refunded !== 0 && <Line label={t.money.lessRefunds} value={f.money(-totals.refunded)} />}
        {totals.spent !== 0 && (
          <Line
            label={
              <a className="text-link" href="#/money/expenses">
                {t.money.lessExpenses}
              </a>
            }
            value={f.money(-totals.spent)}
          />
        )}
      </Box>
      <details className="more">
        <summary>{t.money.howCounted}</summary>
        <Typography variant="body2" color="text.secondary">
          {t.money.formula}
        </Typography>
      </details>
    </Box>
  );
}

/** Satu baris per hari yang ada uangnya. Panjang batang = uang masuk hari itu. */
function Days({ report }: { report: ReportDto }) {
  const { f, branch } = useSession();
  const t = useT();
  const busy = report.days.filter((d) => d.orders || d.paidIn || d.refunded || d.spent).reverse();
  const most = Math.max(1, ...busy.map((d) => d.paidIn));
  if (!busy.length) return <Typography color="text.secondary">{t.money.nothing}</Typography>;
  return (
    <Stack spacing={1}>
      {busy.map((d) => (
        <a key={d.day} className="menu-row" href={`#/money/report/${d.day}`} style={{ display: 'block' }}>
          <span className="receipt-row">
            <b>{f.date(new Date(dayStart(d.day, branch.timezone).getTime() + 12 * 3_600_000).toISOString())}</b>
            <b>{f.money(profitOf(d))}</b>
          </span>
          <Box component="span" aria-hidden sx={{ display: 'block', height: 8, my: 0.75, borderRadius: 4, bgcolor: 'divider', overflow: 'hidden' }}>
            <Box component="span" sx={{ display: 'block', height: '100%', width: `${(d.paidIn / most) * 100}%`, bgcolor: stampPurple }} />
          </Box>
          <Typography component="span" variant="body2" color="text.secondary" sx={{ display: 'block' }}>
            {t.money.dayLine(f.money(d.paidIn), f.money(d.refunded + d.spent), d.orders)}
          </Typography>
        </a>
      ))}
    </Stack>
  );
}

function Materials({ report }: { report: ReportDto }) {
  const { f } = useSession();
  const t = useT();
  const after = profitAfterMaterials(report.totals, report.materials);
  return (
    <Block title={t.money.materials}>
      <Box sx={card}>
        <Line label={t.money.materialsUsed} value={f.money(report.materials.used)} />
        <Line strong label={t.money.profitAfter} value={f.money(after)} />
        <details className="more">
          <summary>{t.money.howCounted}</summary>
          {report.materials.suppliesSpent > 0 && <Line label={t.money.suppliesSpent} value={f.money(report.materials.suppliesSpent)} hint={t.money.suppliesSpentHint} />}
          <Line label={t.money.stockValueNow} value={f.money(report.materials.stockValue)} hint={t.money.stockValueHint} />
          <Typography variant="body2" color="text.secondary" sx={{ mt: 1 }}>
            {t.money.materialsHint} {t.money.profitAfterFormula}
          </Typography>
        </details>
      </Box>
      {report.materials.unpriced > 0 && (
        <Alert severity="warning" sx={{ mt: 1 }}>
          {t.money.materialsUnpriced(report.materials.unpriced)}
        </Alert>
      )}
    </Block>
  );
}

function Content({ report, period }: { report: ReportDto; period: Period }) {
  const { f } = useSession();
  const t = useT();
  const { totals } = report;
  const methods = PAY_METHODS.map((m) => ({ m, ...report.methods[m] })).filter((x) => x.paidIn || x.refunded || x.spent);
  return (
    <>
      <ProfitCard totals={totals} />
      <Materials report={report} />

      {period.month && (
        <Block title={t.money.perDay}>
          <Typography variant="body2" color="text.secondary" sx={{ mb: 1 }}>
            {t.money.perDayHint}
          </Typography>
          <Days report={report} />
        </Block>
      )}

      {report.owedBack > 0 && (
        <Alert severity="warning" sx={{ mt: 2 }} action={<Button color="inherit" href="#/money/owed">{t.money.owed}</Button>}>
          {t.money.owedBackHint}
        </Alert>
      )}

      <details className="more" style={{ marginTop: 12 }}>
      <summary>{t.money.otherDetails}</summary>
      <Block title={t.money.revenue}>
        <Box sx={card}>
          <Line strong label={t.money.ordersIn(totals.orders)} value={f.money(totals.revenue)} hint={t.money.revenueHint} />
          {report.packages > 0 && <Line label={t.money.packagesSold} value={f.money(report.packages)} />}
          {report.discounts > 0 && <Line label={t.money.discounts} value={f.money(report.discounts)} hint={t.money.discountsHint} />}
        </Box>
      </Block>

      {(report.topups > 0 || report.redeemed > 0) && (
        <Block title={t.money.deposits}>
          <Box sx={card}>
            {report.topups > 0 && <Line label={t.money.topups} value={f.money(report.topups)} hint={t.money.topupsHint} />}
            {report.redeemed > 0 && <Line label={t.money.redeemed} value={f.money(report.redeemed)} hint={t.money.redeemedHint} />}
          </Box>
        </Block>
      )}

      <Block title={t.money.byMethod}>
        <Box sx={card}>
          {methods.length === 0 && <Typography color="text.secondary">{t.money.nothing}</Typography>}
          {methods.map((x) => (
            <Line
              key={x.m}
              strong
              label={t.payMethods[x.m]}
              value={f.money(x.paidIn - x.refunded - x.spent)}
              hint={t.money.methodLine(f.money(x.paidIn), f.money(x.refunded + x.spent))}
            />
          ))}
        </Box>
      </Block>

      {report.categories.length > 0 && (
        <Block title={t.money.byCategory}>
          <Box sx={card}>
            {report.categories.map((c) => (
              <Line key={c.category} label={t.expense.categories[c.category]} value={f.money(c.amount)} />
            ))}
          </Box>
        </Block>
      )}

      <Block title={t.money.balancesNow}>
        <Box sx={card}>
          <Line label={t.money.owedNow} value={f.money(report.owed)} />
          <Line label={t.money.owedBackNow} value={f.money(report.owedBack)} />
          <Line label={t.money.heldNow} value={f.money(report.held)} hint={t.money.heldHint} />
        </Box>
      </Block>
      </details>
    </>
  );
}

export function Report({ period: key }: { period?: string }) {
  const { branch } = useSession();
  const t = useT();
  const period = usePeriod(key, 'day');
  const report = useRemote<ReportDto>(`/branches/${branch.id}/reports?from=${period.from}&to=${period.to}`);
  return (
    <>
      <ToggleButtonGroup
        exclusive
        fullWidth
        color="primary"
        value={period.month ? 'month' : 'day'}
        aria-label={t.money.periodLength}
        style={{ maxWidth: 560, display: 'flex' }}
        onChange={(_, v: 'day' | 'month' | null) => v && replace(`/money/report/${v === 'month' ? period.from.slice(0, 7) : period.key.length === 7 ? 'today' : period.key}`)}
        sx={{ mt: 2 }}
      >
        <ToggleButton value="day">{t.money.daily}</ToggleButton>
        <ToggleButton value="month">{t.money.monthly}</ToggleButton>
      </ToggleButtonGroup>
      <Box sx={{ maxWidth: 560 }}>
        <PeriodNav period={period} base="/money/report" />
        <Remote of={report}>{(data) => <Content report={data} period={period} />}</Remote>
      </Box>
    </>
  );
}

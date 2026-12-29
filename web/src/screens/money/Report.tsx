import AccountBalance from '@mui/icons-material/AccountBalance';
import BarChart from '@mui/icons-material/BarChart';
import Payments from '@mui/icons-material/Payments';
import QrCode2 from '@mui/icons-material/QrCode2';
import { Alert, Box, Button, ToggleButton, ToggleButtonGroup, Typography } from '@mui/material';
import type { MouseEvent, ReactNode } from 'react';
import type { ReportDto } from '../../../../shared/api';
import { PAY_METHODS, type PayMethod } from '../../../../shared/domain';
import { profitAfterMaterials, profitOf } from '../../../../shared/money';
import { useCountUp } from '../../lib/motion';
import { useRemote } from '../../lib/remote';
import { back, go, replace } from '../../lib/router';
import { useSession } from '../../state/app';
import { useT } from '../../state/language';
import { Block, Empty, Facts, PageHead, Row } from '../../ui/common';
import { Info } from '../../ui/Info';
import { Remote } from '../../ui/Remote';
import { green, red } from '../../ui/theme';
import { PeriodNav, usePeriod, type Period } from '../Money';

/** Label dengan penjelasan yang dibuka lewat ikon (i). */
const Told = ({ label, about }: { label: string; about: string }) => (
  <>
    {label} <Info label={label}>{about}</Info>
  </>
);

function Profit({ label, about, value, children }: { label: string; about: string; value: number; children?: ReactNode }) {
  const { f } = useSession();
  const counted = useCountUp(value);
  return (
    <div className="profit">
      <span className="profit-label">
        <Told label={label} about={about} />
      </span>
      <b className={children ? 'small' : undefined} style={{ color: value < 0 ? red : green }}>
        {f.money(counted)}
      </b>
      {children}
    </div>
  );
}

/** Laba per hari. Batangnya terlalu tipis untuk jari satu per satu, jadi yang dibuka adalah hari terdekat dari ketukannya. */
function Bars({ report }: { report: ReportDto }) {
  const { f } = useSession();
  const t = useT();
  const days = report.days.map((d) => ({ day: d.day, profit: profitOf(d) }));
  const most = Math.max(1, ...days.map((d) => Math.abs(d.profit)));
  const best = days.reduce((a, b) => (b.profit > a.profit ? b : a), days[0]);
  const open = (e: MouseEvent<HTMLDivElement>) => {
    const box = e.currentTarget.getBoundingClientRect();
    const at = Math.min(days.length - 1, Math.max(0, Math.floor(((e.clientX - box.left) / box.width) * days.length)));
    go(`/money/report/${days[at].day}`);
  };
  return (
    <>
      <div className="bars" aria-hidden onClick={open}>
        {days.map((d, i) => (
          <span key={d.day} className={d.profit < 0 ? 'minus' : d === best && d.profit > 0 ? 'best' : undefined} style={{ height: `${Math.max(3, (Math.abs(d.profit) / most) * 100)}%`, animationDelay: `${i * 12}ms` }} />
        ))}
      </div>
      {best.profit > 0 && <small>{t.money.bestDay(f.day(best.day, null), f.money(best.profit))}</small>}
    </>
  );
}

/** Satu baris per hari yang ada uangnya. */
function Days({ report }: { report: ReportDto }) {
  const { f } = useSession();
  const t = useT();
  const busy = report.days.filter((d) => d.orders || d.paidIn || d.refunded || d.spent).reverse();
  return (
    <details className="more" style={{ marginTop: 8 }}>
      <summary>{t.money.perDay}</summary>
      <div className="rows">
        {busy.map((d) => (
          <Row key={d.day} title={f.day(d.day, null)} sub={t.money.dayLine(f.money(d.paidIn), f.money(d.refunded + d.spent), d.orders)} value={f.money(profitOf(d))} href={`#/money/report/${d.day}`} />
        ))}
      </div>
    </details>
  );
}

function Content({ report, period }: { report: ReportDto; period: Period }) {
  const { f, now } = useSession();
  const t = useT();
  const { totals, materials } = report;
  const quiet = !totals.orders && !totals.paidIn && !totals.refunded && !totals.spent && !materials.used && !materials.unpriced;
  const isToday = !period.month && f.day(period.key, now) === t.common.today;
  if (quiet) return <Empty art="kosong-cari" title={t.money.nothing} body={isToday ? t.money.nothingToday : t.money.nothingThen} />;
  return (
    <div className="rows">
      <Profit key={period.key} label={period.month ? t.money.profitOfMonth : t.money.profit} about={t.money.formula} value={profitOf(totals)}>
        {period.month && <Bars report={report} />}
      </Profit>
      <Facts
        rows={[
          { label: t.money.paidIn, value: f.money(totals.paidIn) },
          ...(totals.refunded ? [{ label: t.money.lessRefunds, value: f.money(-totals.refunded) }] : []),
          { label: t.money.lessExpenses, value: f.money(-totals.spent) },
        ]}
      />
      <Facts
        rows={[
          { label: <Told label={t.money.materialsUsed} about={t.money.materialsHint} />, value: f.money(materials.used) },
          { label: <Told label={t.money.profitAfter} about={t.money.profitAfterFormula} />, value: f.money(profitAfterMaterials(totals, materials)) },
        ]}
      />
      {materials.unpriced > 0 && <Alert severity="warning">{t.money.materialsUnpriced(materials.unpriced)}</Alert>}
      {report.owedBack > 0 && (
        <Alert severity="warning" action={<Button color="inherit" href="#/money/owed">{t.money.owed}</Button>}>
          {t.money.owedBackHint}
        </Alert>
      )}
      <Row icon={<BarChart />} title={t.money.otherDetails} sub={t.money.otherHint} href={`#/money/detail/${period.key}`} />
      {period.month && <Days report={report} />}
    </div>
  );
}

const useReport = (period: Period) => {
  const { branch } = useSession();
  return useRemote<ReportDto>(`/branches/${branch.id}/reports?from=${period.from}&to=${period.to}`);
};

export function Report({ period: key }: { period?: string }) {
  const t = useT();
  const period = usePeriod(key, 'day');
  const report = useReport(period);
  return (
    <Box sx={{ maxWidth: 560 }}>
      <ToggleButtonGroup
        exclusive
        fullWidth
        value={period.month ? 'month' : 'day'}
        aria-label={t.money.periodLength}
        onChange={(_, v: 'day' | 'month' | null) => v && replace(`/money/report/${v === 'month' ? period.from.slice(0, 7) : period.key.length === 7 ? 'today' : period.key}`)}
        sx={{ mt: 1.5 }}
      >
        <ToggleButton value="day">{t.money.daily}</ToggleButton>
        <ToggleButton value="month">{t.money.monthly}</ToggleButton>
      </ToggleButtonGroup>
      <PeriodNav period={period} base="/money/report" />
      <Remote of={report}>{(data) => <Content report={data} period={period} />}</Remote>
    </Box>
  );
}

const METHOD_ICON: Record<PayMethod, ReactNode> = { cash: <Payments />, transfer: <AccountBalance />, qris: <QrCode2 /> };

/** Rincian yang jarang dibuka: per cara bayar, omzet, saldo titipan, dan piutang. */
export function ReportDetails({ period: key }: { period?: string }) {
  const { f } = useSession();
  const t = useT();
  const period = usePeriod(key, 'day');
  const report = useReport(period);
  return (
    <Box sx={{ maxWidth: 560, mx: 'auto' }}>
      <PageHead title={t.money.otherDetails} sub={period.label} onBack={() => back(`/money/report/${period.key}`)} />
      <Remote of={report}>
        {(data) => {
          const methods = PAY_METHODS.map((m) => ({ m, ...data.methods[m] })).filter((x) => x.paidIn || x.refunded || x.spent);
          return (
            <>
              <Block title={t.money.byMethod}>
                {methods.length === 0 && <Typography color="textSecondary">{t.money.noMethods}</Typography>}
                <div className="rows">
                  {methods.map((x) => (
                    <Row key={x.m} icon={METHOD_ICON[x.m]} title={t.payMethods[x.m]} sub={x.refunded + x.spent ? t.money.methodLine(f.money(x.paidIn), f.money(x.refunded + x.spent)) : t.money.paidIn} value={f.money(x.paidIn - x.refunded - x.spent)} />
                  ))}
                </div>
              </Block>
              <Block title={t.money.others}>
                <Facts
                  rows={[
                    { label: <Told label={t.money.revenueOf(data.totals.orders)} about={t.money.revenueHint} />, value: f.money(data.totals.revenue) },
                    ...(data.packages ? [{ label: t.money.packagesSold, value: f.money(data.packages) }] : []),
                    ...(data.discounts ? [{ label: <Told label={t.money.discounts} about={t.money.discountsHint} />, value: f.money(data.discounts) }] : []),
                    ...(data.topups ? [{ label: <Told label={t.money.topups} about={t.money.topupsHint} />, value: f.money(data.topups) }] : []),
                    ...(data.redeemed ? [{ label: <Told label={t.money.redeemed} about={t.money.redeemedHint} />, value: f.money(data.redeemed) }] : []),
                    ...(data.materials.suppliesSpent ? [{ label: <Told label={t.money.suppliesSpent} about={t.money.suppliesSpentHint} />, value: f.money(data.materials.suppliesSpent) }] : []),
                    { label: <Told label={t.money.heldNow} about={t.money.heldHint} />, value: f.money(data.held) },
                    { label: <Told label={t.money.stockValueNow} about={t.money.stockValueHint} />, value: f.money(data.materials.stockValue) },
                    { label: t.money.owedNow, value: f.money(data.owed), color: data.owed ? red : undefined },
                    ...(data.owedBack ? [{ label: t.money.owedBackNow, value: f.money(data.owedBack), color: red }] : []),
                  ]}
                />
              </Block>
              {data.categories.length > 0 && (
                <Block title={t.money.byCategory}>
                  <Facts rows={data.categories.map((c) => ({ label: t.expense.categories[c.category], value: f.money(c.amount) }))} />
                </Block>
              )}
            </>
          );
        }}
      </Remote>
    </Box>
  );
}

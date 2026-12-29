import EventOutlined from '@mui/icons-material/EventOutlined';
import ExpandLess from '@mui/icons-material/ExpandLess';
import ExpandMore from '@mui/icons-material/ExpandMore';
import Inventory2Outlined from '@mui/icons-material/Inventory2Outlined';
import LocalShippingOutlined from '@mui/icons-material/LocalShippingOutlined';
import MoveToInbox from '@mui/icons-material/MoveToInbox';
import Payments from '@mui/icons-material/Payments';
import ReceiptLong from '@mui/icons-material/ReceiptLong';
import Settings from '@mui/icons-material/Settings';
import ShoppingBagOutlined from '@mui/icons-material/ShoppingBagOutlined';
import TaskAlt from '@mui/icons-material/TaskAlt';
import WifiOff from '@mui/icons-material/WifiOff';
import { Box, Button, Stack, Tooltip, Typography, useMediaQuery } from '@mui/material';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import type { ReportDto, SupplyDto } from '../../../shared/api';
import { addDays, dayOf } from '../../../shared/days';
import { isOpenTrip } from '../../../shared/domain';
import { dueOf, profitOf } from '../../../shared/money';
import { isLate } from '../../../shared/nota';
import { useLand } from '../lib/layout';
import { useCountUp } from '../lib/motion';
import { useRemote } from '../lib/remote';
import { go } from '../lib/router';
import { tab } from '../lib/storage';
import type { OrderView } from '../offline/project';
import { useSession } from '../state/app';
import { useT } from '../state/language';
import { ClaimTag } from '../ui/ClaimTag';
import { Block, Empty, Row, Tip } from '../ui/common';
import { ReadyTag } from '../ui/ReadyContact';
import { CardBones } from '../ui/Screens';
import { SettingsCoach, SetupCard, useSetup } from '../ui/SetupGuide';
import { StatusBar } from '../ui/StatusBar';
import { soft } from '../ui/theme';
import { useBecoming } from './Bookings';

/** Yang dibuka di kalender: semua yang terlambat, atau satu tanggal. Di tablet mendatar juga yang siap diambil. */
type Pick = 'late' | 'ready' | string;

/** Kalender tenggat: jumlah terlambat di kiri, hari ini dan tiga hari sesudahnya di kanan. */
function DueStrip({ late, days, picked, onPick }: { late: number; days: { day: string; count: number }[]; picked: Pick; onPick: (pick: Pick) => void }) {
  const { f } = useSession();
  const t = useT();
  const shown = useCountUp(late);
  return (
    <div className="due-strip" role="group" aria-label={t.today.pickDay}>
      <button type="button" className="late-box" aria-pressed={picked === 'late'} aria-label={t.today.lateCount(late)} onClick={() => onPick('late')}>
        {t.today.late}
        <b className={late > 99 ? 'long' : undefined}>{shown}</b>
      </button>
      <div className="days">
        {days.map(({ day, count }, i) => {
          const name = i === 0 ? t.common.today : f.weekday(day);
          return (
            <button key={day} type="button" className={i === 0 ? 'day day-today' : 'day'} aria-pressed={picked === day} aria-label={t.today.dayCount(i === 0 ? name : f.day(day, null), count)} onClick={() => onPick(day)}>
              {name}
              <b>{Number(day.slice(8))}</b>
              <i className={count ? undefined : 'none'}>{count}</i>
            </button>
          );
        })}
      </div>
    </div>
  );
}

/** Kalender yang sama di tablet mendatar: lima kotak sama lebar, jumlahnya selalu di pil bawah. */
function Radar({ late, days, picked, onPick }: { late: number; days: { day: string; count: number }[]; picked: Pick; onPick: (pick: Pick) => void }) {
  const { f } = useSession();
  const t = useT();
  return (
    <div className="radar" role="group" aria-label={t.today.pickDay}>
      <button type="button" className="day day-late" aria-pressed={picked === 'late'} aria-label={t.today.lateCount(late)} onClick={() => onPick('late')}>
        {t.today.lateShort}
        <b>—</b>
        <i className={late ? undefined : 'none'}>{late}</i>
      </button>
      {days.map(({ day, count }, i) => {
        const name = i === 0 ? t.common.today : f.weekday(day);
        return (
          <button key={day} type="button" className={i === 0 ? 'day day-today' : 'day'} aria-pressed={picked === day} aria-label={t.today.dayCount(i === 0 ? name : f.day(day, null), count)} onClick={() => onPick(day)}>
            {name}
            <b>{Number(day.slice(8))}</b>
            <i className={count ? undefined : 'none'}>{count}</i>
          </button>
        );
      })}
    </div>
  );
}

const Cards = ({ children }: { children: ReactNode }) => <Box className="cards deal">{children}</Box>;

/** Cukup untuk dikerjakan sekarang; sisanya dibuka kalau diminta. */
const FIRST = 4;

function Queue({ orders, first = FIRST }: { orders: OrderView[]; first?: number }) {
  const t = useT();
  const [all, setAll] = useState(false);
  const hidden = orders.length - first;
  return (
    <>
      <Cards>
        {(all ? orders : orders.slice(0, first)).map((o) => (
          <ClaimTag key={o.id} order={o} />
        ))}
      </Cards>
      {hidden > 0 && (
        <Button fullWidth size="large" endIcon={all ? <ExpandLess /> : <ExpandMore />} onClick={() => setAll(!all)} aria-expanded={all} sx={{ ...soft, mt: 1.25 }}>
          {all ? t.today.showLess : t.today.showMore(hidden)}
        </Button>
      )}
    </>
  );
}

/**
 * Uang, bahan, dan urusan luar toko: dilihat sesudah cuciannya. Dengan `land`, permintaan baru ikut di sini dan yang siap
 * diambil dibuka di daftar sebelah kanan.
 */
function ToDo({ today, ready, land }: { today: string; ready: number; land?: { asked: number; onReady: () => void } }) {
  const { boot, branch, bookings, trips, order, orders, unpaid, isOwner, f } = useSession();
  const t = useT();
  const { data: report } = useRemote<ReportDto>(isOwner ? `/branches/${branch.id}/reports?from=${today}&to=${today}` : '/me');
  const { data: supplies } = useRemote<SupplyDto[]>(`/branches/${branch.id}/supplies`);
  const low = (Array.isArray(supplies) ? supplies : []).filter((s) => s.active && s.low);
  const rides = trips.filter((x) => isOpenTrip(x.status) && x.status !== 'asked' && x.day !== null && x.day <= today && (x.kind === 'pickup' || (x.orderId && order(x.orderId)?.stage === 'ready')));
  const mine = rides.filter((x) => x.courierId === boot.me.id).length;
  // Jumlah pesanannya hanya ditulis bila semua tagihannya memang ada di perangkat ini.
  const owing = orders.filter((o) => dueOf(o) > 0);
  const known = owing.reduce((sum, o) => sum + dueOf(o), 0) === unpaid;
  if (land)
    return (
      <>
        {land.asked > 0 && <Row icon={<MoveToInbox />} tint="red" title={t.today.requests(land.asked)} sub={t.today.requestsHint} href="#/bookings" />}
        {ready > 0 && <Row icon={<ShoppingBagOutlined />} tint="green" title={t.today.readyCount(ready)} sub={t.today.readyHint} onClick={land.onReady} />}
        {rides.length > 0 && <Row icon={<LocalShippingOutlined />} title={t.today.trips(rides.length)} sub={mine ? t.today.tripsMine(mine) : t.today.tripsHint} href="#/trips" />}
        {low.length > 0 && <Row icon={<Inventory2Outlined />} tint="amber" title={t.flow.lowStock(low.length)} sub={low.map((s) => s.name).join(', ')} href="#/money/stock" />}
        {unpaid > 0 && <Row icon={<ReceiptLong />} title={t.today.unpaid} sub={known ? t.customers.orders(owing.length) : t.today.unpaidHint} value={f.money(unpaid)} href="#/money/owed" />}
        {isOwner && report && 'totals' in report && <Row icon={<Payments />} title={t.today.profit} sub={t.today.moneyIn(f.money(report.totals.paidIn))} value={f.money(profitOf(report.totals))} href="#/money/report" />}
        {land.asked === 0 && rides.length === 0 && <Row icon={<LocalShippingOutlined />} title={t.nav.online} sub={t.today.onlineHint} href="#/bookings" />}
      </>
    );
  return (
    <Block title={t.today.toDo}>
      <div className="rows">
        {ready > 0 && <Row icon={<ShoppingBagOutlined />} tint="green" title={t.today.readyWaiting} sub={t.today.readyHint} value={ready} onClick={openReady} />}
        {rides.length > 0 && <Row icon={<LocalShippingOutlined />} title={t.today.trips(rides.length)} sub={mine ? t.today.tripsMine(mine) : t.today.tripsHint} href="#/trips" />}
        {unpaid > 0 && <Row icon={<ReceiptLong />} title={t.today.unpaid} sub={known ? t.customers.orders(owing.length) : t.today.unpaidHint} value={f.money(unpaid)} href="#/money/owed" />}
        {isOwner && report && 'totals' in report && <Row icon={<Payments />} title={t.today.profit} sub={t.today.moneyIn(f.money(report.totals.paidIn))} value={f.money(profitOf(report.totals))} href="#/money/report" />}
        {low.length > 0 && <Row icon={<img src="/img/bahan.webp" alt="" />} tint="amber" title={t.flow.lowStock(low.length)} sub={low.map((s) => s.name).join(', ')} href="#/money/stock" />}
        {!bookings.some((b) => b.status === 'new') && !trips.some((x) => x.status === 'asked') && rides.length === 0 && <Row icon={<LocalShippingOutlined />} title={t.nav.online} sub={t.today.onlineHint} href="#/bookings" />}
      </div>
    </Block>
  );
}

const openReady = () => {
  tab.set('stage', 'ready');
  go('/board');
};

/** Menempel di atas saat digulir, dengan judul kecil di atasnya. */
function Sticky({ children }: { children: ReactNode }) {
  const t = useT();
  const mark = useRef<HTMLDivElement>(null);
  const [stuck, setStuck] = useState(false);
  useEffect(() => {
    const watch = new IntersectionObserver(([entry]) => setStuck(!entry.isIntersecting && entry.boundingClientRect.top < 60), { rootMargin: '-46px 0px 0px' });
    watch.observe(mark.current!);
    return () => watch.disconnect();
  }, []);
  return (
    <>
      <div ref={mark} />
      {stuck && (
        <Box aria-hidden sx={{ position: 'fixed', zIndex: 3, inset: '0 0 auto', height: 46, px: 'var(--pad)', pt: 1.5, bgcolor: 'background.default', fontWeight: 800, fontSize: '1.0625rem' }}>
          {t.today.title}
        </Box>
      )}
      <Box sx={{ position: 'sticky', zIndex: 2, top: 46, mx: 'calc(var(--pad) * -1)', px: 'var(--pad)', pb: 2, bgcolor: 'background.default' }}>{children}</Box>
    </>
  );
}

export function Today() {
  const { orders, customers, bookings, trips, boot, branch, isOwner, f, now, loaded, online, refresh } = useSession();
  const t = useT();
  const side = useMediaQuery('(min-width:700px)');
  const land = useLand();
  const becoming = useBecoming();
  const setup = useSetup();
  const [avatar, setAvatar] = useState<HTMLElement | null>(null);
  const today = dayOf(now, branch.timezone);
  const open = orders.filter((o) => !o.cancelledAt && o.stage !== 'picked_up').sort((a, b) => a.dueAt.localeCompare(b.dueAt));
  const working = open.filter((o) => o.stage !== 'ready');
  const late = working.filter((o) => isLate(o, now));
  const dueOn = (day: string) => working.filter((o) => !isLate(o, now) && dayOf(new Date(o.dueAt), branch.timezone) === day);
  const days = [0, 1, 2, 3].map((n) => addDays(today, n)).map((day) => ({ day, count: dueOn(day).length }));
  // Yang paling lama menunggu diambil di atas.
  const ready = open.filter((o) => o.stage === 'ready').sort((a, b) => a.stageAt.localeCompare(b.stageAt));
  const asked = bookings.filter((b) => b.status === 'new' && !becoming.has(b.id)).length + trips.filter((x) => x.status === 'asked').length;

  // Belum dipilih = yang paling mendesak. Tanggal kemarin yang masih terpilih lewat tengah malam kembali ke bawaan.
  const [choice, setChoice] = useState<Pick | null>(null);
  const picked = choice === 'late' || (choice === 'ready' && land && ready.length > 0) || days.some((d) => d.day === choice) ? choice! : late.length ? 'late' : today;
  const list = picked === 'late' ? late : picked === 'ready' ? ready : dueOn(picked);
  const tomorrow = days[1];
  const listTitle = picked === 'late' ? t.today.late : picked === 'ready' ? t.today.readyWaiting : f.day(picked, now);
  const allDone = list.length === 0 && late.length === 0 && (picked === today || picked === 'late');
  const fresh = orders.length + customers.length + bookings.length === 0;

  const head = side ? (
    <Box sx={{ mb: 2 }}>
      <Typography variant="h1">{t.today.title}</Typography>
      <Typography color="textSecondary">{t.today.greeting(f.longDate(now), boot.me.name)}</Typography>
    </Box>
  ) : (
    <Stack component="header" direction="row" spacing={1.25} sx={{ alignItems: 'center', mb: 1.75 }}>
      <Box sx={{ flex: 1, minWidth: 0 }}>
        <Typography component="h1" className="unseen">
          {t.today.title}
        </Typography>
        <Typography noWrap color="textSecondary" sx={{ fontSize: '0.8125rem' }}>
          {t.today.hello(boot.me.name)}
        </Typography>
        <Typography variant="h1" component="p">
          {f.longDate(now)}
        </Typography>
      </Box>
      {!online && (
        <span className="pill pill-today">
          <WifiOff />
          {t.sync.offlineChip}
        </span>
      )}
      <Tooltip title={t.nav.settings}>
        <a ref={setAvatar} className="avatar" href="#/settings" aria-label={t.nav.me(boot.me.name)}>
          {boot.me.name.trim().slice(0, 1).toUpperCase()}
          {isOwner && (
            <span className="avatar-gear" aria-hidden>
              <Settings />
            </span>
          )}
        </a>
      </Tooltip>
      {/* Setelah semua langkahnya beres, sekali saja: beginilah cara kembali ke Pengaturan. */}
      {avatar && setup && !setup.open && loaded && boot.me.tourSeen && !boot.me.guideSeen && <SettingsCoach anchor={avatar} />}
    </Stack>
  );
  const strip = <DueStrip late={late.length} days={days} picked={picked} onPick={setChoice} />;
  // `ready` tidak pernah terpilih di sini, jadi sisanya selalu tanggal.
  const title = () =>
    picked === 'late' ? t.today.lateTitle(late.length) : picked === today ? t.today.todayTitle(list.length) : t.today.dayTitle(list.length, picked === tomorrow.day ? t.common.tomorrow.toLowerCase() : f.day(picked, null));
  const headline = !land && !allDone && (
    <Typography variant="h2" sx={{ mb: 1.5, fontSize: '1.4rem !important', lineHeight: 1.2, color: picked === 'late' ? 'error.main' : picked === today ? 'warning.main' : 'text.primary' }} aria-live="polite">
      {title()}
    </Typography>
  );
  const readyCards = ready.length > 0 && (side || picked === today) && (
    <section>
      <Stack direction="row" sx={{ alignItems: 'center', justifyContent: 'space-between', mt: 1 }}>
        <Typography variant="h2">{t.today.section(t.today.readyWaiting, ready.length)}</Typography>
        <Tip title={t.today.seeReady}>
          <Button onClick={openReady}>{t.today.see}</Button>
        </Tip>
      </Stack>
      <Cards>
        {ready.slice(0, side ? 6 : 3).map((o) => (
          <ReadyTag key={o.id} order={o} />
        ))}
      </Cards>
    </section>
  );

  const card = loaded && setup?.open && <SetupCard steps={setup.steps} />;
  if (land) {
    const line = !loaded ? null : fresh ? t.today.emptyTitle : late.length ? t.today.lateTitle(late.length) : days[0].count ? t.today.todayTitle(days[0].count) : t.today.onTime;
    return (
      <div className="today">
        <header className="land-head">
          <h1 className="unseen">{t.today.title}</h1>
          <p className="today-date">{f.longDate(now)}</p>
          <p className={late.length ? 'today-line late' : 'today-line'} aria-live="polite">
            {line ?? t.today.title}
          </p>
          <StatusBar />
        </header>
        {!loaded ? (
          online ? (
            <div className="today-cols" aria-busy>
              <div className="bone" style={{ height: 118 }} aria-hidden />
              <CardBones />
            </div>
          ) : (
            <Empty art="offline" title={t.sync.offlineTitle} body={t.today.noCopy}>
              <Button variant="outlined" size="large" onClick={() => void refresh().catch(() => {})}>
                {t.common.retry}
              </Button>
            </Empty>
          )
        ) : (
          <div className="today-cols">
            <div className="today-side">
              <section>
                <h2>{t.today.radar}</h2>
                <Radar late={late.length} days={days} picked={picked} onPick={setChoice} />
              </section>
              {card}
              <section>
                <h2>{t.today.toDo}</h2>
                <div className="land-card">
                  <ToDo today={today} ready={ready.length} land={{ asked, onReady: () => setChoice('ready') }} />
                </div>
              </section>
            </div>
            <section className="today-list" aria-label={listTitle}>
              <div className="today-list-head">
                <h2>{listTitle}</h2>
                {picked === 'ready' && (
                  <Tip title={t.today.seeReady}>
                    <Button onClick={openReady}>{t.today.see}</Button>
                  </Tip>
                )}
              </div>
              {list.length === 0 ? (
                <div className="land-card">
                  <Empty tone="ok" icon={<TaskAlt />} title={fresh ? t.today.emptyTitle : t.today.noneDue} body={fresh ? t.today.emptyHintWide : t.today.noneDueHint} />
                </div>
              ) : picked === 'ready' ? (
                <Cards key="ready">
                  {list.map((o) => (
                    <ReadyTag key={o.id} order={o} />
                  ))}
                </Cards>
              ) : (
                <Queue key={picked} orders={list} first={8} />
              )}
            </section>
          </div>
        )}
      </div>
    );
  }
  if (!loaded || fresh)
    return (
      <Box sx={{ maxWidth: 1080, mx: 'auto' }}>
        {head}
        {!side && <Box sx={{ '&:not(:empty)': { mb: 1.75 } }}><StatusBar /></Box>}
        {card}
        {loaded && setup?.open ? (
          <Typography color="textSecondary" sx={{ mt: 2, textAlign: side ? 'left' : 'center', fontSize: '0.8125rem' }}>
            {`${t.today.emptyTitle}. ${side ? t.today.emptyHintWide : t.today.emptyHint}`}
          </Typography>
        ) : loaded ? (
          <Empty art="kosong-cari" title={t.today.emptyTitle} body={side ? t.today.emptyHintWide : t.today.emptyHint} />
        ) : online ? (
          <>
            <div className="due-strip" aria-hidden>
              <div className="bone" style={{ height: 104 }} />
              <div className="bone" style={{ height: 104 }} />
            </div>
            <Box sx={{ mt: 2.5 }}>
              <CardBones />
            </Box>
          </>
        ) : (
          <Empty art="offline" title={t.sync.offlineTitle} body={t.today.noCopy}>
            <Button variant="outlined" size="large" onClick={() => void refresh().catch(() => {})}>
              {t.common.retry}
            </Button>
          </Empty>
        )}
      </Box>
    );

  return (
    <Box sx={{ maxWidth: 1080, mx: 'auto' }}>
      {head}
      {!side && <Box sx={{ '&:not(:empty)': { mb: 1.75 } }}><StatusBar /></Box>}
      {card}
      <Box sx={{ display: 'grid', gridTemplateColumns: { xs: 'minmax(0, 1fr)', lg: 'minmax(0, 1fr) 340px' }, columnGap: 4, alignItems: 'start' }}>
        <Box sx={{ minWidth: 0 }}>
          {headline}
          {side ? <Box sx={{ mb: 2.5 }}>{strip}</Box> : <Sticky>{strip}</Sticky>}
          {/* Ada orang yang menunggu jawaban, jadi ini paling atas. */}
          {asked > 0 && (
            <Box sx={{ mb: 1.25 }}>
              <Row icon={<MoveToInbox />} tint="red" title={t.today.requests(asked)} sub={t.today.requestsHint} href="#/bookings" />
            </Box>
          )}
          {allDone ? (
            <Empty art="kosong-beres" title={t.today.doneTitle} body={[t.today.doneBody, ...(tomorrow.count ? [t.today.tomorrowCount(tomorrow.count)] : [])].join(' ')}>
              {tomorrow.count > 0 && (
                <Tip title={t.today.seeTomorrowTip}>
                  <Button variant="outlined" size="large" startIcon={<EventOutlined />} onClick={() => setChoice(tomorrow.day)}>
                    {t.today.seeTomorrow}
                  </Button>
                </Tip>
              )}
            </Empty>
          ) : list.length ? (
            <Queue key={picked} orders={list} />
          ) : (
            <Typography color="textSecondary" sx={{ py: 1 }}>
              {picked === today ? t.today.noDue : t.today.noneThatDay}
            </Typography>
          )}
          {readyCards}
        </Box>
        <Box sx={{ minWidth: 0 }}>
          <ToDo today={today} ready={readyCards ? 0 : ready.length} />
        </Box>
      </Box>
    </Box>
  );
}

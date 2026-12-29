/** Potongan tampilan yang dipakai di halaman lacak dan di dalam akun pelanggan. */
import AssignmentReturnOutlined from '@mui/icons-material/AssignmentReturnOutlined';
import Checkroom from '@mui/icons-material/Checkroom';
import Chat from '@mui/icons-material/Chat';
import Download from '@mui/icons-material/Download';
import History from '@mui/icons-material/History';
import LocalLaundryService from '@mui/icons-material/LocalLaundryService';
import LocalShippingOutlined from '@mui/icons-material/LocalShippingOutlined';
import Phone from '@mui/icons-material/Phone';
import PrintOutlined from '@mui/icons-material/PrintOutlined';
import QrCode2 from '@mui/icons-material/QrCode2';
import ReceiptLong from '@mui/icons-material/ReceiptLong';
import WhatsApp from '@mui/icons-material/WhatsApp';
import { Alert, Box, Button, Typography } from '@mui/material';
import { useState, type ReactNode } from 'react';
import type { BranchDto, PublicBookingDto, PublicOrderDto, PublicTripDto } from '../../../shared/api';
import { countPieces, shownStage } from '../../../shared/domain';
import { localName, type Dictionary, type Formatters } from '../../../shared/i18n';
import { dueOf, owedBackOf } from '../../../shared/money';
import { buildNota, contentsRows, isLate } from '../../../shared/nota';
import { waLink, waNumber } from '../../../shared/phone';
import { tagText } from '../../../shared/temp-code';
import { errorText, failedWith } from '../lib/api';
import { go } from '../lib/router';
import { useLanguage, useT } from '../state/language';
import { useToast } from '../state/toast';
import { Block, Dock, Facts, LanguagePicker, PageHead, Row, Sheet, Tip } from '../ui/common';
import { useDisplay } from '../ui/display';
import { orderFacts } from '../ui/orderFacts';
import { PaidSticker } from '../ui/PaidSticker';
import { usePrintNota } from '../ui/PrintNota';
import { QrisPicture, qrisPng, useQrisSvg } from '../ui/QrisPicture';
import { Receipt } from '../ui/Receipt';
import { Notice } from '../ui/Screens';
import { Steps } from '../ui/Steps';
import { useStages } from '../ui/stages';
import { red } from '../ui/theme';

export const card = { bgcolor: 'background.paper', border: 1, borderColor: 'divider', borderRadius: 2, p: 2 } as const;

const deliveryOf = (order: PublicOrderDto) => order.trips.findLast((x) => x.kind === 'delivery' && x.status !== 'cancelled' && x.status !== 'asked');

/** Keadaan cucian sekarang dalam kata-kata pemiliknya. */
export function stageText(order: PublicOrderDto, t: Dictionary, detail: boolean): string {
  if (order.cancelledAt) return t.my.cancelled;
  const delivery = deliveryOf(order);
  if (order.stage === 'ready' && delivery) return delivery.status === 'on_way' ? t.my.tripStatuses.on_way : t.my.readyToDeliver;
  if (order.stage === 'picked_up' && delivery?.status === 'done') return t.my.delivered;
  return !detail && shownStage(order.stage, detail) === 'received' ? t.my.working : t.my.stages[order.stage];
}

const summaryOf = (order: PublicOrderDto, t: Dictionary, f: Formatters, lang: 'id' | 'en') => order.lines.map((l) => `${f.qty(l.qtyCenti)} ${t.units[l.unit]} ${localName(l, lang)}`).join(' · ');

/** Judul satu cucian: nomor tagnya, atau isinya bila toko tidak memakai nomor tag. */
export function useOrderTitle(f: Formatters) {
  const { t, lang } = useLanguage();
  const { tags } = useDisplay();
  return (order: PublicOrderDto) => (tags ? t.order.title(tagText(order)) : summaryOf(order, t, f, lang));
}

/** Cucian yang sedang jalan: kartu besar, hijau begitu bisa diambil. */
export function NowCard({ order, f, now }: { order: PublicOrderDto; f: Formatters; now: Date }) {
  const { t } = useLanguage();
  const { detail } = useStages();
  const title = useOrderTitle(f);
  const due = dueOf(order);
  const ready = order.stage === 'ready';
  return (
    <a className={ready ? 'now-card is-ready' : 'now-card'} href={`#/order/${order.id}`}>
      <span>
        <span className="now-title">{stageText(order, t, detail)}</span>
        <span className="now-line">
          {title(order)} · {due > 0 ? t.tag.owed(f.money(due)) : t.tag.paid}
          {!ready && (
            <>
              <br />
              {isLate(order, now) ? t.my.lateShort : t.my.readyBy(f.mid(f.when(order.dueAt, now)))}
            </>
          )}
        </span>
        <span className="now-open">{t.my.open}</span>
      </span>
      {due === 0 ? <PaidSticker /> : ready ? <Checkroom /> : <LocalLaundryService />}
    </a>
  );
}

/** Cucian yang sudah selesai atau batal, satu baris saja. */
export function PastRow({ order, f, now }: { order: PublicOrderDto; f: Formatters; now: Date }) {
  const { t, lang } = useLanguage();
  const { tags } = useDisplay();
  const title = useOrderTitle(f);
  const back = owedBackOf(order);
  const when = f.brief(order.cancelledAt ?? order.stageAt, now);
  const sub = [when, order.cancelledAt ? t.my.requestStatuses.cancelled : tags && summaryOf(order, t, f, lang), back > 0 && `${t.order.owedBack} ${f.money(back)}`].filter(Boolean).join(' · ');
  return <Row href={`#/order/${order.id}`} icon={<History />} tint={order.cancelledAt ? 'red' : undefined} title={title(order)} sub={sub} value={f.money(order.total)} />;
}

export function TripLines({ trips, f, now, action }: { trips: PublicTripDto[]; f: Formatters; now: Date; action?: (trip: PublicTripDto) => ReactNode }) {
  const t = useT();
  const shown = trips.filter((x) => x.status !== 'cancelled');
  if (!shown.length) return null;
  return (
    <Block title={t.my.trips}>
      <div className="rows">
        {shown.map((x) => (
          <Box key={x.id} sx={{ ...card, p: 1.5 }}>
            <Box sx={{ display: 'flex', gap: 1.5 }}>
              <span className={x.status === 'failed' ? 'row-icon tint-red' : 'row-icon'}>{x.kind === 'pickup' ? <AssignmentReturnOutlined /> : <LocalShippingOutlined />}</span>
              <span className="row-text">
                <span className="row-title">
                  {t.trip.kinds[x.kind]} · {t.my.tripStatuses[x.status]}
                </span>
                <span className="row-sub">{x.status === 'done' ? f.when(x.statusAt, now) : (f.schedule(x.day, x.slot, now) ?? t.my.noSchedule)}</span>
                {x.address && <span className="row-sub">{x.address}</span>}
                <span className="row-sub">{x.fee ? t.trip.feeOf(f.money(x.fee)) : t.trip.free}</span>
              </span>
            </Box>
            {action?.(x)}
          </Box>
        ))}
      </div>
    </Block>
  );
}

/** Tombol chat hijau; nomor toko yang bukan nomor HP dibuka sebagai telepon. */
export function ShopChat({ branch, text, label, tip, variant = 'contained' }: { branch: BranchDto; text: string; label?: string; tip?: string; variant?: 'outlined' | 'contained' }) {
  const t = useT();
  const number = waNumber(branch.phone);
  if (!number && !branch.phone) return null;
  return (
    <Tip title={number ? (tip ?? t.my.chatShopTip) : t.my.callShopTip}>
      <Button
        variant={variant}
        color="success"
        size="large"
        fullWidth
        startIcon={number ? <WhatsApp /> : <Phone />}
        {...(number ? { href: waLink(number, text), target: '_blank', rel: 'noopener noreferrer' } : { href: `tel:${branch.phone.replace(/[^\d+]/g, '')}` })}
      >
        {number ? (label ?? t.my.chatShop) : branch.phone}
      </Button>
    </Tip>
  );
}

/** Chat dengan toko sebagai satu baris menu. */
export function ChatRow({ branch, text }: { branch: BranchDto; text: string }) {
  const t = useT();
  const number = waNumber(branch.phone);
  if (!number && !branch.phone) return null;
  return <Row icon={number ? <Chat /> : <Phone />} title={number ? t.my.chatShop : t.my.callShopTip} sub={number ? branch.name : branch.phone} href={number ? waLink(number, text) : `tel:${branch.phone.replace(/[^\d+]/g, '')}`} external={!!number} />;
}

/** QR satu layar penuh. Uangnya tetap dicek dan dicatat oleh toko. */
function PayQris({ order, title, f, onBack }: { order: PublicOrderDto; title: string; f: Formatters; onBack: () => void }) {
  const t = useT();
  const { notify } = useToast();
  const [busy, setBusy] = useState(false);
  // Angka dan kodenya tidak ikut berganti selagi pelanggan memindai.
  const [shown] = useState(() => ({ due: dueOf(order), payload: order.qrisPay }));
  const save = async () => {
    setBusy(true);
    const file = await qrisPng(shown.payload);
    setBusy(false);
    if (!file) return notify(t.my.saveQrFailed, 'warning');
    const url = URL.createObjectURL(file);
    const link = document.createElement('a');
    link.href = url;
    link.download = file.name;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
  };
  return (
    <>
      <PageHead title={t.my.payQris} sub={title} onBack={onBack} />
      <Typography sx={{ mt: 1, mb: 2, textAlign: 'center', fontSize: '2.125rem', fontWeight: 800, lineHeight: 1.1 }}>{f.money(shown.due)}</Typography>
      <div className="qr-in">
        <QrisPicture payload={shown.payload} money={f.money} plain />
      </div>
      <Alert severity="info" sx={{ mt: 2 }}>
        {t.my.payQrisWait}
      </Alert>
      <Dock>
        <Tip title={t.my.saveQrTip}>
          <Button fullWidth variant="contained" size="large" startIcon={<Download />} loading={busy} onClick={() => void save()}>
            {t.my.saveQr}
          </Button>
        </Tip>
      </Dock>
    </>
  );
}

interface OrderPageProps {
  order: PublicOrderDto;
  shop: { name: string; demo: boolean };
  branch: BranchDto;
  customerName: string;
  f: Formatters;
  now: Date;
  onBack?: () => void;
  headActions?: ReactNode;
  /** Pemberitahuan di bawah judul, misalnya tanpa sambungan. */
  notice?: ReactNode;
  /** Tombol utama yang hanya ada di dalam akun, misalnya bayar dari saldo. */
  main?: ReactNode;
  /** Baris tindakan yang hanya ada di dalam akun. */
  actions?: ReactNode;
  tripAction?: (trip: PublicTripDto) => ReactNode;
}

/** Satu pesanan dari sisi pemiliknya: keadaannya, perjalanannya, tagihannya, lalu nota dan chat. */
export function OrderPage({ order, shop, branch, customerName, f, now, onBack, headActions, notice, main, actions, tripAction }: OrderPageProps) {
  const { t, lang } = useLanguage();
  const { tags } = useDisplay();
  const { detail, list, shown } = useStages();
  const title = useOrderTitle(f)(order);
  const [open, setOpen] = useState<'qris' | 'nota' | null>(null);
  const nota = buildNota({ order, customer: { name: customerName }, branch, shopName: shop.name, demo: shop.demo, lang, now, tags });
  const { svg } = useQrisSvg(open === 'nota' ? order.qrisPay : '');
  const { print, content } = usePrintNota(nota, lang, 80, svg);
  const active = !order.cancelledAt;
  const ready = order.stage === 'ready';
  const finished = ready || order.stage === 'picked_up';
  const back = owedBackOf(order);
  const at = list.indexOf(shown(order.stage));
  const pieces = countPieces(order.contents);
  const chat = tags ? t.my.chatAbout(tagText(order)) : t.my.chatAboutMine(customerName);

  if (open === 'qris' && order.qrisPay) return <PayQris order={order} title={title} f={f} onBack={() => setOpen(null)} />;
  const steps = list.map((stage, i) => {
    const reached = i <= at ? order.reached[stage] : undefined;
    return { stage, name: t.my.steps[stage], time: reached && f.brief(reached, now) };
  });
  return (
    <>
      <PageHead title={title} sub={shop.name} onBack={onBack} actions={headActions} />
      {notice}
      {active ? (
        <>
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5, mb: 2 }}>
            <Box sx={{ flex: 1, minWidth: 0 }}>
              <Typography component="p" sx={{ fontSize: '1.5rem', fontWeight: 800, lineHeight: 1.2 }}>
                {stageText(order, t, detail)}
              </Typography>
              <Typography color="textSecondary" sx={{ mt: 0.75, fontSize: '0.875rem', overflowWrap: 'anywhere' }}>
                {!finished ? (isLate(order, now) ? t.my.late : t.my.readyBy(f.mid(f.when(order.dueAt, now)))) : ready && !deliveryOf(order) ? t.my.collectAt(branch.address) : f.when(order.stageAt, now)}
              </Typography>
            </Box>
            {dueOf(order) === 0 && <PaidSticker className="paid-inline" />}
          </Box>
          <Steps steps={steps} now={at} label={t.my.progress} live={!finished} />
          <Box sx={{ mt: 1.5 }}>
            <Facts rows={orderFacts(order, t, f, lang)} />
          </Box>
        </>
      ) : (
        <>
          <Alert severity="error" sx={{ mb: 1.5 }}>
            <b>{t.my.cancelled}</b>
            {back > 0 && (
              <>
                <br />
                {t.my.refund(f.money(back))}
              </>
            )}
          </Alert>
          <Facts
            rows={
              order.paid + order.refunded > 0
                ? [
                    { label: t.order.paid, value: f.money(order.paid + order.refunded) },
                    back > 0 ? { label: t.my.refunded, value: t.my.refundedNot, color: red } : { label: t.my.refunded, value: f.money(order.refunded) },
                  ]
                : order.lines.map((l) => ({ label: `${f.qty(l.qtyCenti)} ${t.units[l.unit]} ${localName(l, lang)}`, value: f.money(l.amount) }))
            }
          />
        </>
      )}
      {pieces > 0 && active && (
        <Box sx={{ mt: 1.25 }}>
          <Facts rows={[{ label: t.order.contents, value: t.pieces(pieces), strong: true }, ...contentsRows(order.contents, lang).map((c) => ({ label: c.label, value: c.qty }))]} />
        </Box>
      )}
      <TripLines trips={order.trips} f={f} now={now} action={tripAction} />
      <Box className="rows" sx={{ mt: 2 }}>
        {actions}
        {main && order.qrisPay && <Row icon={<QrCode2 />} title={t.my.payQris} sub={t.my.payQrisTip} onClick={() => setOpen('qris')} />}
        <Row icon={<ReceiptLong />} title={t.my.receipt} sub={t.my.receiptHint} onClick={() => setOpen('nota')} />
        {active && <ChatRow branch={branch} text={chat} />}
      </Box>
      {main ? (
        <Dock>{main}</Dock>
      ) : order.qrisPay ? (
        <Dock>
          <Tip title={t.my.payQrisTip}>
            <Button fullWidth variant="contained" size="large" startIcon={<QrCode2 />} onClick={() => setOpen('qris')}>
              {t.my.payQris}
            </Button>
          </Tip>
        </Dock>
      ) : (
        !active && (
          <Dock>
            <ShopChat branch={branch} text={chat} />
          </Dock>
        )
      )}
      {open === 'nota' && (
        <Sheet
          title={t.my.receipt}
          onClose={() => setOpen(null)}
          footer={
            <Tip title={t.my.printTip}>
              <Button fullWidth variant="contained" size="large" startIcon={<PrintOutlined />} onClick={() => void print()}>
                {t.my.print}
              </Button>
            </Tip>
          }
        >
          <Receipt nota={nota} lang={lang} extra={order.qrisPay ? <QrisPicture payload={order.qrisPay} money={f.money} /> : undefined} />
        </Sheet>
      )}
      {content}
    </>
  );
}

/** Permintaan dari rumah yang belum menjadi pesanan. */
export function RequestCard({ booking, branch, f, now, children }: { booking: PublicBookingDto; branch: BranchDto; f: Formatters; now: Date; children?: ReactNode }) {
  const { t, lang } = useLanguage();
  const open = booking.status === 'new' || booking.status === 'accepted';
  const trip = booking.trips.find((x) => x.kind === 'pickup' && x.status !== 'cancelled');
  const when = f.schedule(trip?.day ?? booking.day, trip?.slot ?? booking.slot, now);
  const rides = Number(booking.pickup) + Number(booking.delivery);
  const at = booking.status === 'new' ? 0 : trip && (trip.status === 'on_way' || trip.status === 'done') ? 2 : 1;
  return (
    <Box sx={card}>
      <Typography component="p" sx={{ fontSize: '1.1875rem', fontWeight: 800, lineHeight: 1.25 }} color={open || booking.status === 'done' ? undefined : 'error'}>
        {t.my.requestStatuses[booking.status]}
      </Typography>
      <Typography color="textSecondary" sx={{ mt: 0.5, fontSize: '0.875rem' }}>
        {trip?.status === 'failed' ? t.my.tripStatuses.failed : t.my.requestBody[booking.status]}
      </Typography>
      {booking.reason && <Typography sx={{ mt: 0.5, fontSize: '0.875rem', overflowWrap: 'anywhere' }}>{t.my.requestReason(booking.reason)}</Typography>}
      {open && (
        <Box sx={{ mt: 2 }}>
          <Steps live label={t.my.progress} now={at} steps={[{ name: t.my.bookSteps.sent, time: f.brief(booking.createdAt, now) }, { name: t.my.bookSteps.accepted }, { name: booking.pickup ? t.my.bookSteps.pickup : t.my.bookSteps.bring }]} />
        </Box>
      )}
      <Box sx={{ mt: 1.5, pt: 1.5, borderTop: 1, borderColor: 'divider', display: 'grid', gap: 0.5, fontSize: '0.875rem', overflowWrap: 'anywhere' }}>
        <b>
          {booking.items.map((item) => `${localName(item, lang)}${item.qtyCenti === null ? '' : ` ${f.qty(item.qtyCenti)} ${t.units[item.unit]}`}`).join(' · ')}
          {booking.speed === 'express' && ` · ${t.speeds.express}`}
        </b>
        {open && <span>{booking.pickup ? t.booking.pickupAt(when ? f.mid(when) : t.my.noSchedule) : t.my.bringTo(branch.address)}</span>}
        {open && booking.delivery && <span>{t.booking.wantDelivery}</span>}
        {booking.address && <span>{booking.address}</span>}
        {open && rides > 0 && (
          <span>
            {rides === 2 ? t.booking.feeBoth : t.trip.fee}: {booking.tripFee ? f.money(booking.tripFee * rides) : t.trip.free}
          </span>
        )}
        {booking.promoCode && <span>{t.my.promoUsed(booking.promoCode)}</span>}
        {booking.note && <span style={{ color: '#665d73', whiteSpace: 'pre-line' }}>{booking.note}</span>}
      </Box>
      {children}
    </Box>
  );
}

/** Pilihan bahasa di pojok halaman yang dibuka tanpa akun. */
export function LanguageCorner() {
  const { t, lang, setLang } = useLanguage();
  return <LanguagePicker compact value={lang} onChange={setLang} label={t.common.language} />;
}

/** Halaman yang gagal dimuat, dengan sebabnya: putus sambungan, toko belum disiapkan, atau ditolak server. */
export function LoadFailed({ failure, retry }: { failure: unknown; retry: () => void }) {
  const t = useT();
  const [title, body] = failedWith(failure, 'NETWORK')
    ? [t.app.unreachable, t.app.unreachableHint]
    : failedWith(failure, 'SETUP_REQUIRED')
      ? [t.my.notReady, t.my.notReadyBody]
      : [t.my.notLoaded, errorText(t, failure)];
  return <Notice title={title} body={body} action={t.common.retry} onAction={retry} />;
}

export function StaleNote() {
  const t = useT();
  return (
    <Alert severity="warning" sx={{ mb: 2 }}>
      {t.my.offline}
    </Alert>
  );
}

export const toHome = () => go('/');

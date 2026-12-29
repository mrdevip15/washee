/** Potongan tampilan yang dipakai di halaman lacak dan di dalam akun pelanggan. */
import AssignmentReturnOutlined from '@mui/icons-material/AssignmentReturnOutlined';
import LocalShippingOutlined from '@mui/icons-material/LocalShippingOutlined';
import PhoneOutlined from '@mui/icons-material/PhoneOutlined';
import PrintOutlined from '@mui/icons-material/PrintOutlined';
import QrCode2Outlined from '@mui/icons-material/QrCode2Outlined';
import { Alert, Box, Button, Chip, Stack, Typography } from '@mui/material';
import { useState, type ReactNode } from 'react';
import type { BranchDto, PublicBookingDto, PublicOrderDto, PublicTripDto } from '../../../shared/api';
import { shownStage } from '../../../shared/domain';
import { localName, type Dictionary, type Formatters } from '../../../shared/i18n';
import { dueOf, owedBackOf } from '../../../shared/money';
import { buildNota, isLate } from '../../../shared/nota';
import { waNumber } from '../../../shared/phone';
import { errorText, failedWith } from '../lib/api';
import { useLanguage, useT } from '../state/language';
import { Block, LanguagePicker, Tip } from '../ui/common';
import { usePrintNota } from '../ui/PrintNota';
import { QrisPicture, useQrisSvg } from '../ui/QrisPicture';
import { Receipt } from '../ui/Receipt';
import { Notice } from '../ui/Screens';
import { TagStub } from '../ui/TagStub';
import { stampPurple } from '../ui/theme';
import { ChatButton } from '../ui/WhatsAppButton';
import { useStages } from '../ui/stages';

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

/** Pesanan di daftar: tag yang sama dengan yang ditempel di tas cuciannya. */
export function OrderTag({ order, f, now }: { order: PublicOrderDto; f: Formatters; now: Date }) {
  const { t, lang } = useLanguage();
  const due = dueOf(order);
  const back = owedBackOf(order);
  const open = !order.cancelledAt && order.stage !== 'ready' && order.stage !== 'picked_up';
  const { detail } = useStages();
  return (
    <a className="tag" href={`#/order/${order.id}`}>
      <TagStub order={order} />
      <Box component="span" sx={{ display: 'block', p: 1.25, minWidth: 0 }}>
        <Typography component="span" sx={{ display: 'block', fontWeight: 800 }}>
          {stageText(order, t, detail)}
        </Typography>
        <Typography component="span" noWrap variant="body2" color="text.secondary" sx={{ display: 'block' }}>
          {summaryOf(order, t, f, lang)}
        </Typography>
        <Typography component="span" variant="body2" sx={{ display: 'block', mt: 0.5, fontWeight: 700 }}>
          {open ? (isLate(order, now) ? t.my.lateShort : t.my.readyBy(f.when(order.dueAt, now))) : f.when(order.cancelledAt ?? order.stageAt, now)}
        </Typography>
        <Box component="span" sx={{ display: 'flex', gap: 0.75, mt: 0.75, flexWrap: 'wrap' }}>
          {order.speed === 'express' && <Chip component="span" size="small" color="primary" label={t.speeds.express} />}
          {!order.cancelledAt && <Chip component="span" size="small" variant="outlined" color={due ? 'error' : 'success'} label={due ? t.tag.owed(f.money(due)) : t.tag.paid} />}
          {back > 0 && <Chip component="span" size="small" color="primary" label={`${t.order.owedBack} ${f.money(back)}`} />}
        </Box>
      </Box>
    </a>
  );
}

/** Perjalanan cucian sebagai tali tag: simpul yang sudah dilewati berwarna tahapnya. */
function Steps({ order, f, now }: { order: PublicOrderDto; f: Formatters; now: Date }) {
  const t = useT();
  const { detail, list, shown } = useStages();
  const at = list.indexOf(shown(order.stage));
  return (
    <ol className="steps" aria-label={t.my.progress}>
      {list.map((stage, i) => {
        const reached = order.reached[stage];
        return (
          <li key={stage} className={i < at ? 'passed' : undefined} aria-current={i === at ? 'step' : undefined}>
            <span className="step-knot" aria-hidden style={{ background: i <= at ? (stage === 'ready' ? '#1f6b35' : stampPurple) : undefined }} />
            <span>
              <Typography component="span" sx={{ display: 'block', fontWeight: i === at ? 800 : 500, color: i <= at ? 'text.primary' : 'text.secondary' }}>
                {!detail && stage === 'received' && i === at ? t.my.working : t.my.steps[stage]}
              </Typography>
              {reached && i <= at && (
                <Typography component="span" variant="body2" color="text.secondary">
                  {f.when(reached, now)}
                </Typography>
              )}
            </span>
          </li>
        );
      })}
    </ol>
  );
}

export function TripLines({ trips, f, now, action }: { trips: PublicTripDto[]; f: Formatters; now: Date; action?: (trip: PublicTripDto) => ReactNode }) {
  const t = useT();
  const shown = trips.filter((x) => x.status !== 'cancelled');
  if (!shown.length) return null;
  return (
    <Block title={t.my.trips}>
      <Stack spacing={1}>
        {shown.map((x) => (
          <Box key={x.id} sx={card}>
            <Stack direction="row" spacing={1.25}>
              {x.kind === 'pickup' ? <AssignmentReturnOutlined color="primary" /> : <LocalShippingOutlined color="primary" />}
              <Box sx={{ flex: 1, minWidth: 0 }}>
                <Typography sx={{ fontWeight: 800 }}>
                  {t.trip.kinds[x.kind]}: {t.my.tripStatuses[x.status]}
                </Typography>
                <Typography variant="body2">{x.status === 'done' ? f.when(x.statusAt, now) : (f.schedule(x.day, x.slot, now) ?? t.my.noSchedule)}</Typography>
                {x.address && (
                  <Typography variant="body2" color="text.secondary" sx={{ overflowWrap: 'anywhere' }}>
                    {x.address}
                  </Typography>
                )}
                <Typography variant="body2" color="text.secondary">
                  {x.fee ? t.trip.feeOf(f.money(x.fee)) : t.trip.free}
                </Typography>
                {action?.(x)}
              </Box>
            </Stack>
          </Box>
        ))}
      </Stack>
    </Block>
  );
}

/** Chat dengan toko; nomor toko yang bukan nomor HP dibuka sebagai telepon. */
export function ShopChat({ branch, text, label, tip, variant = 'outlined' }: { branch: BranchDto; text: string; label?: string; tip?: string; variant?: 'outlined' | 'contained' }) {
  const t = useT();
  if (waNumber(branch.phone)) return <ChatButton variant={variant} fullWidth phone={branch.phone} text={text} label={label ?? t.my.chatShop} tip={tip ?? t.my.chatShopTip} />;
  if (!branch.phone) return null;
  return (
    <Tip title={t.my.callShopTip}>
      <Button variant={variant} fullWidth startIcon={<PhoneOutlined />} href={`tel:${branch.phone.replace(/[^\d+]/g, '')}`}>
        {branch.phone}
      </Button>
    </Tip>
  );
}

interface OrderPageProps {
  order: PublicOrderDto;
  shop: { name: string; demo: boolean };
  branch: BranchDto;
  customerName: string;
  f: Formatters;
  now: Date;
  /** Tindakan yang hanya ada di dalam akun. */
  actions?: ReactNode;
  tripAction?: (trip: PublicTripDto) => ReactNode;
}

/** Satu pesanan dari sisi pemiliknya: tag, perjalanan, antar-jemput, dan nota. */
export function OrderPage({ order, shop, branch, customerName, f, now, actions, tripAction }: OrderPageProps) {
  const { t, lang } = useLanguage();
  const [showQris, setShowQris] = useState(false);
  const nota = buildNota({ order, customer: { name: customerName }, branch, shopName: shop.name, demo: shop.demo, lang, now });
  const { svg } = useQrisSvg(showQris ? order.qrisPay : '');
  const { print, content } = usePrintNota(nota, lang, 80, svg);
  const finished = order.stage === 'ready' || order.stage === 'picked_up';
  const active = !order.cancelledAt;
  const { detail } = useStages();
  return (
    <>
      <div className="tag">
        <TagStub order={order} />
        <Box sx={{ p: 1.5, minWidth: 0 }}>
          <Typography variant="h2" component="p">
            {stageText(order, t, detail)}
          </Typography>
          {active && !finished && <Typography sx={{ mt: 0.5 }}>{isLate(order, now) ? t.my.late : t.my.readyBy(f.when(order.dueAt, now))}</Typography>}
          {active && order.stage === 'ready' && !deliveryOf(order) && <Typography sx={{ mt: 0.5, overflowWrap: 'anywhere' }}>{t.my.collectAt(branch.address)}</Typography>}
          {(!active || order.stage === 'picked_up') && <Typography sx={{ mt: 0.5 }}>{f.when(order.cancelledAt ?? order.stageAt, now)}</Typography>}
          {active && finished && (
            <Box sx={{ mt: 1 }}>
              <span className="stamp">{order.stage === 'ready' ? t.order.stampReady : t.order.stampPickedUp}</span>
            </Box>
          )}
        </Box>
      </div>
      {actions}
      {active && (
        <Block title={t.my.progress}>
          <Steps order={order} f={f} now={now} />
        </Block>
      )}
      <TripLines trips={order.trips} f={f} now={now} action={tripAction} />
      <Block title={t.my.receipt}>
        <Receipt nota={nota} lang={lang} extra={showQris && order.qrisPay ? <QrisPicture payload={order.qrisPay} money={f.money} /> : undefined} />
        <Stack spacing={1} sx={{ mt: 2 }}>
          {order.qrisPay && (
            <Tip title={t.my.payQrisTip}>
              <Button variant="outlined" fullWidth startIcon={<QrCode2Outlined />} aria-pressed={showQris} onClick={() => setShowQris((open) => !open)}>
                {showQris ? t.my.payQrisHide : t.my.payQris}
              </Button>
            </Tip>
          )}
          <Tip title={t.my.printTip}>
            <Button variant="outlined" fullWidth startIcon={<PrintOutlined />} onClick={() => void print()}>
              {t.my.print}
            </Button>
          </Tip>
          <ShopChat branch={branch} text={t.my.chatAbout(nota.tag)} />
        </Stack>
      </Block>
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
  return (
    <Box sx={card}>
      <Typography variant="h2" component="p" color={open || booking.status === 'done' ? undefined : 'error'}>
        {t.my.requestStatuses[booking.status]}
      </Typography>
      <Typography sx={{ mt: 0.5 }}>{t.my.requestBody[booking.status]}</Typography>
      {booking.reason && <Typography sx={{ mt: 0.5, overflowWrap: 'anywhere' }}>{t.my.requestReason(booking.reason)}</Typography>}
      <Box component="ul" sx={{ my: 1.25, pl: 2.5 }}>
        {booking.items.map((item) => (
          <li key={item.name}>
            {localName(item, lang)}
            {item.qtyCenti !== null && ` · ${f.qty(item.qtyCenti)} ${t.units[item.unit]}`}
          </li>
        ))}
      </Box>
      {booking.speed === 'express' && <Chip size="small" color="primary" label={t.speeds.express} sx={{ mb: 1 }} />}
      {open && (
        <Typography variant="body2" sx={{ fontWeight: 700 }}>
          {booking.pickup ? (trip && trip.status !== 'planned' ? `${t.trip.kinds.pickup}: ${t.my.tripStatuses[trip.status]}` : t.booking.pickupAt(when ?? t.my.noSchedule)) : t.my.bringTo(branch.address)}
        </Typography>
      )}
      {open && booking.delivery && <Typography variant="body2">{t.booking.wantDelivery}</Typography>}
      {open && (booking.pickup || booking.delivery) && <Typography variant="body2">{booking.tripFee ? t.booking.perTrip(f.money(booking.tripFee)) : t.booking.freeTrip}</Typography>}
      {booking.address && (
        <Typography variant="body2" color="text.secondary" sx={{ overflowWrap: 'anywhere' }}>
          {booking.address}
        </Typography>
      )}
      {booking.promoCode && <Typography variant="body2">{t.my.promoUsed(booking.promoCode)}</Typography>}
      {booking.note && (
        <Typography variant="body2" color="text.secondary" sx={{ overflowWrap: 'anywhere', whiteSpace: 'pre-line' }}>
          {booking.note}
        </Typography>
      )}
      <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: 0.5 }}>
        {f.when(booking.createdAt, now)}
      </Typography>
      {children}
    </Box>
  );
}

/** Kepala halaman yang dibuka tanpa akun: nama toko dan pilihan bahasa. */
export function PublicHead({ name }: { name: string }) {
  const { t, lang, setLang } = useLanguage();
  return (
    <Stack direction="row" spacing={1} sx={{ alignItems: 'center', justifyContent: 'space-between', mb: 2 }}>
      <Typography sx={{ fontWeight: 800, minWidth: 0, overflowWrap: 'anywhere' }}>{name}</Typography>
      <LanguagePicker compact value={lang} onChange={setLang} label={t.common.language} />
    </Stack>
  );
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

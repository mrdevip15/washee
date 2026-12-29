/** Perubahan di perangkat ini yang belum diterima server: yang tinggal menunggu, dan yang butuh keputusan. */
import CheckRounded from '@mui/icons-material/CheckRounded';
import CloudSyncOutlined from '@mui/icons-material/CloudSyncOutlined';
import DeleteOutline from '@mui/icons-material/DeleteOutlined';
import OpenInNew from '@mui/icons-material/OpenInNew';
import ReplayOutlined from '@mui/icons-material/ReplayOutlined';
import Schedule from '@mui/icons-material/Schedule';
import SendOutlined from '@mui/icons-material/SendOutlined';
import { Alert, Box, Button, Stack, Typography } from '@mui/material';
import { useEffect, useState, type ReactNode } from 'react';
import { bestCover, chargeOf, type Charge, type Cover } from '../../../shared/charge';
import { countPieces, GARMENTS, TRIP_NEXT } from '../../../shared/domain';
import { localName } from '../../../shared/i18n';
import { dueOf, owedBackOf } from '../../../shared/money';
import { priceLines, type PricedLine } from '../../../shared/pricing';
import { tagText } from '../../../shared/temp-code';
import { isOrderOp, type Op, type OpOf } from '../offline/ops';
import type { OrderView } from '../offline/project';
import { back } from '../lib/router';
import { useSession } from '../state/app';
import { useLanguage, useT } from '../state/language';
import { useToast } from '../state/toast';
import { Block, ConfirmDialog, Row, Tip } from '../ui/common';
import { useDisplay } from '../ui/display';
import { useOrderName } from '../ui/orderName';
import { useStages } from '../ui/stages';
import { SettingsPage } from './settings/Page';

/** Kalimat pendek tentang isi satu perubahan. */
function useOpText() {
  const { f, order } = useSession();
  const t = useT();
  const stages = useStages();
  const nameOf = useOrderName();
  const { tags } = useDisplay();
  return (op: Op): string => {
    const known = order(op.orderId);
    const fresh = op.kind === 'create' ? op.view.customer.name : undefined;
    const who = tags || !(known || fresh) ? t.order.title(tagText({ id: op.orderId, tagNo: known?.tagNo ?? null })) : (fresh ?? nameOf(known!));
    switch (op.kind) {
      case 'create':
        return t.sync.op.create(tags ? t.orderForm.stepFor(who, op.view.customer.name) : who, f.money(op.body.expectedTotal + (op.view.charge?.fee ?? 0)));
      case 'update':
        return t.sync.op.update(who);
      case 'stage':
        return t.sync.op.stage(who, stages.names[op.body.to]);
      case 'pay':
        return t.sync.op.pay(who, f.money(op.body.amount), t.payMethods[op.body.method]);
      case 'refund':
        return t.sync.op.refund(who, f.money(op.body.amount), t.payMethods[op.body.method]);
      case 'drop':
        return t.sync.op.drop(who, f.money(op.body.amount));
      case 'cancel':
        return t.sync.op.cancel(who);
      case 'contact':
        return t.sync.op.contact(who);
      case 'photo':
        return t.sync.op.photo(who);
      case 'expense':
        return t.sync.op.expense(t.expense.categories[op.body.category], f.money(op.body.amount));
      case 'topup':
        return t.sync.op.topup(op.view.name, f.money(op.body.amount), t.payMethods[op.body.method]);
      case 'trip':
        return t.sync.op.trip(t.trip.kinds[op.view.kind], op.view.name, t.trip.statuses[op.body.to]);
    }
  };
}

interface Choice {
  label: string;
  tip: string;
  icon: ReactNode;
  run: () => Promise<void>;
  /** Bila diisi, ditanyakan dulu. */
  confirm?: { title: string; body: ReactNode };
}

/** Dua versi berdampingan; hanya baris yang berbeda. */
function Versions({ rows, mine, theirs }: { rows: { label: string; mine: ReactNode; theirs: ReactNode }[]; mine: string; theirs: string }) {
  return (
    <Box sx={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) minmax(0, 1fr)', gap: 1, my: 1.5 }}>
      <Typography variant="body2" sx={{ fontWeight: 800 }}>
        {mine}
      </Typography>
      <Typography variant="body2" sx={{ fontWeight: 800 }}>
        {theirs}
      </Typography>
      {rows.map((r) => (
        <Box key={r.label} sx={{ gridColumn: '1 / -1', borderTop: '2px dashed', borderColor: 'divider', pt: 1 }}>
          <Typography variant="caption" color="textSecondary">
            {r.label}
          </Typography>
          <Box sx={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) minmax(0, 1fr)', gap: 1, '& > *': { overflowWrap: 'anywhere', whiteSpace: 'pre-line' } }}>
            <Typography variant="body2" component="div">
              {r.mine}
            </Typography>
            <Typography variant="body2" component="div">
              {r.theirs}
            </Typography>
          </Box>
        </Box>
      ))}
    </Box>
  );
}

function useDecision(op: Op, server: OrderView | undefined): { reason: string; versions?: ReactNode; choices: Choice[] } {
  const { boot, f, now, outbox, order, customer, trips, ops } = useSession();
  const stages = useStages();
  const nameOf = useOrderName();
  const { t, lang } = useLanguage();
  const code = op.code ?? 'INTERNAL';
  const again: Choice = { label: t.sync.tryAgain, tip: t.sync.tryAgainTip, icon: <ReplayOutlined />, run: () => outbox.retry(op) };
  const mineLabel = t.sync.mine;
  const serverLabel = t.sync.server;
  /** Tagihan menurut daftar promo di perangkat ini; ongkosnya mengikuti yang sudah disepakati. */
  const charged = (lines: PricedLine[], cover: Cover[] = [], promo: string | null = null, fee = 0): Charge => chargeOf(lines, { cover, promo: boot.promos.find((p) => p.code === promo), fee });
  const coverText = (cover: Cover[]) => cover.map((c) => `${f.qty(c.qtyCenti)} ${t.units.kg}`).join(', ') || t.sync.empty;
  const linesText = (lines: PricedLine[]) => lines.map((l) => `${localName(l, lang)} ${f.qty(l.qtyCenti)} ${t.units[l.unit]}`).join('\n');

  const discard = (label: string, body: ReactNode): Choice => ({ label, tip: t.sync.discardTip, icon: <DeleteOutline />, run: () => outbox.discard(op), confirm: { title: t.sync.discardTitle, body } });

  if (op.kind === 'create') {
    // Semua yang menempel pada pesanan ini, termasuk uangnya, ikut hilang bila dibuang.
    const received = (op.body.payment?.amount ?? 0) + ops.reduce((sum, x) => (x.orderId === op.orderId && x.kind === 'pay' ? sum + x.body.amount : x.orderId === op.orderId && x.kind === 'refund' ? sum - x.body.amount : sum), 0);
    const drop = discard(t.sync.dropOrder, received > 0 ? t.sync.dropOrderPaid(f.money(received)) : t.sync.dropOrderBody);
    const pricey = code === 'PRICE_CHANGED' || code === 'SERVICE_INACTIVE' || code === 'SERVICE_NOT_FOUND' || code === 'EXPRESS_NOT_AVAILABLE';
    const { body, view } = op;
    const fee = view.charge?.fee ?? 0;
    const agreed = body.expectedTotal + fee;
    const resave = (charge: Charge, change: Partial<OpOf<'create'>['body']>, lines = view.lines) => outbox.retryCreate(op, { ...body, ...change, expectedTotal: charge.total - charge.fee }, { lines, charge });
    const without = (label: (amount: string) => string, charge: Charge, change: Partial<OpOf<'create'>['body']>): Choice => ({ label: label(f.money(charge.total)), tip: t.sync.fitTip, icon: <CheckRounded />, run: () => resave(charge, change) });
    if (code.startsWith('PROMO_')) return { reason: t.errors[code], choices: [without(t.sync.noPromo, charged(view.lines, body.cover, null, fee), { promoCode: undefined }), again, drop] };
    if (code === 'PACKAGE_TOO_LOW') {
      const cover = bestCover(view.lines, body.speed, customer(view.customer.id)?.packages ?? [], now);
      return { reason: t.errors[code], choices: [without(cover.length ? t.sync.lessPackage : t.sync.noPackage, charged(view.lines, cover, body.promoCode, fee), { cover }), again, drop] };
    }
    if (code === 'BALANCE_TOO_LOW')
      return { reason: t.errors[code], choices: [{ label: t.sync.payLater, tip: t.sync.payLaterTip, icon: <CheckRounded />, run: () => outbox.retry(op, { body: { ...body, payment: null } }) }, again, drop] };
    if (code === 'BOOKING_CLOSED') return { reason: t.sync.bookingClosed, choices: [without(t.sync.plainOrder, charged(view.lines, body.cover, body.promoCode), { bookingId: undefined }), again, drop] };
    if (!pricey) return { reason: t.errors[code], choices: [again, drop] };
    const priced = priceLines(body.lines, body.speed, boot.services);
    const fresh = priced.ok ? { ok: true as const, lines: priced.lines, charge: charged(priced.lines, body.cover, body.promoCode, fee) } : priced;
    return {
      reason: t.sync.priceReason,
      versions: (
        <Versions
          mine={t.sync.agreedPrice}
          theirs={t.sync.currentPrice}
          rows={[{ label: t.order.total, mine: <b>{f.money(agreed)}</b>, theirs: fresh.ok ? <b>{f.money(fresh.charge.total)}</b> : t.errors[fresh.error] }]}
        />
      ),
      choices: [
        { label: t.sync.keepPrice(f.money(agreed)), tip: t.sync.keepPriceTip, icon: <CheckRounded />, run: () => outbox.retry(op, { body: { ...op.body, pricesAt: op.configRev } }) },
        ...(fresh.ok && fresh.charge.total !== agreed
          ? [{ label: t.sync.newPrice(f.money(fresh.charge.total)), tip: t.sync.newPriceTip, icon: <ReplayOutlined />, run: () => resave(fresh.charge, { pricesAt: undefined }, fresh.lines) }]
          : []),
        drop,
      ],
    };
  }

  if (op.kind === 'update' && server) {
    const { body, view } = op;
    const contentsText = (c: typeof server.contents) => (countPieces(c) ? GARMENTS.filter((g) => c[g]).map((g) => `${t.garments[g]} ${c[g]}`).join('\n') + (c.othersNote ? `\n(${c.othersNote})` : '') : t.order.notCounted);
    const rows = [
      { label: t.orderForm.customer, mine: view.customer.name, theirs: customer(server.customerId)?.name ?? '' },
      { label: t.orderForm.speed, mine: t.speeds[body.speed], theirs: t.speeds[server.speed] },
      { label: t.orderForm.services, mine: linesText(view.lines), theirs: linesText(server.lines) },
      { label: t.order.contents, mine: contentsText(body.contents), theirs: contentsText(server.contents) },
      { label: t.orderForm.note, mine: body.note || t.sync.empty, theirs: server.note || t.sync.empty },
      { label: t.sync.packageUsed, mine: coverText(body.cover ?? server.cover), theirs: coverText(server.cover) },
      { label: t.orderForm.promo, mine: (body.promoCode === undefined ? server.promoCode : body.promoCode) ?? t.sync.empty, theirs: server.promoCode ?? t.sync.empty },
      { label: t.order.total, mine: f.money(body.expectedTotal + server.fee), theirs: f.money(server.total) },
    ].filter((r) => r.mine !== r.theirs);
    const versions = rows.length ? <Versions mine={mineLabel} theirs={serverLabel} rows={rows} /> : <Typography sx={{ my: 1 }}>{t.sync.sameNow}</Typography>;
    const drop = discard(t.sync.useServer, t.sync.useServerBody);
    const closed = !!server.cancelledAt || server.stage === 'picked_up';
    if (closed) return { reason: t.sync.closedReason(server.cancelledAt ? t.tag.cancelled : t.stages.picked_up), versions, choices: [drop] };
    // Dihitung ulang terhadap versi server sekarang, sama seperti menyimpan dari formulir.
    const priced = priceLines(body.lines, body.speed, boot.services, server);
    const wanted = body.promoCode === undefined ? server.promoCode : body.promoCode;
    const promoCode = code.startsWith('PROMO_') ? null : wanted;
    const owner = customer(view.customer.id);
    const cover = !priced.ok ? [] : code === 'PACKAGE_TOO_LOW' ? bestCover(priced.lines, body.speed, owner?.packages ?? [], now, owner?.id === server.customerId ? server.cover : []) : (body.cover ?? server.cover);
    const charge = charged(priced.ok ? priced.lines : [], cover, promoCode, server.fee);
    const excess = priced.ok ? Math.max(0, server.paid - charge.total) : 0;
    return {
      reason: code === 'STALE' ? t.sync.staleReason : t.errors[code],
      versions,
      choices: [
        ...(priced.ok
          ? [
              {
                label: excess ? t.sync.useMineExcess(f.money(excess)) : promoCode !== wanted ? t.sync.noPromo(f.money(charge.total)) : t.sync.useMine,
                tip: t.sync.useMineTip,
                icon: <CheckRounded />,
                run: () =>
                  outbox.retry(op, {
                    body: { ...body, cover, promoCode, baseEdit: server.editRev, expectedTotal: charge.total - charge.fee, ...(excess ? { allowExcess: true } : {}) },
                    view: { ...view, lines: priced.lines, charge },
                  }),
              },
            ]
          : []),
        drop,
      ],
    };
  }

  if (op.kind === 'stage' && server) {
    const versions = (
      <Versions
        mine={mineLabel}
        theirs={serverLabel}
        rows={[
          {
            label: t.order.stageList,
            mine: `${stages.names[op.body.to]}\n${op.byName} · ${f.when(op.shownAt, now)}`,
            theirs: server.cancelledAt ? t.tag.cancelled : `${stages.names[server.stage]}\n${server.events.findLast((e) => e.kind === 'stage_changed')?.by ?? ''} · ${f.when(server.stageAt, now)}`,
          },
        ]}
      />
    );
    const leave: Choice = { label: t.sync.keepStage(server.cancelledAt ? t.tag.cancelled : stages.names[server.stage]), tip: t.sync.discardTip, icon: <CheckRounded />, run: () => outbox.discard(op) };
    if (server.cancelledAt) return { reason: t.errors.ORDER_CLOSED, versions, choices: [leave] };
    return {
      reason: t.sync.stageReason,
      versions,
      choices: [leave, { label: t.sync.moveStage(stages.names[op.body.to]), tip: t.board.moveTip(nameOf(server), stages.names[op.body.to]), icon: <ReplayOutlined />, run: () => outbox.retry(op, { body: { from: server.stage, to: op.body.to } }) }],
    };
  }

  if ((op.kind === 'pay' || op.kind === 'refund') && server) {
    const amount = f.money(op.body.amount);
    const due = dueOf(server);
    const drop: Choice = {
      label: t.sync.dropMoney,
      tip: t.sync.dropMoneyTip,
      icon: <DeleteOutline />,
      run: () => outbox.dropMoney(op),
      confirm: { title: t.sync.dropMoneyTitle(amount), body: t.sync.dropMoneyBody },
    };
    const versions = (
      <Versions
        mine={mineLabel}
        theirs={serverLabel}
        rows={[{ label: op.kind === 'pay' ? t.order.paid : t.refund.amount, mine: `${amount} (${t.payMethods[op.body.method]})\n${op.byName} · ${f.when(op.shownAt, now)}`, theirs: op.kind === 'pay' ? (server.cancelledAt ? t.tag.cancelled : due ? t.tag.owed(f.money(due)) : t.order.fullyPaid) : `${t.refund.held} ${f.money(server.paid)}` }]}
      />
    );
    if (code === 'STALE' && op.body.customerId !== server.customerId) {
      return { reason: t.sync.ownerChanged, versions, choices: [again, drop] };
    }
    if (op.kind === 'pay' && op.body.method === 'balance') {
      // Saldonya belum terpotong, jadi tidak ada uang yang perlu dilacak: potong sebisanya, atau tidak sama sekali.
      const possible = Math.min(op.body.amount, due, customer(server.customerId)?.balance ?? 0);
      const skip: Choice = { label: t.sync.dropBalance, tip: t.sync.dropBalanceTip, icon: <DeleteOutline />, run: () => outbox.dropMoney(op), confirm: drop.confirm };
      return { reason: t.errors[code], versions, choices: [...(possible > 0 ? [{ label: t.pay.record(f.money(possible)), tip: t.order.payTip, icon: <CheckRounded />, run: () => outbox.retry(op, { body: { ...op.body, amount: possible } }) }] : []), skip] };
    }
    if (op.kind === 'pay' && (code === 'PAYMENT_TOO_LARGE' || code === 'ORDER_CLOSED')) {
      const excess = owedBackOf({ ...server, paid: server.paid + op.body.amount });
      return {
        reason: server.cancelledAt ? t.sync.payCancelled(amount) : t.sync.payTooMuch(amount),
        versions,
        choices: [{ label: excess ? t.sync.recordExcess(amount, f.money(excess)) : t.pay.record(amount), tip: t.sync.recordExcessTip, icon: <CheckRounded />, run: () => outbox.retry(op, { body: { ...op.body, allowExcess: true } }) }, drop],
      };
    }
    if (op.kind === 'refund' && code === 'REFUND_TOO_LARGE')
      return {
        reason: t.errors.REFUND_TOO_LARGE,
        versions,
        choices: [...(server.paid > 0 ? [{ label: t.refund.record(f.money(server.paid)), tip: t.refund.tip, icon: <CheckRounded />, run: () => outbox.retry(op, { body: { ...op.body, amount: server.paid } }) }] : []), drop],
      };
    return { reason: t.errors[code], versions, choices: [again, drop] };
  }

  const trip = op.kind === 'trip' ? trips.find((x) => x.id === op.orderId) : undefined;
  if (op.kind === 'trip' && trip) {
    const { to } = op.body;
    const leave: Choice = { label: t.sync.keepStage(t.trip.statuses[trip.status]), tip: t.sync.discardTip, icon: <CheckRounded />, run: () => outbox.discard(op) };
    const moves = TRIP_NEXT[trip.status].includes(to);
    return {
      reason: code === 'STALE' ? t.sync.tripReason : t.errors[code],
      versions: (
        <Versions
          mine={mineLabel}
          theirs={serverLabel}
          rows={[{ label: t.trip.kinds[trip.kind], mine: `${t.trip.statuses[to]}\n${op.byName} · ${f.when(op.shownAt, now)}`, theirs: `${t.trip.statuses[trip.status]}\n${trip.events.at(-1)?.by ?? ''} · ${f.when(trip.statusAt, now)}` }]}
        />
      ),
      choices: [leave, ...(moves ? [{ label: t.sync.moveStage(t.trip.statuses[to]), tip: t.sync.tryAgainTip, icon: <ReplayOutlined />, run: () => outbox.retry(op, { body: { ...op.body, from: trip.status } }) }] : [])],
    };
  }

  const alone = isOrderOp(op) && !order(op.orderId);
  return {
    reason: t.errors[code],
    choices: [
      ...(code === 'ACTOR_MISMATCH' ? [{ label: t.sync.asMe(boot.me.name), tip: t.sync.asMeTip, icon: <SendOutlined />, run: () => outbox.adopt(op) }] : []),
      again,
      discard(t.sync.discard, op.kind === 'topup' ? t.sync.discardTopup(f.money(op.body.amount)) : alone ? t.sync.discardAlone : t.sync.discardBody),
    ],
  };
}

function CheckCard({ op }: { op: Op }) {
  const { order, fetchOrder, f, now, boot } = useSession();
  const t = useT();
  const { notifyError } = useToast();
  const text = useOpText();
  const server = order(op.orderId);
  const { reason, versions, choices } = useDecision(op, server);
  const [asking, setAsking] = useState<Choice | null>(null);
  const [busy, setBusy] = useState(false);
  const needed = !server && op.kind !== 'create' && isOrderOp(op);
  // Pesanan lama tidak tersimpan di perangkat; versi servernya diambil dulu supaya bisa dibandingkan.
  useEffect(() => {
    if (needed) fetchOrder(op.orderId).catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [needed, op.orderId]);
  const run = async (choice: Choice) => {
    setBusy(true);
    try {
      await choice.run();
    } catch (error) {
      notifyError(error);
    }
    setBusy(false);
  };
  return (
    <Box component="article">
      <Box sx={{ bgcolor: 'background.paper', border: 1.5, borderColor: 'error.main', borderRadius: '14px', px: 1.75, py: 1.5 }}>
        <Typography sx={{ fontWeight: 800, overflowWrap: 'anywhere' }}>{text(op)}</Typography>
        <Typography variant="body2" color="textSecondary">
          {op.by === boot.me.id ? t.sync.byYou : op.byName} · {f.when(op.shownAt, now)}
        </Typography>
        <Box sx={{ mt: 1.25, pt: 1.25, borderTop: '1.5px dashed', borderColor: 'divider' }}>
          <Typography variant="caption" color="textSecondary">
            {t.sync.reason}
          </Typography>
          <Typography sx={{ fontWeight: 600 }}>{reason}</Typography>
        </Box>
        {versions}
      </Box>
      <Stack spacing={1.25} sx={{ mt: 1.25 }}>
        {choices.map((c, i) => (
          <Tip key={c.label} title={c.tip}>
            <Button size="large" fullWidth variant={i === 0 && !c.confirm ? 'contained' : 'outlined'} color={c.confirm ? 'error' : 'primary'} startIcon={c.icon} disabled={busy} onClick={() => (c.confirm ? setAsking(c) : void run(c))}>
              {c.label}
            </Button>
          </Tip>
        ))}
        {server && (
          <Tip title={t.sync.openOrderTip}>
            <Button size="large" fullWidth startIcon={<OpenInNew />} href={`#/order/${op.orderId}`}>
              {t.sync.openOrder}
            </Button>
          </Tip>
        )}
      </Stack>
      <ConfirmDialog open={!!asking} title={asking?.confirm?.title ?? ''} confirmLabel={asking?.label ?? ''} onClose={() => setAsking(null)} onConfirm={() => asking && void run(asking)}>
        {asking?.confirm?.body}
      </ConfirmDialog>
    </Box>
  );
}

function Waiting({ ops }: { ops: Op[] }) {
  const { f, now } = useSession();
  const text = useOpText();
  return (
    <div className="rows">
      {ops.map((op) => (
        <Row key={op.seq} icon={<Schedule />} title={text(op)} sub={`${op.byName} · ${f.when(op.shownAt, now)}`} />
      ))}
    </div>
  );
}

export function Sync() {
  const { boot, branch, ops, online, outbox, refresh } = useSession();
  const t = useT();
  const { notifyError } = useToast();
  const [busy, setBusy] = useState(false);
  const [taking, setTaking] = useState<{ id: string; name: string } | null>(null);

  const here = ops.filter((op) => op.branchId === branch.id);
  const check = here.filter((op) => op.state === 'check');
  const mine = here.filter((op) => op.state === 'waiting' && (op.by === boot.me.id || op.takeover === boot.me.id));
  const others = Map.groupBy(
    here.filter((op) => op.state === 'waiting' && op.by !== boot.me.id && op.takeover !== boot.me.id),
    (op) => op.by,
  );
  const elsewhere = ops.length - here.length;

  const send = async () => {
    setBusy(true);
    await refresh().catch(notifyError);
    setBusy(false);
  };

  return (
    <SettingsPage title={check.length ? t.sync.check : t.sync.title} onBack={() => back('/')}>
      {check.length > 0 && (
        <Box component="section" sx={{ mb: 3 }}>
          <Alert severity="error">
            <Typography component="h2" sx={{ fontWeight: 800, fontSize: 'inherit' }}>
              {t.sync.checkTitle(check.length)}
            </Typography>
            {t.sync.checkHint}
          </Alert>
          <Stack spacing={3} sx={{ mt: 1.5 }}>
            {check.map((op) => (
              <CheckCard key={op.seq} op={op} />
            ))}
          </Stack>
        </Box>
      )}
      {(!online || ops.length !== check.length || !ops.length) && <Alert severity={!online ? 'warning' : ops.length ? 'info' : 'success'}>{!online ? t.sync.statusOffline : ops.length ? t.sync.statusPending : t.sync.statusDone}</Alert>}
      {ops.length > check.length && (
        <Tip title={t.sync.sendNowTip}>
          <Button fullWidth size="large" variant={check.length ? 'outlined' : 'contained'} startIcon={<CloudSyncOutlined />} loading={busy} loadingPosition="start" onClick={() => void send()} sx={{ mt: 1.5 }}>
            {t.sync.sendNow}
          </Button>
        </Tip>
      )}

      {mine.length > 0 && (
        <Block title={t.sync.waitingTitle(mine.length)}>
          <Waiting ops={mine} />
        </Block>
      )}

      {[...others].map(([by, list]) => (
        <Block key={by} title={t.sync.othersTitle(list[0].byName, list.length)}>
          <Typography color="textSecondary" sx={{ mb: 1 }}>
            {t.sync.othersHint(list[0].byName)}
          </Typography>
          <Waiting ops={list} />
          <Tip title={t.sync.takeOverTip}>
            <Button fullWidth size="large" variant="outlined" startIcon={<SendOutlined />} onClick={() => setTaking({ id: by, name: list[0].byName })} sx={{ mt: 1 }}>
              {t.sync.takeOver(list[0].byName)}
            </Button>
          </Tip>
        </Block>
      ))}
      {elsewhere > 0 && (
        <Alert severity="info" sx={{ mt: 3 }}>
          {t.sync.otherBranch(elsewhere)}
        </Alert>
      )}

      <ConfirmDialog
        open={!!taking}
        danger={false}
        title={t.sync.takeOverTitle(taking?.name ?? '')}
        confirmLabel={t.sync.takeOverConfirm}
        onClose={() => setTaking(null)}
        onConfirm={() => taking && void outbox.takeOver(taking.id)}
      >
        {t.sync.takeOverBody(taking?.name ?? '', boot.me.name)}
      </ConfirmDialog>
    </SettingsPage>
  );
}

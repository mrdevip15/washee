import AccountBalanceWallet from '@mui/icons-material/AccountBalanceWallet';
import CancelOutlined from '@mui/icons-material/CancelOutlined';
import Inventory2Outlined from '@mui/icons-material/Inventory2Outlined';
import LinkOffOutlined from '@mui/icons-material/LinkOffOutlined';
import LinkOutlined from '@mui/icons-material/LinkOutlined';
import PaymentsOutlined from '@mui/icons-material/PaymentsOutlined';
import PersonOffOutlined from '@mui/icons-material/PersonOffOutlined';
import PhoneIphone from '@mui/icons-material/PhoneIphone';
import RedeemOutlined from '@mui/icons-material/RedeemOutlined';
import { Alert, Box, Button, Stack, Typography } from '@mui/material';
import { useState } from 'react';
import type { AccessLinkDto, CustomerDetailDto, CustomerDto, PackageDto } from '../../../shared/api';
import { activationText } from '../../../shared/messages';
import { waNumber } from '../../../shared/phone';
import { errorText } from '../lib/api';
import { activationLink, linksAreLocal } from '../lib/links';
import { useCountUp } from '../lib/motion';
import { useSubmit } from '../lib/submit';
import { useSession } from '../state/app';
import { useT } from '../state/language';
import { useToast } from '../state/toast';
import { Block, ConfirmDialog, Facts, Row, Sheet, Tip } from '../ui/common';
import { traceText } from '../ui/events';
import { LedgerRow } from '../ui/LedgerRow';
import { PackageLine } from '../ui/PackageLine';
import { ChatButton } from '../ui/WhatsAppButton';
import { BuyPackageDialog, ClosePackageDialog, RedeemDialog, TopUpDialog, WithdrawDialog, type WalletAction } from './WalletDialogs';

const card = { bgcolor: 'background.paper', border: 1, borderColor: 'divider', borderRadius: '14px', p: 2 } as const;

/** Kartu ungu: saldonya, poinnya, dan tombol isi saldo. */
export function Purse({ customer }: { customer: CustomerDto }) {
  const { boot, f, ops } = useSession();
  const t = useT();
  const [open, setOpen] = useState(false);
  const counted = useCountUp(customer.balance);
  const pending = ops.reduce((n, op) => (op.kind === 'topup' && op.state === 'waiting' && op.orderId === customer.id ? n + op.body.amount : n), 0);
  return (
    <>
      <div className="purse">
        <span>
          {t.wallet.balance}
          <b>{f.money(counted)}</b>
          {(boot.rules.pointsEvery !== null || customer.points > 0) && t.wallet.points(f.int(customer.points))}
        </span>
        <Button onClick={() => setOpen(true)} sx={{ flex: '0 0 auto', px: 2.5, bgcolor: '#fff', color: 'primary.dark', '&:hover': { bgcolor: '#f3eefd' } }}>
          {t.wallet.topUp}
        </Button>
      </div>
      {pending > 0 && (
        <Alert severity="info" sx={{ mt: 1.25 }}>
          {t.wallet.pendingTopUp(f.money(pending))}
        </Alert>
      )}
      {open && <TopUpDialog customer={customer} onClose={() => setOpen(false)} />}
    </>
  );
}

/** Paket, poin, tarik saldo, dan buku saldo. `detail` kosong saat riwayatnya belum termuat, misalnya tanpa sambungan. */
export function CustomerWallet({ customer, detail, onChange }: { customer: CustomerDto; detail?: CustomerDetailDto; onChange: (detail: CustomerDetailDto) => void }) {
  const { boot, f, now, online } = useSession();
  const t = useT();
  const [dialog, setDialog] = useState<'book' | WalletAction | PackageDto | null>(null);
  const [all, setAll] = useState(false);
  const { rules } = boot;
  const close = () => setDialog(null);
  const dialogProps = { customer, onClose: close, onDone: onChange };
  const entries = detail?.wallet ?? [];
  return (
    <>
      <Row icon={<AccountBalanceWallet />} title={t.wallet.more} sub={t.wallet.moreHint} onClick={() => setDialog('book')} />
      {dialog === 'book' && (
        <Sheet page title={t.wallet.more} onClose={close}>
          <Facts
            rows={[
              { label: t.wallet.balance, value: f.money(customer.balance), strong: true },
              ...(rules.pointsEvery !== null || customer.points > 0 || customer.pointHold > 0 ? [{ label: t.wallet.pointsLabel, value: f.int(customer.points) }] : []),
            ]}
          />
          {customer.pointHold > 0 && (
            <Typography variant="body2" sx={{ mt: 1 }}>
              {t.wallet.holdNote(f.int(customer.pointHold))}
            </Typography>
          )}
          {!online && (
            <Alert severity="info" sx={{ mt: 1.25 }}>
              {t.wallet.offlineHint}
            </Alert>
          )}
          <Stack direction="row" useFlexGap spacing={1} sx={{ flexWrap: 'wrap', mt: 1.25, '& > *': { flex: '1 1 140px' } }}>
            {boot.plans.some((p) => p.active) && (
              <Tip title={t.wallet.buyTip}>
                <Button variant="outlined" startIcon={<Inventory2Outlined />} disabled={!online} onClick={() => setDialog('package')}>
                  {t.wallet.buy}
                </Button>
              </Tip>
            )}
            {rules.pointsEvery !== null && customer.points > 0 && rules.pointValue > 0 && (
              <Tip title={t.wallet.redeemTip}>
                <Button variant="outlined" startIcon={<RedeemOutlined />} disabled={!online || customer.points < rules.redeemMin} onClick={() => setDialog('redeem')}>
                  {t.wallet.redeem}
                </Button>
              </Tip>
            )}
            {customer.balance > 0 && (
              <Tip title={t.wallet.withdrawTip}>
                <Button color="error" variant="outlined" startIcon={<PaymentsOutlined />} disabled={!online} onClick={() => setDialog('withdraw')}>
                  {t.wallet.withdraw}
                </Button>
              </Tip>
            )}
          </Stack>
          {customer.packages.length > 0 && (
            <Block title={t.wallet.activePackages}>
              <div className="rows">
                {customer.packages.map((p) => (
                  <Box key={p.id} sx={{ ...card, pb: 0.5 }}>
                    <PackageLine owned={p} f={f} now={now} />
                    <Tip title={t.wallet.closeTip}>
                      <Button color="error" startIcon={<CancelOutlined />} disabled={!online} onClick={() => setDialog(p)} sx={{ ml: -1 }}>
                        {t.wallet.close}
                      </Button>
                    </Tip>
                  </Box>
                ))}
              </div>
            </Block>
          )}
          {entries.length > 0 && (
            <Block title={t.wallet.book}>
              <div className="rows">
                {entries.slice(0, all ? undefined : 5).map((e) => (
                  <LedgerRow key={e.id} entry={e} href={e.tagNo !== null && e.orderId ? `#/order/${e.orderId}` : undefined} f={f} trace={[traceText(e, t, f, now), e.note].filter(Boolean).join(' · ')} />
                ))}
              </div>
              {entries.length > 5 && !all && (
                <Button fullWidth onClick={() => setAll(true)} sx={{ mt: 0.5 }}>
                  {t.wallet.showAll}
                </Button>
              )}
            </Block>
          )}
        </Sheet>
      )}
      {dialog === 'withdraw' && <WithdrawDialog {...dialogProps} />}
      {dialog === 'redeem' && <RedeemDialog {...dialogProps} />}
      {dialog === 'package' && <BuyPackageDialog {...dialogProps} />}
      {dialog !== null && typeof dialog === 'object' && <ClosePackageDialog {...dialogProps} owned={dialog} />}
    </>
  );
}

/** Akun aplikasi pelanggan: dinyalakan lewat link sekali pakai yang dikirim staf ke WhatsApp nomor itu. */
export function CustomerAccess({ customer, detail, onChange }: { customer: CustomerDto; detail: CustomerDetailDto; onChange: (detail: CustomerDetailDto) => void }) {
  const { boot, branch, f, now, online, call } = useSession();
  const t = useT();
  const { notify } = useToast();
  const { busy, failure, submit } = useSubmit();
  const [link, setLink] = useState<AccessLinkDto | null>(null);
  const [asking, setAsking] = useState(false);
  const [open, setOpen] = useState(false);
  const { state, invitedUntil, activeSince } = detail.access;
  const path = `/branches/${branch.id}/customers/${customer.id}`;
  const make = () =>
    submit(async () => {
      const made = await call<AccessLinkDto>('POST', `${path}/access-link`, {});
      setLink(made);
      onChange(made.detail);
    });
  const close = () =>
    submit(async () => {
      onChange(await call<CustomerDetailDto>('POST', `${path}/access/close`, {}));
      notify(t.access.closed);
    });
  const url = link && activationLink(link.token);
  const shop = { shopName: boot.shop.name, demo: boot.shop.demo, lang: boot.shop.noteLang, branch };
  const active = state === 'active';
  const line = invitedUntil ? t.access.invited(f.when(invitedUntil, now)) : active && activeSince ? t.access.active(f.date(activeSince)) : t.access.sendHint;
  return (
    <>
      <Row icon={<PhoneIphone />} title={t.access.title} sub={line} onClick={() => setOpen(true)} />
      {open && !url && (
        <Sheet title={t.access.title} onClose={() => setOpen(false)}>
          <Typography sx={{ fontWeight: 800 }}>{active && activeSince ? t.access.active(f.date(activeSince)) : t.access.states[state]}</Typography>
          <Typography color="textSecondary" sx={{ mt: 0.5, mb: 2, fontSize: '0.875rem' }}>
            {invitedUntil ? t.access.invited(f.when(invitedUntil, now)) : t.access.hint}
          </Typography>
          {!waNumber(customer.phone) ? (
            <Alert severity="warning">{t.errors.PHONE_NOT_WHATSAPP}</Alert>
          ) : (
            <Stack spacing={1.25}>
              <Tip title={t.access.makeTip}>
                <Button fullWidth variant="contained" size="large" startIcon={<LinkOutlined />} disabled={!online} loading={busy} loadingPosition="start" onClick={() => void make()}>
                  {active ? t.access.renew : t.access.make}
                </Button>
              </Tip>
              {(active || invitedUntil) && (
                <Tip title={active ? t.access.closeTip : t.access.revokeTip}>
                  <Button fullWidth color="error" startIcon={active ? <PersonOffOutlined /> : <LinkOffOutlined />} disabled={!online || busy} onClick={() => setAsking(true)}>
                    {active ? t.access.close : t.access.revoke}
                  </Button>
                </Tip>
              )}
            </Stack>
          )}
          {failure !== null && (
            <Alert severity="error" sx={{ mt: 1.5 }}>
              {errorText(t, failure)}
            </Alert>
          )}
        </Sheet>
      )}
      <ConfirmDialog open={asking} title={active ? t.access.closeTitle(customer.name) : t.access.revokeTitle} confirmLabel={active ? t.access.close : t.access.revoke} stayLabel={active ? undefined : t.common.dontCancel} onClose={() => setAsking(false)} onConfirm={() => void close()}>
        {active ? t.access.closeBody : t.access.revokeBody}
      </ConfirmDialog>
      {link && url && (
        <Sheet
          title={t.access.linkTitle}
          onClose={() => {
            setLink(null);
            setOpen(false);
          }}
          footer={<ChatButton fullWidth variant="contained" size="large" phone={customer.phone} text={activationText(shop, customer.name, url, link.expiresAt)} label={t.access.send} tip={t.access.sendTip} />}
        >
          <Stack spacing={2}>
            <Typography sx={{ fontSize: '0.9375rem' }}>{t.access.linkBody(customer.phone)}</Typography>
            <Box sx={{ ...card, overflowWrap: 'anywhere', fontWeight: 700 }}>{url}</Box>
            <Typography variant="body2" color="textSecondary">
              {t.access.until(f.dateTime(link.expiresAt))}
            </Typography>
            {linksAreLocal && <Alert severity="info">{t.track.localOnly}</Alert>}
          </Stack>
        </Sheet>
      )}
    </>
  );
}

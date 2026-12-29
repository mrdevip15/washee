import Add from '@mui/icons-material/Add';
import Edit from '@mui/icons-material/Edit';
import History from '@mui/icons-material/History';
import LocalShipping from '@mui/icons-material/LocalShipping';
import Place from '@mui/icons-material/Place';
import WhatsApp from '@mui/icons-material/WhatsApp';
import { Alert, Box, Button, Stack, TextField, Typography } from '@mui/material';
import { useEffect, useState } from 'react';
import type { CustomerDetailDto, CustomerDto } from '../../../shared/api';
import { dueOf, owedBackOf } from '../../../shared/money';
import { isPhone, phoneKey, waLink, waNumber } from '../../../shared/phone';
import { errorText, failedWith } from '../lib/api';
import { mapLink } from '../lib/links';
import { useRemote } from '../lib/remote';
import { back, go } from '../lib/router';
import { useSubmit } from '../lib/submit';
import { customerCopy, saveCopies } from '../offline/mirror';
import type { OrderView } from '../offline/project';
import { deviceDb, useSession } from '../state/app';
import { useLanguage, useT } from '../state/language';
import { useToast } from '../state/toast';
import { ClaimTag, workText } from '../ui/ClaimTag';
import { Block, Dock, IconAction, PageHead, roundAction, Row, Tip } from '../ui/common';
import { useDisplay } from '../ui/display';
import { FormSheet } from '../ui/FormSheet';
import { useOrderName } from '../ui/orderName';
import { CustomerAccess, CustomerWallet, Purse } from './CustomerWallet';

function EditCustomer({ customer, onClose, onSaved }: { customer: CustomerDto; onClose: () => void; onSaved: (detail: CustomerDetailDto) => void }) {
  const { call, branch } = useSession();
  const t = useT();
  const { notify } = useToast();
  const [name, setName] = useState(customer.name);
  const [phone, setPhone] = useState(customer.phone);
  const [address, setAddress] = useState(customer.address);
  const [tried, setTried] = useState(false);
  const { busy, failure, submit } = useSubmit();
  const save = () => {
    setTried(true);
    if (!name.trim() || !isPhone(phone)) return;
    void submit(async () => {
      onSaved(await call<CustomerDetailDto>('PUT', `/branches/${branch.id}/customers/${customer.id}`, { name: name.trim(), phone: phone.trim(), address: address.trim() }));
      notify(t.customers.saved);
      onClose();
    });
  };
  return (
    <FormSheet title={t.customers.editTitle} action={t.common.save} busy={busy} failure={failure} onSubmit={save} onClose={onClose}>
      <Typography color="textSecondary" sx={{ fontSize: '0.875rem' }}>
        {t.customers.editHint}
      </Typography>
      <TextField label={t.orderForm.name} value={name} onChange={(e) => setName(e.target.value)} error={tried && !name.trim()} fullWidth slotProps={{ htmlInput: { maxLength: 60, autoComplete: 'off' } }} />
      <TextField
        label={t.orderForm.phone}
        value={phone}
        onChange={(e) => setPhone(e.target.value)}
        error={tried && !isPhone(phone)}
        helperText={isPhone(phone) && !waNumber(phone) ? t.orderForm.phoneNotWa : tried && !isPhone(phone) ? t.profile.phoneInvalid : undefined}
        fullWidth
        slotProps={{ htmlInput: { inputMode: 'tel', maxLength: 24, autoComplete: 'off' } }}
      />
      <TextField label={t.customers.address} value={address} onChange={(e) => setAddress(e.target.value)} fullWidth multiline minRows={2} slotProps={{ htmlInput: { maxLength: 200, autoComplete: 'off' } }} />
      {customer.pin && address.trim() !== customer.address.trim() && <Alert severity="warning">{t.customers.pinClears}</Alert>}
      {phoneKey(phone) !== phoneKey(customer.phone) && <Alert severity="info">{t.customers.phoneCloses}</Alert>}
    </FormSheet>
  );
}

/** Yang lama cukup beberapa; sisanya dibuka lewat "Semua". */
const RECENT = 3;

export function CustomerPage({ id }: { id: string }) {
  const { branch, customer: find, orders, order: findOrder, f, online } = useSession();
  const { t, lang } = useLanguage();
  const { tags } = useDisplay();
  const nameOf = useOrderName();
  const { data, failure, reload, put } = useRemote<CustomerDetailDto>(`/branches/${branch.id}/customers/${encodeURIComponent(id)}`);
  const [editing, setEditing] = useState(false);
  const [all, setAll] = useState(false);
  const loadedCustomer = data?.customer;
  // Ikut disimpan supaya formulir pesanan mengenalinya, juga bila sambungan putus sesudahnya.
  useEffect(() => {
    if (!loadedCustomer) return;
    void saveCopies(deviceDb, { customers: [customerCopy(loadedCustomer)] }).catch(() => {});
  }, [loadedCustomer]);

  // Salinan di perangkat memuat isi saldo dan pembayaran yang belum terkirim, jadi didahulukan.
  const customer: CustomerDto | undefined = find(id) ?? data?.customer;
  // Yang ada di perangkat lebih baru (memuat perubahan yang belum terkirim); sisanya riwayat dari server.
  const local = orders.filter((o) => o.customerId === id);
  const every: OrderView[] = [...local, ...(data?.orders ?? []).filter((o) => !findOrder(o.id)).map((o) => ({ ...o, waiting: 0, check: 0 }))].sort((a, b) => b.receivedAt.localeCompare(a.receivedAt));
  const running = every.filter((o) => !o.cancelledAt && o.stage !== 'picked_up');
  const past = every.filter((o) => o.cancelledAt || o.stage === 'picked_up');
  const number = customer && waNumber(customer.phone);
  const gone = failedWith(failure, 'NOT_FOUND', 'VALIDATION') && !customer;
  const pastRow = (o: OrderView) => {
    const due = dueOf(o);
    const extra = owedBackOf(o);
    return (
      <Row
        key={o.id}
        icon={<History />}
        title={tags ? nameOf(o) : workText(o, t, f, lang)}
        sub={`${f.dayMonth(new Date(o.receivedAt))} · ${(o.cancelledAt ? t.tag.cancelled : t.stages.picked_up).toLowerCase()}`}
        value={due > 0 ? <span className="due-late">{t.tag.owed(f.money(due))}</span> : extra > 0 ? <span className="due-late">{t.tag.owedBack(f.money(extra))}</span> : f.money(o.total)}
        href={`#/order/${o.id}`}
      />
    );
  };

  return (
    <Box sx={{ maxWidth: 1080, mx: 'auto' }}>
      <PageHead
        title={customer?.name ?? t.customers.title}
        sub={customer && [customer.phone, customer.address].filter(Boolean).join(' · ')}
        onBack={() => back('/customers')}
        actions={
          customer && (
            <IconAction label={online ? t.customers.editTitle : t.customers.editOffline} disabled={!online} onClick={() => setEditing(true)} sx={roundAction}>
              <Edit fontSize="small" />
            </IconAction>
          )
        }
      />
      {failure !== null && (
        <Alert severity="warning" sx={{ mb: 1.5 }} action={<Button color="inherit" onClick={gone ? () => go('/customers') : reload}>{gone ? t.common.back : t.common.retry}</Button>}>
          {gone ? t.customers.notFound : failedWith(failure, 'NETWORK', 'UNAVAILABLE') ? t.customers.offlineHistory : errorText(t, failure)}
        </Alert>
      )}
      {!customer && failure === null && <div className="bone" style={{ height: 110 }} role="status" aria-label={t.common.loading} />}
      {customer && (
        <Box sx={{ display: 'grid', gridTemplateColumns: { xs: 'minmax(0, 1fr)', md: 'minmax(0, 6fr) minmax(0, 5fr)' }, columnGap: 3, alignItems: 'start' }}>
          <Box sx={{ minWidth: 0 }}>
            <Purse customer={customer} />
            {data && data.sameNumber.length > 0 && (
              <Alert severity="info" sx={{ mt: 1.25 }}>
                {t.customers.sameNumber}
                <Box>
                  {data.sameNumber.map((c) => (
                    <Button key={c.id} color="inherit" href={`#/customers/${c.id}`}>
                      {c.name}
                    </Button>
                  ))}
                </Box>
              </Alert>
            )}
            {running.length > 0 && (
              <Block title={t.customers.running}>
                <div className="rows">
                  {running.map((o) => (
                    <ClaimTag key={o.id} order={o} own />
                  ))}
                </div>
              </Block>
            )}
            <Stack direction="row" sx={{ alignItems: 'center', justifyContent: 'space-between', mt: 2.5, mb: past.length > RECENT ? 0 : 1.25 }}>
              <Typography variant="h2">{t.customers.before}</Typography>
              {past.length > RECENT && (
                <Button onClick={() => setAll(!all)} aria-expanded={all} sx={{ mr: -1 }}>
                  {all ? t.today.showLess : t.my.all}
                </Button>
              )}
            </Stack>
            {past.length === 0 ? <Typography color="textSecondary">{t.customers.noHistory}</Typography> : <div className="rows">{(all ? past : past.slice(0, RECENT)).map(pastRow)}</div>}
            {all && data && data.orders.length >= 100 && (
              <Typography variant="body2" color="textSecondary" sx={{ mt: 1 }}>
                {t.customers.historyLimit}
              </Typography>
            )}
          </Box>
          <Box className="rows" sx={{ minWidth: 0, mt: { xs: 1.25, md: 0 } }}>
            {data && <CustomerAccess customer={customer} detail={data} onChange={put} />}
            <CustomerWallet customer={customer} detail={data} onChange={put} />
            {number ? <Row icon={<WhatsApp />} title={t.customers.chat} sub={t.customers.chatHint} href={waLink(number, '')} external /> : <Alert severity="warning">{t.orderForm.phoneNotWa}</Alert>}
            <Row icon={<LocalShipping />} title={t.customers.askPickup} sub={online ? t.customers.askPickupHint : t.app.needsServer} href={online ? `#/bookings/new/${id}` : undefined} />
            {customer.pin && <Row icon={<Place />} title={t.customers.openPin} sub={t.customers.pinYes} href={mapLink(customer.address, customer.pin)} external />}
          </Box>
          {editing && <EditCustomer customer={customer} onClose={() => setEditing(false)} onSaved={put} />}
        </Box>
      )}
      {customer && (
        <Dock>
          <Tip title={t.customers.newOrderTip}>
            <Button fullWidth variant="contained" size="large" startIcon={<Add />} onClick={() => go(`/new/${id}`)}>
              {t.customers.newOrder(customer.name)}
            </Button>
          </Tip>
        </Dock>
      )}
    </Box>
  );
}

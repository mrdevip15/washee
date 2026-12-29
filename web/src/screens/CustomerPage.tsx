import Add from '@mui/icons-material/Add';
import ArrowBack from '@mui/icons-material/ArrowBack';
import EditOutlined from '@mui/icons-material/EditOutlined';
import LocalShippingOutlined from '@mui/icons-material/LocalShippingOutlined';
import MapOutlined from '@mui/icons-material/MapOutlined';
import WhatsApp from '@mui/icons-material/WhatsApp';
import { Alert, Box, Button, Stack, TextField, Typography } from '@mui/material';
import { useEffect, useState, type FormEvent } from 'react';
import type { CustomerDetailDto, CustomerDto } from '../../../shared/api';
import { isPhone, phoneKey, waLink, waNumber } from '../../../shared/phone';
import { errorText, failedWith } from '../lib/api';
import { mapLink } from '../lib/links';
import { useRemote } from '../lib/remote';
import { go } from '../lib/router';
import { customerCopy, saveCopies } from '../offline/mirror';
import type { OrderView } from '../offline/project';
import { deviceDb, useSession } from '../state/app';
import { useT } from '../state/language';
import { useToast } from '../state/toast';
import { ClaimTag } from '../ui/ClaimTag';
import { Block, IconAction, Sheet, Tip } from '../ui/common';
import { numberFont } from '../ui/theme';
import { CustomerAccess, CustomerWallet } from './CustomerWallet';

function EditCustomer({ customer, onClose, onSaved }: { customer: CustomerDto; onClose: () => void; onSaved: (detail: CustomerDetailDto) => void }) {
  const { call, branch } = useSession();
  const t = useT();
  const { notify } = useToast();
  const [name, setName] = useState(customer.name);
  const [phone, setPhone] = useState(customer.phone);
  const [address, setAddress] = useState(customer.address);
  const [tried, setTried] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<unknown>(null);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setTried(true);
    if (!name.trim() || !isPhone(phone) || busy) return;
    setBusy(true);
    setFailure(null);
    try {
      onSaved(await call<CustomerDetailDto>('PUT', `/branches/${branch.id}/customers/${customer.id}`, { name: name.trim(), phone: phone.trim(), address: address.trim() }));
      notify(t.customers.saved);
      onClose();
    } catch (error) {
      setFailure(error);
      setBusy(false);
    }
  };
  return (
    <Sheet
      form
      title={t.customers.editTitle}
      onClose={onClose}
      footer={
        <Button type="submit" form="customer" fullWidth variant="contained" size="large" loading={busy} sx={{ minHeight: 56 }}>
          {t.common.save}
        </Button>
      }
    >
      <Stack component="form" id="customer" noValidate spacing={2} onSubmit={submit}>
        <Typography color="text.secondary">{t.customers.editHint}</Typography>
        <TextField label={t.orderForm.name} value={name} onChange={(e) => setName(e.target.value)} error={tried && !name.trim()} fullWidth slotProps={{ htmlInput: { maxLength: 60, autoComplete: 'off' } }} />
        <TextField
          label={t.orderForm.phone}
          value={phone}
          onChange={(e) => setPhone(e.target.value)}
          error={tried && !isPhone(phone)}
          helperText={isPhone(phone) && !waNumber(phone) ? t.orderForm.phoneNotWa : tried && !isPhone(phone) ? t.profile.phoneInvalid : ' '}
          fullWidth
          slotProps={{ htmlInput: { inputMode: 'tel', maxLength: 24, autoComplete: 'off' } }}
        />
        <TextField label={t.customers.address} value={address} onChange={(e) => setAddress(e.target.value)} fullWidth multiline minRows={2} slotProps={{ htmlInput: { maxLength: 200, autoComplete: 'off' } }} />
        {customer.pin && address.trim() !== customer.address.trim() && <Alert severity="warning">{t.customers.pinClears}</Alert>}
        {phoneKey(phone) !== phoneKey(customer.phone) && <Alert severity="info">{t.customers.phoneCloses}</Alert>}
        {failure !== null && <Alert severity="error">{errorText(t, failure)}</Alert>}
      </Stack>
    </Sheet>
  );
}

export function CustomerPage({ id }: { id: string }) {
  const { branch, customer: find, orders, order: findOrder, f, online } = useSession();
  const t = useT();
  const { data, failure, reload, put } = useRemote<CustomerDetailDto>(`/branches/${branch.id}/customers/${encodeURIComponent(id)}`);
  const [editing, setEditing] = useState(false);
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
  const past: OrderView[] = [...local, ...(data?.orders ?? []).filter((o) => !findOrder(o.id)).map((o) => ({ ...o, waiting: 0, check: 0 }))].sort((a, b) => b.receivedAt.localeCompare(a.receivedAt));
  const number = customer && waNumber(customer.phone);
  const gone = failedWith(failure, 'NOT_FOUND', 'VALIDATION') && !customer;

  return (
    <Box sx={{ maxWidth: 1080, mx: 'auto' }}>
      <Stack direction="row" spacing={1} sx={{ alignItems: 'center' }}>
        <IconAction label={t.common.back} onClick={() => (history.length > 1 ? history.back() : go('/customers'))}>
          <ArrowBack />
        </IconAction>
        <Typography variant="h1" sx={{ flex: 1, minWidth: 0, overflowWrap: 'anywhere' }}>
          {customer?.name ?? t.customers.title}
        </Typography>
        {customer && (
          <IconAction label={online ? t.customers.editTitle : t.customers.editOffline} disabled={!online} onClick={() => setEditing(true)}>
            <EditOutlined />
          </IconAction>
        )}
      </Stack>
      {failure !== null && (
        <Alert severity="warning" sx={{ my: 2 }} action={<Button color="inherit" onClick={gone ? () => go('/customers') : reload}>{gone ? t.common.back : t.common.retry}</Button>}>
          {gone ? t.customers.notFound : failedWith(failure, 'NETWORK', 'UNAVAILABLE') ? t.customers.offlineHistory : errorText(t, failure)}
        </Alert>
      )}
      {customer && (
        <Box sx={{ display: 'grid', gridTemplateColumns: { xs: 'minmax(0, 1fr)', md: 'minmax(0, 6fr) minmax(0, 5fr)' }, columnGap: 3, alignItems: 'start' }}>
          <Box sx={{ minWidth: 0 }}>
          <Typography color="text.secondary">{customer.phone}</Typography>
          {customer.address && (
            <Typography variant="body2" color="text.secondary" sx={{ overflowWrap: 'anywhere' }}>
              {customer.address}
            </Typography>
          )}
          {customer.pin && (
            <Typography variant="body2" color="text.secondary">
              {t.customers.pinYes}
            </Typography>
          )}
          {data && (
            <Box sx={{ mt: 2 }}>
              {/* Hanya utang yang dibesarkan, dan hanya bila ada. */}
              {data.customer.owed > 0 && (
                <Typography sx={{ fontFamily: numberFont, fontWeight: 800, fontSize: '1.5rem', lineHeight: 1.2 }}>
                  {t.customers.owes} {f.money(data.customer.owed)}
                </Typography>
              )}
              <Typography variant="body2" color="text.secondary">
                {[`${t.customers.total}: ${f.int(data.customer.orders)}`, ...(data.customer.active ? [`${t.customers.notPicked}: ${f.int(data.customer.active)}`] : [])].join(' · ')}
              </Typography>
            </Box>
          )}
          <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1} sx={{ mt: 2 }}>
            <Tip title={t.customers.newOrderTip}>
              <Button variant="contained" size="large" startIcon={<Add />} onClick={() => go(`/new/${id}`)} sx={{ minHeight: 56, flex: 1 }}>
                {t.nav.newOrder}
              </Button>
            </Tip>
            {number ? (
              <Tip title={t.customers.chatTip}>
                <Button variant="outlined" size="large" startIcon={<WhatsApp />} href={waLink(number, '')} target="_blank" rel="noopener noreferrer" sx={{ minHeight: 56, flex: 1 }}>
                  {t.customers.chat}
                </Button>
              </Tip>
            ) : (
              <Alert severity="warning" sx={{ flex: 1 }}>
                {t.orderForm.phoneNotWa}
              </Alert>
            )}
            {customer.pin && (
              <Tip title={t.customers.openPinTip}>
                <Button variant="outlined" size="large" startIcon={<MapOutlined />} href={mapLink(customer.address, customer.pin)} target="_blank" rel="noopener noreferrer" sx={{ minHeight: 56, flex: 1 }}>
                  {t.customers.openPin}
                </Button>
              </Tip>
            )}
          </Stack>
          {data && data.sameNumber.length > 0 && (
            <Alert severity="info" sx={{ mt: 2 }}>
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
          <Tip title={t.booking.addTip}>
            <Button variant="outlined" startIcon={<LocalShippingOutlined />} disabled={!online} onClick={() => go(`/bookings/new/${id}`)} sx={{ mt: 1 }}>
              {t.customers.askPickup}
            </Button>
          </Tip>
          <CustomerWallet customer={customer} detail={data} onChange={put} />
          {data && <CustomerAccess customer={customer} detail={data} onChange={put} />}
          </Box>
          <Box sx={{ minWidth: 0 }}>
          <Block title={t.customers.history}>
            {past.length === 0 ? (
              <Typography color="text.secondary">{t.customers.noHistory}</Typography>
            ) : (
              <Box sx={{ display: 'grid', gap: 1.25, gridTemplateColumns: 'repeat(auto-fill, minmax(min(100%, 320px), 1fr))' }}>
                {past.map((o) => (
                  <ClaimTag key={o.id} order={o} title={f.date(o.receivedAt)} />
                ))}
              </Box>
            )}
            {data && data.orders.length >= 100 && (
              <Typography variant="body2" color="text.secondary" sx={{ mt: 1 }}>
                {t.customers.historyLimit}
              </Typography>
            )}
          </Block>
          </Box>
          {editing && <EditCustomer customer={customer} onClose={() => setEditing(false)} onSaved={put} />}
        </Box>
      )}
    </Box>
  );
}

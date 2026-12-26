/** Pesan dari rumah: lewat akun, atau lewat formulir umum. */
import ArrowBack from '@mui/icons-material/ArrowBack';
import { Alert, Box, Button, MenuItem, Stack, TextField, Typography } from '@mui/material';
import { useState, type FormEvent, type ReactNode } from 'react';
import type { BranchDto, PublicShopDto, ServiceDto } from '../../../shared/api';
import { PROMO_CODE_PATTERN, promoCode } from '../../../shared/charge';
import type { MyBookingInput } from '../../../shared/schemas';
import { waNumber } from '../../../shared/phone';
import { api, errorText, failedWith } from '../lib/api';
import { newId } from '../lib/id';
import { replace, useLeaveGuard } from '../lib/router';
import { useSubmit } from '../lib/submit';
import { useT } from '../state/language';
import { useToast } from '../state/toast';
import { BookingFields, bookingError, bookingWork, newBooking } from '../ui/BookingFields';
import { Block, IconAction, LeaveDialog } from '../ui/common';
import { Strip } from '../ui/Screens';
import { rememberRequest, useShop } from './Landing';
import { PublicHead, ShopChat } from './parts';
import { useMine } from './state';

interface FormProps {
  branch: BranchDto;
  services: ServiceDto[];
  now: Date;
  tripFee: number;
  address: string;
  code?: string;
  /** Isian tambahan di atas, misalnya nama dan nomor; `problem` menahan pengiriman. */
  before?: ReactNode;
  touched?: boolean;
  problem?: string | null;
  onTry?: () => void;
  onBack: string;
  send: (work: MyBookingInput) => Promise<string>;
}

function Form({ branch, services, now, tripFee, address, code: given = '', before, touched = false, problem = null, onTry, onBack, send }: FormProps) {
  const t = useT();
  const { busy, failure, submit } = useSubmit();
  const [id, setId] = useState(newId);
  const [start] = useState(() => ({ draft: newBooking(address, true), code: promoCode(decodeURIComponent(given)) }));
  const [draft, setDraft] = useState(start.draft);
  const [code, setCode] = useState(start.code);
  const [tried, setTried] = useState(false);
  const guard = useLeaveGuard(touched || draft !== start.draft || code !== start.code);
  const badCode = !!code.trim() && !PROMO_CODE_PATTERN.test(promoCode(code));
  const error = problem ?? bookingError(draft, t) ?? (badCode ? t.my.promoWrong : null);
  const save = (e: FormEvent) => {
    e.preventDefault();
    setTried(true);
    onTry?.();
    if (error) return;
    void submit(async () => {
      try {
        const next = await send({ id, ...bookingWork(draft), promoCode: code.trim() ? promoCode(code) : null });
        guard.release();
        replace(next);
      } catch (failed) {
        // Kiriman sebelumnya ternyata sampai, lalu isiannya diubah: yang ini menjadi permintaan baru.
        if (failedWith(failed, 'ID_CONFLICT')) setId(newId());
        throw failed;
      }
    });
  };
  return (
    <Box component="form" noValidate onSubmit={save}>
      <Stack direction="row" spacing={1} sx={{ alignItems: 'center', ml: -1 }}>
        <IconAction label={t.common.back} onClick={() => guard.leaveTo(onBack)}>
          <ArrowBack />
        </IconAction>
        <Typography variant="h1">{t.my.bookTitle}</Typography>
      </Stack>
      <Typography color="text.secondary" sx={{ mb: 2 }}>
        {t.my.bookHint}
      </Typography>
      {before}
      <BookingFields value={draft} onChange={setDraft} services={services} now={now} timezone={branch.timezone} tripFee={tripFee} tried={tried} />
      <TextField
        label={t.my.promoCode}
        value={code}
        onChange={(e) => setCode(e.target.value.toUpperCase())}
        error={badCode}
        helperText={badCode ? t.my.promoWrong : t.my.promoHint}
        fullWidth
        sx={{ mt: 2 }}
        slotProps={{ htmlInput: { maxLength: 24, autoCapitalize: 'characters', autoComplete: 'off', spellCheck: false } }}
      />
      <Stack spacing={2} sx={{ mt: 2 }}>
        {tried && error && <Alert severity="error">{error}</Alert>}
        {failure !== null && <Alert severity="error">{errorText(t, failure)}</Alert>}
        <Button type="submit" variant="contained" size="large" loading={busy} sx={{ minHeight: 56 }}>
          {t.my.bookSend}
        </Button>
      </Stack>
      <LeaveDialog guard={guard} />
    </Box>
  );
}

function Closed({ branch }: { branch: BranchDto }) {
  const t = useT();
  return (
    <>
      <Typography variant="h1">{t.my.bookTitle}</Typography>
      <Typography sx={{ my: 2 }}>{t.my.bookClosed}</Typography>
      <ShopChat branch={branch} text={t.my.chatBooking} />
    </>
  );
}

export function MyBooking({ code }: { code?: string }) {
  const { my, now, act } = useMine();
  const t = useT();
  const { notify } = useToast();
  if (!my.rules.bookingOpen) return <Closed branch={my.branch} />;
  const send = async (work: MyBookingInput) => {
    await act('/bookings', work);
    notify(t.my.bookSent);
    return '/';
  };
  return <Form branch={my.branch} services={my.services} now={now} tripFee={my.rules.tripFee} address={my.me.address} code={code} onBack="/" send={send} />;
}

export function PublicBooking() {
  const t = useT();
  const { shop, instead } = useShop();
  if (!shop) return instead;
  return (
    <>
      {shop.demo && <Strip>{t.app.demoBanner}</Strip>}
      <Box component="main" sx={{ maxWidth: 560, mx: 'auto', px: 2, py: 2 }}>
        <PublicHead name={shop.name} />
        {shop.bookingPublic && shop.branches.length > 0 ? <GuestForm shop={shop} /> : shop.branches[0] && <Closed branch={shop.branches[0]} />}
      </Box>
    </>
  );
}

function GuestForm({ shop }: { shop: PublicShopDto }) {
  const t = useT();
  const { notify } = useToast();
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [branchId, setBranchId] = useState(shop.branches[0].id);
  const [tried, setTried] = useState(false);
  const branch = shop.branches.find((b) => b.id === branchId) ?? shop.branches[0];
  const badPhone = !waNumber(phone);
  const send = async (work: MyBookingInput) => {
    const { token } = await api<{ token: string }>('POST', '/public/bookings', { ...work, branchId: branch.id, name: name.trim(), phone: phone.trim() });
    rememberRequest(token);
    notify(t.my.bookSent);
    return `/t/${token}`;
  };
  return (
    <Form
      branch={branch}
      services={shop.services}
      now={new Date(shop.now)}
      tripFee={shop.tripFee}
      address=""
      touched={!!(name || phone)}
      problem={!name.trim() ? t.orderForm.errNewCustomer : badPhone ? t.my.phoneWrong : null}
      onTry={() => setTried(true)}
      onBack="/"
      send={send}
      before={
        <Block title={t.my.who}>
          <Stack spacing={1.5} sx={{ mb: 3 }}>
            {shop.branches.length > 1 && (
              <TextField select label={t.my.branch} value={branch.id} onChange={(e) => setBranchId(e.target.value)} fullWidth>
                {shop.branches.map((b) => (
                  <MenuItem key={b.id} value={b.id} sx={{ whiteSpace: 'normal' }}>
                    {b.name}, {b.address}
                  </MenuItem>
                ))}
              </TextField>
            )}
            <TextField label={t.orderForm.name} value={name} onChange={(e) => setName(e.target.value)} error={tried && !name.trim()} fullWidth slotProps={{ htmlInput: { maxLength: 60, autoComplete: 'name' } }} />
            <TextField label={t.my.phone} value={phone} onChange={(e) => setPhone(e.target.value)} error={tried && badPhone} helperText={tried && badPhone ? t.my.phoneWrong : ' '} fullWidth slotProps={{ htmlInput: { inputMode: 'tel', maxLength: 24, autoComplete: 'tel' } }} />
          </Stack>
        </Block>
      }
    />
  );
}

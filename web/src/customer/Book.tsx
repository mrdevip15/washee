/** Pesan dari rumah: lewat akun, atau lewat formulir umum. */
import ArrowForward from '@mui/icons-material/ArrowForward';
import Send from '@mui/icons-material/Send';
import TwoWheeler from '@mui/icons-material/TwoWheeler';
import { Alert, Box, Button, MenuItem, Stack, TextField, Typography } from '@mui/material';
import { useState, type FormEvent, type ReactNode } from 'react';
import type { BranchDto, PublicShopDto, ServiceDto } from '../../../shared/api';
import { PROMO_CODE_PATTERN, promoCode } from '../../../shared/charge';
import { formatters } from '../../../shared/i18n';
import { waNumber } from '../../../shared/phone';
import type { MyBookingInput } from '../../../shared/schemas';
import { api, errorText, failedWith } from '../lib/api';
import { newId } from '../lib/id';
import { replace, useLeaveGuard } from '../lib/router';
import { useSubmit } from '../lib/submit';
import { useLanguage, useT } from '../state/language';
import { BookingFields, bookingError, BookingNote, bookingWork, newBooking } from '../ui/BookingFields';
import { Dock, Empty, LeaveDialog, PageHead, Tip } from '../ui/common';
import { Steps } from '../ui/Steps';
import { rememberRequest, useShop } from './Landing';
import { LanguageCorner, ShopChat, toHome } from './parts';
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
  headActions?: ReactNode;
  /** Menjawab alamat tempat jawabannya bisa dilihat. */
  send: (work: MyBookingInput) => Promise<string>;
}

/** Tampil sekali setelah terkirim, lalu menuju tempat jawaban toko terlihat. */
function Sent({ work, branch, now, next }: { work: MyBookingInput; branch: BranchDto; now: Date; next: string }) {
  const { t, lang } = useLanguage();
  const when = work.pickup ? formatters(lang, branch.timezone).schedule(work.day ?? null, work.slot ?? null, now) : null;
  return (
    <>
      <Empty
        art="kosong-beres"
        level="h1"
        title={t.my.bookSent}
        body={
          <>
            {when ? t.my.bookPickup(when) : t.my.bringTo(branch.address)}
            <br />
            {t.my.bookWait}
          </>
        }
      />
      {work.pickup && (
        <div className="ride" aria-hidden>
          <TwoWheeler />
        </div>
      )}
      <Steps live label={t.my.progress} now={0} steps={[{ name: t.my.bookSteps.sent }, { name: t.my.bookSteps.accepted }, { name: work.pickup ? t.my.bookSteps.pickup : t.my.bookSteps.bring }]} />
      <Dock>
        <Tip title={t.my.bookStatusTip}>
          <Button fullWidth variant="contained" size="large" startIcon={<ArrowForward />} onClick={() => replace(next)}>
            {t.my.bookStatus}
          </Button>
        </Tip>
      </Dock>
    </>
  );
}

function Form({ branch, services, now, tripFee, address, code: given = '', before, touched = false, problem = null, onTry, headActions, send }: FormProps) {
  const t = useT();
  const { busy, failure, submit } = useSubmit();
  const [id, setId] = useState(newId);
  const [start] = useState(() => ({ draft: newBooking(address, true), code: promoCode(decodeURIComponent(given)) }));
  const [draft, setDraft] = useState(start.draft);
  const [code, setCode] = useState(start.code);
  const [tried, setTried] = useState(false);
  const [sent, setSent] = useState<{ work: MyBookingInput; next: string } | null>(null);
  const guard = useLeaveGuard(!sent && (touched || draft !== start.draft || code !== start.code));
  const badCode = !!code.trim() && !PROMO_CODE_PATTERN.test(promoCode(code));
  const error = problem ?? bookingError(draft, t) ?? (badCode ? t.my.promoWrong : null);
  const save = (e: FormEvent) => {
    e.preventDefault();
    setTried(true);
    onTry?.();
    if (error) return;
    void submit(async () => {
      try {
        const work = { id, ...bookingWork(draft), promoCode: code.trim() ? promoCode(code) : null };
        const next = await send(work);
        guard.release();
        setSent({ work, next });
        window.scrollTo(0, 0);
      } catch (failed) {
        // Kiriman sebelumnya ternyata sampai, lalu isiannya diubah: yang ini menjadi permintaan baru.
        if (failedWith(failed, 'ID_CONFLICT')) setId(newId());
        throw failed;
      }
    });
  };
  if (sent) return <Sent {...sent} branch={branch} now={now} />;
  return (
    <Box component="form" noValidate onSubmit={save}>
      <PageHead title={t.my.bookTitle} onBack={() => guard.leaveTo('/')} actions={headActions} />
      <div className="deal">
        {before}
        <BookingFields value={draft} onChange={setDraft} services={services} now={now} timezone={branch.timezone} tripFee={tripFee} tried={tried} />
        <Box component="details" className="more" open={!!start.code || undefined} sx={{ mt: 1 }}>
          <summary>{t.my.extras}</summary>
          <Stack spacing={2} sx={{ pt: 1 }}>
            <BookingNote value={draft.note} onChange={(note) => setDraft({ ...draft, note })} />
            <TextField
              label={t.my.promoCode}
              value={code}
              onChange={(e) => setCode(e.target.value.toUpperCase())}
              error={badCode}
              helperText={badCode ? t.my.promoWrong : t.my.promoHint}
              fullWidth
              slotProps={{ htmlInput: { maxLength: 24, autoCapitalize: 'characters', autoComplete: 'off', spellCheck: false } }}
            />
          </Stack>
        </Box>
      </div>
      {tried && error && (
        <Alert severity="error" sx={{ mt: 2 }}>
          {error}
        </Alert>
      )}
      {failure !== null && (
        <Alert severity="error" sx={{ mt: 2 }}>
          {errorText(t, failure)}
        </Alert>
      )}
      <Dock note={<span style={{ margin: '0 auto' }}>{t.my.bookHint}</span>}>
        <Tip title={t.my.bookSendTip}>
          <Button type="submit" fullWidth variant="contained" size="large" startIcon={<Send />} loading={busy}>
            {t.my.bookSend}
          </Button>
        </Tip>
      </Dock>
      <LeaveDialog guard={guard} />
    </Box>
  );
}

function Closed({ branch, headActions }: { branch: BranchDto; headActions?: ReactNode }) {
  const t = useT();
  return (
    <>
      <PageHead title={t.my.bookTitle} onBack={toHome} actions={headActions} />
      <Box sx={{ mt: 4 }}>
        <Empty art="kosong-cari" title={t.my.bookClosed} body={t.my.bookClosedBody}>
          <ShopChat branch={branch} text={t.my.chatBooking} />
        </Empty>
      </Box>
    </>
  );
}

export function MyBooking({ code }: { code?: string }) {
  const { my, now, act } = useMine();
  if (!my.rules.bookingOpen) return <Closed branch={my.branch} />;
  const send = async (work: MyBookingInput) => {
    await act('/bookings', work);
    return '/';
  };
  return <Form branch={my.branch} services={my.services} now={now} tripFee={my.rules.tripFee} address={my.me.address} code={code} send={send} />;
}

export function PublicBooking() {
  const { shop, instead } = useShop();
  if (!shop) return instead;
  return (
    <Box component="main" sx={{ maxWidth: 560, mx: 'auto', px: 'var(--pad)', pt: 1.5, pb: 3 }}>
      {shop.bookingPublic && shop.branches.length > 0 ? <GuestForm shop={shop} /> : shop.branches[0] && <Closed branch={shop.branches[0]} headActions={<LanguageCorner />} />}
    </Box>
  );
}

function GuestForm({ shop }: { shop: PublicShopDto }) {
  const t = useT();
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [branchId, setBranchId] = useState(shop.branches[0].id);
  const [tried, setTried] = useState(false);
  const branch = shop.branches.find((b) => b.id === branchId) ?? shop.branches[0];
  const badPhone = !waNumber(phone);
  const send = async (work: MyBookingInput) => {
    const { token } = await api<{ token: string }>('POST', '/public/bookings', { ...work, branchId: branch.id, name: name.trim(), phone: phone.trim() });
    rememberRequest(token);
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
      headActions={<LanguageCorner />}
      send={send}
      before={
        <Box component="section" sx={{ mb: 2.25 }}>
          <Typography variant="h2" sx={{ mb: 1.25 }}>
            {t.my.who}
          </Typography>
          <Stack spacing={1.5}>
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
            <TextField label={t.my.phone} value={phone} onChange={(e) => setPhone(e.target.value)} error={tried && badPhone} helperText={tried && badPhone ? t.my.phoneWrong : undefined} fullWidth slotProps={{ htmlInput: { inputMode: 'tel', maxLength: 24, autoComplete: 'tel' } }} />
          </Stack>
        </Box>
      }
    />
  );
}

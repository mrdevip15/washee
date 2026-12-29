import CheckCircle from '@mui/icons-material/CheckCircle';
import ContentCopy from '@mui/icons-material/ContentCopy';
import LinkIcon from '@mui/icons-material/Link';
import LinkOff from '@mui/icons-material/LinkOff';
import Password from '@mui/icons-material/Password';
import Phone from '@mui/icons-material/Phone';
import QrCode2 from '@mui/icons-material/QrCode2';
import Refresh from '@mui/icons-material/Refresh';
import Send from '@mui/icons-material/Send';
import WhatsAppIcon from '@mui/icons-material/WhatsApp';
import { Alert, Box, Button, CircularProgress, InputAdornment, TextField, Typography } from '@mui/material';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { WaPairDto, WaStatusDto } from '../../../../shared/api';
import { localPhone, waNumber } from '../../../../shared/phone';
import { errorText } from '../../lib/api';
import { useLand } from '../../lib/layout';
import { usePolling } from '../../lib/poll';
import { useRemote } from '../../lib/remote';
import { back } from '../../lib/router';
import { useSubmit } from '../../lib/submit';
import { rememberWa, useLastWa } from '../../lib/wa-status';
import { useSession } from '../../state/app';
import { useT } from '../../state/language';
import { useToast } from '../../state/toast';
import { ConfirmDialog, Dock, Empty, Tip } from '../../ui/common';
import { FormSheet } from '../../ui/FormSheet';
import { PinFirst } from '../../ui/PinFirst';
import { Spinner } from '../../ui/Screens';
import { soft } from '../../ui/theme';
import { SettingsPage, type Chip } from './Page';

/** Menyambung bisa lama: server menunggu WhatsApp membuat kodenya. */
const PAIR_MS = 90_000;
/** Lama kode masih dianggap berlaku di layar, sedikit lebih pendek dari batas WhatsApp. */
const CODE_MS = 150_000;
/** QR dimuat ulang sendiri sebanyak ini, lalu menunggu ditekan. */
const QR_ROUNDS = 5;

const Failure = ({ of }: { of: unknown }) => {
  const t = useT();
  return of === null ? null : (
    <Alert severity="error" sx={{ mt: 1.5 }}>
      {errorText(t, of)}
    </Alert>
  );
};

const Steps = ({ steps }: { steps: readonly string[] }) => (
  <ol className="wa-steps">
    {steps.map((step) => (
      <li key={step}>{step}</li>
    ))}
  </ol>
);

interface PairProps {
  /** Ternyata sudah tersambung; layarnya memeriksa ulang. */
  onConnected: () => void;
  onOther: () => void;
}

/** Cara utama: kode dari nomor toko, cukup dengan satu HP. */
function PairByCode({ onConnected, onOther }: PairProps) {
  const { branch, call } = useSession();
  const t = useT();
  const { notify } = useToast();
  const { busy, failure, submit } = useSubmit();
  const [phone, setPhone] = useState(branch.phone);
  const [tried, setTried] = useState(false);
  const [code, setCode] = useState<string | null>(null);
  const [gone, setGone] = useState(false);
  const bad = waNumber(phone) === null;

  useEffect(() => {
    if (!code) return;
    const timer = setTimeout(() => setGone(true), CODE_MS);
    return () => clearTimeout(timer);
  }, [code]);

  const ask = () => {
    setTried(true);
    if (bad) return;
    void submit(async () => {
      const reply = await call<WaPairDto>('POST', '/settings/whatsapp/code', { phone }, PAIR_MS);
      if (!reply.code) return onConnected();
      setGone(false);
      setCode(reply.code);
    });
  };
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(code!.replace('-', ''));
      notify(t.whatsapp.copied);
    } catch {
      notify(t.whatsapp.copyFailed, 'warning');
    }
  };
  const other = (
    <Tip title={t.whatsapp.useQrTip}>
      <Button fullWidth variant="outlined" size="large" startIcon={<QrCode2 />} disabled={busy} onClick={onOther}>
        {t.whatsapp.useQr}
      </Button>
    </Tip>
  );
  const make = (label: string) => (
    <Tip title={t.whatsapp.makeCodeTip}>
      <Button fullWidth variant="contained" color="success" size="large" startIcon={<Password />} loading={busy} loadingPosition="start" onClick={ask}>
        {label}
      </Button>
    </Tip>
  );

  return (
    <>
      <TextField
        fullWidth
        type="tel"
        label={t.profile.phone}
        value={phone}
        onChange={(e) => {
          setPhone(e.target.value);
          setCode(null);
        }}
        disabled={busy}
        error={tried && bad}
        helperText={tried && bad ? t.whatsapp.numberBad : undefined}
        slotProps={{
          htmlInput: { maxLength: 24, inputMode: 'tel', autoComplete: 'tel' },
          input: {
            startAdornment: (
              <InputAdornment position="start">
                <Phone />
              </InputAdornment>
            ),
          },
        }}
      />
      <Failure of={failure} />
      {code && (
        <div className={gone ? 'wa-code gone' : 'wa-code'} role="status">
          <span className="unseen">{`${t.whatsapp.code}: ${[...code].join(' ')}`}</span>
          <b aria-hidden>
            {[...code].map((letter, i) => (
              <i key={`${code}-${i}`} style={{ animationDelay: `${i * 60}ms` }}>
                {letter}
              </i>
            ))}
          </b>
          <span>{gone ? t.whatsapp.codeGone : t.whatsapp.codeSoon}</span>
        </div>
      )}
      {code && !gone && (
        <>
          <Steps steps={t.whatsapp.steps} />
          <Tip title={t.whatsapp.copyTip}>
            <Button fullWidth size="large" startIcon={<ContentCopy />} sx={soft} onClick={() => void copy()}>
              {t.whatsapp.copy}
            </Button>
          </Tip>
          <Typography color="textSecondary" sx={{ mt: 1.5, textAlign: 'center', fontSize: '0.8125rem' }}>
            {t.whatsapp.waiting}
          </Typography>
        </>
      )}
      {code && !gone ? <Dock>{other}</Dock> : <Dock second={other}>{make(code ? t.whatsapp.newCode : t.whatsapp.makeCode)}</Dock>}
    </>
  );
}

/** Cara kedua: QR di layar ini dipindai HP toko. */
function PairByQr({ onConnected, onOther }: PairProps) {
  const { call } = useSession();
  const t = useT();
  const { busy, failure, submit } = useSubmit();
  const [picture, setPicture] = useState<{ image: string; seconds: number; round: number } | null>(null);
  const [gone, setGone] = useState(false);
  const load = (round: number) =>
    void submit(async () => {
      const reply = await call<WaPairDto>('POST', '/settings/whatsapp/qr', {}, PAIR_MS);
      if (!reply.image) return onConnected();
      setGone(false);
      setPicture({ image: reply.image, seconds: reply.seconds ?? 40, round });
    });
  const latest = useRef(load);
  useEffect(() => {
    latest.current = load;
  });
  useEffect(() => latest.current(1), []);
  useEffect(() => {
    if (!picture) return;
    const timer = setTimeout(() => (picture.round < QR_ROUNDS ? latest.current(picture.round + 1) : setGone(true)), picture.seconds * 1000);
    return () => clearTimeout(timer);
  }, [picture]);

  const stuck = gone || (failure !== null && !busy);
  return (
    <>
      <div className={stuck ? 'wa-qr gone' : 'wa-qr'}>{picture ? <img src={picture.image} alt={t.whatsapp.qrPicture} width={232} height={232} /> : failure === null && <CircularProgress aria-label={t.common.loading} />}</div>
      {gone && failure === null && (
        <Alert severity="warning" sx={{ mt: 1.5 }}>
          {t.whatsapp.qrGone}
        </Alert>
      )}
      <Failure of={failure} />
      <Steps steps={t.whatsapp.qrSteps} />
      <Typography color="textSecondary" sx={{ textAlign: 'center', fontSize: '0.8125rem' }}>
        {t.whatsapp.waiting}
      </Typography>
      <Dock
        second={
          stuck ? (
            <Tip title={t.whatsapp.useCodeTip}>
              <Button fullWidth variant="outlined" size="large" startIcon={<Password />} onClick={onOther}>
                {t.whatsapp.useCode}
              </Button>
            </Tip>
          ) : undefined
        }
      >
        {stuck ? (
          <Tip title={t.whatsapp.useQrTip}>
            <Button fullWidth variant="contained" color="success" size="large" startIcon={<Refresh />} onClick={() => load(1)}>
              {t.whatsapp.newQr}
            </Button>
          </Tip>
        ) : (
          <Tip title={t.whatsapp.useCodeTip}>
            <Button fullWidth variant="outlined" size="large" startIcon={<Password />} onClick={onOther}>
              {t.whatsapp.useCode}
            </Button>
          </Tip>
        )}
      </Dock>
    </>
  );
}

function TestMessage({ to, onClose }: { to: string; onClose: () => void }) {
  const { call } = useSession();
  const t = useT();
  const { notify } = useToast();
  const { busy, failure, submit } = useSubmit();
  const [phone, setPhone] = useState(to);
  const [tried, setTried] = useState(false);
  const bad = waNumber(phone) === null;
  const send = () => {
    setTried(true);
    if (bad) return;
    void submit(async () => {
      await call('POST', '/settings/whatsapp/test', { phone }, 40_000);
      notify(t.whatsapp.testSent);
      onClose();
    });
  };
  return (
    <FormSheet title={t.whatsapp.testTitle} action={t.whatsapp.testSend} icon={<Send />} busy={busy} failure={failure} onSubmit={send} onClose={onClose}>
      <TextField
        fullWidth
        type="tel"
        label={t.whatsapp.testNumber}
        value={phone}
        onChange={(e) => setPhone(e.target.value)}
        error={tried && bad}
        helperText={tried && bad ? t.whatsapp.numberBad : undefined}
        slotProps={{ htmlInput: { maxLength: 24, inputMode: 'tel', autoComplete: 'tel' } }}
      />
    </FormSheet>
  );
}

function Connected({ phone, frozen, onChange }: { phone: string | null; frozen: boolean; onChange: (next: WaStatusDto) => void }) {
  const { call } = useSession();
  const land = useLand();
  const t = useT();
  const { notify } = useToast();
  const { busy, failure, submit } = useSubmit();
  const [open, setOpen] = useState<'test' | 'disconnect' | null>(null);
  const shown = phone ? localPhone(phone) : '';
  const disconnect = () =>
    void submit(async () => {
      onChange(await call<WaStatusDto>('POST', '/settings/whatsapp/logout', {}, PAIR_MS));
      notify(t.whatsapp.disconnected);
    });
  const test = (
    <Tip title={t.whatsapp.testTip}>
      <Button fullWidth variant="outlined" size="large" startIcon={<Send />} disabled={busy || frozen} onClick={() => setOpen('test')}>
        {t.whatsapp.test}
      </Button>
    </Tip>
  );
  const cut = (
    <Tip title={t.whatsapp.disconnectTip}>
      <Button fullWidth variant="outlined" size="large" color={land ? 'primary' : 'error'} startIcon={<LinkOff />} loading={busy} disabled={frozen} onClick={() => setOpen('disconnect')}>
        {t.whatsapp.disconnect}
      </Button>
    </Tip>
  );
  return (
    <>
      {land ? (
        <>
          <div className="wa-number">
            <span className="row-icon tint-green">
              <WhatsAppIcon />
            </span>
            <p>
              {t.whatsapp.number}
              <b>{shown || t.whatsapp.connected}</b>
            </p>
            <p>{t.whatsapp.numberHint}</p>
          </div>
          <Box sx={{ mt: 2 }}>{test}</Box>
          <Dock>{cut}</Dock>
        </>
      ) : (
        <>
          <Empty tone="ok" icon={<CheckCircle />} title={t.whatsapp.connected} body={shown} />
          <Box sx={{ display: 'grid', gap: 1.25, mt: 2.5 }}>
            {test}
            {cut}
          </Box>
        </>
      )}
      <Failure of={failure} />
      {open === 'test' && <TestMessage to={shown} onClose={() => setOpen(null)} />}
      <ConfirmDialog open={open === 'disconnect'} title={t.whatsapp.disconnectTitle} confirmLabel={t.whatsapp.disconnect} onClose={() => setOpen(null)} onConfirm={disconnect}>
        {t.whatsapp.disconnectBody}
      </ConfirmDialog>
    </>
  );
}

/** Pernah tertaut, sekarang terputus: coba sesi lamanya, lalu baru kode baru. */
function Lost({ phone, frozen, onChange, onStartOver }: { phone: string | null; frozen: boolean; onChange: (next: WaStatusDto) => void; onStartOver: () => void }) {
  const { call } = useSession();
  const t = useT();
  const { notify } = useToast();
  const { busy, failure, submit } = useSubmit();
  const [stillLost, setStillLost] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const startOver = () =>
    void submit(async () => {
      onChange(await call<WaStatusDto>('POST', '/settings/whatsapp/logout', {}, PAIR_MS));
      onStartOver();
    });
  const again = () =>
    void submit(async () => {
      const next = await call<WaStatusDto>('POST', '/settings/whatsapp/reconnect', {}, PAIR_MS);
      if (next.state === 'connected') notify(t.whatsapp.nowConnected);
      setStillLost(next.state !== 'connected');
      onChange(next);
    });
  return (
    <>
      <Empty tone="bad" icon={<LinkOff />} title={t.whatsapp.lostTitle} body={phone ? `${localPhone(phone)}. ${t.whatsapp.lostBody}` : t.whatsapp.lostBody} />
      {stillLost && (
        <Alert severity="warning" sx={{ mt: 1.5 }}>
          {t.whatsapp.stillLost}
        </Alert>
      )}
      <Failure of={failure} />
      <ConfirmDialog open={confirm} title={t.whatsapp.disconnectTitle} confirmLabel={t.whatsapp.disconnect} onClose={() => setConfirm(false)} onConfirm={startOver}>
        {t.whatsapp.disconnectBody}
      </ConfirmDialog>
      <Dock
        second={
          <Tip title={t.whatsapp.startOverTip}>
            <Button fullWidth variant="outlined" size="large" startIcon={<Password />} disabled={busy || frozen} onClick={() => setConfirm(true)}>
              {t.whatsapp.startOver}
            </Button>
          </Tip>
        }
      >
        <Tip title={t.whatsapp.reconnectTip}>
          <Button fullWidth variant="contained" color="success" size="large" startIcon={<LinkIcon />} loading={busy} loadingPosition="start" disabled={frozen} onClick={again}>
            {t.whatsapp.reconnect}
          </Button>
        </Tip>
      </Dock>
    </>
  );
}

/** WhatsApp toko: menautkan nomornya, memastikan sampai, dan melepasnya. */
export function WhatsAppSettings() {
  const { boot, online } = useSession();
  const t = useT();
  const { notify } = useToast();
  const land = useLand();
  const { data: fresh, failure, reload, put } = useRemote<WaStatusDto>(boot.me.demoPin ? null : '/whatsapp');
  const by = boot.me.id;
  useEffect(() => {
    if (fresh) rememberWa(by, fresh);
  }, [by, fresh]);
  const last = useLastWa(by);
  // Di tablet mendatar, sambungan terakhir yang diketahui tetap terlihat saat putus; mengubahnya menunggu tersambung lagi.
  const frozen = land && !online;
  const data = fresh ?? (frozen && !boot.me.demoPin ? (last ?? undefined) : undefined);
  const [way, setWay] = useState<'code' | 'qr' | null>(null);
  usePolling(reload, way ? 3_000 : 20_000);
  // Kode sudah dimasukkan di WhatsApp: layar pindah sendiri.
  const done = way !== null && data?.state === 'connected';
  useEffect(() => {
    if (!done) return;
    setWay(null);
    notify(t.whatsapp.nowConnected);
  }, [done, notify, t]);
  const recheck = useCallback(() => reload(), [reload]);

  const leave = () => (way ? setWay(null) : back('/settings'));
  const body = () => {
    if (boot.me.demoPin) return <PinFirst />;
    if (!data) return failure === null ? <Spinner /> : <Failure of={failure} />;
    if (data.state === 'connected') return <Connected phone={data.phone} frozen={frozen} onChange={put} />;
    if (way === 'code') return <PairByCode onConnected={recheck} onOther={() => setWay('qr')} />;
    if (way === 'qr') return <PairByQr onConnected={recheck} onOther={() => setWay('code')} />;
    if (data.state === 'lost') return <Lost phone={data.phone} frozen={frozen} onChange={put} onStartOver={() => setWay('code')} />;
    if (data.state === 'down')
      return (
        <Empty art="offline" title={t.whatsapp.downTitle} body={t.whatsapp.downBody}>
          <Tip title={t.common.retry}>
            <Button variant="outlined" size="large" startIcon={<Refresh />} onClick={reload}>
              {t.common.retry}
            </Button>
          </Tip>
        </Empty>
      );
    return (
      <>
        <Empty tone="ok" icon={<WhatsAppIcon />} title={t.whatsapp.noneTitle} body={t.whatsapp.noneBody} />
        <Alert severity="warning" sx={{ mt: 2 }}>
          <b>{t.whatsapp.unofficial}</b>
          <br />
          {t.whatsapp.unofficialBody}
        </Alert>
        <Dock>
          <Tip title={t.whatsapp.connectTip}>
            <Button fullWidth variant="contained" color="success" size="large" startIcon={<LinkIcon />} disabled={frozen} onClick={() => setWay('code')}>
              {t.whatsapp.connect}
            </Button>
          </Tip>
        </Dock>
      </>
    );
  };
  const pairing = way !== null && data?.state !== 'connected';
  const chip: Record<WaStatusDto['state'], Chip> = {
    connected: { tone: 'ready', text: t.whatsapp.connected, live: true },
    lost: { tone: 'late', text: t.whatsapp.lost },
    down: { tone: 'late', text: t.whatsapp.lost },
    none: { tone: 'plain', text: t.whatsapp.notConnected },
  };
  return (
    <SettingsPage title={pairing ? t.whatsapp.connectTitle : t.whatsapp.title} inner={pairing} chip={data && !pairing && data.state !== 'down' ? chip[data.state] : undefined} onBack={leave}>
      {frozen && data && (
        <Alert severity="warning" sx={{ mb: 2 }}>
          {t.whatsapp.lastKnown}
        </Alert>
      )}
      {body()}
    </SettingsPage>
  );
}

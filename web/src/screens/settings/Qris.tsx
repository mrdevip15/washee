import AddPhotoAlternate from '@mui/icons-material/AddPhotoAlternate';
import Check from '@mui/icons-material/Check';
import ErrorOutlined from '@mui/icons-material/ErrorOutlined';
import { Alert, Box, Button, Typography } from '@mui/material';
import { useRef, useState, type ReactNode } from 'react';
import type { BootDto } from '../../../../shared/api';
import { qrisMerchant } from '../../../../shared/qris';
import { errorText } from '../../lib/api';
import { readQrisImage, type QrisRead } from '../../lib/qris-image';
import { back } from '../../lib/router';
import { useSubmit } from '../../lib/submit';
import { useSession } from '../../state/app';
import { useT } from '../../state/language';
import { useToast } from '../../state/toast';
import { ConfirmDialog, Dock, Empty, Tip } from '../../ui/common';
import { PinFirst } from '../../ui/PinFirst';
import { useQrisSvg } from '../../ui/QrisPicture';
import { SettingsPage } from './Page';

/** QR besar dengan nama penerimanya; `fresh` menyala sebentar setelah baru dipasang. */
function QrisCard({ payload, fresh, tick }: { payload: string; fresh?: boolean; tick?: boolean }) {
  const t = useT();
  const { svg } = useQrisSvg(payload);
  const merchant = qrisMerchant(payload);
  return (
    <Box sx={{ textAlign: 'center' }}>
      <div className={fresh ? 'qr-card qr-fresh' : 'qr-card'}>
        <div role="img" aria-label={`${t.qris.title}: ${merchant?.name ?? ''}`} dangerouslySetInnerHTML={{ __html: svg }} />
        {tick && (
          <span className="qr-tick" aria-hidden>
            <Check />
          </span>
        )}
      </div>
      <Typography variant="h2" component="p" sx={{ mt: 2.5, fontSize: '1.375rem !important', overflowWrap: 'anywhere' }}>
        {merchant?.name}
      </Typography>
      {merchant?.city && <Typography color="textSecondary">{merchant.city}</Typography>}
    </Box>
  );
}

/** Pasang atau ganti QRIS toko dari gambarnya. Isi kodenya tidak pernah ditampilkan sebagai teks. */
export function QrisSettings() {
  const { boot, call, setBoot } = useSession();
  const t = useT();
  const { notify } = useToast();
  const { busy, failure, submit } = useSubmit();
  const input = useRef<HTMLInputElement>(null);
  const [reading, setReading] = useState(false);
  // `round` membuat gambar gagal yang kedua bergoyang lagi.
  const [found, setFound] = useState<{ read: QrisRead; round: number } | null>(null);
  const [fresh, setFresh] = useState(false);
  const [replace, setReplace] = useState(false);
  const current = qrisMerchant(boot.shop.qrisStatic) ? boot.shop.qrisStatic : '';

  const pick = async (field: HTMLInputElement) => {
    const [file] = field.files ?? [];
    // Dikosongkan supaya berkas yang sama bisa dipilih lagi.
    field.value = '';
    if (!file) return;
    setReading(true);
    const read = await readQrisImage(file);
    setFound((last) => ({ read, round: (last?.round ?? 0) + 1 }));
    setReading(false);
  };
  const choose = (label: string, variant: 'contained' | 'outlined') => (
    <Tip title={t.qris.pickTip}>
      <Button fullWidth size="large" variant={variant} aria-label={label} startIcon={<AddPhotoAlternate />} loading={reading} loadingPosition="start" disabled={busy} onClick={() => input.current?.click()}>
        {reading ? t.qris.reading : label}
      </Button>
    </Tip>
  );
  const page = (title: string, onBack: () => void, children: ReactNode, hint?: string) => (
    <SettingsPage title={title} hint={hint} onBack={onBack}>
      {children}
      <input ref={input} type="file" accept="image/*" hidden aria-hidden tabIndex={-1} data-testid="qris-image" onChange={(e) => void pick(e.currentTarget)} />
    </SettingsPage>
  );

  if (boot.me.demoPin)
    return (
      <SettingsPage title={t.qris.title} onBack={() => back('/settings')}>
        {current && <QrisCard payload={current} />}
        <PinFirst compact={!!current} />
      </SettingsPage>
    );

  if (found && 'problem' in found.read) {
    const { title, body } = t.qris.problem[found.read.problem];
    return page(
      t.qris.checkTitle,
      () => setFound(null),
      <>
        <Box key={found.round} className="shake" role="alert">
          <Empty tone="bad" icon={<ErrorOutlined />} title={title} body={body} />
        </Box>
        <Dock>{choose(t.qris.pickAnother, 'contained')}</Dock>
      </>,
    );
  }

  if (found && 'payload' in found.read) {
    const { payload } = found.read;
    const label = (code: string) => {
      const merchant = qrisMerchant(code);
      return [merchant?.name, merchant?.city].filter(Boolean).join(', ');
    };
    const before = label(current);
    const after = label(payload);
    const change = current !== '' && current !== payload;
    const use = () =>
      submit(async () => {
        setBoot(await call<BootDto>('PUT', '/settings/qris', { payload }));
        notify(t.qris.used);
        setFound(null);
        setFresh(true);
      });
    return page(
      t.qris.checkTitle,
      () => setFound(null),
      <>
        <QrisCard key={found.round} payload={payload} tick />
        <Alert severity="warning" sx={{ mt: 2.5, mb: 1.5 }}>
          <b>{t.qris.receiver}</b>
          {before && before !== after && (
            <>
              <br />
              {t.qris.replaces(before)}
            </>
          )}
        </Alert>
        {choose(t.qris.otherPicture, 'outlined')}
        {failure !== null && (
          <Alert severity="error" sx={{ mt: 1.5 }}>
            {errorText(t, failure)}
          </Alert>
        )}
        <Dock>
          <Tip title={t.qris.useTip}>
            <Button fullWidth variant="contained" size="large" startIcon={<Check />} aria-label={t.qris.use} loading={busy} disabled={reading} onClick={() => (change ? setReplace(true) : void use())}>
              {t.qris.use}
            </Button>
          </Tip>
        </Dock>
        <ConfirmDialog open={replace} title={t.qris.replace + '?'} confirmLabel={t.qris.use} onClose={() => setReplace(false)} onConfirm={() => void use()}>
          {t.qris.replaceBody(before, after)}
        </ConfirmDialog>
      </>,
    );
  }

  return page(
    t.qris.title,
    () => back('/settings'),
    current ? (
      <>
        <QrisCard payload={current} fresh={fresh} />
        <Dock>{choose(t.qris.replace, 'outlined')}</Dock>
      </>
    ) : (
      <>
        <Tip title={t.qris.pickTip}>
          <button type="button" className="drop-box" aria-label={t.qris.none} onClick={() => input.current?.click()} disabled={reading}>
            <span>
              <AddPhotoAlternate />
            </span>
            <b>{t.qris.none}</b>
            {t.qris.noneHint}
          </button>
        </Tip>
        <Dock>{choose(t.qris.upload, 'contained')}</Dock>
      </>
    ),
    t.qris.hint,
  );
}

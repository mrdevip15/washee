import Check from '@mui/icons-material/Check';
import ChevronRight from '@mui/icons-material/ChevronRight';
import QrCode2 from '@mui/icons-material/QrCode2';
import Sell from '@mui/icons-material/Sell';
import WhatsApp from '@mui/icons-material/WhatsApp';
import { Button, Popover, Typography } from '@mui/material';
import { useId, type ReactNode } from 'react';
import type { WaStatusDto } from '../../../shared/api';
import { isStaticQris } from '../../../shared/qris';
import { api } from '../lib/api';
import { usePolling } from '../lib/poll';
import { useRemote } from '../lib/remote';
import { useSession } from '../state/app';
import { useT } from '../state/language';
import { Tip } from './common';

interface Step {
  key: 'qris' | 'whatsapp' | 'prices';
  done: boolean;
  issue?: 'lost' | 'down';
}

/**
 * Langkah menyiapkan toko, dibaca dari keadaan sebenarnya: QRIS yang tersimpan, nomor yang tersambung di gateway,
 * dan harga yang sudah disimpan atau dipastikan Owner. Null = bukan urusan akun ini, atau belum diketahui.
 */
export function useSetup(): { steps: Step[]; open: boolean } | null {
  const { boot, isOwner, online } = useSession();
  const gateway = boot.shop.waGateway;
  const check = isOwner && gateway && online;
  const { data: wa, failure, reload } = useRemote<WaStatusDto>(check ? '/whatsapp' : null);
  usePolling(() => check && reload());
  if (!isOwner || !online || (gateway && !wa && failure === null)) return null;
  const state = failure !== null ? 'down' : wa?.state;
  const steps: Step[] = [
    { key: 'qris', done: isStaticQris(boot.shop.qrisStatic) },
    ...(gateway ? [{ key: 'whatsapp', done: state === 'connected', issue: state === 'lost' || state === 'down' ? state : undefined } as const] : []),
    { key: 'prices', done: boot.shop.pricesChecked },
  ];
  return { steps, open: steps.some((s) => !s.done) };
}

const ICON: Record<Step['key'], ReactNode> = { qris: <QrCode2 />, whatsapp: <WhatsApp />, prices: <Sell /> };
const HREF: Record<Step['key'], string> = { qris: '#/settings/qris', whatsapp: '#/settings/whatsapp', prices: '#/settings/services' };

/** Kartu "Siapkan toko" di Hari Ini; hilang sendiri setelah semua langkahnya beres. */
export function SetupCard({ steps }: { steps: Step[] }) {
  const t = useT();
  const id = useId();
  const ready = steps.filter((s) => s.done).length;
  const text = { qris: [t.guide.qris, t.guide.qrisHint], whatsapp: [t.guide.whatsapp, t.guide.whatsappHint], prices: [t.guide.prices, t.guide.pricesHint] };
  return (
    <section className="guide" aria-labelledby={id}>
      <div className="guide-head">
        <Typography id={id} variant="h2">
          {t.guide.title}
        </Typography>
        <span>{t.guide.progress(ready, steps.length)}</span>
      </div>
      <div className="guide-bar" aria-hidden>
        <span style={{ width: `${(ready / steps.length) * 100}%` }} />
      </div>
      <ul>
        {steps.map(({ key, done, issue }) => {
          const [title, detail] = text[key];
          const hint = issue === 'lost' ? t.whatsapp.lostTitle : issue === 'down' ? t.whatsapp.downTitle : detail;
          return (
            <li key={key}>
              {done ? (
                <div className="guide-step done">
                  <span className="row-icon tint-green">
                    <Check />
                  </span>
                  <span className="row-text">
                    <span className="row-title">{title}</span>
                    <span className="row-sub">{t.guide.done}</span>
                  </span>
                </div>
              ) : (
                <Tip title={hint}>
                  <a className="guide-step" href={HREF[key]} aria-label={title}>
                    <span className="row-icon">{ICON[key]}</span>
                    <span className="row-text">
                      <span className="row-title">{title}</span>
                      <span className="row-sub">{hint}</span>
                    </span>
                    <ChevronRight />
                  </a>
                </Tip>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/** Gelembung di bawah foto profil. Sekali saja per akun: menutupnya dengan cara apa pun sudah berarti dilihat. */
export function SettingsCoach({ anchor }: { anchor: HTMLElement }) {
  const { boot, setBoot } = useSession();
  const t = useT();
  const id = useId();
  const close = () => {
    setBoot({ ...boot, me: { ...boot.me, guideSeen: true } });
    // Gagal mencatat hanya berarti gelembungnya muncul sekali lagi.
    api('POST', '/me/guide-seen').catch(() => {});
  };
  const box = anchor.getBoundingClientRect();
  const hole = `${box.left + box.width / 2}px ${box.top + box.height / 2}px`;
  return (
    <Popover
      open
      anchorEl={anchor}
      onClose={close}
      anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }}
      transformOrigin={{ vertical: 'top', horizontal: 'right' }}
      slotProps={{
        backdrop: { invisible: false, sx: { background: `radial-gradient(circle at ${hole}, transparent 32px, #221d2e73 33px)` } },
        paper: { className: 'coach', role: 'dialog', 'aria-labelledby': `${id}-title`, 'aria-describedby': `${id}-body` },
      }}
    >
      <b id={`${id}-title`}>{t.guide.coachTitle}</b>
      <span id={`${id}-body`}>{boot.shop.waGateway ? t.guide.coachBody : t.guide.coachBodyPlain}</span>
      <Button autoFocus variant="contained" onClick={close} sx={{ minHeight: 48, minWidth: 100, bgcolor: '#fff', color: '#43299c', '&:hover': { bgcolor: '#ece6fb' } }}>
        {t.guide.understood}
      </Button>
    </Popover>
  );
}

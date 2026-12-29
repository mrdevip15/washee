import ChevronRight from '@mui/icons-material/ChevronRight';
import CloudSyncOutlined from '@mui/icons-material/CloudSyncOutlined';
import ReportOutlined from '@mui/icons-material/ReportOutlined';
import WifiOff from '@mui/icons-material/WifiOff';
import { useEffect, useState, type ReactNode } from 'react';
import { useSession } from '../state/app';
import { useT } from '../state/language';

/** true setelah keadaannya bertahan sekian lama, supaya pengiriman biasa tidak berkedip. */
function useLasting(on: boolean, ms: number): boolean {
  const [lasting, setLasting] = useState(false);
  useEffect(() => {
    if (!on) return setLasting(false);
    const timer = setTimeout(() => setLasting(true), ms);
    return () => clearTimeout(timer);
  }, [on, ms]);
  return on && lasting;
}

interface Status {
  tone: 'alert' | 'offline' | 'busy';
  icon: ReactNode;
  title?: string;
  text: string;
}

/** Satu kabar untuk sambungan dan antrean. Yang butuh keputusan orang selalu didahulukan. */
function useStatus(): Status | null {
  const { boot, ops, online } = useSession();
  const t = useT();
  const check = ops.filter((op) => op.state === 'check').length;
  const waiting = ops.length - check;
  const others = ops.filter((op) => op.state === 'waiting' && op.by !== boot.me.id && op.takeover !== boot.me.id);
  const sending = useLasting(online && waiting > others.length, 2_000);

  if (check > 0) return { tone: 'alert', icon: <ReportOutlined />, title: online ? undefined : t.sync.offlineTitle, text: online ? t.sync.barCheck(check) : t.sync.barCheckOffline(check) };
  if (!online) return { tone: 'offline', icon: <WifiOff />, title: t.sync.offlineTitle, text: waiting ? t.sync.barOfflineWaiting(waiting) : t.sync.barOffline };
  if (sending) return { tone: 'busy', icon: <CloudSyncOutlined />, text: t.sync.barSending(waiting - others.length) };
  if (others.length > 0) return { tone: 'busy', icon: <CloudSyncOutlined />, text: t.sync.barOthers(others.length, [...new Set(others.map((op) => op.byName))].join(', ')) };
  return null;
}

/** Kabar di atas isi halaman; menekannya membuka halaman sinkron. Kosong bila semuanya sudah terkirim. */
export function StatusBar() {
  const status = useStatus();
  if (!status) return null;
  return (
    <a className={`status-bar status-${status.tone}`} href="#/sync">
      {status.icon}
      <span role="status" style={{ flex: 1, minWidth: 0 }}>
        {status.title && <b>{status.title}</b>} {status.text}
      </span>
      <ChevronRight />
    </a>
  );
}

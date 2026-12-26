import CloudOffOutlined from '@mui/icons-material/CloudOffOutlined';
import CloudSyncOutlined from '@mui/icons-material/CloudSyncOutlined';
import ReportOutlined from '@mui/icons-material/ReportOutlined';
import { useEffect, useState, type ReactNode } from 'react';
import { useSession } from '../state/app';
import { useT } from '../state/language';

/** Tinggi pita keadaan; bilah samping dikurangi sebesar ini. */
export const STATUS_HEIGHT = 48;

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

export interface Status {
  tone: 'alert' | 'offline' | 'busy';
  icon: ReactNode;
  text: string;
}

/** Satu pita untuk sambungan dan antrean. Yang butuh keputusan orang selalu didahulukan. */
export function useStatus(): Status | null {
  const { boot, ops, online } = useSession();
  const t = useT();
  const check = ops.filter((op) => op.state === 'check').length;
  const waiting = ops.length - check;
  const others = ops.filter((op) => op.state === 'waiting' && op.by !== boot.me.id && op.takeover !== boot.me.id);
  const sending = useLasting(online && waiting > others.length, 2_000);

  if (check > 0) return { tone: 'alert', icon: <ReportOutlined />, text: online ? t.sync.barCheck(check) : t.sync.barCheckOffline(check) };
  if (!online) return { tone: 'offline', icon: <CloudOffOutlined />, text: waiting ? t.sync.barOfflineWaiting(waiting) : t.sync.barOffline };
  if (sending) return { tone: 'busy', icon: <CloudSyncOutlined />, text: t.sync.barSending(waiting - others.length) };
  if (others.length > 0) return { tone: 'busy', icon: <CloudSyncOutlined />, text: t.sync.barOthers(others.length, [...new Set(others.map((op) => op.byName))].join(', ')) };
  return null;
}

export function StatusBar({ status }: { status: Status }) {
  return (
    <a className={`status-bar status-${status.tone}`} href="#/sync" style={{ minHeight: STATUS_HEIGHT }}>
      {status.icon}
      <span role="status">{status.text}</span>
    </a>
  );
}

import { useEffect, useMemo, useState } from 'react';

export const go = (path: string) => {
  location.hash = path;
};
/** Mengganti alamat tanpa menambah riwayat, supaya tombol Kembali tidak masuk lagi ke formulir yang sudah disimpan. */
export const replace = (path: string) => location.replace(`#${path}`);

const read = () => location.hash.replace(/^#/, '') || '/';

/** Dipasang oleh formulir yang belum disimpan; menerima alamat yang mau dituju. */
let blocker: ((path: string) => void) | null = null;

export function useRoute() {
  const [path, setPath] = useState(read);
  useEffect(() => {
    let shown = read();
    const onChange = () => {
      const next = read();
      if (next === shown) return;
      if (blocker) {
        // Menu, tautan, dan tombol Kembali browser: kembalikan alamatnya dulu, pindah setelah disetujui.
        history.pushState(null, '', `#${shown}`);
        return blocker(next);
      }
      shown = next;
      setPath(next);
      window.scrollTo(0, 0);
    };
    window.addEventListener('hashchange', onChange);
    return () => window.removeEventListener('hashchange', onChange);
  }, []);
  return path;
}

export interface LeaveGuard {
  /** Alamat yang menunggu persetujuan, atau null. */
  target: string | null;
  /** Pindah sekarang bila tidak ada yang hilang; selain itu bertanya dulu. */
  leaveTo: (path: string) => void;
  stay: () => void;
  confirm: () => void;
  /** Isian sudah tersimpan, jadi boleh pindah tanpa bertanya. */
  release: () => void;
}

/** Menahan perpindahan halaman (dan penutupan tab) selama isian belum disimpan. */
export function useLeaveGuard(dirty: boolean): LeaveGuard {
  const [target, setTarget] = useState<string | null>(null);
  useEffect(() => {
    if (!dirty) return;
    blocker = setTarget;
    const warn = (e: BeforeUnloadEvent) => blocker && e.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => {
      blocker = null;
      window.removeEventListener('beforeunload', warn);
    };
  }, [dirty]);
  return useMemo(() => {
    const release = () => {
      blocker = null;
    };
    return {
      target,
      leaveTo: (path) => (blocker ? setTarget(path) : go(path)),
      stay: () => setTarget(null),
      confirm: () => {
        release();
        if (target !== null) go(target);
      },
      release,
    };
  }, [target]);
}

import { useCallback, useEffect, useState } from 'react';
import { useSession } from '../state/app';

/**
 * Data yang hanya ada di server, misalnya laporan. Dimuat ulang saat ada perubahan di cabang atau sambungan kembali;
 * isi lama tetap terlihat selama pemuatan berikutnya. `null` = belum ada yang perlu ditanyakan.
 */
export function useRemote<T>(path: string | null) {
  const { call, rev, online } = useSession();
  const [state, setState] = useState<{ path: string | null; data?: T; failure: unknown }>({ path, failure: null });
  const [round, setRound] = useState(0);
  useEffect(() => {
    if (path === null) return;
    let active = true;
    call<T>('GET', path).then(
      (data) => active && setState({ path, data, failure: null }),
      (failure: unknown) => active && setState((s) => ({ path, data: s.path === path ? s.data : undefined, failure })),
    );
    return () => {
      active = false;
    };
  }, [call, path, rev, online, round]);
  const reload = useCallback(() => setRound((n) => n + 1), []);
  const same = state.path === path;
  return { data: same ? state.data : undefined, failure: same ? state.failure : null, reload, put: (data: T) => setState({ path, data, failure: null }) };
}

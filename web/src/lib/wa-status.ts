import { useSyncExternalStore } from 'react';
import type { WaStatusDto } from '../../../shared/api';

/**
 * Keadaan WhatsApp toko yang terakhir diketahui, selama aplikasinya terbuka. Dipakai titik di menu Pengaturan, dan tetap
 * terlihat saat sambungan putus. Disimpan per akun, jadi tidak ikut terlihat orang berikutnya di perangkat yang sama.
 */
let last: { by: string; status: WaStatusDto } | null = null;
const watchers = new Set<() => void>();

export const rememberWa = (by: string, status: WaStatusDto): void => {
  if (last?.by === by && last.status.state === status.state && last.status.phone === status.phone) return;
  last = { by, status };
  watchers.forEach((tell) => tell());
};

export const useLastWa = (by: string): WaStatusDto | null =>
  useSyncExternalStore(
    (tell) => {
      watchers.add(tell);
      return () => watchers.delete(tell);
    },
    () => (last?.by === by ? last.status : null),
  );

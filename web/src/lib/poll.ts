import { useEffect, useRef } from 'react';

/** Menyegarkan data selama halamannya dilihat: berkala, saat dibuka lagi, dan saat sambungan kembali. */
export function usePolling(run: () => void, every = 30_000) {
  const latest = useRef(run);
  useEffect(() => {
    latest.current = run;
  });
  useEffect(() => {
    const tick = () => document.visibilityState === 'visible' && latest.current();
    const timer = setInterval(tick, every);
    document.addEventListener('visibilitychange', tick);
    window.addEventListener('online', tick);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', tick);
      window.removeEventListener('online', tick);
    };
  }, [every]);
}

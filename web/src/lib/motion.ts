import { useEffect, useRef, useState } from 'react';

const still = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Angka yang naik ke nilainya, sekali saja saat pertama tampil; sesudah itu langsung mengikuti datanya. */
export function useCountUp(target: number, ms = 320): number {
  const [shown, setShown] = useState(() => (still() ? target : 0));
  const done = useRef(still());
  useEffect(() => {
    if (done.current) return setShown(target);
    const from = performance.now();
    let frame = requestAnimationFrame(function tick(at) {
      const part = Math.min(1, (at - from) / ms);
      setShown(Math.round(target * part));
      if (part < 1) frame = requestAnimationFrame(tick);
      else done.current = true;
    });
    return () => cancelAnimationFrame(frame);
  }, [target, ms]);
  return shown;
}

/** Getar kecil sebagai tanda berhasil, bila perangkatnya bisa. */
export const buzz = () => {
  if (!still()) navigator.vibrate?.(12);
};

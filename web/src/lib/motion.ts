import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react';

export const still = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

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

/**
 * Kartu yang pindah kolom meluncur sekali dari tempat lamanya. Tiap kartu ditandai `data-card` = ID dan `data-in` =
 * kolomnya; kartu yang hanya bergeser karena tetangganya pergi tidak ikut bergerak. `onMove` menerima kartu di tempat barunya.
 */
export function useGlide(box: RefObject<HTMLElement | null>, onMove: (card: HTMLElement) => void, ms = 160): void {
  const seen = useRef(new Map<string, { column: string; x: number; y: number }>());
  useLayoutEffect(() => {
    if (!box.current) return seen.current.clear();
    const origin = box.current.getBoundingClientRect();
    const now = new Map<string, { column: string; x: number; y: number }>();
    for (const card of box.current.querySelectorAll<HTMLElement>('[data-card]')) {
      const at = card.getBoundingClientRect();
      const place = { column: card.dataset.in!, x: at.left - origin.left, y: at.top - origin.top };
      const before = seen.current.get(card.dataset.card!);
      now.set(card.dataset.card!, place);
      if (!before || before.column === place.column) continue;
      if (!still()) card.animate([{ transform: `translate(${before.x - place.x}px, ${before.y - place.y}px)`, zIndex: 2 }, { transform: 'none', zIndex: 2 }], { duration: ms, easing: 'ease-out' });
      onMove(card);
    }
    seen.current = now;
  });
}

/** Getar kecil sebagai tanda berhasil, bila perangkatnya bisa. */
export const buzz = () => {
  if (!still()) navigator.vibrate?.(12);
};

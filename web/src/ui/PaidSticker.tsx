import type { PaidSticker as Kind } from '../../../shared/domain';
import { useT } from '../state/language';
import { useDisplay } from './display';

/** Ukuran asli tiap gambar, supaya tempatnya sudah ada sebelum gambarnya termuat. */
const SIZE: Record<Kind, [number, number]> = { sleep: [191, 192], hug: [181, 192], wave: [176, 192], stamp: [192, 178], text: [300, 120] };

/** Stiker "LUNAS" pilihan toko. Gambarnya memuat kata LUNAS, jadi pembaca layar mendapat kata yang sama. */
export function PaidSticker({ kind, className = 'paid-sticker', stamped }: { kind?: Kind; className?: string; stamped?: boolean }) {
  const t = useT();
  const { sticker } = useDisplay();
  const shown = kind ?? sticker;
  const [width, height] = SIZE[shown];
  return <img className={`${className} paid-${shown}${stamped ? ' stamped' : ''}`} src={`/img/lunas-${shown}.webp`} alt={t.tag.paid} width={width} height={height} />;
}

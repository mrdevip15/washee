export const USERNAME_PATTERN = /^[a-z0-9][a-z0-9._-]{2,31}$/;

/** Aturan PIN. Enam angka; pengaman utamanya tetap pembatasan percobaan di server. */
export const PIN_LENGTH = 6;
export const PIN_PATTERN = /^\d{6}$/;

/** Pola yang pertama kali dicoba orang: angka kembar, urut, berulang, atau tahun-tahunan. */
export function isWeakPin(pin: string): boolean {
  if (/^(\d)\1{5}$/.test(pin) || /^(\d\d)\1\1$/.test(pin) || /^(\d{3})\1$/.test(pin)) return true;
  if (/^(\d)\1\1(\d)\2\2$/.test(pin)) return true;
  const steps = [...pin].slice(1).map((d, i) => (Number(d) - Number(pin[i]) + 10) % 10);
  return steps.every((s) => s === 1) || steps.every((s) => s === 9);
}

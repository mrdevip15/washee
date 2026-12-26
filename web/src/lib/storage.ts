/** Penyimpanan browser yang tidak pernah melempar: isi rusak atau diblokir dianggap kosong. */
const read = (area: Storage, key: string): unknown => {
  try {
    return JSON.parse(area.getItem(key) ?? 'null');
  } catch {
    return null;
  }
};
const write = (area: Storage, key: string, value: unknown) => {
  try {
    if (value === null) area.removeItem(key);
    else area.setItem(key, JSON.stringify(value));
  } catch {
    // Mode privat atau kuota penuh: aplikasi tetap jalan tanpa mengingat.
  }
};

export const device = { get: (key: string) => read(localStorage, `tl-${key}`), set: (key: string, value: unknown) => write(localStorage, `tl-${key}`, value) };
export const tab = { get: (key: string) => read(sessionStorage, `tl-${key}`), set: (key: string, value: unknown) => write(sessionStorage, `tl-${key}`, value) };

let asked = false;
/**
 * Minta browser tidak membersihkan penyimpanan aplikasi saat memori HP penuh, karena di sana ada antrean yang belum
 * terkirim. Hanya permintaan: di http biasa tidak tersedia, dan browser boleh menolak. Antreannya tetap jalan tanpa ini.
 */
export function keepStorage(): void {
  if (asked) return;
  asked = true;
  void globalThis.navigator?.storage?.persist?.().catch(() => {});
}

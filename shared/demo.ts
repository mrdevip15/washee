/** Akun mode demo. PIN-nya ada di `demo-pins.ts` dan tidak pernah tampil di layar masuk. */
export const DEMO_ACCOUNTS = [
  { username: 'sari', name: 'Sari', role: 'OWNER', jobTitle: '' },
  { username: 'dedi', name: 'Dedi', role: 'ADMIN', jobTitle: 'Kasir' },
  { username: 'yoga', name: 'Yoga', role: 'ADMIN', jobTitle: 'Kurir' },
] as const;
export type DemoUsername = (typeof DEMO_ACCOUNTS)[number]['username'];

/** Pelanggan demo yang akunnya sudah aktif; masuk di /c/ dengan nomor ini. */
export const DEMO_CUSTOMER_PHONE = '0800-0000-0001';

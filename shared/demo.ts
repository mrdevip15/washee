/** Akun mode demo. PIN-nya sengaja terbuka, karena itu server mode produksi menolak database demo. */
export const DEMO_ACCOUNTS = [
  { username: 'sari', name: 'Sari', role: 'OWNER', jobTitle: '', pin: '135790' },
  { username: 'dedi', name: 'Dedi', role: 'ADMIN', jobTitle: 'Kasir', pin: '246801' },
  { username: 'yoga', name: 'Yoga', role: 'ADMIN', jobTitle: 'Kurir', pin: '975310' },
] as const;

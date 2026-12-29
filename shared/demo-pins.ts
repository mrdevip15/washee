/** PIN data contoh, untuk skrip, tes, dan penjaga di server. Jangan dipakai di `web/`, supaya tidak ikut ke browser. */
import type { DemoUsername } from './demo';

export const DEMO_PIN: Record<DemoUsername, string> = { sari: '135790', dedi: '246801', yoga: '975310' };
export const DEMO_CUSTOMER_PIN = '864209';
export const DEMO_PINS: readonly string[] = Object.values(DEMO_PIN);

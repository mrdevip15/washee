/** Memasang aplikasi ke layar utama. Tombolnya hanya ada bila browser mengizinkan; selain itu ditunjukkan caranya. */
import { useSyncExternalStore } from 'react';

interface InstallEvent extends Event {
  prompt: () => Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

let offer: InstallEvent | null = null;
let installed = false;
const watchers = new Set<() => void>();
const changed = () => watchers.forEach((tell) => tell());

window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  offer = e as InstallEvent;
  changed();
});
window.addEventListener('appinstalled', () => {
  offer = null;
  installed = true;
  changed();
});

const standalone = () => matchMedia('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true;

/** `insecure`: alamat http biasa, jadi browser tidak menyediakan pemasangan maupun mode offline. */
export type InstallState = 'installed' | 'ready' | 'insecure' | 'ios' | 'menu';

const state = (): InstallState => {
  if (installed || standalone()) return 'installed';
  if (!window.isSecureContext) return 'insecure';
  if (offer) return 'ready';
  return /iP(hone|ad|od)/.test(navigator.userAgent) ? 'ios' : 'menu';
};

export const useInstall = () =>
  useSyncExternalStore((tell) => {
    watchers.add(tell);
    return () => watchers.delete(tell);
  }, state);

export async function install(): Promise<void> {
  const asked = offer;
  // Browser hanya mengizinkan satu kali tanya per kejadian.
  offer = null;
  await asked?.prompt();
  changed();
}

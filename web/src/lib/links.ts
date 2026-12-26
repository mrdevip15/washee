/** Link untuk pelanggan, dibuat dari alamat yang sedang dipakai membuka aplikasi. */
import { activationUrl, isLocalHost, trackUrl } from '../../../shared/links';

/** Aplikasinya masih dibuka dari komputer atau WiFi toko, jadi linknya tidak terbuka dari luar. */
export const linksAreLocal = isLocalHost(location.hostname);
export const trackLink = (token: string) => trackUrl(location.origin, token);
export const activationLink = (token: string) => activationUrl(location.origin, token);
/** Untuk disisipkan ke pesan lain: hanya bila pelanggan benar-benar bisa membukanya. */
export const sharedTrackLink = (token: string | null) => (token && !linksAreLocal ? trackLink(token) : null);
/** Halaman peta untuk satu alamat; tanpa kunci atau layanan berbayar. */
export const mapLink = (address: string) => `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(address)}`;

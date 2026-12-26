/**
 * Alamat aplikasi pelanggan. Kuncinya ditaruh sesudah tanda #, jadi tidak pernah ikut terkirim ke server, log proxy,
 * atau pembuat pratinjau link WhatsApp.
 */
/** Masa berlaku mutlak juga membatasi link permintaan yang tidak pernah ditanggapi. */
export const TRACK_OPEN_MS = 90 * 86_400_000;
export const TRACK_CLOSED_MS = 30 * 86_400_000;
export const validTrack = (issued: Date | null, closed: Date | null, now = new Date()) =>
  !!issued && now.getTime() < issued.getTime() + TRACK_OPEN_MS && (!closed || now.getTime() < closed.getTime() + TRACK_CLOSED_MS);

export const CUSTOMER_PATH = '/c/';
export const trackUrl = (origin: string, token: string) => `${origin}${CUSTOMER_PATH}#/t/${token}`;
export const activationUrl = (origin: string, token: string) => `${origin}${CUSTOMER_PATH}#/a/${token}`;
export const TOKEN_PATTERN = /^[\w-]{22,43}$/;

/** Alamat yang hanya bisa dibuka dari komputer atau WiFi toko sendiri. */
export const isLocalHost = (host: string) =>
  host === 'localhost' || host === '[::1]' || /^(127|10)\.|^192\.168\.|^172\.(1[6-9]|2\d|3[01])\.|^100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\./.test(host) || /\.(local|lan|test)$/.test(host) || !/[.:]/.test(host);

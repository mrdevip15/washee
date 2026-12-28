/** Titik di peta. Enam angka di belakang koma, sekitar 11 cm. */
export interface Place {
  lat: number;
  lng: number;
}

export const placeOf = (row: { lat: number | null; lng: number | null }): Place | null => (row.lat === null || row.lng === null ? null : { lat: row.lat, lng: row.lng });

/** Arah ke titik bila ada. Tanpa titik, Google Maps mencari tulisan alamat. Tanpa kunci berbayar. */
export const mapsUrl = (address: string, pin: Place | null = null): string =>
  pin ? `https://www.google.com/maps/dir/?api=1&destination=${pin.lat},${pin.lng}` : `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(address)}`;

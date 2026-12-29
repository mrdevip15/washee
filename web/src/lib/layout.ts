import { useMediaQuery } from '@mui/material';

/**
 * Tablet mendatar. Rentangnya hanya ditulis di sini: komponen memakai `useLand`, dan CSS (land.css) memakai kelas dari
 * `useLandClass` yang dipasang di pembungkus aplikasi. Mulai 960 px supaya HP besar yang diputar (paling lebar 956 px)
 * tidak ikut; berhenti di 1365 px supaya laptop 1366 px tetap mendapat tampilan desktop.
 */
const LAND = '(min-width:960px) and (max-width:1365px)';
/** Sidebar 200 px, bukan 184 px. */
const ROOMY = '(min-width:1200px)';

export const useLand = () => useMediaQuery(LAND);

export function useLandClass(): string | undefined {
  const land = useLand();
  const roomy = useMediaQuery(ROOMY);
  return land ? (roomy ? 'land land-roomy' : 'land') : undefined;
}

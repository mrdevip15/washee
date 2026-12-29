import { createTheme } from '@mui/material/styles';
import type { Stage } from '../../../shared/domain';

export const ink = '#221d2e';
export const paper = '#fbf7ef';
export const cardColor = '#fffdf8';
export const line = '#e6ddcc';
export const stampPurple = '#5b3fbf';
export const deepPurple = '#43299c';
export const lilac = '#ece6fb';
export const sand = '#efe8da';
export const green = '#1f6b35';
export const greenBg = '#d8f0dc';
export const red = '#b3261e';
export const redBg = '#fbe3e0';
export const amber = '#8a5a00';
export const amberBg = '#fdecc4';
export const numberFont = '"Figtree Variable", system-ui, sans-serif';

/** Warna hanya untuk arti: hijau = siap diambil. Tahap lain netral; namanya selalu ditulis. */
export const stageColor: Record<Stage, string> = {
  received: sand,
  washing: sand,
  drying: sand,
  ironing: sand,
  ready: greenBg,
  picked_up: '#d9d3c7',
};

const focusRing = { outline: `3px solid ${stampPurple}`, outlineOffset: 2 };
/** Tombol pendamping: ungu muda tanpa garis. */
export const soft = { bgcolor: lilac, color: deepPurple, '&:hover': { bgcolor: '#dfd6f8' } } as const;

export const theme = createTheme({
  palette: {
    mode: 'light',
    primary: { main: stampPurple, dark: deepPurple, contrastText: '#ffffff' },
    error: { main: red },
    success: { main: green, dark: '#175229', contrastText: '#ffffff' },
    warning: { main: amber },
    background: { default: paper, paper: cardColor },
    text: { primary: ink, secondary: '#665d73' },
    divider: line,
  },
  shape: { borderRadius: 7 },
  typography: {
    fontFamily: '"Figtree Variable", system-ui, sans-serif',
    h1: { fontWeight: 800, fontSize: '1.25rem', lineHeight: 1.25, '@media (min-width:700px)': { fontSize: '1.5rem' } },
    h2: { fontWeight: 800, fontSize: '0.9375rem', lineHeight: 1.3, '@media (min-width:700px)': { fontSize: '1.0625rem' } },
    button: { textTransform: 'none', fontWeight: 700 },
  },
  components: {
    MuiButton: {
      defaultProps: { disableElevation: true },
      styleOverrides: {
        root: {
          minHeight: 48,
          borderRadius: 14,
          transition: 'background-color 160ms, border-color 160ms, transform 120ms',
          '&:active': { transform: 'scale(0.98)' },
          '&.Mui-focusVisible': focusRing,
          variants: [
            { props: { size: 'large' }, style: { minHeight: 52, fontSize: '1rem' } },
            { props: { variant: 'outlined' }, style: { borderWidth: 1.5, backgroundColor: cardColor, '&:hover': { borderWidth: 1.5 } } },
            { props: { variant: 'outlined', color: 'primary' }, style: { borderColor: stampPurple, color: deepPurple } },
            { props: { variant: 'text', color: 'primary' }, style: { color: deepPurple } },
          ],
        },
      },
    },
    MuiIconButton: { styleOverrides: { root: { width: 48, height: 48, '&.Mui-focusVisible': focusRing } } },
    // Pilihan berdampingan: alas pasir, yang terpilih jadi kertas putih. Tinggi sentuhnya tetap 48 px.
    MuiToggleButtonGroup: { styleOverrides: { root: { backgroundColor: sand, borderRadius: 14 }, grouped: { border: '0 !important', borderRadius: '14px !important', margin: '0 !important' } } },
    MuiToggleButton: {
      styleOverrides: {
        root: {
          position: 'relative',
          zIndex: 0,
          minHeight: 48,
          padding: '4px 10px',
          textTransform: 'none',
          fontWeight: 700,
          lineHeight: 1.2,
          color: '#665d73',
          '&::before': { content: '""', position: 'absolute', inset: 4, zIndex: -1, borderRadius: 11, transition: 'background-color 160ms' },
          '&:hover': { backgroundColor: 'transparent' },
          '&.Mui-selected, &.Mui-selected:hover': { backgroundColor: 'transparent', color: ink, fontWeight: 800, '&::before': { backgroundColor: cardColor, boxShadow: '0 2px 8px #221d2e1a' } },
          '&.Mui-focusVisible': { ...focusRing, zIndex: 1 },
        },
      },
    },
    MuiChip: { styleOverrides: { root: { fontWeight: 700, '&.Mui-focusVisible': focusRing } } },
    MuiDialog: { styleOverrides: { paper: { backgroundColor: paper, backgroundImage: 'none', borderRadius: 22, variants: [{ props: { fullScreen: true }, style: { borderRadius: 0 } }] } } },
    MuiDialogTitle: { styleOverrides: { root: { fontWeight: 800, fontSize: '1.1875rem', lineHeight: 1.3 } } },
    MuiBackdrop: { styleOverrides: { root: { variants: [{ props: { invisible: false }, style: { backgroundColor: '#221d2e73' } }] } } },
    MuiMenu: { styleOverrides: { paper: { borderRadius: 14 } } },
    MuiAccordion: { styleOverrides: { root: { borderRadius: 14 } } },
    // Label selalu di atas kolomnya, tidak melayang di dalamnya.
    MuiInputLabel: {
      defaultProps: { shrink: true },
      styleOverrides: { root: { position: 'static', transform: 'none', maxWidth: '100%', marginBottom: 6, fontSize: '0.8125rem', fontWeight: 700, lineHeight: 1.3, whiteSpace: 'normal', color: '#665d73' } },
    },
    MuiOutlinedInput: {
      styleOverrides: {
        root: { minHeight: 52, borderRadius: 12, backgroundColor: cardColor, '&.Mui-focused .MuiOutlinedInput-notchedOutline': { borderColor: stampPurple } },
        notchedOutline: { top: 0, borderColor: line, borderWidth: 1.5, '& legend': { display: 'none' } },
        // Kolom beberapa baris sudah punya jarak sendiri di pembungkusnya.
        input: { height: 'auto', paddingBlock: 13.5, variants: [{ props: { multiline: true }, style: { paddingBlock: 0 } }] },
      },
    },
    MuiFormHelperText: { styleOverrides: { root: { marginInline: 2, fontSize: '0.8125rem' } } },
    MuiSwitch: {
      styleOverrides: {
        root: { width: 60, height: 48, padding: 9 },
        switchBase: { padding: 12, '&.Mui-checked': { transform: 'translateX(22px)', color: '#ffffff', '& + .MuiSwitch-track': { backgroundColor: stampPurple, opacity: 1 } }, '&.Mui-focusVisible + .MuiSwitch-track': focusRing },
        thumb: { width: 24, height: 24, marginLeft: -9, backgroundColor: '#ffffff', boxShadow: '0 1px 3px #221d2e40' },
        track: { borderRadius: 15, opacity: 1, backgroundColor: '#cfc8ba' },
      },
    },
    MuiAlert: {
      styleOverrides: {
        root: {
          borderRadius: 12,
          alignItems: 'center',
          fontWeight: 600,
          variants: [
            { props: { variant: 'standard', severity: 'error' }, style: { backgroundColor: redBg, color: red } },
            { props: { variant: 'standard', severity: 'warning' }, style: { backgroundColor: amberBg, color: amber } },
            { props: { variant: 'standard', severity: 'info' }, style: { backgroundColor: lilac, color: deepPurple } },
            { props: { variant: 'standard', severity: 'success' }, style: { backgroundColor: greenBg, color: green } },
          ],
        },
        icon: { color: 'inherit !important' },
      },
    },
    MuiTooltip: {
      defaultProps: { arrow: true, enterTouchDelay: 500 },
      styleOverrides: {
        tooltip: { backgroundColor: ink, fontSize: '0.8rem', fontWeight: 600, padding: '7px 11px', borderRadius: 10 },
        arrow: { color: ink },
      },
    },
  },
});

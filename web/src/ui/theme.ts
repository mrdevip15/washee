import { createTheme } from '@mui/material/styles';
import type { Stage } from '../../../shared/domain';

export const ink = '#221d2e';
export const paper = '#fbf7ef';
export const line = '#e6ddcc';
export const stampPurple = '#5b3fbf';
export const condensed = '"Barlow Condensed", "Arial Narrow", sans-serif';

/** Warna tag per tahap: keluarga kuning, pink, hijau. Nama tahap selalu ikut ditulis. */
export const stageColor: Record<Stage, string> = {
  received: '#ffd75e',
  washing: '#ffa3c4',
  drying: '#ffbd9b',
  ironing: '#ece36a',
  ready: '#8fdc9b',
  picked_up: '#d9d3c7',
};
export const mutedTag = '#d9d3c7';

const focusRing = { outline: `3px solid ${stampPurple}`, outlineOffset: 2 };

export const theme = createTheme({
  palette: {
    mode: 'light',
    primary: { main: stampPurple, dark: '#43299c', contrastText: '#ffffff' },
    error: { main: '#b3261e' },
    success: { main: '#1f6b35' },
    background: { default: paper, paper: '#fffdf8' },
    text: { primary: ink, secondary: '#665d73' },
    divider: line,
  },
  shape: { borderRadius: 10 },
  typography: {
    fontFamily: '"Figtree Variable", system-ui, sans-serif',
    h1: { fontFamily: condensed, fontWeight: 700, fontSize: '2rem', lineHeight: 1.1 },
    h2: { fontFamily: condensed, fontWeight: 700, fontSize: '1.4rem', lineHeight: 1.2 },
    button: { textTransform: 'none', fontWeight: 700 },
  },
  components: {
    MuiButton: {
      defaultProps: { disableElevation: true },
      styleOverrides: { root: { minHeight: 48, '&.Mui-focusVisible': focusRing } },
    },
    MuiIconButton: {
      styleOverrides: {
        root: { width: 48, height: 48, '&.Mui-focusVisible': focusRing },
      },
    },
    MuiToggleButton: { styleOverrides: { root: { minHeight: 48, textTransform: 'none', fontWeight: 700, '&.Mui-selected, &.Mui-selected:hover': { backgroundColor: '#ece6fb', color: '#43299c' }, '&.Mui-focusVisible': { ...focusRing, zIndex: 1 } } } },
    MuiChip: { styleOverrides: { root: { '&.Mui-focusVisible': focusRing } } },
    MuiDialogTitle: { styleOverrides: { root: { fontWeight: 700 } } },
    MuiOutlinedInput: { styleOverrides: { root: { backgroundColor: '#fffdf8' } } },
    MuiTooltip: {
      defaultProps: { arrow: true, enterTouchDelay: 500 },
      styleOverrides: {
        tooltip: { backgroundColor: ink, fontSize: '0.8rem', fontWeight: 600, padding: '6px 10px' },
        arrow: { color: ink },
      },
    },
  },
});

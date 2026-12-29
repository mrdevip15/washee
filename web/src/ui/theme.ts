import { createTheme } from '@mui/material/styles';
import type { Stage } from '../../../shared/domain';

export const ink = '#221d2e';
export const paper = '#fbf7ef';
export const line = '#e6ddcc';
export const stampPurple = '#5b3fbf';
export const numberFont = '"Figtree Variable", system-ui, sans-serif';

/** Warna hanya untuk arti: hijau = siap diambil. Tahap lain netral; namanya selalu ditulis. */
const working = '#efe8da';
export const stageColor: Record<Stage, string> = {
  received: working,
  washing: working,
  drying: working,
  ironing: working,
  ready: '#bfe6c6',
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
    h1: { fontWeight: 800, fontSize: '1.5rem', lineHeight: 1.2 },
    h2: { fontWeight: 800, fontSize: '1.125rem', lineHeight: 1.25 },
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

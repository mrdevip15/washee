import { createTheme } from '@mui/material/styles';

export const ink = '#221d2e';
export const paper = '#fbf7ef';
export const line = '#e6ddcc';
export const stampPurple = '#5b3fbf';
export const condensed = '"Barlow Condensed", "Arial Narrow", sans-serif';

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
      styleOverrides: { root: { minHeight: 48 } },
    },
    MuiIconButton: {
      styleOverrides: {
        root: { width: 48, height: 48, '&.Mui-focusVisible': { outline: `3px solid ${stampPurple}`, outlineOffset: 1 } },
      },
    },
    MuiToggleButton: { styleOverrides: { root: { minHeight: 48, textTransform: 'none', fontWeight: 700 } } },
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

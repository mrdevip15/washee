import '@fontsource-variable/figtree';
import '@fontsource/barlow-condensed/700.css';
import { Button, CssBaseline, ThemeProvider, Typography } from '@mui/material';
import { Component, StrictMode, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { LanguageProvider, useT } from '../state/language';
import { ToastProvider } from '../state/toast';
import '../styles.css';
import { theme } from './theme';

function Crashed() {
  const t = useT();
  return (
    <main style={{ maxWidth: 420, margin: '0 auto', padding: 24, textAlign: 'center' }}>
      <Typography variant="h1">{t.app.crashed}</Typography>
      <Typography sx={{ my: 2 }}>{t.app.crashedHint}</Typography>
      <Button
        variant="contained"
        size="large"
        onClick={() => {
          location.hash = '/';
          location.reload();
        }}
      >
        {t.app.updateNow}
      </Button>
    </main>
  );
}

class ErrorBoundary extends Component<{ children: ReactNode }, { crashed: boolean }> {
  state = { crashed: false };
  static getDerivedStateFromError() {
    return { crashed: true };
  }
  render() {
    return this.state.crashed ? <Crashed /> : this.props.children;
  }
}

/** Kerangka aplikasi toko dan aplikasi pelanggan. */
export const mount = (app: ReactNode) =>
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <ThemeProvider theme={theme}>
        <CssBaseline />
        <LanguageProvider>
          <ErrorBoundary>
            <ToastProvider>{app}</ToastProvider>
          </ErrorBoundary>
        </LanguageProvider>
      </ThemeProvider>
    </StrictMode>,
  );

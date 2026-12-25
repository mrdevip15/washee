import '@fontsource-variable/figtree';
import '@fontsource/barlow-condensed/700.css';
import { Button, CssBaseline, ThemeProvider, Typography } from '@mui/material';
import { Component, StrictMode, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { AppProvider } from './state/app';
import { LanguageProvider, useT } from './state/language';
import { ToastProvider } from './state/toast';
import './styles.css';
import { theme } from './ui/theme';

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

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ThemeProvider theme={theme}>
      <CssBaseline />
      <LanguageProvider>
        <ErrorBoundary>
          <ToastProvider>
            <AppProvider>
              <App />
            </AppProvider>
          </ToastProvider>
        </ErrorBoundary>
      </LanguageProvider>
    </ThemeProvider>
  </StrictMode>,
);

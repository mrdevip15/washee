import { Alert, Snackbar, type AlertColor } from '@mui/material';
import { createContext, useCallback, useContext, useState, type ReactNode } from 'react';
import { errorText } from '../lib/api';
import { useT } from './language';

interface Toast {
  id: number;
  text: string;
  severity: AlertColor;
}
interface Toaster {
  notify: (text: string, severity?: AlertColor) => void;
  notifyError: (error: unknown) => void;
}
const Ctx = createContext<Toaster | null>(null);

export function ToastProvider({ children }: { children: ReactNode }) {
  const t = useT();
  const [toast, setToast] = useState<Toast | null>(null);
  const [open, setOpen] = useState(false);
  const notify = useCallback((text: string, severity: AlertColor = 'success') => {
    setToast({ id: Date.now(), text, severity });
    setOpen(true);
  }, []);
  const notifyError = useCallback((error: unknown) => notify(errorText(t, error), 'error'), [notify, t]);
  const close = () => setOpen(false);
  return (
    <Ctx.Provider value={{ notify, notifyError }}>
      {children}
      <Snackbar
        key={toast?.id}
        open={open}
        autoHideDuration={toast?.severity === 'success' ? 3500 : 6000}
        onClose={(_, reason) => reason !== 'clickaway' && close()}
        anchorOrigin={{ vertical: 'top', horizontal: 'center' }}
        // Tombol yang kebetulan tertutup pesan ini tetap bisa ditekan.
        sx={{ pointerEvents: 'none', '& .MuiAlert-action': { pointerEvents: 'auto' } }}
      >
        <Alert severity={toast?.severity} variant="filled" onClose={close} slotProps={{ closeButton: { 'aria-label': t.common.close, title: undefined } }} sx={{ width: '100%', maxWidth: 480 }}>
          {toast?.text}
        </Alert>
      </Snackbar>
    </Ctx.Provider>
  );
}

export function useToast() {
  const value = useContext(Ctx);
  if (!value) throw new Error('ToastProvider');
  return value;
}

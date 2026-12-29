import CheckCircle from '@mui/icons-material/CheckCircle';
import ErrorOutlined from '@mui/icons-material/ErrorOutlined';
import { Alert, Button, Snackbar, type AlertColor } from '@mui/material';
import { createContext, useCallback, useContext, useState, type ReactNode } from 'react';
import { errorText } from '../lib/api';
import { useT } from './language';

interface ToastAction {
  label: string;
  run: () => void;
}
interface Toast {
  id: number;
  text: string;
  severity: AlertColor;
  action?: ToastAction;
}
interface Toaster {
  notify: (text: string, severity?: AlertColor, action?: ToastAction) => void;
  notifyError: (error: unknown) => void;
}
const Ctx = createContext<Toaster | null>(null);

const iconColor: Record<AlertColor, string> = { success: '#8fdba3', info: '#cbbdff', warning: '#f6cf7a', error: '#ffb4ab' };

/** Kabar pendek di atas bilah bawah; bisa membawa satu tombol, misalnya untuk membatalkan yang baru dilakukan. */
export function ToastProvider({ children }: { children: ReactNode }) {
  const t = useT();
  const [toast, setToast] = useState<Toast | null>(null);
  const [open, setOpen] = useState(false);
  const notify = useCallback((text: string, severity: AlertColor = 'success', action?: ToastAction) => {
    setToast({ id: Date.now(), text, severity, action });
    setOpen(true);
  }, []);
  const notifyError = useCallback((error: unknown) => notify(errorText(t, error), 'error'), [notify, t]);
  const close = () => setOpen(false);
  const action = toast?.action;
  return (
    <Ctx.Provider value={{ notify, notifyError }}>
      {children}
      <Snackbar
        key={toast?.id}
        open={open}
        autoHideDuration={action ? 6000 : toast?.severity === 'success' ? 3500 : 6000}
        onClose={(_, reason) => reason !== 'clickaway' && close()}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'center' }}
        // Tombol yang kebetulan tertutup pesan ini tetap bisa ditekan.
        sx={{ pointerEvents: 'none', bottom: { xs: 'calc(144px + env(safe-area-inset-bottom))', sm: 'calc(144px + env(safe-area-inset-bottom))', md: 24 }, '& .MuiAlert-action': { pointerEvents: 'auto' } }}
      >
        <Alert
          severity={toast?.severity}
          variant="filled"
          iconMapping={{ success: <CheckCircle />, error: <ErrorOutlined /> }}
          onClose={action || toast?.severity === 'success' ? undefined : close}
          action={
            action && (
              <Button
                onClick={() => {
                  close();
                  action.run();
                }}
                sx={{ minHeight: 48, color: '#cbbdff', '&:hover': { bgcolor: '#ffffff1f' } }}
              >
                {action.label}
              </Button>
            )
          }
          slotProps={{ closeButton: { 'aria-label': t.common.close, title: undefined } }}
          sx={{ width: '100%', maxWidth: 480, minHeight: 52, py: 0.25, borderRadius: '14px', bgcolor: 'text.primary', color: '#fff', boxShadow: '0 10px 30px #221d2e40', '& .MuiAlert-icon': { color: `${iconColor[toast?.severity ?? 'success']} !important` }, '& .MuiAlert-action': { pt: 0, alignItems: 'center' } }}
        >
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

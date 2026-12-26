import WhatsApp from '@mui/icons-material/WhatsApp';
import { Alert, Button, type ButtonProps } from '@mui/material';
import { waLink, waNumber } from '../../../shared/phone';
import { useT } from '../state/language';
import { Tip } from './common';

interface Props extends Pick<ButtonProps, 'variant' | 'size' | 'fullWidth' | 'sx'> {
  phone: string;
  text: string;
  label: string;
  tip: string;
}

/** Tombol yang hanya membuka chat dengan teks sudah terisi. Staf sendiri yang menekan kirim. */
export function ChatButton({ phone, text, label, tip, ...props }: Props) {
  const t = useT();
  const number = waNumber(phone);
  if (!number) return <Alert severity="warning">{t.orderForm.phoneNotWa}</Alert>;
  return (
    <Tip title={tip}>
      <Button variant="outlined" startIcon={<WhatsApp />} href={waLink(number, text)} target="_blank" rel="noopener noreferrer" {...props}>
        {label}
      </Button>
    </Tip>
  );
}

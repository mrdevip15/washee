import { Alert } from '@mui/material';
import { dynamicQris, qrisMerchant } from '../../../shared/qris';
import { useSession } from '../state/app';
import { useT } from '../state/language';
import { QrisPicture } from './QrisPicture';

/** QR satu nominal dari kode statis toko. Kosong bila tokonya belum memasang kode. */
export function QrisCode({ amount }: { amount: number }) {
  const { boot, f } = useSession();
  const t = useT();
  const stored = boot.shop.qrisStatic;
  const payload = dynamicQris(stored, amount);
  if (!stored) return <Alert severity="info">{t.pay.qrisMissing}</Alert>;
  if (amount <= 0) return <Alert severity="info">{t.pay.qrisHint}</Alert>;
  if (!payload || !qrisMerchant(stored)) return <Alert severity="warning">{t.pay.qrisBad}</Alert>;
  return <QrisPicture payload={payload} money={f.money} staff />;
}

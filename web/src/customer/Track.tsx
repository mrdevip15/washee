/** Halaman dari link lacak: siapa pun yang memegang linknya bisa melihat cucian ini saja, tanpa akun. */
import EventBusyOutlined from '@mui/icons-material/EventBusyOutlined';
import { Alert, Box, Button } from '@mui/material';
import { useCallback, useEffect, useState } from 'react';
import type { TrackDto } from '../../../shared/api';
import { formatters } from '../../../shared/i18n';
import { api, failedWith } from '../lib/api';
import { replace } from '../lib/router';
import { useLanguage } from '../state/language';
import { useToast } from '../state/toast';
import { ConfirmDialog, Empty, PageHead, Tip } from '../ui/common';
import { displayOf, DisplayProvider } from '../ui/display';
import { Spinner } from '../ui/Screens';
import { LanguageCorner, LoadFailed, OrderPage, RequestCard, ShopChat, StaleNote } from './parts';
import { loadShop, usePublic } from './state';

export function Track({ token, paymentLink }: { token: string; paymentLink: boolean }) {
  const { t, lang, suggest } = useLanguage();
  const { notify, notifyError } = useToast();
  const { data, failure, reload, put } = usePublic(useCallback(() => api<TrackDto>('POST', '/public/track', paymentLink ? { token, paymentLink } : { token }), [token, paymentLink]));
  const [asking, setAsking] = useState(false);
  const shopLang = data?.shop.lang;
  useEffect(() => {
    if (shopLang) suggest(shopLang);
  }, [shopLang, suggest]);

  if (!data) {
    if (failure === null) return <Spinner />;
    // Alamat yang terpotong saat disalin ditolak sebagai isian yang salah.
    if (failedWith(failure, 'LINK_INVALID', 'VALIDATION')) return <LinkGone body={t.my.trackGone} />;
    return <LoadFailed failure={failure} retry={reload} />;
  }
  const { shop, branch, customerName, order, booking } = data;
  const f = formatters(lang, branch.timezone);
  const now = new Date(data.now);
  const cancel = async () => {
    try {
      put(await api<TrackDto>('POST', '/public/track/cancel', { token }));
      notify(t.my.cancelledNow);
    } catch (error) {
      notifyError(error);
      reload();
    }
  };
  return (
    <>
      <DisplayProvider value={displayOf(shop)}>
        <Box component="main" sx={{ maxWidth: 560, mx: 'auto', px: 'var(--pad)', pt: 1.5, pb: 3 }}>
          {order && <OrderPage order={order} shop={shop} branch={branch} customerName={customerName} f={f} now={now} headActions={<LanguageCorner />} notice={failure !== null && <StaleNote />} />}
          {booking && (
            <>
              <PageHead title={t.my.hello(customerName)} sub={shop.name} actions={<LanguageCorner />} />
              {failure !== null && <StaleNote />}
              <RequestCard booking={booking} branch={branch} f={f} now={now}>
                {booking.canCancel && (
                  <Tip title={t.my.cancelRequestTip}>
                    <Button color="error" fullWidth startIcon={<EventBusyOutlined />} onClick={() => setAsking(true)} sx={{ mt: 1 }}>
                      {t.my.cancelRequest}
                    </Button>
                  </Tip>
                )}
              </RequestCard>
              {(booking.status === 'new' || booking.status === 'accepted') && (
                <Alert severity="info" sx={{ my: 1.5 }}>
                  {t.my.keepLink}
                </Alert>
              )}
              <Box sx={{ mt: 1.5 }}>
                <ShopChat branch={branch} text={t.my.chatBooking} />
              </Box>
            </>
          )}
        </Box>
      </DisplayProvider>
      <ConfirmDialog open={asking} title={t.my.cancelTitle} confirmLabel={t.my.cancelRequest} stayLabel={t.common.dontCancel} onClose={() => setAsking(false)} onConfirm={() => void cancel()}>
        {t.my.cancelBody}
      </ConfirmDialog>
    </>
  );
}

/** Link yang salah, kedaluwarsa, atau sudah dimatikan. */
export function LinkGone({ body }: { body: string }) {
  const { t } = useLanguage();
  const { data: shop } = usePublic(loadShop);
  const branch = shop?.branches.length === 1 ? shop.branches[0] : undefined;
  return (
    <Box component="main" sx={{ maxWidth: 420, mx: 'auto', px: 'var(--pad)', py: 8 }}>
      <Empty art="kosong-cari" level="h1" title={t.my.linkGone} body={body}>
        {branch && <ShopChat branch={branch} text={t.my.chatAccount} />}
        <Button size="large" variant={branch ? 'text' : 'contained'} onClick={() => replace('/')}>
          {t.my.toSignIn}
        </Button>
      </Empty>
    </Box>
  );
}

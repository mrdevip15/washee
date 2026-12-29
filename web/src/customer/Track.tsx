/** Halaman dari link lacak: siapa pun yang memegang linknya bisa melihat cucian ini saja, tanpa akun. */
import EventBusyOutlined from '@mui/icons-material/EventBusyOutlined';
import { Alert, Box, Button, Typography } from '@mui/material';
import { useCallback, useEffect, useState } from 'react';
import type { TrackDto } from '../../../shared/api';
import { formatters } from '../../../shared/i18n';
import { api, failedWith } from '../lib/api';
import { replace } from '../lib/router';
import { useLanguage } from '../state/language';
import { useToast } from '../state/toast';
import { Art, Block, ConfirmDialog, Tip } from '../ui/common';
import { Spinner } from '../ui/Screens';
import { LoadFailed, OrderPage, PublicHead, RequestCard, ShopChat, StaleNote } from './parts';
import { usePublic } from './state';
import { DetailStagesProvider } from '../ui/stages';

export function Track({ token }: { token: string }) {
  const { t, lang, suggest } = useLanguage();
  const { notify, notifyError } = useToast();
  const { data, failure, reload, put } = usePublic(useCallback(() => api<TrackDto>('POST', '/public/track', { token }), [token]));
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
      <DetailStagesProvider value={!!shop.detailStages}>
      <Box component="main" sx={{ maxWidth: 560, mx: 'auto', px: 2, py: 2 }}>
        <PublicHead name={shop.name} />
        {failure !== null && <StaleNote />}
        <Typography variant="h1" sx={{ mb: 1.5, overflowWrap: 'anywhere' }}>
          {t.my.hello(customerName)}
        </Typography>
        {order && <OrderPage order={order} shop={shop} branch={branch} customerName={customerName} f={f} now={now} />}
        {booking && (
          <>
            <RequestCard booking={booking} branch={branch} f={f} now={now}>
              {booking.canCancel && (
                <Tip title={t.my.cancelRequestTip}>
                  <Button color="error" variant="outlined" startIcon={<EventBusyOutlined />} onClick={() => setAsking(true)} sx={{ mt: 1.5 }}>
                    {t.my.cancelRequest}
                  </Button>
                </Tip>
              )}
            </RequestCard>
            {(booking.status === 'new' || booking.status === 'accepted') && (
              <Alert severity="info" sx={{ my: 2 }}>
                {t.my.keepLink}
              </Alert>
            )}
            <ShopChat branch={branch} text={t.my.chatBooking} />
          </>
        )}
        {order && (
          <Block title={shop.name}>
            <Typography sx={{ overflowWrap: 'anywhere' }}>{branch.address}</Typography>
          </Block>
        )}
      </Box>
      </DetailStagesProvider>
      <ConfirmDialog open={asking} title={t.my.cancelTitle} confirmLabel={t.my.cancelRequest} stayLabel={t.common.dontCancel} onClose={() => setAsking(false)} onConfirm={() => void cancel()}>
        {t.my.cancelBody}
      </ConfirmDialog>
    </>
  );
}

/** Link yang salah, kedaluwarsa, atau sudah dimatikan. */
export function LinkGone({ body }: { body: string }) {
  const { t } = useLanguage();
  return (
    <Box component="main" sx={{ maxWidth: 400, mx: 'auto', px: 2, py: 4, textAlign: 'center' }}>
      <Art name="empty" />
      <Typography variant="h1" sx={{ mt: 3 }}>
        {t.my.linkGone}
      </Typography>
      <Typography sx={{ my: 2 }}>{body}</Typography>
      <Button variant="contained" size="large" onClick={() => replace('/')}>
        {t.my.toSignIn}
      </Button>
    </Box>
  );
}

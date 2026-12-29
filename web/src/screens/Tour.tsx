import ArrowForward from '@mui/icons-material/ArrowForward';
import CheckRounded from '@mui/icons-material/CheckRounded';
import CloudSyncOutlined from '@mui/icons-material/CloudSyncOutlined';
import SkipNext from '@mui/icons-material/SkipNext';
import { Box, Button, Dialog, Stack, Typography, useMediaQuery } from '@mui/material';
import { useState } from 'react';
import { useT } from '../state/language';
import { Art, StepBar, Tip } from '../ui/common';
import { deepPurple, lilac } from '../ui/theme';

/** Tur singkat; Owner mendapat satu halaman tambahan tentang harga dan staf. */
export function Tour({ owner, onDone }: { owner: boolean; onDone: () => void }) {
  const t = useT();
  const phone = useMediaQuery('(max-width:599px)');
  const [at, setAt] = useState(0);
  const pages = [
    { art: <Art name="prices" />, title: t.tour.tagTitle, body: t.tour.tagBody },
    { art: <Art name="shop" />, title: t.tour.boardTitle, body: t.tour.boardBody },
    { art: <Art name="empty" width={300} />, title: t.tour.todayTitle, body: t.tour.todayBody },
    { art: <Art name="ready" />, title: t.tour.noteTitle, body: t.tour.noteBody },
    {
      art: (
        <Box sx={{ width: 160, height: 160, mx: 'auto', borderRadius: '50%', bgcolor: lilac, color: deepPurple, display: 'grid', placeItems: 'center' }}>
          <CloudSyncOutlined sx={{ fontSize: 96 }} />
        </Box>
      ),
      title: t.tour.offlineTitle,
      body: t.tour.offlineBody,
    },
    ...(owner ? [{ art: <img src="/img/icon.webp" alt="" width={160} height={160} style={{ display: 'block', margin: '0 auto', borderRadius: 36 }} />, title: t.tour.ownerTitle, body: t.tour.ownerBody }] : []),
  ];
  const page = pages[at];
  const last = at === pages.length - 1;

  return (
    <Dialog open onClose={onDone} fullScreen={phone} maxWidth="xs" fullWidth aria-labelledby="tour-title" aria-describedby="tour-body">
      <Stack sx={{ flex: 1, p: 3, textAlign: 'center', bgcolor: 'background.default' }}>
        <Box sx={{ flex: 1, display: 'flex', flexDirection: 'column', justifyContent: 'center' }}>
          <Box sx={{ minHeight: 240, display: 'flex', alignItems: 'center' }}>{page.art}</Box>
          <Box aria-live="polite">
            <Typography id="tour-title" variant="h1" component="h2" sx={{ mt: 3 }}>
              {page.title}
            </Typography>
            <Typography id="tour-body" sx={{ mt: 1.5, minHeight: { sm: '4.6em' } }}>
              {page.body}
            </Typography>
          </Box>
        </Box>
        <Box sx={{ mt: 3 }}>
          <StepBar at={at + 1} of={pages.length} />
          <span className="unseen">{t.tour.step(at + 1, pages.length)}</span>
        </Box>
        <Stack direction="row" spacing={1}>
          {!last && (
            <Tip title={t.tour.skipTip}>
              <Button size="large" startIcon={<SkipNext />} onClick={onDone} sx={{ flex: '0 0 auto' }}>
                {t.tour.skip}
              </Button>
            </Tip>
          )}
          <Tip title={last ? t.tour.doneTip : t.tour.nextTip}>
            <Button variant="contained" size="large" fullWidth startIcon={last ? <CheckRounded /> : <ArrowForward />} onClick={() => (last ? onDone() : setAt(at + 1))}>
              {last ? t.tour.done : t.common.next}
            </Button>
          </Tip>
        </Stack>
      </Stack>
    </Dialog>
  );
}

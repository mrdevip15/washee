import Add from '@mui/icons-material/Add';
import Logout from '@mui/icons-material/Logout';
import RestartAlt from '@mui/icons-material/RestartAlt';
import TodayOutlined from '@mui/icons-material/TodayOutlined';
import ViewKanbanOutlined from '@mui/icons-material/ViewKanbanOutlined';
import { Box, Button, Stack, Typography, useMediaQuery } from '@mui/material';
import { useState } from 'react';
import { BRANCH } from './model/sample';
import { useStore } from './model/store';
import { Board } from './screens/Board';
import { Login } from './screens/Login';
import { OrderDetail } from './screens/OrderDetail';
import { OrderForm } from './screens/OrderForm';
import { Today } from './screens/Today';
import { ConfirmDialog, IconAction, Tip } from './ui/common';
import { go, useRoute } from './ui/router';

const NAV = [
  { path: '/', label: 'Hari Ini', icon: <TodayOutlined /> },
  { path: '/papan', label: 'Papan Tahap', icon: <ViewKanbanOutlined /> },
];

function SampleBanner() {
  return (
    <Box sx={{ bgcolor: '#221d2e', color: '#fff', textAlign: 'center', py: 0.5, px: 1, fontSize: '0.78rem', fontWeight: 700 }}>
      PREVIEW · data contoh fiktif, tidak ada kiriman otomatis
    </Box>
  );
}

export function App() {
  const { staff, logout, reset } = useStore();
  const path = useRoute();
  const wide = useMediaQuery('(min-width:900px)');
  const [confirm, setConfirm] = useState<'logout' | 'reset' | null>(null);

  if (!staff) {
    return (
      <>
        <SampleBanner />
        <Login />
      </>
    );
  }

  const [, section, id] = path.split('/');
  const screen =
    section === 'papan' ? (
      <Board />
    ) : section === 'baru' ? (
      <OrderForm key="baru" />
    ) : section === 'ubah' && id ? (
      <OrderForm key={id} orderId={id} />
    ) : section === 'pesanan' && id ? (
      <OrderDetail key={id} orderId={id} />
    ) : (
      <Today />
    );
  const showBottomBar = !wide && (section === '' || section === 'papan');

  const account = (
    <>
      <IconAction label="Reset data contoh" onClick={() => setConfirm('reset')}>
        <RestartAlt />
      </IconAction>
      <IconAction label="Keluar" onClick={() => setConfirm('logout')}>
        <Logout />
      </IconAction>
    </>
  );

  const link = (item: (typeof NAV)[number]) => (
    <a key={item.path} className="nav-link" href={`#${item.path}`} aria-current={path === item.path ? 'page' : undefined}>
      {item.icon}
      {item.label}
    </a>
  );

  return (
    <>
      <SampleBanner />
      <Box sx={{ display: 'flex', minHeight: 'calc(100dvh - 28px)' }}>
        {wide && (
          <Box component="aside" sx={{ width: 232, flex: '0 0 auto', borderRight: 1, borderColor: 'divider', bgcolor: 'background.paper' }}>
            <Stack spacing={1} sx={{ position: 'sticky', top: 0, height: '100dvh', p: 2 }}>
              <Typography variant="h1">Tag Laundry</Typography>
              <Typography variant="body2" color="text.secondary">
                {BRANCH.name}
              </Typography>
              <Tip title="Buat pesanan baru">
                <Button variant="contained" size="large" startIcon={<Add />} onClick={() => go('/baru')} sx={{ minHeight: 56 }}>
                  Pesanan Baru
                </Button>
              </Tip>
              <Box component="nav" aria-label="Menu utama">
                {NAV.map(link)}
              </Box>
              <Box sx={{ mt: 'auto', borderTop: 1, borderColor: 'divider', pt: 1 }}>
                <Typography sx={{ fontWeight: 800 }}>{staff.name}</Typography>
                <Typography variant="body2" color="text.secondary">
                  {staff.jobTitle}
                </Typography>
                {account}
              </Box>
            </Stack>
          </Box>
        )}

        <Box sx={{ flex: 1, minWidth: 0 }}>
          {!wide && showBottomBar && (
            <Box component="header" sx={{ display: 'flex', alignItems: 'center', px: 2, pt: 1 }}>
              <Box sx={{ flex: 1, minWidth: 0, lineHeight: 1.2 }}>
                <Typography sx={{ fontWeight: 800 }} noWrap>
                  {BRANCH.name}
                </Typography>
                <Typography variant="body2" color="text.secondary" noWrap>
                  {staff.jobTitle}
                </Typography>
              </Box>
              {account}
            </Box>
          )}
          <Box component="main" sx={{ px: 2, pt: 2, pb: showBottomBar ? '152px' : section === 'baru' || section === 'ubah' ? 0 : 3, maxWidth: section === 'papan' ? 'none' : 1100, mx: 'auto' }}>
            {screen}
          </Box>
        </Box>
      </Box>

      {showBottomBar && (
        <Box sx={{ position: 'fixed', insetInline: 0, bottom: 0, zIndex: 3, bgcolor: 'background.paper', borderTop: 2, borderColor: 'divider', px: 2, pt: 0.5, pb: 'calc(8px + env(safe-area-inset-bottom))' }}>
          <Box component="nav" aria-label="Menu utama" sx={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 1, mb: 0.5, '& .nav-link': { justifyContent: 'center' } }}>
            {NAV.map(link)}
          </Box>
          <Tip title="Buat pesanan baru">
            <Button fullWidth variant="contained" size="large" startIcon={<Add />} onClick={() => go('/baru')} sx={{ minHeight: 56, fontSize: '1.1rem' }}>
              Pesanan Baru
            </Button>
          </Tip>
        </Box>
      )}

      <ConfirmDialog open={confirm === 'logout'} title="Keluar dari sesi?" confirmLabel="Keluar" onClose={() => setConfirm(null)} onConfirm={logout}>
        Anda perlu memasukkan PIN lagi untuk masuk.
      </ConfirmDialog>
      <ConfirmDialog
        open={confirm === 'reset'}
        title="Reset data contoh?"
        confirmLabel="Reset data"
        onClose={() => setConfirm(null)}
        onConfirm={() => {
          reset();
          go('/');
        }}
      >
        Semua perubahan di preview ini hilang dan data kembali ke contoh awal.
      </ConfirmDialog>
    </>
  );
}

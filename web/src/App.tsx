import Add from '@mui/icons-material/Add';
import Logout from '@mui/icons-material/Logout';
import SettingsOutlined from '@mui/icons-material/SettingsOutlined';
import TodayOutlined from '@mui/icons-material/TodayOutlined';
import ViewKanbanOutlined from '@mui/icons-material/ViewKanbanOutlined';
import { Alert, Box, Button, CircularProgress, Stack, Typography, useMediaQuery } from '@mui/material';
import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { useRegisterSW } from 'virtual:pwa-register/react';
import type { OrderDto } from '../../shared/api';
import { BRAND } from '../../shared/i18n';
import { api, errorText, failedWith } from './lib/api';
import { go, useRoute } from './lib/router';
import { Board } from './screens/Board';
import { Login } from './screens/Login';
import { OrderDetail } from './screens/OrderDetail';
import { OrderForm } from './screens/OrderForm';
import { Setup } from './screens/Setup';
import { SettingsMenu } from './screens/settings/Menu';
import { ServicesSettings } from './screens/settings/Services';
import { ShopSettings } from './screens/settings/Shop';
import { StaffSettings } from './screens/settings/Staff';
import { Today } from './screens/Today';
import { Tour } from './screens/Tour';
import { SessionProvider, useApp, useSession } from './state/app';
import { useT } from './state/language';
import { useToast } from './state/toast';
import { ConfirmDialog, IconAction, Tip } from './ui/common';
import { ink } from './ui/theme';

/** Tinggi pita satu baris; bilah samping dikurangi sebesar ini supaya kakinya tidak terpotong. */
const STRIP = 27;

function Strip({ children, color = ink }: { children: ReactNode; color?: string }) {
  return <Box sx={{ bgcolor: color, color: '#fff', textAlign: 'center', minHeight: STRIP, lineHeight: '19px', py: 0.5, px: 1, fontSize: '0.78rem', fontWeight: 700 }}>{children}</Box>;
}

/** Versi baru tidak dipasang diam-diam, supaya isian kasir tidak hilang di tengah pesanan. */
function UpdatePrompt() {
  const t = useT();
  const {
    needRefresh: [ready],
    updateServiceWorker,
  } = useRegisterSW({
    onRegisteredSW: (_url, registration) => {
      if (registration) setInterval(() => void registration.update().catch(() => {}), 3_600_000);
    },
  });
  if (!ready) return null;
  return (
    <Alert
      severity="info"
      variant="filled"
      action={
        <Button color="inherit" onClick={() => void updateServiceWorker()}>
          {t.app.updateNow}
        </Button>
      }
      sx={{ borderRadius: 0, alignItems: 'center' }}
    >
      {t.app.updateReady}
    </Alert>
  );
}

function Center({ children }: { children: ReactNode }) {
  return <Box sx={{ minHeight: '70dvh', display: 'grid', placeItems: 'center', p: 3, textAlign: 'center' }}>{children}</Box>;
}

function Spinner() {
  const t = useT();
  return (
    <Center>
      <CircularProgress aria-label={t.common.loading} />
    </Center>
  );
}

export function App() {
  const { phase, start } = useApp();
  const t = useT();
  const demo = phase.kind === 'login' ? phase.status.demo : phase.kind === 'ready' && phase.boot.shop.demo;
  const column = phase.kind === 'ready' ? { display: 'flex', flexDirection: 'column', minHeight: '100dvh' } : undefined;
  return (
    <Box sx={column}>
      {demo && <Strip>{t.app.demoBanner}</Strip>}
      <UpdatePrompt />
      {phase.kind === 'loading' && <Spinner />}
      {phase.kind === 'unreachable' && (
        <Center>
          <Box sx={{ maxWidth: 360 }}>
            <Typography variant="h1">{t.app.unreachable}</Typography>
            <Typography sx={{ my: 2 }}>{t.app.unreachableHint}</Typography>
            <Button variant="contained" size="large" onClick={() => void start()}>
              {t.common.retry}
            </Button>
          </Box>
        </Center>
      )}
      {phase.kind === 'setup' && <Setup />}
      {phase.kind === 'login' && <Login status={phase.status} ended={phase.ended} />}
      {phase.kind === 'ready' && (
        <SessionProvider key={phase.boot.me.id} boot={phase.boot}>
          <Shell />
        </SessionProvider>
      )}
    </Box>
  );
}

/** Pesanan dari data di layar; pesanan lama yang tidak ikut termuat diambil dari server. */
function WithOrder({ id, children }: { id: string; children: (order: OrderDto) => ReactNode }) {
  const { order, loaded, fetchOrder } = useSession();
  const t = useT();
  const [failure, setFailure] = useState<unknown>(null);
  const found = order(id);
  const missing = loaded && !found;
  const load = useCallback(() => {
    setFailure(null);
    fetchOrder(id).catch(setFailure);
  }, [id, fetchOrder]);
  useEffect(() => {
    if (missing) load();
    // Hanya saat pesanan ini memang belum ada; `load` berganti setiap data disegarkan.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [missing, id]);

  if (found) return children(found);
  if (failure === null) return <Spinner />;
  const gone = failedWith(failure, 'NOT_FOUND', 'VALIDATION');
  return (
    <Alert
      severity="warning"
      action={
        <Button color="inherit" onClick={() => (gone ? go('/') : load())}>
          {gone ? t.order.toToday : t.common.retry}
        </Button>
      }
    >
      {gone ? t.order.notFound : errorText(t, failure)}
    </Alert>
  );
}

function Shell() {
  const { boot, branch, isOwner, online, setBoot } = useSession();
  const { leave } = useApp();
  const t = useT();
  const { notifyError } = useToast();
  const path = useRoute();
  const wide = useMediaQuery('(min-width:900px)');
  const [leaving, setLeaving] = useState(false);
  const [replay, setReplay] = useState(false);

  const logout = async () => {
    try {
      await api('POST', '/auth/logout');
      go('/');
      await leave(false);
    } catch (error) {
      // Sesi di server masih hidup, jadi jangan berpura-pura sudah keluar.
      notifyError(error);
    }
  };
  const endTour = () => {
    setReplay(false);
    if (boot.me.tourSeen) return;
    setBoot({ ...boot, me: { ...boot.me, tourSeen: true } });
    // Gagal mencatat hanya berarti turnya muncul sekali lagi.
    api('POST', '/me/tour-seen').catch(() => {});
  };

  const nav = [
    { path: '/', label: t.nav.today, icon: <TodayOutlined /> },
    { path: '/board', label: t.nav.board, icon: <ViewKanbanOutlined /> },
    { path: '/settings', label: t.nav.settings, icon: <SettingsOutlined /> },
  ];
  const [, section, id] = path.split('/');
  const main = section === '' || section === 'board' || (section === 'settings' && !id);
  const form = section === 'new' || section === 'edit';
  const links = nav.map((item) => (
    <a key={item.path} className="nav-link" href={`#${item.path}`} aria-current={path === item.path ? 'page' : section === 'settings' && item.path === '/settings' ? 'true' : undefined}>
      {item.icon}
      {item.label}
    </a>
  ));
  const strips = Number(boot.shop.demo) + Number(!online);
  const jobTitle = boot.me.jobTitle || t.roles[boot.me.role];

  const settings = () => {
    if (!id) return <SettingsMenu onTour={() => setReplay(true)} onLogout={() => setLeaving(true)} />;
    if (!isOwner) return <Alert severity="warning">{t.settings.ownerOnly}</Alert>;
    if (id === 'services') return <ServicesSettings />;
    if (id === 'staff') return <StaffSettings />;
    return <ShopSettings />;
  };
  const screen = () => {
    if (section === 'board') return <Board />;
    if (section === 'new') return <OrderForm key="new" />;
    if (section === 'edit' && id) return <WithOrder id={id}>{(order) => <OrderForm key={order.id} editing={order} />}</WithOrder>;
    if (section === 'order' && id) return <WithOrder id={id}>{(order) => <OrderDetail key={order.id} order={order} />}</WithOrder>;
    if (section === 'settings') return settings();
    return <Today />;
  };

  return (
    <>
      {!online && <Strip color="#b3261e">{t.app.offline}</Strip>}
      <Box sx={{ display: 'flex', flex: 1 }}>
        {wide && (
          <Box component="aside" sx={{ width: 232, flex: '0 0 auto', borderRight: 1, borderColor: 'divider', bgcolor: 'background.paper' }}>
            <Stack spacing={1} sx={{ position: 'sticky', top: 0, height: `calc(100dvh - ${strips * STRIP}px)`, overflowY: 'auto', p: 2 }}>
              <Typography variant="h1" component="p">
                {BRAND}
              </Typography>
              <Typography variant="body2" color="text.secondary">
                {branch.name}
              </Typography>
              <Tip title={t.nav.newOrderTip}>
                <Button variant="contained" size="large" startIcon={<Add />} onClick={() => go('/new')} sx={{ minHeight: 56 }}>
                  {t.nav.newOrder}
                </Button>
              </Tip>
              <Box component="nav" aria-label={t.app.mainMenu}>
                {links}
              </Box>
              <Stack direction="row" spacing={1} sx={{ mt: 'auto !important', borderTop: 1, borderColor: 'divider', pt: 1, alignItems: 'center' }}>
                <Box sx={{ flex: 1, minWidth: 0 }}>
                  <Typography noWrap sx={{ fontWeight: 800 }}>
                    {boot.me.name}
                  </Typography>
                  <Typography noWrap variant="body2" color="text.secondary">
                    {jobTitle}
                  </Typography>
                </Box>
                <IconAction label={t.settings.logout} onClick={() => setLeaving(true)}>
                  <Logout />
                </IconAction>
              </Stack>
            </Stack>
          </Box>
        )}

        <Box sx={{ flex: 1, minWidth: 0 }}>
          {!wide && main && (
            <Box component="header" sx={{ px: 2, pt: 1.5 }}>
              <Typography noWrap sx={{ fontWeight: 800, lineHeight: 1.2 }}>
                {branch.name}
              </Typography>
              <Typography noWrap variant="body2" color="text.secondary">
                {boot.me.name} · {jobTitle}
              </Typography>
            </Box>
          )}
          <Box component="main" sx={{ px: 2, pt: 2, pb: !wide && main ? '168px' : form ? 0 : 3, maxWidth: section === 'board' ? 'none' : 1100, mx: 'auto' }}>
            {screen()}
          </Box>
        </Box>
      </Box>

      {!wide && main && (
        <Box sx={{ position: 'fixed', insetInline: 0, bottom: 0, zIndex: 3, bgcolor: 'background.paper', borderTop: 2, borderColor: 'divider', px: 2, pt: 1, pb: 'calc(6px + env(safe-area-inset-bottom))' }}>
          <Tip title={t.nav.newOrderTip}>
            <Button fullWidth variant="contained" size="large" startIcon={<Add />} onClick={() => go('/new')} sx={{ minHeight: 56, fontSize: '1.1rem' }}>
              {t.nav.newOrder}
            </Button>
          </Tip>
          <nav className="tab-bar" aria-label={t.app.mainMenu}>
            {links}
          </nav>
        </Box>
      )}

      {(replay || !boot.me.tourSeen) && <Tour owner={isOwner} onDone={endTour} />}
      <ConfirmDialog open={leaving} title={t.settings.logoutTitle} confirmLabel={t.settings.logout} onClose={() => setLeaving(false)} onConfirm={() => void logout()}>
        {t.settings.logoutBody}
      </ConfirmDialog>
    </>
  );
}

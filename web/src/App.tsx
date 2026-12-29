import Add from '@mui/icons-material/Add';
import CloudSyncOutlined from '@mui/icons-material/CloudSyncOutlined';
import LocalShippingOutlined from '@mui/icons-material/LocalShippingOutlined';
import Logout from '@mui/icons-material/Logout';
import PaymentsOutlined from '@mui/icons-material/PaymentsOutlined';
import PeopleAltOutlined from '@mui/icons-material/PeopleAltOutlined';
import SettingsOutlined from '@mui/icons-material/SettingsOutlined';
import TodayOutlined from '@mui/icons-material/TodayOutlined';
import ViewKanbanOutlined from '@mui/icons-material/ViewKanbanOutlined';
import { Alert, Badge, Box, Button, Stack, Typography, useMediaQuery } from '@mui/material';
import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { useRegisterSW } from 'virtual:pwa-register/react';
import { BRAND } from '../../shared/i18n';
import { api, errorText, failedWith } from './lib/api';
import { go, useFilling, useRoute } from './lib/router';
import type { OrderView } from './offline/project';
import { Board } from './screens/Board';
import { BookingForm } from './screens/BookingForm';
import { BookingPage, WithBooking } from './screens/BookingPage';
import { Bookings, useBecoming } from './screens/Bookings';
import { CustomerPage } from './screens/CustomerPage';
import { Customers } from './screens/Customers';
import { Login } from './screens/Login';
import { Money } from './screens/Money';
import { OrderDetail } from './screens/OrderDetail';
import { OrderForm } from './screens/OrderForm';
import { Setup } from './screens/Setup';
import { SettingsMenu } from './screens/settings/Menu';
import { PlanSettings } from './screens/settings/Plans';
import { PromoSettings } from './screens/settings/Promos';
import { RulesSettings } from './screens/settings/Rules';
import { ServicesSettings } from './screens/settings/Services';
import { ShopSettings } from './screens/settings/Shop';
import { StaffSettings } from './screens/settings/Staff';
import { Sync } from './screens/Sync';
import { Today } from './screens/Today';
import { Tour } from './screens/Tour';
import { Trips } from './screens/Trips';
import { SessionProvider, useApp, useSession } from './state/app';
import { useT } from './state/language';
import { useToast } from './state/toast';
import { ConfirmDialog, IconAction, Tip } from './ui/common';
import { Notice, Spinner } from './ui/Screens';
import { STATUS_HEIGHT, StatusBar, useStatus } from './ui/StatusBar';

/** Versi baru tidak dipasang diam-diam, supaya isian kasir tidak hilang di tengah pesanan. */
function UpdatePrompt() {
  const t = useT();
  const filling = useFilling();
  // Versi baru sudah aktif, misalnya disetujui lewat tab lain. Halaman ini menyusul begitu isiannya selesai.
  const [due, setDue] = useState(false);
  useEffect(() => {
    if (due && !filling) location.reload();
  }, [due, filling]);
  const {
    needRefresh: [ready],
    updateServiceWorker,
  } = useRegisterSW({
    onNeedReload: () => setDue(true),
    onRegisteredSW: (_url, registration) => {
      if (registration) setInterval(() => void registration.update().catch(() => {}), 3_600_000);
    },
  });
  if (!ready && !due) return null;
  if (filling)
    return (
      <Alert severity="info" sx={{ borderRadius: 0 }}>
        {t.app.updateAfterForm}
      </Alert>
    );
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

export function App() {
  const { phase, start, logout } = useApp();
  const t = useT();
  const { notifyError } = useToast();
  const column = phase.kind === 'ready' ? { display: 'flex', flexDirection: 'column', minHeight: '100dvh' } : undefined;
  return (
    <Box sx={column}>
      <UpdatePrompt />
      {phase.kind === 'loading' && <Spinner />}
      {phase.kind === 'unreachable' && <Notice title={t.app.unreachable} body={t.app.unreachableHint} action={t.common.retry} onAction={() => void start()} />}
      {phase.kind === 'blocked' && <Notice title={t.app.blocked} body={t.app.blockedHint} action={t.common.retry} onAction={() => location.reload()} />}
      {phase.kind === 'setup' && <Setup />}
      {phase.kind === 'login' && <Login status={phase.status} ended={phase.ended} />}
      {phase.kind === 'ready' && phase.boot.branches.length === 0 && (
        <Notice title={t.app.noBranch} body={t.app.noBranchHint} action={t.settings.logout} onAction={() => void logout().catch(notifyError)} />
      )}
      {phase.kind === 'ready' && phase.boot.branches.length > 0 && (
        <SessionProvider key={phase.boot.me.id} boot={phase.boot}>
          <Shell />
        </SessionProvider>
      )}
    </Box>
  );
}

/** Pesanan dari data di layar; pesanan lama yang tidak ikut termuat diambil dari server. */
function WithOrder({ id, children }: { id: string; children: (order: OrderView) => ReactNode }) {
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
  const { boot, branch, bookings, trips, isOwner, ops, setBoot } = useSession();
  const { logout } = useApp();
  const t = useT();
  const { notifyError } = useToast();
  const path = useRoute();
  // Mulai tablet menunya pindah ke samping; di bawah 1100 px bentuknya ramping.
  const side = useMediaQuery('(min-width:700px)');
  const full = useMediaQuery('(min-width:1100px)');
  const [leaving, setLeaving] = useState(false);
  const [replay, setReplay] = useState(false);

  const status = useStatus();
  const unsent = ops.filter((op) => op.by === boot.me.id || op.takeover === boot.me.id).length;
  const endTour = () => {
    setReplay(false);
    if (boot.me.tourSeen) return;
    setBoot({ ...boot, me: { ...boot.me, tourSeen: true } });
    // Gagal mencatat hanya berarti turnya muncul sekali lagi.
    api('POST', '/me/tour-seen').catch(() => {});
  };

  const becoming = useBecoming();
  // Yang menunggu tanggapan toko, bukan yang sekadar terjadwal.
  const waiting = bookings.filter((b) => b.status === 'new' && !becoming.has(b.id)).length + trips.filter((x) => x.status === 'asked').length;
  const truck = (
    <Badge badgeContent={waiting} color="error" max={99}>
      <LocalShippingOutlined />
    </Badge>
  );
  const nav = [
    { path: '/', label: t.nav.today, icon: <TodayOutlined /> },
    { path: '/board', label: full ? t.nav.board : t.nav.boardShort, icon: <ViewKanbanOutlined /> },
    // Di HP, lima menu bawah sudah penuh; pintunya ada di kanan atas.
    ...(side ? [{ path: '/bookings', label: t.nav.online, icon: truck }] : []),
    { path: '/customers', label: t.nav.customers, icon: <PeopleAltOutlined /> },
    { path: '/money', label: t.nav.money, icon: <PaymentsOutlined /> },
    { path: '/settings', label: t.nav.settings, icon: <SettingsOutlined /> },
  ];
  const [, section, id, more] = path.split('/');
  const main = section === '' || section === 'board' || section === 'money' || section === 'trips' || (section === 'bookings' && !id) || ((section === 'settings' || section === 'customers') && !id);
  const form = section === 'new' || section === 'edit';
  const links = nav.map((item) => (
    <a key={item.path} className="nav-link" href={`#${item.path}`} aria-current={path === item.path ? 'page' : section && item.path === `/${section === 'trips' ? 'bookings' : section}` ? 'true' : undefined}>
      {item.icon}
      {item.label}
    </a>
  ));
  const above = status ? STATUS_HEIGHT : 0;
  const jobTitle = boot.me.jobTitle || t.roles[boot.me.role];

  const settings = () => {
    if (!id) return <SettingsMenu onTour={() => setReplay(true)} onLogout={() => setLeaving(true)} />;
    if (!isOwner) return <Alert severity="warning">{t.settings.ownerOnly}</Alert>;
    if (id === 'services') return <ServicesSettings />;
    if (id === 'staff') return <StaffSettings />;
    if (id === 'rules') return <RulesSettings />;
    if (id === 'plans') return <PlanSettings />;
    if (id === 'promos') return <PromoSettings />;
    return <ShopSettings />;
  };
  const screen = () => {
    if (section === 'board') return <Board />;
    if (section === 'new' && id === 'booking' && more) return <WithBooking id={more}>{(booking) => <OrderForm key={booking.id} booking={booking} />}</WithBooking>;
    if (section === 'new') return <OrderForm key={`new-${id ?? ''}`} customerId={id} />;
    if (section === 'edit' && id) return <WithOrder id={id}>{(order) => <OrderForm key={order.id} editing={order} />}</WithOrder>;
    if (section === 'order' && id) return <WithOrder id={id}>{(order) => <OrderDetail key={order.id} order={order} />}</WithOrder>;
    if (section === 'customers') return id ? <CustomerPage key={id} id={id} /> : <Customers />;
    if (section === 'money') return <Money tab={id} period={more} />;
    if (section === 'sync') return <Sync />;
    if (section === 'trips') return <Trips />;
    if (section === 'bookings') return id === 'new' ? <BookingForm key={more} customerId={more} /> : id ? <BookingPage key={id} id={id} /> : <Bookings />;
    if (section === 'settings') return settings();
    return <Today />;
  };

  return (
    <>
      {status && <StatusBar status={status} />}
      <Box sx={{ display: 'flex', flex: 1 }}>
        {side && (
          <Box component="aside" className={full ? undefined : 'rail'} sx={{ width: full ? 232 : 104, flex: '0 0 auto', borderRight: 1, borderColor: 'divider', bgcolor: 'background.paper' }}>
            <Stack spacing={1} sx={{ position: 'sticky', top: 0, height: `calc(100dvh - ${above}px)`, overflowY: 'auto', p: full ? 2 : 1 }}>
              <Typography variant={full ? 'h1' : 'h2'} component="p" sx={{ textAlign: full ? 'left' : 'center' }}>
                {BRAND}
              </Typography>
              {full && (
                <Typography variant="body2" color="text.secondary">
                  {branch.name}
                </Typography>
              )}
              <Tip title={t.nav.newOrderTip}>
                <Button variant="contained" size="large" startIcon={<Add />} onClick={() => go('/new')} sx={full ? { minHeight: 56 } : { minHeight: 64, px: 0.5, flexDirection: 'column', fontSize: '0.75rem', lineHeight: 1.15, '& .MuiButton-startIcon': { m: 0 } }}>
                  {t.nav.newOrder}
                </Button>
              </Tip>
              <Box component="nav" aria-label={t.app.mainMenu}>
                {links}
              </Box>
              <Stack direction="row" spacing={1} sx={{ mt: 'auto !important', borderTop: 1, borderColor: 'divider', pt: 1, alignItems: 'center', justifyContent: 'center' }}>
                <Box sx={{ flex: 1, minWidth: 0, display: full ? 'block' : 'none' }}>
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
          {!side && main && (
            <Stack component="header" direction="row" spacing={1} sx={{ px: 2, pt: 1.5, alignItems: 'center' }}>
              <Box sx={{ flex: 1, minWidth: 0 }}>
                <Typography noWrap sx={{ fontWeight: 800, lineHeight: 1.2 }}>
                  {branch.name}
                </Typography>
                <Typography noWrap variant="body2" color="text.secondary">
                  {boot.me.name} · {jobTitle}
                </Typography>
              </Box>
              <Tip title={t.nav.online}>
                <Button variant="outlined" href="#/bookings" aria-label={waiting ? t.nav.onlineWaiting(waiting) : t.nav.online} startIcon={truck} sx={{ flex: '0 0 auto', bgcolor: 'background.paper', borderColor: 'divider', color: section === 'bookings' || section === 'trips' ? 'primary.main' : 'text.primary' }}>
                  {t.flow.online}
                </Button>
              </Tip>
            </Stack>
          )}
          <Box component="main" sx={{ px: { xs: 2, sm: 3, lg: 4 }, pt: { xs: 2, sm: 3 }, pb: !side && main ? '168px' : form ? 0 : 4, maxWidth: section === 'board' ? 'none' : 1160, mx: 'auto' }}>
            {screen()}
          </Box>
        </Box>
      </Box>

      {!side && main && (
        <Box sx={{ position: 'fixed', insetInline: 0, bottom: 0, zIndex: 3, bgcolor: 'background.paper', borderTop: 2, borderColor: 'divider', px: 1, pt: 1, pb: 'calc(6px + env(safe-area-inset-bottom))' }}>
          <Tip title={t.nav.newOrderTip}>
            <Button fullWidth variant="contained" size="large" startIcon={<Add />} onClick={() => go('/new')} sx={{ minHeight: 48, fontSize: '1rem' }}>
              {t.nav.newOrder}
            </Button>
          </Tip>
          <nav className="tab-bar" aria-label={t.app.mainMenu}>
            {links}
          </nav>
        </Box>
      )}

      {(replay || !boot.me.tourSeen) && <Tour owner={isOwner} onDone={endTour} />}
      <ConfirmDialog
        open={leaving}
        title={unsent ? t.sync.logoutTitle : t.settings.logoutTitle}
        confirmLabel={unsent ? t.sync.logoutAnyway : t.settings.logout}
        onClose={() => setLeaving(false)}
        onConfirm={() => void logout().catch(notifyError)}
      >
        {unsent ? (
          <>
            <Typography sx={{ mb: 2 }}>{t.sync.logoutBody(unsent)}</Typography>
            <Tip title={t.sync.logoutSendFirstTip}>
              <Button
                variant="outlined"
                startIcon={<CloudSyncOutlined />}
                onClick={() => {
                  setLeaving(false);
                  go('/sync');
                }}
              >
                {t.sync.logoutSendFirst}
              </Button>
            </Tip>
          </>
        ) : (
          t.settings.logoutBody
        )}
      </ConfirmDialog>
    </>
  );
}

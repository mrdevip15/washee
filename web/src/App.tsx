import Add from '@mui/icons-material/Add';
import LocalShippingOutlined from '@mui/icons-material/LocalShippingOutlined';
import Logout from '@mui/icons-material/Logout';
import Payments from '@mui/icons-material/Payments';
import PeopleAlt from '@mui/icons-material/PeopleAlt';
import SettingsOutlined from '@mui/icons-material/SettingsOutlined';
import TodayIcon from '@mui/icons-material/Today';
import ViewKanban from '@mui/icons-material/ViewKanban';
import { Alert, Badge, Box, Button, Stack, Typography, useMediaQuery } from '@mui/material';
import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { useRegisterSW } from 'virtual:pwa-register/react';
import { BRAND } from '../../shared/i18n';
import { api, errorText, failedWith } from './lib/api';
import { useLand, useLandClass } from './lib/layout';
import { go, replace, useFilling, useRoute } from './lib/router';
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
import { DealSettings } from './screens/settings/Deals';
import { SettingsMenu } from './screens/settings/Menu';
import { QrisSettings } from './screens/settings/Qris';
import { StageSettings, StickerSettings, TagSettings } from './screens/settings/Look';
import { InstallPage, LanguagePage, PinPage } from './screens/settings/Personal';
import { RulesSettings } from './screens/settings/Rules';
import { ServicesSettings } from './screens/settings/Services';
import { ShopSettings } from './screens/settings/Shop';
import { SettingsSplit } from './screens/settings/Split';
import { StaffSettings } from './screens/settings/Staff';
import { WhatsAppSettings } from './screens/settings/WhatsApp';
import { Sync } from './screens/Sync';
import { Today } from './screens/Today';
import { Tour } from './screens/Tour';
import { TripPage } from './screens/TripPage';
import { Trips } from './screens/Trips';
import { SessionProvider, useApp, useSession } from './state/app';
import { useT } from './state/language';
import { useToast } from './state/toast';
import { ConfirmDialog, IconAction, Tip } from './ui/common';
import { Notice, Spinner } from './ui/Screens';
import { StatusBar } from './ui/StatusBar';
import { soft } from './ui/theme';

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
  const { boot, branch, bookings, trips, orders, isOwner, ops, setBoot } = useSession();
  const { logout } = useApp();
  const t = useT();
  const { notifyError } = useToast();
  const path = useRoute();
  // Mulai tablet menunya pindah ke samping; di bawah 1100 px bentuknya ramping.
  const side = useMediaQuery('(min-width:700px)');
  const full = useMediaQuery('(min-width:1100px)');
  const land = useLand();
  const landClass = useLandClass();
  const [leaving, setLeaving] = useState(false);
  const [replay, setReplay] = useState(false);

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
    { path: '/', label: t.nav.today, icon: <TodayIcon /> },
    { path: '/board', label: full || land ? t.nav.board : t.nav.boardShort, icon: <ViewKanban /> },
    // Di HP, bilah bawah hanya memuat empat menu. Pesanan online dibuka dari Hari Ini, Pengaturan dari foto profil.
    ...(side ? [{ path: '/bookings', label: t.nav.online, icon: truck }] : []),
    { path: '/customers', label: t.nav.customers, icon: <PeopleAlt /> },
    { path: '/money', label: t.nav.money, icon: <Payments /> },
    ...(side ? [{ path: '/settings', label: t.nav.settings, icon: <SettingsOutlined /> }] : []),
  ];
  const [, section, id, more] = path.split('/');
  const main = section === '' || section === 'board' || (section === 'money' && id !== 'detail') || ((section === 'customers' || section === 'trips') && !id);
  // Di tablet mendatar, Sinkronisasi tampil di dalam Pengaturan.
  const inSettings = section === 'settings' || (land && section === 'sync');
  const at = section === 'trips' ? 'bookings' : inSettings ? 'settings' : section;
  const links = nav.map((item) => (
    // Menekan Pengaturan yang sudah terbuka tidak memindahkan orang dari rincian yang sedang dilihatnya.
    <a key={item.path} className="nav-link" href={land && inSettings && item.path === '/settings' ? `#${path}` : `#${item.path}`} aria-current={path === item.path ? 'page' : at && item.path === `/${at}` ? 'true' : undefined}>
      {item.icon}
      {land ? <span>{item.label}</span> : item.label}
    </a>
  ));
  const jobTitle = boot.me.jobTitle || t.roles[boot.me.role];

  // Menunya sudah terlihat di samping, jadi alamat /settings langsung membuka rincian pertamanya.
  const first = isOwner ? '/settings/shop' : '/settings/language';
  const opening = land && section === 'settings' && !id;
  useEffect(() => {
    if (opening) replace(first);
  }, [opening, first]);

  const settings = () => {
    if (section === 'sync') return <Sync />;
    if (!id) return !land && <SettingsMenu onTour={() => setReplay(true)} onLogout={() => setLeaving(true)} />;
    if (id === 'language') return <LanguagePage />;
    if (id === 'pin') return <PinPage />;
    if (id === 'install') return <InstallPage />;
    if (!isOwner) return <Alert severity="warning">{t.settings.ownerOnly}</Alert>;
    if (id === 'services') return <ServicesSettings />;
    if (id === 'staff') return <StaffSettings />;
    if (id === 'qris') return <QrisSettings />;
    if (id === 'whatsapp' && boot.shop.waGateway) return <WhatsAppSettings />;
    if (id === 'rules') return <RulesSettings />;
    if (id === 'deals') return <DealSettings />;
    if (id === 'stages') return <StageSettings />;
    if (id === 'tags') return <TagSettings />;
    if (id === 'sticker') return <StickerSettings />;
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
    if (section === 'trips') return id ? <TripPage key={id} id={id} /> : <Trips />;
    if (section === 'bookings') return id === 'new' ? <BookingForm key={more} customerId={more} /> : id ? <BookingPage key={id} id={id} /> : <Bookings />;
    if (section === 'settings' || section === 'sync')
      return (
        <SettingsSplit at={section === 'sync' ? 'sync' : (id ?? '')} onTour={() => setReplay(true)}>
          {settings()}
        </SettingsSplit>
      );
    return <Today />;
  };

  // Layar yang punya kepala sendiri di tablet mendatar menaruh pita sambungan di bawah judulnya.
  const ownHead = land && !['order', 'customers', 'money', 'trips', 'bookings'].includes(section);

  return (
    <>
      <Box className={landClass} sx={{ display: 'flex', flex: 1 }}>
        {land && (
          <aside className="land-side">
            <div>
              <p className="land-brand">{BRAND}</p>
              <p className="land-branch">{branch.name}</p>
              <Tip title={t.nav.newOrderTip}>
                <Button startIcon={<Add />} onClick={() => go('/new')} sx={{ ...soft, width: '100%', justifyContent: 'flex-start' }}>
                  {t.nav.newOrder}
                </Button>
              </Tip>
              <nav aria-label={t.app.mainMenu}>{links}</nav>
              <div className={/\S{8}/.test(`${boot.me.name} ${jobTitle}`) || boot.me.name.length > 16 ? 'land-me long' : 'land-me'}>
                <span className="avatar" aria-hidden>
                  {boot.me.name.trim().slice(0, 1).toUpperCase()}
                </span>
                <p>
                  <b>{boot.me.name}</b>
                  {jobTitle}
                </p>
                <IconAction label={t.settings.logout} onClick={() => setLeaving(true)}>
                  <Logout />
                </IconAction>
              </div>
            </div>
          </aside>
        )}
        {side && !land && (
          <Box component="aside" className={full ? undefined : 'rail'} sx={{ width: full ? 232 : 104, flex: '0 0 auto', borderRight: 1, borderColor: 'divider', bgcolor: 'background.paper' }}>
            <Stack spacing={1} sx={{ position: 'sticky', top: 0, height: '100dvh', overflowY: 'auto', p: full ? 2 : 1 }}>
              <Typography variant={full ? 'h1' : 'h2'} component="p" sx={{ textAlign: full ? 'left' : 'center' }}>
                {BRAND}
              </Typography>
              {full && (
                <Typography variant="body2" color="textSecondary">
                  {branch.name}
                </Typography>
              )}
              <Tip title={t.nav.newOrderTip}>
                <Button variant="contained" size="large" startIcon={<Add />} onClick={() => go('/new')} sx={full ? undefined : { minHeight: 64, px: 0.5, flexDirection: 'column', fontSize: '0.75rem', lineHeight: 1.15, '& .MuiButton-startIcon': { m: 0 } }}>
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
                  <Typography noWrap variant="body2" color="textSecondary">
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
          <Box component="main" sx={{ px: 'var(--pad)', pt: { xs: 1.5, sm: 3 }, pb: !side && main ? '120px' : 4, maxWidth: section === 'board' ? 'none' : 1160, mx: 'auto' }}>
            {/* Di HP, Hari Ini menaruh kabar ini di bawah tanggalnya sendiri. */}
            {!ownHead && (side || section !== '') && (
              <Box sx={{ '&:not(:empty)': { mb: 1.5 } }}>
                <StatusBar />
              </Box>
            )}
            {screen()}
          </Box>
        </Box>
      </Box>

      {!side && main && (
        <nav className="tab-bar" aria-label={t.app.mainMenu}>
          {links.slice(0, 2)}
          <Tip title={t.nav.newOrderTip}>
            <button type="button" className={orders.length ? 'fab' : 'fab fab-pulse'} aria-label={t.nav.newOrder} onClick={() => go('/new')}>
              <span className="fab-disc">
                <Add />
              </span>
              {t.nav.newOrderShort}
            </button>
          </Tip>
          {links.slice(2)}
        </nav>
      )}

      {(replay || !boot.me.tourSeen) && <Tour owner={isOwner} onDone={endTour} />}
      <ConfirmDialog
        open={leaving}
        title={unsent ? t.sync.logoutTitle : t.settings.logoutTitle}
        confirmLabel={unsent ? t.sync.logoutAnyway : t.settings.logout}
        stayLabel={unsent ? t.sync.logoutWait : undefined}
        onClose={() => setLeaving(false)}
        onConfirm={() => void logout().catch(notifyError)}
      >
        {unsent ? t.sync.logoutBody(unsent, boot.me.name) : t.settings.logoutBody}
      </ConfirmDialog>
    </>
  );
}

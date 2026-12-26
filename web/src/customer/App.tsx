import AccountBalanceWalletOutlined from '@mui/icons-material/AccountBalanceWalletOutlined';
import HomeOutlined from '@mui/icons-material/HomeOutlined';
import LocalLaundryServiceOutlined from '@mui/icons-material/LocalLaundryServiceOutlined';
import PersonOutlined from '@mui/icons-material/PersonOutlined';
import { Box, Typography, useMediaQuery } from '@mui/material';
import { useEffect } from 'react';
import { useRoute } from '../lib/router';
import { useT } from '../state/language';
import { Notice, Spinner, Strip } from '../ui/Screens';
import { Account } from './Account';
import { Activate } from './Activate';
import { MyBooking, PublicBooking } from './Book';
import { Home } from './Home';
import { Landing, SignIn } from './Landing';
import { MyOrder } from './MyOrder';
import { StaleNote } from './parts';
import { useCustomer, useMine } from './state';
import { Track } from './Track';
import { Wallet } from './Wallet';

export function CustomerApp() {
  const path = useRoute();
  const [, section, id] = path.split('/');
  // Kunci di alamat berganti berarti halaman lain, jadi isinya dimulai dari awal.
  if (section === 't' && id) return <Track key={id} token={id} />;
  if (section === 'a' && id) return <Activate key={id} token={id} />;
  return <Signed section={section} id={id} />;
}

function Signed({ section, id }: { section: string; id?: string }) {
  const { phase, load } = useCustomer();
  const t = useT();
  useEffect(() => {
    if (phase.kind === 'loading') void load();
  }, [phase.kind, load]);
  if (phase.kind === 'loading') return <Spinner />;
  if (phase.kind === 'unreachable') return <Notice title={t.app.unreachable} body={t.app.unreachableHint} action={t.common.retry} onAction={() => void load()} />;
  if (phase.kind === 'guest') return section === 'book' ? <PublicBooking /> : section === 'login' || phase.ended ? <SignIn ended={phase.ended} /> : <Landing />;
  return <Shell section={section} id={id} />;
}

function Shell({ section, id }: { section: string; id?: string }) {
  const { my, stale } = useMine();
  const t = useT();
  const wide = useMediaQuery('(min-width:900px)');
  const nav = [
    { path: '/', section: '', label: t.my.nav.home, icon: <HomeOutlined /> },
    { path: '/book', section: 'book', label: t.my.nav.book, icon: <LocalLaundryServiceOutlined /> },
    { path: '/wallet', section: 'wallet', label: t.my.nav.wallet, icon: <AccountBalanceWalletOutlined /> },
    { path: '/account', section: 'account', label: t.my.nav.account, icon: <PersonOutlined /> },
  ];
  const links = nav.map((item) => (
    <a key={item.path} className="nav-link" href={`#${item.path}`} aria-current={section === item.section ? 'page' : section === 'order' && item.section === '' ? 'true' : undefined}>
      {item.icon}
      {item.label}
    </a>
  ));
  const screen = () => {
    if (section === 'order' && id) return <MyOrder key={id} id={id} />;
    if (section === 'book') return <MyBooking key={id} code={id} />;
    if (section === 'wallet') return <Wallet />;
    if (section === 'account') return <Account />;
    return <Home />;
  };
  return (
    <>
      {my.shop.demo && <Strip>{t.app.demoBanner}</Strip>}
      {wide && (
        <Box component="header" sx={{ borderBottom: 1, borderColor: 'divider', bgcolor: 'background.paper' }}>
          <Box sx={{ maxWidth: 720, mx: 'auto', px: 2, py: 1, display: 'flex', alignItems: 'center', gap: 1 }}>
            <Typography noWrap sx={{ flex: 1, fontWeight: 800 }}>
              {my.shop.name}
            </Typography>
            <Box component="nav" aria-label={t.app.mainMenu} sx={{ display: 'flex' }}>
              {links}
            </Box>
          </Box>
        </Box>
      )}
      <Box component="main" sx={{ maxWidth: 720, mx: 'auto', px: 2, pt: 2, pb: wide ? 4 : '104px' }}>
        {!wide && (
          <Typography noWrap variant="body2" color="text.secondary" sx={{ fontWeight: 700 }}>
            {my.shop.name}
          </Typography>
        )}
        {stale && <StaleNote />}
        {screen()}
      </Box>
      {!wide && (
        <Box sx={{ position: 'fixed', insetInline: 0, bottom: 0, zIndex: 3, bgcolor: 'background.paper', borderTop: 2, borderColor: 'divider', px: 1, pb: 'calc(6px + env(safe-area-inset-bottom))' }}>
          <nav className="tab-bar" aria-label={t.app.mainMenu} style={{ gridTemplateColumns: 'repeat(4, minmax(0, 1fr))' }}>
            {links}
          </nav>
        </Box>
      )}
    </>
  );
}

import AccountBalanceWallet from '@mui/icons-material/AccountBalanceWallet';
import HomeIcon from '@mui/icons-material/Home';
import LocalLaundryService from '@mui/icons-material/LocalLaundryService';
import Person from '@mui/icons-material/Person';
import { Box, Typography, useMediaQuery } from '@mui/material';
import { useEffect } from 'react';
import { useRoute } from '../lib/router';
import { useT } from '../state/language';
import { Notice, Spinner } from '../ui/Screens';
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
  const [, section, id, mode] = path.split('/');
  // Kunci di alamat berganti berarti halaman lain, jadi isinya dimulai dari awal.
  if (section === 't' && id) return <Track key={path} token={id} paymentLink={mode === 'bayar'} />;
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
    { path: '/', section: '', label: t.my.nav.home, icon: <HomeIcon /> },
    { path: '/book', section: 'book', label: t.my.nav.book, icon: <LocalLaundryService /> },
    { path: '/wallet', section: 'wallet', label: t.my.nav.wallet, icon: <AccountBalanceWallet /> },
    { path: '/account', section: 'account', label: t.my.nav.account, icon: <Person /> },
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
  // Halaman berisi satu tugas: tombol utamanya menempati tempat menu.
  const focused = (section === 'order' && !!id) || (section === 'book' && my.rules.bookingOpen);
  return (
    <>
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
      <Box component="main" sx={{ maxWidth: 720, mx: 'auto', px: 'var(--pad)', pt: wide ? 3 : 1.5, pb: wide || focused ? 4 : '104px' }}>
        {stale && <StaleNote />}
        {screen()}
      </Box>
      {!wide && !focused && (
        <nav className="tab-bar tab-bar-4" aria-label={t.app.mainMenu}>
          {links}
        </nav>
      )}
    </>
  );
}

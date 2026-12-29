import ChevronRight from '@mui/icons-material/ChevronRight';
import SearchOutlined from '@mui/icons-material/SearchOutlined';
import { Alert, Box, Button, Chip, CircularProgress, InputAdornment, TextField, Typography } from '@mui/material';
import { useEffect, useMemo, useState } from 'react';
import type { CustomerDto, CustomerPageDto, CustomerRowDto } from '../../../shared/api';
import { phoneKey } from '../../../shared/phone';
import { errorText, failedWith } from '../lib/api';
import { tab } from '../lib/storage';
import { useSession } from '../state/app';
import { useT } from '../state/language';

type Row = CustomerDto & Partial<Pick<CustomerRowDto, 'orders' | 'active' | 'owed'>>;

/** Daftar dari server; tanpa sambungan, pelanggan yang tersimpan di perangkat. */
function useCustomers(query: string) {
  const { call, branch, online, rev, customers } = useSession();
  const [state, setState] = useState<{ q: string; rows: CustomerRowDto[]; more: boolean } | null>(null);
  const [failure, setFailure] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);
  const q = query.trim();
  const fetchPage = (offset: number) => call<CustomerPageDto>('GET', `/branches/${branch.id}/customers?q=${encodeURIComponent(q)}&offset=${offset}`);
  useEffect(() => {
    if (!online) return;
    let active = true;
    const timer = setTimeout(
      () =>
        fetchPage(0).then(
          (page) => {
            if (!active) return;
            setState({ q, rows: page.customers, more: page.more });
            setFailure(null);
          },
          (error: unknown) => active && setFailure(error),
        ),
      q ? 250 : 0,
    );
    return () => {
      active = false;
      clearTimeout(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q, online, rev, call, branch.id]);

  const away = !online || failedWith(failure, 'NETWORK', 'UNAVAILABLE');
  const local = useMemo<Row[]>(() => {
    const digits = q.replace(/\D/g, '').replace(/^(62|0)/, '');
    return customers.filter((c) => c.name.toLowerCase().includes(q.toLowerCase()) || (digits.length >= 3 && phoneKey(c.phone).includes(digits)));
  }, [customers, q]);
  const loadMore = async () => {
    if (!state) return;
    setBusy(true);
    try {
      const page = await fetchPage(state.rows.length);
      const have = new Set(state.rows.map((c) => c.id));
      setState({ q, rows: [...state.rows, ...page.customers.filter((c) => !have.has(c.id))], more: page.more });
    } catch (error) {
      setFailure(error);
    }
    setBusy(false);
  };
  return { rows: away ? local : state?.q === q ? (state.rows as Row[]) : null, more: !away && state?.q === q && state.more, away, failure: away ? null : failure, busy, loadMore };
}

export function Customers() {
  const { f } = useSession();
  const t = useT();
  const [query, setQuery] = useState(() => String(tab.get('customers') ?? ''));
  const { rows, more, away, failure, busy, loadMore } = useCustomers(query);
  const type = (text: string) => {
    tab.set('customers', text);
    setQuery(text);
  };
  return (
    <Box sx={{ maxWidth: 1080, mx: 'auto' }}>
      <Typography variant="h1">{t.customers.title}</Typography>
      <TextField
        type="search"
        label={t.orderForm.searchCustomer}
        value={query}
        onChange={(e) => type(e.target.value)}
        fullWidth
        sx={{ my: 2, maxWidth: 560, display: 'flex' }}
        slotProps={{
          htmlInput: { maxLength: 60, autoComplete: 'off' },
          input: {
            startAdornment: (
              <InputAdornment position="start">
                <SearchOutlined />
              </InputAdornment>
            ),
          },
        }}
      />
      {away && (
        <Alert severity="info" sx={{ mb: 2 }}>
          {t.customers.offline}
        </Alert>
      )}
      {failure !== null && (
        <Alert severity="warning" sx={{ mb: 2 }}>
          {errorText(t, failure)}
        </Alert>
      )}
      {!rows ? (
        failure === null && (
          <Box sx={{ py: 6, textAlign: 'center' }}>
            <CircularProgress aria-label={t.common.loading} />
          </Box>
        )
      ) : rows.length === 0 ? (
        <Typography color="text.secondary">{query.trim() ? t.orderForm.notFound : t.customers.empty}</Typography>
      ) : (
        <Box className="cards">
          {rows.map((c) => (
            <a key={c.id} className="menu-row" href={`#/customers/${c.id}`}>
              <Box component="span" sx={{ flex: 1, minWidth: 0 }}>
                <Typography component="span" noWrap sx={{ display: 'block', fontWeight: 800 }}>
                  {c.name}
                </Typography>
                <Typography component="span" variant="body2" color="text.secondary" sx={{ display: 'block' }}>
                  {[c.phone, ...(c.orders === undefined ? [] : [t.customers.orders(c.orders)])].join(' · ')}
                </Typography>
                {(!!c.active || !!c.owed) && (
                  <Box component="span" sx={{ display: 'flex', gap: 0.75, mt: 0.5, flexWrap: 'wrap' }}>
                    {!!c.active && <Chip component="span" size="small" variant="outlined" label={t.customers.active(c.active)} />}
                    {!!c.owed && <Chip component="span" size="small" variant="outlined" color="error" label={t.tag.owed(f.money(c.owed))} />}
                  </Box>
                )}
              </Box>
              <ChevronRight />
            </a>
          ))}
          {more && (
            <Button variant="outlined" loading={busy} onClick={() => void loadMore()} sx={{ gridColumn: '1 / -1' }}>
              {t.customers.more}
            </Button>
          )}
        </Box>
      )}
    </Box>
  );
}

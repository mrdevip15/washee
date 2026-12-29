import Person from '@mui/icons-material/Person';
import Search from '@mui/icons-material/Search';
import { Alert, Box, Button, InputAdornment, TextField } from '@mui/material';
import { useEffect, useMemo, useState } from 'react';
import type { CustomerDto, CustomerPageDto, CustomerRowDto } from '../../../shared/api';
import { phoneKey } from '../../../shared/phone';
import { errorText, failedWith } from '../lib/api';
import { tab } from '../lib/storage';
import { useSession } from '../state/app';
import { useT } from '../state/language';
import { Empty, PageHead, Row } from '../ui/common';

type Found = CustomerDto & Partial<Pick<CustomerRowDto, 'orders' | 'active' | 'owed'>>;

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
  const local = useMemo<Found[]>(() => {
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
  return { rows: away ? local : state?.q === q ? (state.rows as Found[]) : null, more: !away && state?.q === q && state.more, away, failure: away ? null : failure, busy, loadMore };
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
  const none = rows?.length === 0 && !query.trim();
  return (
    <Box sx={{ maxWidth: 1080, mx: 'auto' }}>
      <PageHead title={t.customers.title} />
      {away && (
        <Alert severity="warning" sx={{ mb: 1.5 }}>
          {t.customers.offline}
        </Alert>
      )}
      {failure !== null && (
        <Alert severity="warning" sx={{ mb: 1.5 }}>
          {errorText(t, failure)}
        </Alert>
      )}
      {!none && (
        <TextField
          type="search"
          label={t.customers.search}
          placeholder={t.orderForm.searchCustomer}
          value={query}
          onChange={(e) => type(e.target.value)}
          fullWidth
          sx={{ mb: 1.5, maxWidth: 560, display: 'flex' }}
          slotProps={{
            htmlInput: { maxLength: 60, autoComplete: 'off' },
            input: {
              startAdornment: (
                <InputAdornment position="start">
                  <Search />
                </InputAdornment>
              ),
            },
          }}
        />
      )}
      {!rows ? (
        failure === null && (
          <div className="cards" role="status" aria-label={t.common.loading}>
            {[0, 1, 2, 3].map((n) => (
              <div key={n} className="bone" style={{ height: 68, borderRadius: 14 }} />
            ))}
          </div>
        )
      ) : none ? (
        <Empty art="kosong-cari" title={t.customers.empty} body={t.customers.emptyBody} />
      ) : rows.length === 0 ? (
        <Empty art="kosong-cari" title={t.orderForm.notFound} />
      ) : (
        <Box className="cards">
          {rows.map((c) => (
            <Row
              key={c.id}
              icon={<Person />}
              title={c.name}
              sub={c.orders === undefined ? c.phone : t.customers.orders(c.orders)}
              value={c.owed ? <span className="due-late">{t.tag.owed(f.money(c.owed))}</span> : c.balance ? <span className="due-ready">{t.wallet.balanceOf(f.money(c.balance))}</span> : undefined}
              href={`#/customers/${c.id}`}
            />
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

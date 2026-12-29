import Check from '@mui/icons-material/Check';
import Person from '@mui/icons-material/Person';
import PersonAdd from '@mui/icons-material/PersonAdd';
import PersonSearchOutlined from '@mui/icons-material/PersonSearchOutlined';
import Phone from '@mui/icons-material/Phone';
import SearchOutlined from '@mui/icons-material/SearchOutlined';
import { Alert, Autocomplete, Box, Button, InputAdornment, Stack, TextField, Typography } from '@mui/material';
import { useEffect, useState, type FormEvent } from 'react';
import type { CustomerDto, CustomerPageDto } from '../../../shared/api';
import { isPhone, phoneKey, waNumber } from '../../../shared/phone';
import { customerCopy } from '../offline/mirror';
import { useSession } from '../state/app';
import { useT } from '../state/language';
import { Row, Sheet, Tip } from './common';

/** Siapa pemilik cuciannya: dari buku pelanggan, atau orang baru yang diketik di sini. */
export interface Who {
  customer: CustomerDto | null;
  isNew: boolean;
  name: string;
  phone: string;
}
export const isWhoReady = (who: Who) => (who.isNew ? !!who.name.trim() && isPhone(who.phone) : !!who.customer);
/** Bentuk yang dikirim ke server; orang baru membawa ID yang dibuat di perangkat ini. */
export const whoInput = (who: Who, newId: string) => (who.isNew ? { id: newId, name: who.name.trim(), phone: who.phone.trim() } : { id: who.customer!.id });

/** Pelanggan yang cocok menurut server, termasuk yang lama tidak datang dan tidak tersimpan di perangkat. */
function useCustomerSearch(query: string): CustomerDto[] {
  const { call, branch, online } = useSession();
  const [found, setFound] = useState<CustomerDto[]>([]);
  useEffect(() => {
    const q = query.trim();
    if (!online || q.length < 2) return setFound([]);
    let active = true;
    const timer = setTimeout(() => {
      call<CustomerPageDto>('GET', `/branches/${branch.id}/customers?q=${encodeURIComponent(q.slice(0, 60))}`).then(
        ({ customers }) => active && setFound(customers.map(customerCopy)),
        () => {},
      );
    }, 300);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [query, online, call, branch.id]);
  return found;
}

const matching = (customers: CustomerDto[], text: string) => {
  const q = text.trim().toLowerCase();
  const digits = q.replace(/\D/g, '').replace(/^(62|0)/, '');
  return customers.filter((c) => `${c.name} · ${c.phone}`.toLowerCase().includes(q) || (digits.length >= 3 && phoneKey(c.phone).includes(digits)));
};

interface PickerProps {
  value: Who;
  onChange: (who: Who) => void;
  tried: boolean;
  /** Dibuka untuk mengganti orangnya, jadi fokusnya langsung ke kolom cari. */
  focus?: boolean;
  /** Sudah memilih dari daftar, atau menutup daftarnya tanpa mengganti. */
  onDone?: () => void;
}

export function CustomerPicker({ value, onChange, tried, focus, onDone }: PickerProps) {
  const { customers: nearby, f } = useSession();
  const t = useT();
  const [query, setQuery] = useState('');
  const { customer, isNew, name, phone } = value;
  const set = (change: Partial<Who>) => onChange({ ...value, ...change });
  const found = useCustomerSearch(isNew ? phone : query);
  const customers = found.length ? [...nearby, ...found.filter((c) => !nearby.some((n) => n.id === c.id))] : nearby;
  const known = isNew && isPhone(phone) ? customers.find((c) => phoneKey(c.phone) === phoneKey(phone)) : undefined;
  return isNew ? (
    <Stack spacing={1.5}>
      <TextField label={t.orderForm.name} value={name} onChange={(e) => set({ name: e.target.value })} error={tried && !name.trim()} fullWidth slotProps={{ htmlInput: { maxLength: 60, autoComplete: 'off' } }} />
      <TextField
        label={t.orderForm.phone}
        value={phone}
        onChange={(e) => set({ phone: e.target.value })}
        error={tried && !isPhone(phone)}
        helperText={isPhone(phone) && !waNumber(phone) ? t.orderForm.phoneNotWa : tried && !isPhone(phone) ? t.profile.phoneInvalid : undefined}
        fullWidth
        slotProps={{ htmlInput: { inputMode: 'tel', maxLength: 24, autoComplete: 'off' } }}
      />
      {known && (
        <Alert
          severity="info"
          action={
            <Button color="inherit" onClick={() => set({ customer: known, isNew: false })}>
              {t.orderForm.useKnown}
            </Button>
          }
        >
          {t.orderForm.phoneKnown(known.name)}
        </Alert>
      )}
      {nearby.length > 0 && (
        <Tip title={t.orderForm.pickExistingTip}>
          <Button variant="text" startIcon={<PersonSearchOutlined />} onClick={() => set({ isNew: false })}>
            {t.orderForm.pickExisting}
          </Button>
        </Tip>
      )}
    </Stack>
  ) : (
    <Stack spacing={1}>
      {customers.length > 0 && (
        <Autocomplete
          options={customers}
          value={customer}
          onChange={(_, v) => set({ customer: v })}
          onInputChange={(_, text, reason) => setQuery(reason === 'input' ? text : '')}
          onClose={(_, reason) => (reason === 'selectOption' || reason === 'escape') && onDone?.()}
          getOptionLabel={(c) => `${c.name} · ${c.phone}`}
          getOptionKey={(c) => c.id}
          isOptionEqualToValue={(a, b) => a.id === b.id}
          renderOption={({ key, ...props }, c) => (
            <li key={key} {...props}>
              <Box>
                <Typography sx={{ fontWeight: 700 }}>{c.name}</Typography>
                <Typography variant="body2" color="textSecondary">
                  {[c.phone, ...(c.balance ? [t.wallet.balanceOf(f.money(c.balance))] : [])].join(' · ')}
                </Typography>
              </Box>
            </li>
          )}
          noOptionsText={t.orderForm.notFound}
          // Nomornya dicari dalam bentuk penulisan apa pun: 0812, +62 812, atau 62812.
          filterOptions={(all, { inputValue }) => matching(all, inputValue).slice(0, 50)}
          openText={t.orderForm.openList}
          closeText={t.orderForm.closeList}
          clearText={t.orderForm.clear}
          renderInput={(params) => <TextField {...params} label={t.orderForm.searchCustomer} error={tried && !customer} autoFocus={focus} />}
        />
      )}
      <Tip title={t.orderForm.newCustomerTip}>
        <Button variant={customers.length ? 'text' : 'outlined'} startIcon={<PersonAdd />} onClick={() => set({ isNew: true })}>
          {t.orderForm.newCustomer}
        </Button>
      </Tip>
    </Stack>
  );
}

/** Langkah pertama pesanan di HP: ketik, lalu ketuk orangnya. Orang baru diisi di lembar terpisah. */
export function CustomerStep({ value, draft, onDraft: setDraft, onPick }: { value: Who; draft: Who | null; onDraft: (who: Who | null) => void; onPick: (who: Who) => void }) {
  const { customers: nearby, f } = useSession();
  const t = useT();
  const [query, setQuery] = useState('');
  const found = useCustomerSearch(query);
  const customers = found.length ? [...nearby, ...found.filter((c) => !nearby.some((n) => n.id === c.id))] : nearby;
  const list = matching(customers, query).slice(0, query.trim() ? 20 : 6);
  const fresh = () => {
    // Yang sudah terlanjur diketik di kolom cari tidak perlu diketik lagi.
    const typed = query.trim();
    const isNumber = /^[+\d][\d\s-]*$/.test(typed);
    setDraft({ customer: null, isNew: true, name: value.isNew ? value.name : isNumber ? '' : typed, phone: value.isNew ? value.phone : isNumber ? typed : '' });
  };
  return (
    <>
      <TextField
        type="search"
        label={t.orderForm.searchCustomer}
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        fullWidth
        slotProps={{ htmlInput: { maxLength: 60, autoComplete: 'off' }, input: { startAdornment: <InputAdornment position="start"><SearchOutlined /></InputAdornment> } }}
      />
      <Box className="rows" sx={{ mt: 1.5 }} aria-live="polite">
        {list.map((c) => (
          <Row
            key={c.id}
            icon={<Person />}
            title={c.name}
            sub={[c.phone, ...(c.balance ? [t.wallet.balanceOf(f.money(c.balance))] : [])].join(' · ')}
            onClick={() => onPick({ ...value, customer: c, isNew: false })}
          />
        ))}
        {!!query.trim() && list.length === 0 && <Typography color="textSecondary">{t.orderForm.noMatch}</Typography>}
        <Tip title={t.orderForm.newCustomerTip}>
          <Button fullWidth variant="outlined" size="large" startIcon={<PersonAdd />} onClick={fresh}>
            {t.orderForm.newCustomer}
          </Button>
        </Tip>
      </Box>
      {draft && <NewCustomer draft={draft} known={customers} onChange={setDraft} onPick={onPick} onClose={() => setDraft(null)} />}
    </>
  );
}

function NewCustomer({ draft, known, onChange, onPick, onClose }: { draft: Who; known: CustomerDto[]; onChange: (who: Who) => void; onPick: (who: Who) => void; onClose: () => void }) {
  const t = useT();
  const [tried, setTried] = useState(false);
  const byPhone = useCustomerSearch(draft.phone);
  const same = isPhone(draft.phone) ? [...known, ...byPhone].find((c) => phoneKey(c.phone) === phoneKey(draft.phone)) : undefined;
  return (
    <Sheet
      form
      title={t.orderForm.newCustomer}
      onClose={onClose}
      footer={
        <Tip title={t.orderForm.useNewTip}>
          <Button type="submit" form="new-customer" fullWidth variant="contained" size="large" startIcon={<Check />}>
            {t.orderForm.useNew}
          </Button>
        </Tip>
      }
    >
      <Stack
        component="form"
        id="new-customer"
        noValidate
        spacing={1.5}
        onSubmit={(e: FormEvent) => {
          e.preventDefault();
          setTried(true);
          if (isWhoReady(draft)) onPick(draft);
        }}
      >
        <TextField
          autoFocus
          label={t.orderForm.name}
          value={draft.name}
          onChange={(e) => onChange({ ...draft, name: e.target.value })}
          error={tried && !draft.name.trim()}
          helperText={tried && !draft.name.trim() ? t.profile.required : undefined}
          fullWidth
          slotProps={{ htmlInput: { maxLength: 60, autoComplete: 'off' }, input: { startAdornment: <InputAdornment position="start"><Person /></InputAdornment> } }}
        />
        <TextField
          label={t.orderForm.phone}
          value={draft.phone}
          onChange={(e) => onChange({ ...draft, phone: e.target.value })}
          error={tried && !isPhone(draft.phone)}
          helperText={isPhone(draft.phone) && !waNumber(draft.phone) ? t.orderForm.phoneNotWa : tried && !isPhone(draft.phone) ? t.profile.phoneInvalid : undefined}
          fullWidth
          slotProps={{ htmlInput: { inputMode: 'tel', maxLength: 24, autoComplete: 'off' }, input: { startAdornment: <InputAdornment position="start"><Phone /></InputAdornment> } }}
        />
        {same && (
          <Alert
            severity="info"
            action={
              <Button color="inherit" onClick={() => onPick({ ...draft, customer: same, isNew: false })}>
                {t.orderForm.useKnown}
              </Button>
            }
          >
            {t.orderForm.phoneKnown(same.name)}
          </Alert>
        )}
      </Stack>
    </Sheet>
  );
}

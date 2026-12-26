import Add from '@mui/icons-material/Add';
import PersonSearchOutlined from '@mui/icons-material/PersonSearchOutlined';
import { Alert, Autocomplete, Box, Button, Stack, TextField, Typography } from '@mui/material';
import { useEffect, useState } from 'react';
import type { CustomerDto, CustomerPageDto } from '../../../shared/api';
import { isPhone, phoneKey, waNumber } from '../../../shared/phone';
import { customerCopy } from '../offline/mirror';
import { useSession } from '../state/app';
import { useT } from '../state/language';
import { Tip } from './common';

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

export function CustomerPicker({ value, onChange, tried }: { value: Who; onChange: (who: Who) => void; tried: boolean }) {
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
        helperText={isPhone(phone) && !waNumber(phone) ? t.orderForm.phoneNotWa : tried && !isPhone(phone) ? t.profile.phoneInvalid : ' '}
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
          getOptionLabel={(c) => `${c.name} · ${c.phone}`}
          getOptionKey={(c) => c.id}
          isOptionEqualToValue={(a, b) => a.id === b.id}
          renderOption={({ key, ...props }, c) => (
            <li key={key} {...props}>
              <Box>
                <Typography sx={{ fontWeight: 700 }}>{c.name}</Typography>
                <Typography variant="body2" color="text.secondary">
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
          renderInput={(params) => <TextField {...params} label={t.orderForm.searchCustomer} error={tried && !customer} />}
        />
      )}
      <Tip title={t.orderForm.newCustomerTip}>
        <Button variant={customers.length ? 'text' : 'outlined'} startIcon={<Add />} onClick={() => set({ isNew: true })}>
          {t.orderForm.newCustomer}
        </Button>
      </Tip>
    </Stack>
  );
}

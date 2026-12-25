import Add from '@mui/icons-material/Add';
import ArrowBack from '@mui/icons-material/ArrowBack';
import CheckRounded from '@mui/icons-material/CheckRounded';
import DeleteOutline from '@mui/icons-material/DeleteOutlined';
import PhotoCameraOutlined from '@mui/icons-material/PhotoCameraOutlined';
import Remove from '@mui/icons-material/Remove';
import { Alert, Autocomplete, Box, Button, InputAdornment, Stack, TextField, ToggleButton, ToggleButtonGroup, Typography } from '@mui/material';
import { useState, type ChangeEvent, type ReactNode } from 'react';
import { contentsTotal, garmentLabel, orderTotal, rp, tagNumber, unitLabel, when } from '../model/format';
import { waNumber } from '../model/nota';
import { SERVICES } from '../model/sample';
import { dueAfterEdit, dueFor, useStore, type OrderDraft } from '../model/store';
import { GARMENTS, type Contents, type Customer, type Garment, type OrderLine, type PayMethod, type Service, type Speed } from '../model/types';
import { ConfirmDialog, IconAction, Tip } from '../ui/common';
import { MoneyField } from '../ui/MoneyField';
import { go } from '../ui/router';

type PayChoice = 'nanti' | PayMethod | 'dp';

const step: Record<Service['unit'], number> = { kg: 0.5, item: 1, m2: 1 };

function Block({ title, children }: { title: string; children: ReactNode }) {
  return (
    <Box component="section" sx={{ mt: 3 }}>
      <Typography variant="h2" sx={{ mb: 1 }}>
        {title}
      </Typography>
      {children}
    </Box>
  );
}

interface StepperProps {
  name: string;
  value: string;
  empty: boolean;
  unit?: string;
  inputMode: 'decimal' | 'numeric';
  onType: (text: string) => void;
  onBump: (direction: 1 | -1) => void;
}

/** Tombol minus, angka yang bisa diketik, tombol plus. */
function Stepper({ name, value, empty, unit, inputMode, onType, onBump }: StepperProps) {
  return (
    <Stack direction="row" sx={{ alignItems: 'center', ml: 'auto', flex: '0 0 auto' }}>
      <IconAction label={`Kurangi ${name}`} onClick={() => onBump(-1)} disabled={empty}>
        <Remove />
      </IconAction>
      <TextField
        value={value}
        placeholder="0"
        onChange={(e) => onType(e.target.value)}
        sx={{ width: unit ? 104 : 68 }}
        slotProps={{
          htmlInput: { inputMode, autoComplete: 'off', 'aria-label': `Jumlah ${name}`, style: { textAlign: unit ? 'right' : 'center', fontWeight: 800 } },
          input: unit ? { endAdornment: <InputAdornment position="end">{unit}</InputAdornment> } : {},
        }}
      />
      <IconAction label={`Tambah ${name}`} onClick={() => onBump(1)} color="primary">
        <Add />
      </IconAction>
    </Stack>
  );
}

const MAX_PIECES = 999;
const noContents: Contents = { counts: { baju: 0, celana: 0, dalam: 0, lain: 0 }, otherNote: '' };

export function OrderForm({ orderId }: { orderId?: string }) {
  const { customers, orders, createOrder, updateOrder } = useStore();
  const editing = orders.find((o) => o.id === orderId);

  const [customer, setCustomer] = useState<Customer | null>(customers.find((c) => c.id === editing?.customerId) ?? null);
  const [isNew, setIsNew] = useState(false);
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [speed, setSpeed] = useState<Speed>(editing?.speed ?? 'reguler');
  const [qty, setQty] = useState<Record<string, string>>(() =>
    Object.fromEntries((editing?.lines ?? []).map((l) => [l.serviceId, String(l.qty).replace('.', ',')])),
  );
  const [contents, setContents] = useState<Contents>(editing?.contents ?? noContents);
  const [note, setNote] = useState(editing?.note ?? '');
  const [photo, setPhoto] = useState(editing?.photo);
  const [choice, setChoice] = useState<PayChoice>('nanti');
  const [dp, setDp] = useState('');
  const [dpMethod, setDpMethod] = useState<PayMethod>('tunai');
  const [tried, setTried] = useState(false);
  const [confirmPhoto, setConfirmPhoto] = useState(false);
  const [confirmLeave, setConfirmLeave] = useState(false);

  const value = (id: string) => {
    const n = Number((qty[id] ?? '').replace(',', '.'));
    return Number.isFinite(n) && n > 0 ? n : 0;
  };
  const lines: OrderLine[] = SERVICES.filter((s) => value(s.id) > 0).map((s) => ({
    serviceId: s.id,
    name: s.name,
    unit: s.unit,
    qty: value(s.id),
    price: s.price[speed],
  }));
  const total = orderTotal({ lines });
  const dpValue = Number(dp) || 0;
  const pieces = contentsTotal(contents);
  const dueAt = editing ? dueAfterEdit(editing, lines, speed) : dueFor(lines, speed);

  const setCount = (g: Garment, n: number) =>
    setContents((c) => ({ ...c, counts: { ...c.counts, [g]: Math.min(MAX_PIECES, Math.max(0, n)) } }));

  const bump = (s: Service, direction: 1 | -1) => {
    const next = Math.max(0, Math.round((value(s.id) + direction * step[s.unit]) * 100) / 100);
    setQty((q) => ({ ...q, [s.id]: next ? String(next).replace('.', ',') : '' }));
  };

  const error = !customer && !isNew
    ? 'Pilih pelanggan atau tambah pelanggan baru.'
    : isNew && (!name.trim() || phone.replace(/\D/g, '').length < 9)
      ? 'Isi nama dan nomor WhatsApp (minimal 9 angka).'
      : lines.length === 0
        ? 'Tambahkan minimal satu layanan.'
        : !editing && choice === 'dp' && (dpValue <= 0 || dpValue >= total)
          ? 'DP harus lebih dari 0 dan kurang dari total.'
          : null;

  const pickPhoto = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => setPhoto(String(reader.result));
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const save = () => {
    setTried(true);
    if (error) return;
    const draft: OrderDraft = {
      customerId: isNew ? undefined : customer!.id,
      newCustomer: isNew ? { name, phone } : undefined,
      speed,
      lines,
      contents: { ...contents, otherNote: contents.counts.lain ? contents.otherNote.trim() : '' },
      note,
      photo,
      payment:
        choice === 'nanti'
          ? undefined
          : choice === 'dp'
            ? { method: dpMethod, amount: dpValue }
            : { method: choice, amount: total },
    };
    if (editing) {
      updateOrder(editing.id, draft);
      go(`/pesanan/${editing.id}`);
    } else {
      go(`/pesanan/${createOrder(draft)}`);
    }
  };

  const dirty = lines.length > 0 || pieces > 0 || !!name || !!note || !!photo || (!editing && !!customer);
  const back = editing ? `/pesanan/${editing.id}` : '/';

  return (
    <Box sx={{ maxWidth: 720, mx: 'auto' }}>
      <Stack direction="row" spacing={1} sx={{ alignItems: 'center' }}>
        <IconAction label="Kembali" onClick={() => (dirty ? setConfirmLeave(true) : go(back))}>
          <ArrowBack />
        </IconAction>
        <Typography variant="h1">{editing ? `Ubah tag ${tagNumber(editing.tagNo)}` : 'Pesanan Baru'}</Typography>
      </Stack>

      <Block title="Pelanggan">
        {isNew ? (
          <Stack spacing={1.5}>
            <TextField label="Nama" value={name} onChange={(e) => setName(e.target.value)} fullWidth />
            <TextField
              label="Nomor WhatsApp"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              helperText={phone.replace(/\D/g, '').length >= 9 && !waNumber(phone) ? 'Nomor ini tidak bisa dikirimi nota lewat WhatsApp. Contoh: 0812 3456 7890.' : ' '}
              fullWidth
              slotProps={{ htmlInput: { inputMode: 'tel' } }}
            />
            <Button variant="text" onClick={() => setIsNew(false)}>
              Pilih dari daftar pelanggan
            </Button>
          </Stack>
        ) : (
          <Stack spacing={1}>
            <Autocomplete
              options={customers}
              value={customer}
              onChange={(_, v) => setCustomer(v)}
              getOptionLabel={(c) => `${c.name} · ${c.phone}`}
              renderOption={({ key, ...props }, c) => (
                <li key={key} {...props}>
                  <Box>
                    <Typography sx={{ fontWeight: 700 }}>{c.name}</Typography>
                    <Typography variant="body2" color="text.secondary">
                      {c.phone}
                    </Typography>
                  </Box>
                </li>
              )}
              noOptionsText="Tidak ditemukan"
              openText="Buka daftar"
              closeText="Tutup daftar"
              clearText="Kosongkan pilihan"
              renderInput={(params) => <TextField {...params} label="Cari nama atau nomor HP" />}
            />
            <Tip title="Tambah pelanggan baru">
              <Button variant="text" startIcon={<Add />} onClick={() => setIsNew(true)}>
                Pelanggan baru
              </Button>
            </Tip>
          </Stack>
        )}
      </Block>

      <Block title="Kecepatan">
        <ToggleButtonGroup exclusive fullWidth color="primary" value={speed} onChange={(_, v: Speed | null) => v && setSpeed(v)} aria-label="Kecepatan">
          <ToggleButton value="reguler">Reguler</ToggleButton>
          <ToggleButton value="express">Express (lebih mahal, lebih cepat)</ToggleButton>
        </ToggleButtonGroup>
      </Block>

      <Block title="Layanan">
        <Stack spacing={1}>
          {SERVICES.map((s) => (
            <Box
              key={s.id}
              sx={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 1, p: 1.25, border: 2, borderColor: value(s.id) ? 'primary.main' : 'divider', borderRadius: 2, bgcolor: 'background.paper' }}
            >
              <Box sx={{ flex: '1 1 130px', minWidth: 0 }}>
                <Typography sx={{ fontWeight: 800 }}>{s.name}</Typography>
                <Typography variant="body2" color="text.secondary">
                  {rp(s.price[speed])}/{unitLabel[s.unit]} · {s.hours[speed]} jam
                </Typography>
              </Box>
              <Stepper
                name={s.name}
                value={qty[s.id] ?? ''}
                empty={!value(s.id)}
                unit={unitLabel[s.unit]}
                inputMode="decimal"
                onType={(text) => setQty((q) => ({ ...q, [s.id]: text.replace(/[^\d.,]/g, '') }))}
                onBump={(direction) => bump(s, direction)}
              />
            </Box>
          ))}
        </Stack>
      </Block>

      <Block title="Isi cucian (opsional)">
        <Typography variant="body2" color="text.secondary" sx={{ mb: 1 }}>
          Hitung per potong supaya tidak ada yang hilang. Tidak mengubah harga.
        </Typography>
        <Box sx={{ border: 2, borderColor: pieces ? 'primary.main' : 'divider', borderRadius: 2, bgcolor: 'background.paper', px: 1.25, py: 0.5 }}>
          {GARMENTS.map((g) => (
            <Box key={g} sx={{ display: 'flex', alignItems: 'center', gap: 1, py: 0.5 }}>
              <Typography sx={{ fontWeight: 800, minWidth: 0 }}>{garmentLabel[g]}</Typography>
              <Stepper
                name={garmentLabel[g]}
                value={contents.counts[g] ? String(contents.counts[g]) : ''}
                empty={!contents.counts[g]}
                inputMode="numeric"
                onType={(text) => setCount(g, Number(text.replace(/\D/g, '')))}
                onBump={(direction) => setCount(g, contents.counts[g] + direction)}
              />
            </Box>
          ))}
          {contents.counts.lain > 0 && (
            <TextField
              label="Apa saja yang lain-lain?"
              placeholder="Misalnya kaos kaki, scarf"
              value={contents.otherNote}
              onChange={(e) => setContents((c) => ({ ...c, otherNote: e.target.value }))}
              fullWidth
              sx={{ my: 1 }}
              slotProps={{ htmlInput: { maxLength: 100 } }}
            />
          )}
          <Box sx={{ display: 'flex', justifyContent: 'space-between', borderTop: '2px dashed', borderColor: 'divider', py: 1.25, mt: 0.5 }} aria-live="polite">
            <Typography sx={{ fontWeight: 800 }}>Total</Typography>
            <Typography sx={{ fontWeight: 800 }}>{pieces} potong</Typography>
          </Box>
        </Box>
      </Block>

      <Block title="Catatan dan foto">
        <TextField label="Catatan (noda, pisah warna, dll.)" value={note} onChange={(e) => setNote(e.target.value)} fullWidth multiline minRows={2} />
        <Stack direction="row" spacing={1} sx={{ mt: 1, alignItems: 'center' }}>
          <Tip title="Ambil atau pilih foto saat terima">
            <Button component="label" variant="outlined" startIcon={<PhotoCameraOutlined />}>
              {photo ? 'Ganti foto' : 'Foto saat terima'}
              <input hidden type="file" accept="image/*" capture="environment" onChange={pickPhoto} />
            </Button>
          </Tip>
          {photo && (
            <>
              <Box component="img" src={photo} alt="Foto cucian saat diterima" sx={{ width: 56, height: 56, objectFit: 'cover', borderRadius: 1 }} />
              <IconAction label="Hapus foto" color="error" onClick={() => setConfirmPhoto(true)}>
                <DeleteOutline />
              </IconAction>
            </>
          )}
        </Stack>
      </Block>

      {!editing && (
        <Block title="Pembayaran">
          <ToggleButtonGroup
            exclusive
            color="primary"
            value={choice}
            onChange={(_, v: PayChoice | null) => v && setChoice(v)}
            aria-label="Cara bayar"
            sx={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(96px, 1fr))', gap: 1, '& .MuiToggleButtonGroup-grouped': { border: '1px solid', borderColor: 'divider', borderRadius: '10px !important', m: 0 } }}
          >
            <ToggleButton value="nanti">Bayar nanti</ToggleButton>
            <ToggleButton value="tunai">Tunai</ToggleButton>
            <ToggleButton value="transfer">Transfer</ToggleButton>
            <ToggleButton value="qris">QRIS</ToggleButton>
            <ToggleButton value="dp">DP</ToggleButton>
          </ToggleButtonGroup>
          {choice === 'dp' && (
            <Stack spacing={1.5} sx={{ mt: 1.5 }}>
              <MoneyField label="Jumlah DP" value={dp} onValue={setDp} />
              <ToggleButtonGroup exclusive fullWidth color="primary" value={dpMethod} onChange={(_, v: PayMethod | null) => v && setDpMethod(v)} aria-label="DP dibayar dengan">
                <ToggleButton value="tunai">Tunai</ToggleButton>
                <ToggleButton value="transfer">Transfer</ToggleButton>
                <ToggleButton value="qris">QRIS</ToggleButton>
              </ToggleButtonGroup>
            </Stack>
          )}
        </Block>
      )}

      {tried && error && (
        <Alert severity="error" sx={{ mt: 2 }}>
          {error}
        </Alert>
      )}

      {/* Total berjalan selalu terlihat di bawah. */}
      <Box sx={{ position: 'sticky', bottom: 0, zIndex: 2, mt: 3, mx: -2, px: 2, py: 1.5, bgcolor: 'background.paper', borderTop: 2, borderColor: 'divider', display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 1.5 }}>
        <Box sx={{ flex: '1 1 96px', minWidth: 0 }} aria-live="polite">
          <Typography sx={{ fontFamily: '"Barlow Condensed"', fontWeight: 700, fontSize: '2rem', lineHeight: 1 }}>{rp(total)}</Typography>
          <Typography variant="body2" color="text.secondary">
            {lines.length ? `Selesai ${when(dueAt)}` : 'Belum ada layanan'}
          </Typography>
        </Box>
        <Tip title="Simpan pesanan (data contoh)">
          <Button variant="contained" size="large" startIcon={<CheckRounded />} onClick={save} sx={{ flex: '1 1 160px', minHeight: 56, whiteSpace: 'nowrap' }}>
            {editing ? 'Simpan perubahan' : 'Simpan pesanan'}
          </Button>
        </Tip>
      </Box>

      <ConfirmDialog open={confirmPhoto} title="Hapus foto ini?" confirmLabel="Hapus foto" onClose={() => setConfirmPhoto(false)} onConfirm={() => setPhoto(undefined)}>
        Foto belum tersimpan di tempat lain.
      </ConfirmDialog>
      <ConfirmDialog open={confirmLeave} title="Buang isian?" confirmLabel="Buang" onClose={() => setConfirmLeave(false)} onConfirm={() => go(back)}>
        Perubahan yang belum disimpan akan hilang.
      </ConfirmDialog>
    </Box>
  );
}

import BackspaceOutlined from '@mui/icons-material/BackspaceOutlined';
import { Alert, Box, Stack, ToggleButton, ToggleButtonGroup, Typography } from '@mui/material';
import { useCallback, useEffect, useState } from 'react';
import { STAFF } from '../model/sample';
import { useStore } from '../model/store';
import { Tip } from '../ui/common';

export function Login() {
  const { login } = useStore();
  const [staffId, setStaffId] = useState(STAFF[1].id);
  const [pin, setPin] = useState('');
  const [wrong, setWrong] = useState(false);
  const staff = STAFF.find((s) => s.id === staffId)!;

  const press = useCallback(
    (digit: string) => {
      const next = (pin + digit).slice(0, 4);
      setWrong(false);
      if (next.length < 4) return setPin(next);
      if (next === staff.pin) return login(staff.id);
      setWrong(true);
      setPin('');
    },
    [pin, staff, login],
  );

  const erase = () => setPin((p) => p.slice(0, -1));

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (/^\d$/.test(e.key)) press(e.key);
      if (e.key === 'Backspace') erase();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [press]);

  return (
    <Box component="main" sx={{ maxWidth: 380, mx: 'auto', px: 2, py: 3 }}>
      <Typography variant="h1" sx={{ textAlign: 'center' }}>
        Tag Laundry
      </Typography>
      <Typography color="text.secondary" sx={{ textAlign: 'center', mb: 2 }}>
        Masuk dengan PIN staf
      </Typography>

      <ToggleButtonGroup
        exclusive
        fullWidth
        color="primary"
        value={staffId}
        aria-label="Pilih staf"
        onChange={(_, v: string | null) => {
          if (!v) return;
          setStaffId(v);
          setPin('');
          setWrong(false);
        }}
      >
        {STAFF.map((s) => (
          <ToggleButton key={s.id} value={s.id} sx={{ display: 'block', lineHeight: 1.25 }}>
            {s.name}
            <Typography variant="caption" sx={{ display: 'block' }}>
              {s.jobTitle}
            </Typography>
          </ToggleButton>
        ))}
      </ToggleButtonGroup>

      <Stack direction="row" spacing={2} sx={{ justifyContent: 'center', my: 3 }} aria-label={`PIN terisi ${pin.length} dari 4`} role="status">
        {[0, 1, 2, 3].map((i) => (
          <Box
            key={i}
            sx={{ width: 18, height: 18, borderRadius: '50%', border: 2, borderColor: 'primary.main', bgcolor: i < pin.length ? 'primary.main' : 'transparent' }}
          />
        ))}
      </Stack>

      <Box sx={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 1.25 }}>
        {['1', '2', '3', '4', '5', '6', '7', '8', '9', '', '0'].map((d) =>
          d ? (
            <button key={d} type="button" className="pin-key" onClick={() => press(d)}>
              {d}
            </button>
          ) : (
            <span key="kosong" />
          ),
        )}
        <Tip title="Hapus satu angka">
          <button type="button" className="pin-key" aria-label="Hapus satu angka" onClick={erase}>
            <BackspaceOutlined />
          </button>
        </Tip>
      </Box>

      {wrong && (
        <Alert severity="error" sx={{ mt: 2 }}>
          PIN salah. Coba lagi.
        </Alert>
      )}
      <Alert severity="info" sx={{ mt: 2 }}>
        Data contoh. PIN fiktif: Sari 1111, Dedi 2222, Yoga 3333.
      </Alert>
    </Box>
  );
}

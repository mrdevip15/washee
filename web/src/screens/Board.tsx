import SearchOutlined from '@mui/icons-material/SearchOutlined';
import { Box, Chip, InputAdornment, Stack, TextField, Typography, useMediaQuery } from '@mui/material';
import { useState } from 'react';
import type { Stage } from '../../../shared/domain';
import { dayKey } from '../../../shared/i18n';
import { phoneKey } from '../../../shared/phone';
import { tagText, tempCode } from '../../../shared/temp-code';
import { tab } from '../lib/storage';
import type { OrderView } from '../offline/project';
import { useSession } from '../state/app';
import { useT } from '../state/language';
import { AdvanceButton } from '../ui/AdvanceButton';
import { ClaimTag } from '../ui/ClaimTag';
import { stageColor } from '../ui/theme';
import { useStages } from '../ui/stages';

function Card({ order, compact }: { order: OrderView; compact?: boolean }) {
  return (
    <Stack spacing={0.5}>
      <ClaimTag order={order} compact={compact} />
      <AdvanceButton board order={order} variant="outlined" />
    </Stack>
  );
}

/** Mencari nomor tag, kode sementara, nama, atau nomor HP di antara pesanan yang ada di perangkat. */
function useFound(query: string): OrderView[] | null {
  const { orders, customer } = useSession();
  const q = query.trim().toLowerCase();
  if (!q) return null;
  const digits = q.replace(/\D/g, '').replace(/^(62|0)/, '');
  return orders
    .filter((o) => {
      const who = customer(o.customerId);
      return (
        tagText(o).toLowerCase().includes(q) ||
        tempCode(o.id).toLowerCase() === q ||
        !!who?.name.toLowerCase().includes(q) ||
        (digits.length >= 3 && !!who && phoneKey(who.phone).includes(digits))
      );
    })
    .sort((a, b) => b.receivedAt.localeCompare(a.receivedAt))
    .slice(0, 30);
}

export function Board() {
  const { orders, branch, now } = useSession();
  const t = useT();
  const wide = useMediaQuery('(min-width:700px)');
  const [query, setQuery] = useState('');
  const found = useFound(query);
  const stages = useStages();
  const [selected, setSelected] = useState<Stage>(() => stages.list.find((s) => s === tab.get('stage')) ?? 'received');

  // Kolom terakhir hanya memuat yang diambil hari ini, supaya papan tidak menumpuk.
  const today = dayKey(now, branch.timezone);
  const inStage = (stage: Stage) =>
    orders
      .filter((o) => stages.shown(o.stage) === stage && !o.cancelledAt && (stage !== 'picked_up' || dayKey(new Date(o.stageAt), branch.timezone) === today))
      .sort((a, b) => a.dueAt.localeCompare(b.dueAt));

  const select = (stage: Stage) => {
    tab.set('stage', stage);
    setSelected(stage);
  };

  return (
    <>
      <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1.5} sx={{ mb: 2, justifyContent: 'space-between' }}>
        <Typography variant="h1">{t.board.title}</Typography>
        <TextField
          type="search"
          label={t.board.search}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          sx={{ width: { xs: '100%', sm: 320 } }}
          slotProps={{ htmlInput: { maxLength: 60, autoComplete: 'off' }, input: { startAdornment: <InputAdornment position="start"><SearchOutlined /></InputAdornment> } }}
        />
      </Stack>

      {found ? (
        <Box role="status" aria-live="polite">
          {found.length === 0 ? (
            <Typography color="text.secondary">{t.board.notFound}</Typography>
          ) : (
            <Box sx={{ display: 'grid', gap: 1.25, gridTemplateColumns: 'repeat(auto-fill, minmax(min(100%, 320px), 1fr))' }}>
              {found.map((o) => (
                <ClaimTag key={o.id} order={o} />
              ))}
            </Box>
          )}
        </Box>
      ) : wide ? (
        <Box sx={{ display: 'grid', gridTemplateColumns: { xs: 'repeat(3, minmax(0, 1fr))', lg: `repeat(${stages.list.length}, minmax(0, 1fr))` }, gap: 1.5, pb: 2, alignItems: 'start' }}>
          {stages.list.map((stage) => {
            const list = inStage(stage);
            return (
              <Box key={stage} component="section" aria-label={stages.names[stage]}>
                <Box sx={{ bgcolor: stageColor[stage], borderRadius: 2, px: 1.5, py: 1, mb: 1.25, display: 'flex', justifyContent: 'space-between' }}>
                  <Typography variant="h2">{stages.names[stage]}</Typography>
                  <Typography variant="h2" component="span">
                    {list.length}
                  </Typography>
                </Box>
                <Stack spacing={1.5}>
                  {list.map((o) => (
                    <Card key={o.id} order={o} compact />
                  ))}
                  {list.length === 0 && <Typography color="text.secondary">{t.board.empty}</Typography>}
                </Stack>
              </Box>
            );
          })}
        </Box>
      ) : (
        <>
          <Box sx={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 1, mb: 2 }} role="group" aria-label={t.board.pickStage}>
            {stages.list.map((stage) => (
              <Chip
                key={stage}
                clickable
                onClick={() => select(stage)}
                aria-pressed={stage === selected}
                label={`${stages.names[stage]} ${inStage(stage).length}`}
                sx={{
                  height: 48,
                  borderRadius: 2,
                  fontWeight: 800,
                  bgcolor: stage === selected ? 'primary.main' : stageColor[stage],
                  color: stage === selected ? 'primary.contrastText' : 'text.primary',
                  '&:hover, &:focus': { bgcolor: stage === selected ? 'primary.dark' : stageColor[stage] },
                  '& .MuiChip-label': { px: 0.5 },
                }}
              />
            ))}
          </Box>
          <Stack spacing={2}>
            {inStage(selected).map((o) => (
              <Card key={o.id} order={o} />
            ))}
            {inStage(selected).length === 0 && <Typography color="text.secondary">{t.board.emptyStage(stages.names[selected])}</Typography>}
          </Stack>
        </>
      )}
    </>
  );
}

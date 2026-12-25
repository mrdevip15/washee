import { Box, Chip, Stack, Typography, useMediaQuery } from '@mui/material';
import { useState } from 'react';
import type { OrderDto } from '../../../shared/api';
import { STAGES, type Stage } from '../../../shared/domain';
import { dayKey } from '../../../shared/i18n';
import { tab } from '../lib/storage';
import { useSession } from '../state/app';
import { useT } from '../state/language';
import { AdvanceButton } from '../ui/AdvanceButton';
import { ClaimTag } from '../ui/ClaimTag';
import { stageColor } from '../ui/theme';

function Card({ order, compact }: { order: OrderDto; compact?: boolean }) {
  return (
    <Stack spacing={0.5}>
      <ClaimTag order={order} compact={compact} />
      <AdvanceButton board order={order} variant="outlined" />
    </Stack>
  );
}

export function Board() {
  const { orders, branch, now } = useSession();
  const t = useT();
  const wide = useMediaQuery('(min-width:900px)');
  const [selected, setSelected] = useState<Stage>(() => STAGES.find((s) => s === tab.get('stage')) ?? 'received');

  // Kolom terakhir hanya memuat yang diambil hari ini, supaya papan tidak menumpuk.
  const today = dayKey(now, branch.timezone);
  const inStage = (stage: Stage) =>
    orders
      .filter((o) => o.stage === stage && !o.cancelledAt && (stage !== 'picked_up' || dayKey(new Date(o.stageAt), branch.timezone) === today))
      .sort((a, b) => a.dueAt.localeCompare(b.dueAt));

  const select = (stage: Stage) => {
    tab.set('stage', stage);
    setSelected(stage);
  };

  return (
    <>
      <Typography variant="h1" sx={{ mb: 2 }}>
        {t.board.title}
      </Typography>

      {wide ? (
        <Box sx={{ display: 'grid', gridAutoFlow: 'column', gridAutoColumns: 'minmax(148px, 1fr)', gap: 1.5, overflowX: 'auto', pb: 2, alignItems: 'start' }}>
          {STAGES.map((stage) => {
            const list = inStage(stage);
            return (
              <Box key={stage} component="section" aria-label={t.stages[stage]}>
                <Box sx={{ bgcolor: stageColor[stage], borderRadius: 2, px: 1.5, py: 1, mb: 1.25, display: 'flex', justifyContent: 'space-between' }}>
                  <Typography variant="h2">{t.stages[stage]}</Typography>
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
            {STAGES.map((stage) => (
              <Chip
                key={stage}
                clickable
                onClick={() => select(stage)}
                aria-pressed={stage === selected}
                label={`${t.stages[stage]} ${inStage(stage).length}`}
                sx={{
                  height: 48,
                  borderRadius: 2,
                  fontWeight: 800,
                  bgcolor: stageColor[stage],
                  border: 3,
                  borderColor: stage === selected ? 'primary.main' : 'transparent',
                  '&:hover': { bgcolor: stageColor[stage] },
                  '& .MuiChip-label': { px: 0.5 },
                }}
              />
            ))}
          </Box>
          <Stack spacing={2}>
            {inStage(selected).map((o) => (
              <Card key={o.id} order={o} />
            ))}
            {inStage(selected).length === 0 && <Typography color="text.secondary">{t.board.emptyStage(t.stages[selected])}</Typography>}
          </Stack>
        </>
      )}
    </>
  );
}

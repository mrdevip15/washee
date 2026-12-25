import ArrowForward from '@mui/icons-material/ArrowForward';
import { Box, Button, Chip, Stack, Typography, useMediaQuery } from '@mui/material';
import { useState } from 'react';
import { isOpen, sameDay, stageColor, stageLabel, tagNumber } from '../model/format';
import { useStore } from '../model/store';
import { STAGES, type Order, type Stage } from '../model/types';
import { ClaimTag } from '../ui/ClaimTag';
import { Tip } from '../ui/common';

function Card({ order, compact }: { order: Order; compact?: boolean }) {
  const { advance } = useStore();
  const next = STAGES[STAGES.indexOf(order.stage) + 1];
  return (
    <Stack spacing={0.5}>
      <ClaimTag order={order} compact={compact} />
      {next && (
        <Tip title={`Pindahkan tag ${tagNumber(order.tagNo)} ke ${stageLabel[next]}`}>
          <Button variant="outlined" endIcon={<ArrowForward />} onClick={() => advance(order)}>
            Ke {stageLabel[next]}
          </Button>
        </Tip>
      )}
    </Stack>
  );
}

export function Board() {
  const { orders } = useStore();
  const wide = useMediaQuery('(min-width:900px)');
  const [selected, setSelected] = useState<Stage>(() => {
    const saved = sessionStorage.getItem('board-stage') as Stage | null;
    return saved && STAGES.includes(saved) ? saved : 'diterima';
  });

  const inStage = (stage: Stage) =>
    orders
      .filter((o) => o.stage === stage && (stage === 'diambil' ? !o.cancelledAt && sameDay(new Date(o.updatedAt), new Date()) : isOpen(o)))
      .sort((a, b) => a.dueAt.localeCompare(b.dueAt));

  const select = (stage: Stage) => {
    sessionStorage.setItem('board-stage', stage);
    setSelected(stage);
  };

  return (
    <>
      <Typography variant="h1" sx={{ mb: 2 }}>
        Papan Tahap
      </Typography>

      {wide ? (
        <Box sx={{ display: 'grid', gridAutoFlow: 'column', gridAutoColumns: 'minmax(176px, 1fr)', gap: 1.5, overflowX: 'auto', pb: 2, alignItems: 'start' }}>
          {STAGES.map((stage) => (
            <Box key={stage} component="section" aria-label={stageLabel[stage]}>
              <Box sx={{ bgcolor: stageColor[stage], borderRadius: 2, px: 1.5, py: 1, mb: 1.25, display: 'flex', justifyContent: 'space-between' }}>
                <Typography variant="h2">{stageLabel[stage]}</Typography>
                <Typography variant="h2">{inStage(stage).length}</Typography>
              </Box>
              <Stack spacing={1.5}>
                {inStage(stage).map((o) => (
                  <Card key={o.id} order={o} compact />
                ))}
                {inStage(stage).length === 0 && <Typography color="text.secondary">Kosong</Typography>}
              </Stack>
            </Box>
          ))}
        </Box>
      ) : (
        <>
          <Box sx={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 1, mb: 2 }} role="group" aria-label="Pilih tahap">
            {STAGES.map((stage) => (
              <Chip
                key={stage}
                clickable
                onClick={() => select(stage)}
                aria-pressed={stage === selected}
                label={`${stageLabel[stage]} ${inStage(stage).length}`}
                sx={{ height: 48, borderRadius: 2, fontWeight: 800, bgcolor: stageColor[stage], border: 3, borderColor: stage === selected ? 'primary.main' : 'transparent', '&:hover': { bgcolor: stageColor[stage] } }}
              />
            ))}
          </Box>
          <Stack spacing={2}>
            {inStage(selected).map((o) => (
              <Card key={o.id} order={o} />
            ))}
            {inStage(selected).length === 0 && <Typography color="text.secondary">Tidak ada pesanan di tahap {stageLabel[selected]}.</Typography>}
          </Stack>
        </>
      )}
    </>
  );
}

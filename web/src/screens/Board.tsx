import PeopleAlt from '@mui/icons-material/PeopleAlt';
import SearchOutlined from '@mui/icons-material/SearchOutlined';
import { Box, Button, InputAdornment, Stack, TextField, ToggleButton, ToggleButtonGroup, Typography, useMediaQuery } from '@mui/material';
import { useState } from 'react';
import type { Stage } from '../../../shared/domain';
import { dayKey } from '../../../shared/i18n';
import { phoneKey } from '../../../shared/phone';
import { tagText, tempCode } from '../../../shared/temp-code';
import { go } from '../lib/router';
import { tab } from '../lib/storage';
import type { OrderView } from '../offline/project';
import { useSession } from '../state/app';
import { useT } from '../state/language';
import { AdvanceButton } from '../ui/AdvanceButton';
import { ClaimTag } from '../ui/ClaimTag';
import { Empty, Tip } from '../ui/common';
import { useDisplay } from '../ui/display';
import { useStages } from '../ui/stages';
import { SwipeTag } from '../ui/SwipeTag';
import { stageColor } from '../ui/theme';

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
  const { tags } = useDisplay();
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
  const list = inStage(selected);
  const next = stages.next(selected);
  const typed = query.trim();

  return (
    <>
      <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1.5} sx={{ mb: 1.5, justifyContent: 'space-between', alignItems: { sm: 'flex-end' } }}>
        <Typography variant="h1" sx={{ minHeight: { xs: 40, sm: 0 }, display: 'flex', alignItems: 'center' }}>
          {t.board.title}
        </Typography>
        <TextField
          type="search"
          label={t.board.search}
          placeholder={tags ? t.board.searchTag : t.board.searchName}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          sx={{ width: { xs: '100%', sm: 320 } }}
          slotProps={{ htmlInput: { maxLength: 60, autoComplete: 'off' }, input: { startAdornment: <InputAdornment position="start"><SearchOutlined /></InputAdornment> } }}
        />
      </Stack>

      {found ? (
        <Box role="status" aria-live="polite">
          {found.length === 0 ? (
            <Empty art="kosong-cari" title={t.board.missing(tags && /^\d+$/.test(typed) && typed.length <= 4 ? t.order.title(typed) : typed)} body={t.board.missingBody}>
              <Tip title={t.board.inCustomersTip}>
                <Button variant="outlined" size="large" startIcon={<PeopleAlt />} onClick={() => go('/customers')}>
                  {t.board.inCustomers}
                </Button>
              </Tip>
            </Empty>
          ) : (
            <Box className="cards">
              {found.map((o) => (
                <ClaimTag key={o.id} order={o} since />
              ))}
            </Box>
          )}
        </Box>
      ) : wide ? (
        <Box sx={{ display: 'grid', gridTemplateColumns: { xs: 'repeat(3, minmax(0, 1fr))', lg: `repeat(${stages.list.length}, minmax(0, 1fr))` }, gap: 1.5, pb: 2, alignItems: 'start' }}>
          {stages.list.map((stage) => {
            const column = inStage(stage);
            return (
              <Box key={stage} component="section" aria-label={stages.names[stage]}>
                <Box sx={{ bgcolor: stageColor[stage], borderRadius: 2, px: 1.5, py: 1, mb: 1.25, display: 'flex', justifyContent: 'space-between' }}>
                  <Typography variant="h2">{stages.names[stage]}</Typography>
                  <Typography variant="h2" component="span">
                    {column.length}
                  </Typography>
                </Box>
                <Stack spacing={1.5}>
                  {column.map((o) => (
                    <Stack key={o.id} spacing={0.75}>
                      <ClaimTag order={o} compact since />
                      <AdvanceButton board order={o} variant="outlined" />
                    </Stack>
                  ))}
                  {column.length === 0 && <Typography color="textSecondary">{t.board.empty}</Typography>}
                </Stack>
              </Box>
            );
          })}
        </Box>
      ) : (
        <>
          <ToggleButtonGroup exclusive value={selected} onChange={(_, stage: Stage | null) => stage && select(stage)} aria-label={t.board.pickStage} sx={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', mb: 1.25 }}>
            {stages.list.map((stage) => (
              <ToggleButton key={stage} value={stage}>
                {stage === 'picked_up' ? stages.names[stage] : `${stages.names[stage]} ${inStage(stage).length}`}
              </ToggleButton>
            ))}
          </ToggleButtonGroup>
          {next && list.length > 0 && (
            <Typography color="textSecondary" sx={{ mb: 1.25, fontSize: '0.75rem' }}>
              {t.board.swipe(stages.names[next])}
            </Typography>
          )}
          {/* Kartunya melewati tepi saat digeser; halamannya sendiri tidak ikut bergeser. */}
          <Box key={selected} className="rows deal" sx={{ overflowX: 'clip', mx: 'calc(var(--pad) * -1)', px: 'var(--pad)', pb: 1 }}>
            {list.map((o) => (
              <SwipeTag key={o.id} order={o} />
            ))}
          </Box>
          {list.length === 0 && <Empty art="kosong-cari" title={t.board.empty} body={t.board.emptyStage(stages.names[selected])} />}
        </>
      )}
    </>
  );
}

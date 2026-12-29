import PeopleAlt from '@mui/icons-material/PeopleAlt';
import SearchOutlined from '@mui/icons-material/SearchOutlined';
import { Box, Button, InputAdornment, Stack, TextField, ToggleButton, ToggleButtonGroup, Typography, useMediaQuery } from '@mui/material';
import { useRef, useState } from 'react';
import type { Stage } from '../../../shared/domain';
import { dayKey } from '../../../shared/i18n';
import { phoneKey } from '../../../shared/phone';
import { tagText, tempCode } from '../../../shared/temp-code';
import { useLand } from '../lib/layout';
import { still, useGlide } from '../lib/motion';
import { go } from '../lib/router';
import { tab } from '../lib/storage';
import type { OrderView } from '../offline/project';
import { useSession } from '../state/app';
import { useT } from '../state/language';
import { AdvanceArrow, AdvanceButton } from '../ui/AdvanceButton';
import { ClaimTag } from '../ui/ClaimTag';
import { Empty, Tip } from '../ui/common';
import { useDisplay } from '../ui/display';
import { LandHead } from '../ui/LandHead';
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

/**
 * Papan di tablet mendatar: tiga kolom sejajar. Enam tahap menjadi dua baris berisi tiga, dengan deretan jumlah tiap
 * tahap yang menempel di atas: isi semua tahap tetap terlihat, dan yang di bawah dicapai sekali ketuk.
 */
function LandBoard({ columns }: { columns: { stage: Stage; orders: OrderView[] }[] }) {
  const t = useT();
  const stages = useStages();
  const box = useRef<HTMLDivElement>(null);
  // Kartu yang pindah dibuat ulang di kolom barunya; fokus keyboard mengikutinya, bukan kembali ke awal halaman.
  const held = useRef<string | undefined>(undefined);
  useGlide(box, (card) => {
    if (held.current === card.dataset.card && document.activeElement === document.body) card.querySelector<HTMLElement>('.tag-move button, a')?.focus({ preventScroll: true });
  });
  const jump = (stage: Stage) => {
    const column = box.current?.querySelector<HTMLElement>(`[data-stage="${stage}"]`);
    column?.scrollIntoView({ block: 'start', behavior: still() ? 'auto' : 'smooth' });
    column?.querySelector<HTMLElement>('h2')?.focus({ preventScroll: true });
  };
  return (
    <>
      {stages.detail && (
        <nav className="stage-strip" aria-label={t.board.pickStage}>
          {columns.map(({ stage, orders }) => (
            <button key={stage} type="button" className={`stage-${stage}`} aria-label={t.board.jump(stages.names[stage], orders.length)} onClick={() => jump(stage)}>
              {stages.names[stage]}
              <i className={orders.length ? undefined : 'none'}>{orders.length}</i>
            </button>
          ))}
        </nav>
      )}
      <div className="stage-grid" ref={box} onFocus={(e) => (held.current = e.target.closest<HTMLElement>('[data-card]')?.dataset.card)}>
        {columns.map(({ stage, orders }) => (
          <section key={stage} data-stage={stage} aria-label={stages.names[stage]}>
            <header className={`stage-${stage}`}>
              <h2 tabIndex={-1}>{stages.names[stage]}</h2>
              <span>{orders.length}</span>
            </header>
            {orders.map((o) => (
              <div key={o.id} data-card={o.id} data-in={stage}>
                <ClaimTag order={o} since move={stages.next(o.stage) && <AdvanceArrow order={o} />} />
              </div>
            ))}
            {orders.length === 0 && <p>{t.board.empty}</p>}
          </section>
        ))}
      </div>
    </>
  );
}

export function Board() {
  const { orders, branch, now } = useSession();
  const t = useT();
  const { tags } = useDisplay();
  const wide = useMediaQuery('(min-width:700px)');
  const land = useLand();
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
  const columns = land ? stages.list.map((stage) => ({ stage, orders: inStage(stage) })) : [];

  return (
    <>
      {land ? (
        <>
          <LandHead title={t.board.title} sub={t.board.sub} />
          <TextField
            type="search"
            className="land-search"
            fullWidth
            placeholder={tags ? t.board.searchWide : t.board.searchWideName}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            slotProps={{ htmlInput: { maxLength: 60, autoComplete: 'off', 'aria-label': t.board.search }, input: { startAdornment: <InputAdornment position="start"><SearchOutlined /></InputAdornment> } }}
          />
        </>
      ) : (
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
      )}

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
      ) : land ? (
        <LandBoard columns={columns} />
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

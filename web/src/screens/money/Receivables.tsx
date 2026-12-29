import { Box, Chip, Typography } from '@mui/material';
import type { MoneyRowDto, ReceivablesDto } from '../../../../shared/api';
import { tagNumber } from '../../../../shared/i18n';
import { useRemote } from '../../lib/remote';
import { useSession } from '../../state/app';
import { useT } from '../../state/language';
import { Block } from '../../ui/common';
import { Remote } from '../../ui/Remote';
import { numberFont, mutedTag, stageColor } from '../../ui/theme';
import { useStages } from '../../ui/stages';

function Rows({ rows, empty }: { rows: MoneyRowDto[]; empty: string }) {
  const { f } = useSession();
  const t = useT();
  const stages = useStages();
  if (!rows.length) return <Typography color="text.secondary">{empty}</Typography>;
  return (
    <Box className="cards">
      {rows.map((r) => (
        <a key={r.id} className="menu-row" href={`#/order/${r.id}`}>
          <Box component="span" sx={{ fontFamily: numberFont, fontWeight: 700, fontSize: '1.4rem', bgcolor: r.cancelled ? mutedTag : stageColor[r.stage], borderRadius: 1, px: 1 }}>
            {tagNumber(r.tagNo)}
          </Box>
          <Box component="span" sx={{ flex: 1, minWidth: 0 }}>
            <Typography component="span" noWrap sx={{ display: 'block', fontWeight: 800 }}>
              {r.name}
            </Typography>
            <Typography component="span" variant="body2" color="text.secondary" sx={{ display: 'block' }}>
              {t.money.receivedOn(f.date(r.receivedAt))}
            </Typography>
            <Chip component="span" size="small" variant="outlined" label={r.cancelled ? t.tag.cancelled : stages.names[r.stage]} sx={{ mt: 0.5 }} />
          </Box>
          <b>{f.money(r.amount)}</b>
        </a>
      ))}
    </Box>
  );
}

/** Keadaan sekarang: siapa yang belum membayar, dan uang siapa yang harus dikembalikan. */
export function Receivables() {
  const { branch, f } = useSession();
  const t = useT();
  const list = useRemote<ReceivablesDto>(`/branches/${branch.id}/receivables`);
  return (
    <Remote of={list}>
      {(data) => (
        <>
          <Block title={t.money.owedList(f.money(data.owedTotal))}>
            <Rows rows={data.owed} empty={t.money.noOwed} />
          </Block>
          <Block title={t.money.owedBackList(f.money(data.owedBackTotal))}>
            <Rows rows={data.owedBack} empty={t.money.noOwedBack} />
          </Block>
        </>
      )}
    </Remote>
  );
}

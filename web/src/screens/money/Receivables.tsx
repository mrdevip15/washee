import Person from '@mui/icons-material/Person';
import Undo from '@mui/icons-material/Undo';
import { Box } from '@mui/material';
import type { MoneyRowDto, ReceivablesDto } from '../../../../shared/api';
import { calendarDays } from '../../../../shared/days';
import { tagNumber } from '../../../../shared/i18n';
import { useRemote } from '../../lib/remote';
import { useSession } from '../../state/app';
import { useT } from '../../state/language';
import { Block, Empty, Facts, Row } from '../../ui/common';
import { useDisplay } from '../../ui/display';
import { Remote } from '../../ui/Remote';
import { useStages } from '../../ui/stages';
import { red } from '../../ui/theme';

function Rows({ rows, back }: { rows: MoneyRowDto[]; back?: boolean }) {
  const { f, now, branch } = useSession();
  const t = useT();
  const { tags } = useDisplay();
  const stages = useStages();
  const age = (r: MoneyRowDto) => {
    const days = calendarDays(new Date(r.receivedAt), now, branch.timezone);
    return days > 0 ? t.tag.days(days) : t.common.today.toLowerCase();
  };
  return (
    <Box className="cards deal">
      {rows.map((r) => (
        <Row
          key={r.id}
          href={`#/order/${r.id}`}
          icon={back ? <Undo /> : <Person />}
          tint={back ? 'amber' : undefined}
          title={r.name}
          sub={[tags ? t.order.title(tagNumber(r.tagNo)) : stages.names[r.stage], r.cancelled ? t.money.cancelledMark : age(r)].join(' · ')}
          value={back ? f.money(r.amount) : <span className="due-late">{f.money(r.amount)}</span>}
        />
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
    <Box sx={{ mt: 1.5 }}>
      <Remote of={list}>
        {(data) => (
          <>
            {data.owed.length > 0 ? (
              <>
                <Box sx={{ maxWidth: 560, mb: 1.25 }}>
                  <Facts rows={[{ label: t.money.owedNow, value: f.money(data.owedTotal), color: red }]} />
                </Box>
                <Rows rows={data.owed} />
              </>
            ) : (
              <Empty art="kosong-beres" title={t.money.noOwed} body={t.money.noOwedBody} />
            )}
            {data.owedBack.length > 0 && (
              <Block title={t.money.owedBackNow}>
                <Rows back rows={data.owedBack} />
              </Block>
            )}
          </>
        )}
      </Remote>
    </Box>
  );
}

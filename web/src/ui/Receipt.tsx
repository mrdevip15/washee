import { Box, Typography } from '@mui/material';
import type { ReactNode } from 'react';
import type { Lang } from '../../../shared/domain';
import { DICTIONARIES } from '../../../shared/i18n';
import type { Nota } from '../../../shared/nota';

function Row({ label, value, strong }: { label: ReactNode; value: ReactNode; strong?: boolean }) {
  return (
    <div className="receipt-row" style={strong ? { fontWeight: 800 } : undefined}>
      <span>{label}</span>
      <span>{value}</span>
    </div>
  );
}

/** Nota kertas di layar; isinya sama dengan teks WhatsApp dan hasil cetaknya. `extra` untuk QR yang tidak ikut teks. */
export function Receipt({ nota, lang, extra }: { nota: Nota; lang: Lang; extra?: ReactNode }) {
  return (
    <div className="receipt" lang={lang}>
      <Box sx={{ textAlign: 'center' }}>
        <Typography variant="h2">{nota.shopName}</Typography>
        <Typography variant="body2">{nota.address}</Typography>
        {nota.demoMark && (
          <Typography variant="body2" sx={{ fontWeight: 800, color: 'error.main' }}>
            {nota.demoMark}
          </Typography>
        )}
        <Typography sx={{ fontWeight: 800, fontSize: nota.tag ? '3.2rem' : '1.6rem', lineHeight: 1.1, mt: 0.5, overflowWrap: 'anywhere' }}>{nota.tag ?? nota.customer}</Typography>
        {nota.tagPending && <Typography variant="body2">{nota.tagPending}</Typography>}
      </Box>
      <Typography sx={{ textAlign: 'center', fontWeight: 700, overflowWrap: 'anywhere' }}>{nota.greeting}</Typography>
      <hr />
      <Box sx={{ fontSize: '0.875rem' }}>
        {nota.dates.map((d) => (
          <Row key={d.label} label={d.label} value={d.value} />
        ))}
      </Box>
      <hr />
      <b>{nota.servicesTitle}</b>
      {nota.services.map((s, i) => (
        <Row
          key={i}
          label={
            <>
              {s.label}
              <br />
              <small>{s.detail}</small>
            </>
          }
          value={s.amount}
        />
      ))}
      {nota.contents && (
        <>
          <hr />
          <Row strong label={nota.contents.title} value={nota.contents.total} />
          {nota.contents.rows.map((c) => (
            <Row key={c.label} label={c.label} value={c.qty} />
          ))}
        </>
      )}
      <hr />
      {nota.charge.map((r) => (
        <Row key={r.label} label={r.label} value={r.value} />
      ))}
      <Row strong label={nota.total.label} value={nota.total.value} />
      {nota.paid.map((p) => (
        <Row key={p.label} label={p.label} value={p.value} />
      ))}
      <Row strong label={nota.balance.label} value={nota.balance.value} />
      <hr />
      {nota.track && (
        <Typography variant="body2" sx={{ textAlign: 'center', overflowWrap: 'anywhere', mb: 1 }}>
          {DICTIONARIES[lang].nota.track}: {nota.track}
        </Typography>
      )}
      {extra}
      {nota.qrisLine && (
        <Typography variant="body2" sx={{ textAlign: 'center', overflowWrap: 'anywhere', mt: 1 }}>
          {nota.qrisLine}
        </Typography>
      )}
      <Typography variant="body2" sx={{ textAlign: 'center' }}>
        {nota.thanks}
      </Typography>
    </div>
  );
}

/**
 * Nota untuk printer struk 58 atau 80 mm, lewat dialog cetak browser.
 * Tinggi kertasnya mengikuti isi nota, supaya printer gulungan tidak mengeluarkan kertas kosong.
 */
import { useRef } from 'react';
import { createPortal } from 'react-dom';
import type { Nota } from '../../../shared/nota';
import type { Lang } from '../../../shared/domain';
import { DICTIONARIES } from '../../../shared/i18n';

export const PAPER_WIDTHS = [58, 80] as const;
export type PaperWidth = (typeof PAPER_WIDTHS)[number];
/** Lebar yang benar-benar bisa dicetak kepala printernya. */
const PRINTABLE: Record<PaperWidth, number> = { 58: 48, 80: 72 };
const PX_PER_MM = 96 / 25.4;

/** Mengembalikan isi yang harus dirender, dan fungsi untuk mencetaknya. */
export function usePrintNota(nota: Nota, lang: Lang, paper: PaperWidth, qrisSvg = '') {
  const slip = useRef<HTMLDivElement>(null);
  const print = async () => {
    if (!slip.current) return;
    await document.fonts.ready;
    const height = Math.ceil(slip.current.getBoundingClientRect().height / PX_PER_MM) + 2;
    const page = document.createElement('style');
    page.textContent = `@page { size: ${paper}mm ${height}mm; margin: 0; }`;
    document.head.append(page);
    try {
      window.print();
    } finally {
      // Beberapa browser HP membuka dialognya setelah print() selesai.
      setTimeout(() => page.remove(), 60_000);
    }
  };
  const t = DICTIONARIES[lang].nota;
  const content = createPortal(
    <div ref={slip} className="slip" lang={lang} aria-hidden style={{ width: `${paper}mm`, padding: `2mm ${(paper - PRINTABLE[paper]) / 2}mm 4mm` }}>
      <div className="slip-center">
        <b>{nota.shopName}</b>
        <div>{nota.address}</div>
        {nota.demoMark && <b>{nota.demoMark}</b>}
        <div className={nota.tag ? 'slip-tag' : 'slip-name'}>{nota.tag ?? nota.customer}</div>
        {nota.tagPending && <div>{`${t.tagNo}: ${nota.tagPending}`}</div>}
      </div>
      <hr />
      {nota.tag && <div>{nota.customer}</div>}
      {nota.dates.map((d) => (
        <div className="slip-row" key={d.label}>
          <span>{d.label}</span>
          <span>{d.value}</span>
        </div>
      ))}
      <hr />
      <b>{nota.servicesTitle}</b>
      {nota.services.map((s, i) => (
        <div key={i}>
          <div>{s.label}</div>
          <div className="slip-row">
            <span>{s.detail}</span>
            <span>{s.amount}</span>
          </div>
        </div>
      ))}
      {nota.contents && (
        <>
          <hr />
          <div className="slip-row">
            <b>{nota.contents.title}</b>
            <b>{nota.contents.total}</b>
          </div>
          {nota.contents.rows.map((c) => (
            <div className="slip-row" key={c.label}>
              <span>{c.label}</span>
              <span>{c.qty}</span>
            </div>
          ))}
        </>
      )}
      <hr />
      {[...nota.charge, nota.total, ...nota.paid].map((r) => (
        <div className="slip-row" key={r.label}>
          <span>{r.label}</span>
          <span>{r.value}</span>
        </div>
      ))}
      <div className="slip-row">
        <b>{nota.balance.label}</b>
        <b>{nota.balance.value}</b>
      </div>
      <hr />
      {qrisSvg && <div className="slip-center slip-qr" dangerouslySetInnerHTML={{ __html: qrisSvg }} />}
      {nota.qrisLine && <div className="slip-center">{nota.qrisLine}</div>}
      <div className="slip-center">{nota.thanks}</div>
    </div>,
    document.body,
  );
  return { print, content };
}

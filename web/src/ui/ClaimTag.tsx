import CloudOffOutlined from '@mui/icons-material/CloudOffOutlined';
import ReportOutlined from '@mui/icons-material/ReportOutlined';
import type { ReactNode } from 'react';
import type { OrderDto } from '../../../shared/api';
import { cardTime } from '../../../shared/card';
import { localName, type Dictionary, type Formatters } from '../../../shared/i18n';
import { dueOf, owedBackOf } from '../../../shared/money';
import { lastContact } from '../../../shared/nota';
import type { Lang } from '../../../shared/domain';
import type { OrderView } from '../offline/project';
import { useSession } from '../state/app';
import { useLanguage } from '../state/language';
import { useDisplay } from './display';
import { PaidSticker } from './PaidSticker';
import { TagStub } from './TagStub';

/** "4 kg Cuci setrika", ditambah kecepatannya bila express. */
export const workText = (order: Pick<OrderDto, 'lines' | 'speed'>, t: Dictionary, f: Formatters, lang: Lang) =>
  [...order.lines.map((l) => `${f.qty(l.qtyCenti)} ${t.units[l.unit]} ${localName(l, lang)}`), ...(order.speed === 'express' ? [t.speeds.express] : [])].join(' · ');

interface Props {
  order: OrderView;
  /** Kartu sempit di papan layar lebar: pangkalnya di atas. */
  compact?: boolean;
  /** Di halaman pelanggannya sendiri: judulnya isi cucian, bukan nama yang sudah tertulis di atas. */
  own?: boolean;
  /** Tulis kapan masuknya; membantu mencari bila toko tidak memakai nomor tag. */
  since?: boolean;
  /** Tombol bulat di kanan atas, di luar tautan kartunya. */
  action?: ReactNode;
  /** Tombol bulat di kiri bawah, sejajar harganya. */
  move?: ReactNode;
}

/** Kartu pesanan berbentuk sobekan tag. Harga selalu tampil; stiker lunas menempel di kanan atas. */
export function ClaimTag({ order, compact = false, own = false, since = false, action, move }: Props) {
  const { customer, f, now, branch } = useSession();
  const { t, lang } = useLanguage();
  const { tags } = useDisplay();
  const due = dueOf(order);
  const back = owedBackOf(order);
  const time = cardTime(order, t, f, now, branch.timezone);
  const paid = due === 0 && !order.cancelledAt;
  const last = order.stage === 'ready' ? lastContact(order) : undefined;
  const told = order.stage === 'ready' ? (last ? t.tag.told(f.brief(last.at, now)) : t.tag.notTold) : null;
  const work = workText(order, t, f, lang);
  const summary = own ? t.tag.since(f.brief(order.receivedAt, now)) : tags && order.stage === 'ready' && !order.cancelledAt ? `${work} · ${time.line}` : since && !tags ? `${work} · ${t.tag.since(f.brief(order.receivedAt, now))}` : work;
  const line = order.tagNo === null ? t.tag.waiting : (told ?? time.line);
  const price = <span className="tag-price">{f.money(order.total)}</span>;
  const notes = [
    ...(due > 0 && due < order.total ? [<span key="due" className="pill pill-late">{t.tag.owed(f.money(due))}</span>] : []),
    ...(back > 0 ? [<span key="back" className="pill pill-late">{t.tag.owedBack(f.money(back))}</span>] : []),
    ...(order.check > 0 ? [<span key="check" className="pill pill-late"><ReportOutlined />{t.tag.check}</span>] : order.waiting > 0 && (order.tagNo !== null || !tags) ? [<span key="wait" className="pill"><CloudOffOutlined />{t.tag.waiting}</span>] : []),
  ];

  return (
    <div className={`tag-wrap${paid ? ' is-paid' : ''}${action ? ' has-action' : ''}${compact ? ' is-compact' : ''}${move ? ' has-move' : ''} is-${order.tagNo === null ? 'plain' : time.tone}`}>
      <a className="tag" href={`#/order/${order.id}`}>
        <TagStub order={order} time={time} />
        <span className="tag-body">
          <span className="tag-name">{own ? work : customer(order.customerId)?.name}</span>
          {tags || told ? (
            <>
              <span className="tag-work">{summary}</span>
              <span className="tag-foot">
                <span className={`tag-due due-${order.tagNo === null ? 'plain' : time.tone}`}>{line}</span>
                {price}
              </span>
            </>
          ) : (
            <span className="tag-foot tag-foot-plain">
              <span className="tag-work">{summary}</span>
              {price}
            </span>
          )}
          {notes.length > 0 && <span className="tag-notes">{notes}</span>}
        </span>
        {paid && <PaidSticker />}
      </a>
      {action && <span className="tag-action">{action}</span>}
      {move && <span className="tag-move">{move}</span>}
    </div>
  );
}

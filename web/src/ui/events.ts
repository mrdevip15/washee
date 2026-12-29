/** Kejadian disimpan sebagai data, lalu ditulis sebagai kalimat dalam bahasa pembacanya. */
import type { TraceDto } from '../../../shared/api';
import { GARMENTS } from '../../../shared/domain';
import type { Dictionary, Formatters } from '../../../shared/i18n';
import type { EventView } from '../offline/project';

export function eventText(e: EventView, t: Dictionary, f: Formatters, stageNames: Dictionary['stages'] = t.stages): string {
  switch (e.kind) {
    case 'created':
      return e.data.pieces ? t.events.createdPieces(t.pieces(e.data.pieces)) : t.events.created;
    case 'details_edited': {
      const [before, after] = e.data.total;
      return before === after ? t.events.detailsEdited : t.events.totalChanged(f.money(before), f.money(after));
    }
    case 'contents_edited': {
      const counts = GARMENTS.flatMap((g) => {
        const change = e.data[g];
        return change ? [`${t.garments[g]} ${change[0]} → ${change[1]}`] : [];
      });
      const { othersNote } = e.data;
      return t.events.contentsEdited([...counts, ...(othersNote ? [t.events.othersNoteChanged(...othersNote)] : [])].join(', '));
    }
    case 'stage_changed':
      return t.events.stageChanged(stageNames[e.data.to]);
    case 'paid':
      return t.events.paid(t.payMethods[e.data.method], f.money(e.data.amount));
    case 'refunded':
      return [t.events.refunded(t.payMethods[e.data.method], f.money(e.data.amount)), e.data.reason].filter(Boolean).join(': ');
    case 'cancelled':
      return e.data.reason ? t.events.cancelledReason(e.data.reason) : t.events.cancelled;
    case 'photo_added':
      return t.events.photoAdded;
    case 'photo_removed':
      return t.events.photoRemoved;
    case 'contacted':
      return t.events.contacted[e.data.about];
    case 'track_link':
      return e.data.on ? t.events.trackOn : t.events.trackOff;
    case 'money_dropped':
      return t.events.moneyDropped[e.data.what](t.payMethods[e.data.method], f.money(e.data.amount));
  }
}

/** Siapa, kapan, dan keterangan tambahan bila kejadiannya lewat antrean offline. */
export function traceText(e: TraceDto & { local?: true }, t: Dictionary, f: Formatters, now: Date): string {
  return [
    e.by,
    f.when(e.at, now),
    ...(e.local ? [t.sync.notSent] : []),
    ...(e.recordedAt ? [t.events.recordedLater(f.when(e.recordedAt, now))] : []),
    ...(e.sentBy ? [t.events.sentBy(e.sentBy)] : []),
    ...(e.doubt ? [t.events.clockDoubt] : []),
  ].join(' · ');
}

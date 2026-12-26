import type { ContentsDiff } from './api';
import { GARMENTS, type Contents } from './domain';

/** Kunci isi cucian yang berubah; null bila sama persis. */
export function diffContents(before: Contents, after: Contents): ContentsDiff | null {
  const diff: ContentsDiff = {};
  for (const g of GARMENTS) if (before[g] !== after[g]) diff[g] = [before[g], after[g]];
  if (before.othersNote !== after.othersNote) diff.othersNote = [before.othersNote, after.othersNote];
  return Object.keys(diff).length ? diff : null;
}

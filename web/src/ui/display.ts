import { createContext, useContext } from 'react';
import type { RulesDto } from '../../../shared/api';
import type { PaidSticker } from '../../../shared/domain';

/** Cara pesanan ditampilkan, diatur sekali untuk satu toko. */
export interface Display {
  /** Enam tahap, bukan tiga. */
  detail: boolean;
  /** Nomor tag ditampilkan. */
  tags: boolean;
  sticker: PaidSticker;
}

/** Salinan di perangkat bisa dibuat sebelum pengaturan ini ada; isinya dianggap bawaan. */
export const displayOf = (rules?: Partial<Pick<RulesDto, 'detailStages' | 'tagNumbers' | 'paidSticker'>> | null): Display => ({
  detail: !!rules?.detailStages,
  tags: rules?.tagNumbers !== false,
  sticker: rules?.paidSticker ?? 'sleep',
});

const Ctx = createContext<Display>(displayOf());
export const DisplayProvider = Ctx.Provider;
export const useDisplay = () => useContext(Ctx);

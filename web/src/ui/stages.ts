import { createContext, useContext, useMemo } from 'react';
import { shownStage, stagesFor, type Stage } from '../../../shared/domain';
import { useT } from '../state/language';

const DetailStages = createContext(false);
export const DetailStagesProvider = DetailStages.Provider;

/** Daftar dan nama tahap menurut pengaturan toko. */
export function useStages() {
  const detail = useContext(DetailStages);
  const t = useT();
  return useMemo(() => {
    const list = stagesFor(detail);
    const at = (stage: Stage) => list.indexOf(shownStage(stage, detail));
    const names: Record<Stage, string> = detail ? t.stages : { ...t.stages, received: t.flow.stageIn, washing: t.flow.stageIn, drying: t.flow.stageIn, ironing: t.flow.stageIn };
    return {
      detail,
      list,
      names,
      shown: (stage: Stage) => shownStage(stage, detail),
      next: (stage: Stage): Stage | undefined => list[at(stage) + 1],
      previous: (stage: Stage): Stage | undefined => list[at(stage) - 1],
    };
  }, [detail, t]);
}

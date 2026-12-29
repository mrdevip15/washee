import { describe, expect, it } from 'vitest';
import { shownStage, STAGES, stagesFor } from '../shared/domain';

describe('tahap ringkas', () => {
  it('cuci, kering, dan setrika tampil sebagai Masuk', () => {
    expect(STAGES.map((s) => shownStage(s, false))).toEqual(['received', 'received', 'received', 'received', 'ready', 'picked_up']);
    expect(stagesFor(false)).toEqual(['received', 'ready', 'picked_up']);
  });
  it('Detail memakai enam tahap apa adanya', () => {
    expect(STAGES.map((s) => shownStage(s, true))).toEqual([...STAGES]);
    expect(stagesFor(true)).toEqual(STAGES);
  });
});

import { describe, it, expect } from 'vitest';
import { buildJumpCutTimeline } from './jumpCut';

describe('buildJumpCutTimeline', () => {
  it('removes long silences and accurately remaps word timestamps', () => {
    const words = [
      { word: 'Привет', startSec: 1.0, endSec: 1.4, accent: true },
      { word: 'мир', startSec: 1.5, endSec: 1.9, accent: false },
      // 3.1s silence gap
      { word: 'Это', startSec: 5.0, endSec: 5.3, accent: false },
      { word: 'тест', startSec: 5.4, endSec: 5.9, accent: true },
    ];

    const res = buildJumpCutTimeline(words, 8.0, { minPauseSec: 0.45, paddingSec: 0.08 });
    expect(res.keepSegments).toHaveLength(2);
    expect(res.removedSec).toBeGreaterThan(3.0);
    expect(res.words).toHaveLength(4);
    expect(res.words[0].startSec).toBeCloseTo(0.08, 2);
    expect(res.words[2].startSec).toBeLessThan(2.0);
    expect(res.words[2].sourceStartSec).toBe(5.0);
  });

  it('preserves full timeline when jump-cut is disabled', () => {
    const words = [{ word: 'One', startSec: 0.5, endSec: 0.9 }];
    const res = buildJumpCutTimeline(words, 5.0, { enabled: false });
    expect(res.keepSegments).toHaveLength(1);
    expect(res.trimmedDurationSec).toBe(5.0);
    expect(res.removedSec).toBe(0);
  });

  it('uses asymmetric padding by default to keep word endings intact', () => {
    const words = [{ word: 'Результат', startSec: 1.0, endSec: 1.5 }];
    const res = buildJumpCutTimeline(words, 4.0);
    expect(res.keepSegments[0].sourceStartSec).toBeCloseTo(0.94, 2);
    expect(res.keepSegments[0].sourceEndSec).toBeCloseTo(1.62, 2);
  });
});

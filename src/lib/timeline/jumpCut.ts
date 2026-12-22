import type { KeepSegment, WordTiming } from '@/lib/types/viraliTimeline';

export interface JumpCutOptions {
  minPauseSec?: number;
  paddingSec?: number;
  paddingBeforeSec?: number;
  paddingAfterSec?: number;
  enabled?: boolean;
}

export interface JumpCutResult {
  keepSegments: KeepSegment[];
  words: WordTiming[];
  originalDurationSec: number;
  trimmedDurationSec: number;
  removedSec: number;
}

/**
 * Computes non-silent keep segments from word-level timestamps and remaps
 * every word's startSec/endSec onto the compressed virtual timeline.
 */
export function buildJumpCutTimeline(
  inputWords: WordTiming[],
  totalDurationSec?: number,
  options: JumpCutOptions = {}
): JumpCutResult {
  const minPauseSec = options.minPauseSec ?? 0.45;
  // Asymmetric padding preserves soft Russian consonant endings without sluggish leading gaps
  const paddingBeforeSec = options.paddingBeforeSec ?? options.paddingSec ?? 0.06;
  const paddingAfterSec = options.paddingAfterSec ?? options.paddingSec ?? 0.12;
  const enabled = options.enabled !== false;

  const cleanWords = (inputWords || [])
    .filter((w) => w && typeof w.word === 'string' && w.word.trim().length > 0)
    .map((w) => ({
      word: w.word.trim(),
      startSec: Math.max(0, Number(w.startSec) || 0),
      endSec: Math.max(Number(w.startSec) || 0, Number(w.endSec) || Number(w.startSec) || 0),
      accent: w.accent,
    }))
    .sort((a, b) => a.startSec - b.startSec);

  const lastWordEnd = cleanWords.length > 0 ? cleanWords[cleanWords.length - 1].endSec : 0;
  const originalDurationSec = Math.max(lastWordEnd, Number(totalDurationSec) || 0);

  if (!enabled || cleanWords.length === 0) {
    const fallbackDuration = originalDurationSec || 15;
    return {
      keepSegments: [
        {
          sourceStartSec: 0,
          sourceEndSec: fallbackDuration,
          timelineStartSec: 0,
          timelineEndSec: fallbackDuration,
        },
      ],
      words: cleanWords.map((w) => ({
        ...w,
        sourceStartSec: w.startSec,
        sourceEndSec: w.endSec,
      })),
      originalDurationSec: fallbackDuration,
      trimmedDurationSec: fallbackDuration,
      removedSec: 0,
    };
  }

  // Group words into contiguous speech segments whenever gap <= minPauseSec
  const rawRanges: Array<{ start: number; end: number; words: typeof cleanWords }> = [];

  for (const word of cleanWords) {
    const paddedStart = Math.max(0, word.startSec - paddingBeforeSec);
    const paddedEnd = Math.min(originalDurationSec || word.endSec + paddingAfterSec, word.endSec + paddingAfterSec);

    if (rawRanges.length === 0) {
      rawRanges.push({ start: paddedStart, end: paddedEnd, words: [word] });
      continue;
    }

    const prev = rawRanges[rawRanges.length - 1];
    const gap = word.startSec - prev.words[prev.words.length - 1].endSec;

    if (gap <= minPauseSec) {
      prev.end = Math.max(prev.end, paddedEnd);
      prev.words.push(word);
    } else {
      rawRanges.push({ start: paddedStart, end: paddedEnd, words: [word] });
    }
  }

  const keepSegments: KeepSegment[] = [];
  const remappedWords: WordTiming[] = [];
  let cursor = 0;

  for (const range of rawRanges) {
    const segStart = Math.max(0, range.start);
    const segEnd = Math.max(segStart + 0.05, range.end);
    const segDuration = segEnd - segStart;

    keepSegments.push({
      sourceStartSec: Number(segStart.toFixed(3)),
      sourceEndSec: Number(segEnd.toFixed(3)),
      timelineStartSec: Number(cursor.toFixed(3)),
      timelineEndSec: Number((cursor + segDuration).toFixed(3)),
    });

    for (const w of range.words) {
      const relStart = Math.max(0, w.startSec - segStart);
      const relEnd = Math.max(relStart + 0.04, w.endSec - segStart);
      remappedWords.push({
        word: w.word,
        startSec: Number((cursor + relStart).toFixed(3)),
        endSec: Number((cursor + relEnd).toFixed(3)),
        accent: w.accent,
        sourceStartSec: w.startSec,
        sourceEndSec: w.endSec,
      });
    }

    cursor += segDuration;
  }

  const trimmedDurationSec = Number(cursor.toFixed(3));
  return {
    keepSegments,
    words: remappedWords,
    originalDurationSec: Number(originalDurationSec.toFixed(3)),
    trimmedDurationSec,
    removedSec: Number(Math.max(0, originalDurationSec - trimmedDurationSec).toFixed(3)),
  };
}

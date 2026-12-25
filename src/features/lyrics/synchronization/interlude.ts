import type {LyricLine, LyricsDocument} from '../models/lyrics';

// Do not treat a lyric surrounded by musical notes as a silent cue.
const marker = /^[\s♪♫♬♩🎵🎶\uFE0F.…•–—-]*$|^\s*[\[(]?\s*(?:instrumental|interlude)\s*[\])]?\s*$/iu;

export function isInterlude(line: Pick<LyricLine, 'text' | 'isInstrumental'>): boolean {
  return Boolean(line.isInstrumental) || marker.test(line.text);
}

export const DEFAULT_MUSIC_GAP_MS = 4000;

export interface MusicGap {
  startMs: number;
  endMs: number | null;
}

// Use the complement of the vocal spans. Adjacent markers form one break,
// and a backing vocal can fill what would otherwise look like silence.
export function buildMusicGaps(
  doc: LyricsDocument | null,
  minimumMs = DEFAULT_MUSIC_GAP_MS,
  byWord = false,
  durationMs = doc?.durationMs ?? 0,
): MusicGap[] {
  if (!doc || (!doc.isInstrumental && (!doc.lines.length || doc.syncLevel === 'plain'))) return [];
  const gaps: MusicGap[] = [];
  let sungUntil = 0;
  let markerEnd = 0;
  const spans = doc.lines.flatMap(line =>
    byWord && !isInterlude(line) && line.words?.length ? line.words : [line],
  ).sort((a, b) => a.startTimeMs - b.startTimeMs);
  for (const span of spans) {
    const {startTimeMs: start, endTimeMs: end} = span;
    if (end <= start) continue;
    if (isInterlude(span)) {
      markerEnd = Math.max(markerEnd, end);
      continue;
    }
    if (start - sungUntil > minimumMs) gaps.push({startMs: sungUntil, endMs: start});
    sungUntil = Math.max(sungUntil, end);
  }
  const endMs = durationMs || (markerEnd > sungUntil ? markerEnd : null);
  if (endMs === null) {
    // An open-ended break qualifies only once the minimum has elapsed.
    gaps.push({startMs: sungUntil + minimumMs + 1, endMs: null});
  } else if (endMs - sungUntil > minimumMs) {
    gaps.push({startMs: sungUntil, endMs});
  }
  return gaps;
}

export function findMusicGap(gaps: MusicGap[], positionMs: number): MusicGap | null {
  let lo = 0, hi = gaps.length;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (gaps[mid]!.startMs <= positionMs) lo = mid + 1;
    else hi = mid;
  }
  const gap = gaps[lo - 1];
  return gap && (gap.endMs === null || positionMs < gap.endMs) ? gap : null;
}

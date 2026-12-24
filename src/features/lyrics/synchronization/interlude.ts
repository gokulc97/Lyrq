import type {LyricLine, LyricsDocument} from '../models/lyrics';

// Do not treat a lyric surrounded by musical notes as a silent cue.
const marker = /^[\s♪♫♬♩🎵🎶\uFE0F.…•–—-]*$|^\s*[\[(]?\s*(?:instrumental|interlude)\s*[\])]?\s*$/iu;

export function isInterlude(line: Pick<LyricLine, 'text' | 'isInstrumental'>): boolean {
  return Boolean(line.isInstrumental) || marker.test(line.text);
}

// Match OrbitTimeline. Leave breaths between phrases undisturbed.
export function inVocalGap(end: number, next: number | undefined, position: number): boolean {
  return next === undefined
    ? position >= end + 180
    : next - end > 850 && position >= end + 120 && position < next;
}

export function showInterlude(doc: LyricsDocument | null, index: number, position: number): boolean {
  if (!doc?.lines.length || doc.syncLevel === 'plain') return false;
  if (index < 0) return position < doc.lines[0]!.startTimeMs;
  const line = doc.lines[index];
  return !!line && (isInterlude(line) ||
    inVocalGap(line.endTimeMs, doc.lines[index + 1]?.startTimeMs, position));
}

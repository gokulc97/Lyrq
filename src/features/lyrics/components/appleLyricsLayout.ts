import {LyricLine} from '../models/lyrics';

type Side = 'left' | 'right';
const opposite = (side: Side): Side => side === 'left' ? 'right' : 'left';

// Resolve once per song, independent of playhead, timing mode or measured line wraps.
export function appleLyricSides(lines: LyricLine[], lead: Side = 'left'): Side[] {
  const singers = new Map<string, Side>();
  let side = lead;
  let phraseStart = 0;
  let phraseLength = 0;
  let afterBreak = false;
  const tagged = lines.some(line => line.speakerId || line.textAlign);

  return lines.map((line, index) => {
    if (line.isInstrumental) {
      afterBreak = true;
      return side;
    }
    const speaker = line.speakerId?.trim();
    if (line.textAlign) {
      if (speaker) singers.set(speaker, line.textAlign);
      side = line.textAlign;
      return side;
    }
    if (speaker) {
      let assigned = singers.get(speaker);
      if (!assigned) {
        assigned = line.isBackgroundVocal || singers.size % 2 === 1 ? opposite(lead) : lead;
        singers.set(speaker, assigned);
      }
      if (!line.isBackgroundVocal) side = assigned;
      return assigned;
    }
    if (line.isBackgroundVocal || /^\s*[(（].+[)）]\s*$/u.test(line.text)) return opposite(side);
    if (tagged) return side;

    // Untagged LRC has no singer identities. Break at rests or short replies,
    // and keep the rest of a phrase together for up to four lines.
    const previous = lines[index - 1];
    const pause = previous && (line.startTimeMs - previous.endTimeMs >= 1100 ||
      line.startTimeMs - previous.startTimeMs >= 6500);
    const reply = line.text.trim().split(/\s+/).length <= 3 &&
      line.endTimeMs - line.startTimeMs > 0 && line.endTimeMs - line.startTimeMs < 1800;
    if (phraseLength && (afterBreak || pause || phraseLength >= 4 ||
        line.startTimeMs - phraseStart >= 12500 || (reply && phraseLength >= 2))) {
      side = opposite(side);
      phraseLength = 0;
    }
    afterBreak = false;
    if (!phraseLength) phraseStart = line.startTimeMs;
    phraseLength++;
    return side;
  });
}

export function appleLyricAnchor(height: number, rowHeight = 0): number {
  // Keep the first baseline steady even when the active lyric wraps.
  return Math.max(0, Math.min(Math.max(44, height * 0.16), height - rowHeight - 12));
}

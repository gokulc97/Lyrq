import {appleLyricSides} from '../components/appleLyricsLayout';
import {buildChatConversation} from '../components/chatConversationModel';
import type {LyricLine, LyricsDocument} from '../models/lyrics';
import {isInterlude} from './interlude';
import {buildKaraokeLineSpec} from './karaokeLineSpec';
import {resolveLyricsHierarchyForDisplay} from './lyricsHierarchyResolver';

// JS and Android both index strings in UTF-16. Pack offsets and milliseconds
// once per document so a lock-screen mode change never needs a new JS request.
function packTiming(line: LyricLine, mode: 'word' | 'syllable'): number[] {
  const {ranges} = buildKaraokeLineSpec(line, mode, true);
  const packed: number[] = [];
  for (const {startChar, endChar, startMs, endMs} of ranges) {
    if (endChar > startChar && startMs >= 0 && endMs > startMs && Number.isFinite(endMs)) {
      packed.push(startChar, endChar, Math.round(startMs), Math.round(endMs));
    }
  }
  return packed;
}

export function nativeLyricsLines(doc: LyricsDocument) {
  const bubbles = buildChatConversation(doc);
  const sides = appleLyricSides(doc.lines);
  const resolved = doc.syncLevel === 'plain' ? undefined
    : resolveLyricsHierarchyForDisplay(doc, 'syllable').resolvedDoc;
  return doc.lines.map((line, i) => {
    const silent = isInterlude(line);
    const text = silent ? '♪' : line.text.trim();
    const source = resolved?.lines[i];
    const timed = !silent && source && source.text.trim() === text ? {...source, text} : undefined;
    return {
      outgoing: bubbles[i]?.side === 'right',
      appleRight: sides[i] === 'right',
      text,
      startMs: line.startTimeMs,
      endMs: line.endTimeMs,
      translation: line.translation ?? null,
      wordTiming: timed ? packTiming(timed, 'word') : undefined,
      syllableTiming: timed ? packTiming(timed, 'syllable') : undefined,
    };
  });
}

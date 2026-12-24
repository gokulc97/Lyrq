import {isInterlude} from './interlude';
import type {LyricsDisplayMode} from '@/core/types';
import type {LyricWord, LyricsDocument} from '../models/lyrics';
import {resolveLyricsHierarchyForDisplay} from './lyricsHierarchyResolver';

export interface OrbitCue {
  text: string;
  startMs: number;
  endMs: number;
  phraseStart?: boolean;
  beatsMs?: number[];
}

type Track = 'line' | 'word' | 'fisheye';
const cache = new WeakMap<LyricsDocument, Partial<Record<Track, OrbitCue[]>>>();

// Use exactly the same word boundaries for Word, Syllable and Phoneme.
// This also recovers words from multi-word provider spans and line-only LRC.
export function orbitCues(doc: LyricsDocument, mode: LyricsDisplayMode): OrbitCue[] {
  return collect(doc, mode === 'line' ? 'line' : 'word');
}

// Keep the shaped word intact, including combining marks. Only the emphasis
// changes on a syllable boundary. Both Fisheye variants share the same track.
export function fisheyeCues(doc: LyricsDocument, mode: LyricsDisplayMode): OrbitCue[] {
  return collect(doc, mode === 'line' ? 'line' : 'fisheye');
}

function collect(doc: LyricsDocument, level: Track): OrbitCue[] {
  const tracks = cache.get(doc) ?? {};
  if (tracks[level]) return tracks[level]!;
  const cues: OrbitCue[] = [];
  const {resolvedDoc} = resolveLyricsHierarchyForDisplay(doc, level === 'fisheye' ? 'syllable' : level);
  if (resolvedDoc && doc.syncLevel !== 'plain') {
    for (const line of resolvedDoc.lines) {
      const silent = isInterlude(line);
      const parts: LyricWord[] = level !== 'line' && !silent && line.words?.length
        ? line.words : [line];
      let first = true;
      for (const part of parts) {
        const text = silent && !/[♪♫♬♩🎵🎶]/u.test(part.text) ? '♪' : part.text.trim();
        if (!text || !Number.isFinite(part.startTimeMs) || !Number.isFinite(part.endTimeMs) ||
            part.endTimeMs <= Math.max(0, part.startTimeMs)) continue;
        const cue: OrbitCue = {text, startMs: Math.max(0, part.startTimeMs), endMs: part.endTimeMs};
        if (level === 'fisheye') {
          if (first) cue.phraseStart = true;
          const beats = part.syllables?.slice(1).map(s => s.startTimeMs)
            .filter(ms => ms > cue.startMs && ms < cue.endMs);
          if (beats?.length) cue.beatsMs = beats;
        }
        cues.push(cue);
        first = false;
      }
    }
  }
  // Duet and backing-vocal spans can overlap the next line.
  cues.sort((a, b) => a.startMs - b.startMs);
  tracks[level] = cues;
  cache.set(doc, tracks);
  return cues;
}

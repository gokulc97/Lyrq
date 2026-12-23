import type {LyricsDisplayMode} from '@/core/types';
import type {LyricsDocument} from '../models/lyrics';
import {resolveLyricsHierarchyForDisplay} from './lyricsHierarchyResolver';

export interface OrbitCue {
  text: string;
  startMs: number;
  endMs: number;
}

const cache = new WeakMap<LyricsDocument, Partial<Record<'line' | 'word', OrbitCue[]>>>();

// Use exactly the same word boundaries for Word, Syllable and Phoneme.
// This also recovers words from multi-word provider spans and line-only LRC.
export function orbitCues(doc: LyricsDocument, mode: LyricsDisplayMode): OrbitCue[] {
  const level = mode === 'line' ? 'line' : 'word';
  const tracks = cache.get(doc) ?? {};
  if (tracks[level]) return tracks[level]!;
  const cues: OrbitCue[] = [];
  const {resolvedDoc} = resolveLyricsHierarchyForDisplay(doc, level);
  if (resolvedDoc && doc.syncLevel !== 'plain') {
    for (const line of resolvedDoc.lines) {
      const parts = level === 'word' && !line.isInstrumental && line.words?.length
        ? line.words : [line];
      for (const part of parts) {
        const text = part.text.trim();
        if (!text || !Number.isFinite(part.startTimeMs) || !Number.isFinite(part.endTimeMs) ||
            part.endTimeMs <= Math.max(0, part.startTimeMs)) continue;
        cues.push({text, startMs: Math.max(0, part.startTimeMs), endMs: part.endTimeMs});
      }
    }
  }
  // Duet and backing-vocal spans can overlap the next line.
  cues.sort((a, b) => a.startMs - b.startMs);
  tracks[level] = cues;
  cache.set(doc, tracks);
  return cues;
}

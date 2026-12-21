import {detectLyricsLanguage, syllabifyWord} from '@/core/utils/syllabifier';
import {LyricLine, LyricsDocument} from '../models/lyrics';
import {validateLyricsAlignment} from './lyricsAlignmentValidator';

export interface ForcedAlignmentRequest {
  audioUri: string; // Must be user-provided or legitimately owned local audio
  plainLyrics: string;
  language: string;
  backendUrl: string;
  apiKey?: string;
}

/**
 * Optional backend AI forced-alignment pipeline compatible with ELYSY / WhisperX + Demucs + wav2vec2 / MFA.
 * Never extracts protected audio from Spotify or Apple Music; operates strictly on user-owned audio.
 */
export async function requestForcedAlignment(
  req: ForcedAlignmentRequest,
  signal?: AbortSignal,
): Promise<{lines: LyricLine[]; syncLevel: 'syllable' | 'word'} | null> {
  if (!req.backendUrl || !req.audioUri || !req.plainLyrics) return null;

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    Accept: 'application/json',
  };
  if (req.apiKey) headers.Authorization = `Bearer ${req.apiKey}`;

  const res = await fetch(`${req.backendUrl.replace(/\/+$/, '')}/align`, {
    method: 'POST',
    headers,
    body: JSON.stringify({
      audioUri: req.audioUri,
      lyrics: req.plainLyrics,
      language: req.language || detectLyricsLanguage(req.plainLyrics),
      enableVocalSeparation: true, // Demucs
      granularity: 'syllable',
    }),
    signal,
  });

  if (!res.ok) return null;
  const payload = (await res.json()) as {
    syncLevel?: 'syllable' | 'word';
    lines?: LyricLine[];
  };
  if (!payload.lines || payload.lines.length === 0) return null;

  const lang = req.language || detectLyricsLanguage(req.plainLyrics);
  // Attach structural language-aware syllabification metadata without inventing missing timestamps
  const enrichedLines = payload.lines.map((line, lIdx) => ({
    ...line,
    index: lIdx,
    words: line.words?.map((w, wIdx) => ({
      ...w,
      id: w.id ?? `aw_${lIdx}_${wIdx}`,
      syllables: w.syllables?.map((s, sIdx) => ({
        ...s,
        id: s.id ?? `as_${lIdx}_${wIdx}_${sIdx}`,
        source: s.source ?? ('aligned' as const),
      })),
    })),
  }));

  const docCheck = validateLyricsAlignment({
    id: 'alignment-check',
    title: '',
    artist: '',
    durationMs: 0,
    provider: 'alignment',
    syncLevel: payload.syncLevel ?? 'word',
    timingSource: 'aligned',
    language: lang,
    confidence: 0.85,
    plainLyrics: req.plainLyrics,
    lines: enrichedLines,
    retrievedAt: Date.now(),
  });

  if (!docCheck.valid) return null;

  return {
    syncLevel:
      docCheck.validatedSyncLevel === 'syllable' || docCheck.validatedSyncLevel === 'word'
        ? docCheck.validatedSyncLevel
        : 'word',
    lines: docCheck.sanitizedLines,
  };
}

/**
 * Helper to segment a line's words into language-aware phonological syllables
 * for alignment prep or structural display (without inventing timing).
 */
export function getLanguageAwareSyllableStructure(text: string, language?: string): string[][] {
  const lang = language || detectLyricsLanguage(text);
  return text
    .split(/\s+/)
    .filter(Boolean)
    .map(word => syllabifyWord(word, lang));
}

export function hasRealSyllableTiming(doc: LyricsDocument | null): boolean {
  if (!doc || (doc.syncLevel !== 'syllable' && doc.syncLevel !== 'character')) return false;
  return doc.lines.some(line => line.words?.some(w => (w.syllables?.length ?? 0) > 0));
}

import {detectLyricsLanguage} from '@/core/utils/syllabifier';
import {
  CanonicalLine,
  CanonicalLyricsDocument,
  createStableId,
} from '../canonical/canonicalSchema';

export interface CreateManualLyricsInput {
  title: string;
  artist: string;
  album?: string;
  language?: string;
  durationMs?: number;
  isrc?: string;
  lyricsText: string;
}

export const lyricsDocumentService = {
  createManualDocument(input: CreateManualLyricsInput): CanonicalLyricsDocument {
    const nowIso = new Date().toISOString();
    const rawLines = input.lyricsText
      .split(/\r?\n/)
      .map(l => l.trim())
      .filter(Boolean);

    const detectedLang = input.language?.trim() || detectLyricsLanguage(input.lyricsText);

    const lines: CanonicalLine[] = rawLines.map((text, idx) => ({
      id: createStableId('line'),
      sequence: idx + 1,
      text,
      startMs: 0,
      endMs: 0,
      timingOrigin: 'none',
      confidence: null,
      words: [],
    }));

    return {
      schemaVersion: '1.0.0',
      documentId: createStableId('doc'),
      metadata: {
        title: input.title.trim() || 'Untitled',
        artist: input.artist.trim() || 'Unknown Artist',
        album: input.album?.trim() || undefined,
        language: detectedLang,
        durationMs: Math.max(0, Math.round(input.durationMs ?? 0)),
        isrc: input.isrc?.trim() || undefined,
        provider: 'manual',
        sourceType: 'created',
        createdAt: nowIso,
        updatedAt: nowIso,
      },
      sync: {
        status: 'not_synchronized',
        granularity: 'none',
        timingSource: 'none',
        offsetMs: 0,
        alignmentMethod: 'manual',
        confidence: null,
      },
      tracks: [
        {
          id: createStableId('trk'),
          trackType: 'main',
          speakerId: 'lead',
          lines,
        },
      ],
      processing: {
        manualCorrectionsCount: 0,
        validationWarnings: [],
      },
    };
  },
};

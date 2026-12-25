import {
  LyricLine,
  LyricPhoneme,
  LyricsDocument,
  LyricSyllable,
  LyricWord,
  SyncLevel,
} from '../models/lyrics';
import {
  CanonicalLine,
  CanonicalLyricsDocument,
  CanonicalPhoneme,
  CanonicalSyllable,
  CanonicalTrack,
  CanonicalWord,
  createStableId,
  SyncGranularity,
  SyncStatus,
  TimingOrigin,
} from './canonicalSchema';
import {validateCanonicalDocument} from './lyricsJsonValidator';

export function computeSyncStatus(doc: CanonicalLyricsDocument): {
  status: SyncStatus;
  granularity: SyncGranularity;
  timingSource: TimingOrigin;
} {
  const lines = doc.tracks.flatMap(t => t.lines);
  if (lines.length === 0) {
    return {status: 'not_synchronized', granularity: 'none', timingSource: 'none'};
  }

  const allWords = lines.flatMap(l => l.words);
  const allSyllables = allWords.flatMap(w => w.syllables);
  const allPhonemes = allSyllables.flatMap(s => s.phonemes);

  const hasVerifiedPhonemes =
    allPhonemes.length > 0 && allPhonemes.every(p => p.timingOrigin === 'manually_verified' || p.timingOrigin === 'provider');
  const hasEstimatedPhonemes = allPhonemes.length > 0;

  const hasVerifiedSyllables =
    allSyllables.length > 0 && allSyllables.every(s => s.timingOrigin === 'manually_verified' || s.timingOrigin === 'provider');
  const hasEstimatedSyllables = allSyllables.length > 0;

  const hasVerifiedWords =
    allWords.length > 0 && allWords.every(w => w.timingOrigin === 'manually_verified' || w.timingOrigin === 'provider');
  const hasEstimatedWords = allWords.length > 0;

  const hasSyncedLines = lines.some(l => l.endMs > l.startMs && l.timingOrigin !== 'none');

  if (hasVerifiedPhonemes && hasVerifiedSyllables && hasVerifiedWords) {
    return {status: 'fully_verified', granularity: 'phoneme', timingSource: 'manually_verified'};
  }
  if (hasVerifiedPhonemes) {
    return {status: 'phoneme_verified', granularity: 'phoneme', timingSource: 'manually_verified'};
  }
  if (hasEstimatedPhonemes) {
    return {status: 'phoneme_estimated', granularity: 'phoneme', timingSource: 'estimated'};
  }
  if (hasVerifiedSyllables) {
    return {
      status: 'syllable_verified',
      granularity: 'syllable',
      timingSource: allSyllables.some(s => s.timingOrigin === 'manually_verified')
        ? 'manually_verified'
        : 'provider',
    };
  }
  if (hasEstimatedSyllables) {
    return {status: 'syllable_estimated', granularity: 'syllable', timingSource: 'estimated'};
  }
  if (hasVerifiedWords) {
    return {
      status: 'word_verified',
      granularity: 'word',
      timingSource: allWords.some(w => w.timingOrigin === 'manually_verified')
        ? 'manually_verified'
        : 'provider',
    };
  }
  if (hasEstimatedWords) {
    return {status: 'word_estimated', granularity: 'word', timingSource: 'estimated'};
  }
  if (hasSyncedLines) {
    return {
      status: 'line_synchronized',
      granularity: 'line',
      timingSource: lines.some(l => l.timingOrigin === 'manually_verified')
        ? 'manually_verified'
        : 'provider',
    };
  }

  return {status: 'not_synchronized', granularity: 'none', timingSource: 'none'};
}

export function fromLyricsDocumentToCanonical(
  doc: LyricsDocument,
  sourceType: 'downloaded' | 'created' | 'imported' = 'downloaded',
): CanonicalLyricsDocument {
  if (doc.canonicalSource) {
    return doc.canonicalSource;
  }

  const nowIso = new Date().toISOString();
  const origin: TimingOrigin =
    doc.timingSource === 'native'
      ? 'provider'
      : doc.timingSource === 'aligned'
      ? 'aligned'
      : doc.timingSource === 'estimated'
      ? 'estimated'
      : 'none';
  const originalOrigin: TimingOrigin =
    doc.originalTimingSource === 'native'
      ? 'provider'
      : doc.originalTimingSource === 'aligned'
      ? 'aligned'
      : doc.originalTimingSource === 'estimated'
      ? 'estimated'
      : origin;

  const lines: CanonicalLine[] = doc.lines.map((line, lIdx) => {
    const words: CanonicalWord[] = (line.words ?? []).map((w, wIdx) => {
      const syllables: CanonicalSyllable[] = (w.syllables ?? []).map((s, sIdx) => ({
        id: s.id ?? createStableId('syl'),
        sequence: sIdx + 1,
        text: s.text,
        startMs: Math.max(0, Math.round(s.startTimeMs)),
        endMs: Math.max(0, Math.round(s.endTimeMs)),
        stress: 'none',
        timingOrigin:
          s.timingOrigin ??
          (s.source === 'native' ? 'provider' : s.source === 'aligned' ? 'aligned' : origin),
        confidence: s.confidence ?? null,
        needsReview: s.needsReview,
        phonemes: (s.phonemes ?? []).map((p, pIdx) => ({
          id: p.id ?? createStableId('phn'),
          sequence: pIdx + 1,
          symbol: p.symbol,
          ipa: p.ipa,
          type: p.type,
          startMs: Math.max(0, Math.round(p.startTimeMs)),
          endMs: Math.max(0, Math.round(p.endTimeMs)),
          timingOrigin: p.timingOrigin ?? origin,
          confidence: p.confidence ?? null,
          needsReview: p.needsReview,
        })),
      }));

      return {
        id: w.id ?? createStableId('wrd'),
        sequence: wIdx + 1,
        text: w.text,
        startMs: Math.max(0, Math.round(w.startTimeMs)),
        endMs: Math.max(0, Math.round(w.endTimeMs)),
        timingOrigin: w.timingOrigin ?? origin,
        confidence: w.confidence !== undefined ? w.confidence : (doc.alignmentConfidence ?? doc.confidence ?? null),
        needsReview: w.needsReview,
        syllables,
      };
    });

    const lineOrigin: TimingOrigin =
      line.timingOrigin ?? (line.endTimeMs > line.startTimeMs && doc.syncLevel !== 'plain' ? origin : 'none');

    return {
      id: line.id ?? createStableId('line'),
      sequence: lIdx + 1,
      text: line.text,
      startMs: Math.max(0, Math.round(line.startTimeMs)),
      endMs: Math.max(0, Math.round(line.endTimeMs)),
      timingOrigin: lineOrigin,
      confidence: line.confidence ?? doc.confidence ?? null,
      isInstrumental: line.isInstrumental,
      isBackgroundVocal: line.isBackgroundVocal,
      speakerId: line.speakerId,
      textAlign: line.textAlign,
      translation: line.translation,
      romanized: line.romanized,
      words,
    };
  });

  const mainTrack: CanonicalTrack = {
    id: createStableId('trk'),
    trackType: 'main',
    speakerId: 'lead',
    lines,
  };

  const canonical: CanonicalLyricsDocument = {
    schemaVersion: '1.0.0',
    documentId: doc.id.startsWith('doc_') ? doc.id : createStableId('doc'),
    metadata: {
      title: doc.title,
      artist: doc.artist,
      album: doc.album,
      language: doc.language || 'en',
      durationMs: Math.max(0, Math.round(doc.durationMs)),
      provider: doc.provider,
      sourceType,
      sourceTrackId: doc.sourceTrackId ?? doc.id,
      sourceUrl: doc.sourceUrl,
      originalFormat: doc.originalFormat,
      documentVersion: doc.documentVersion ?? 1,
      createdAt: doc.retrievedAt ? new Date(doc.retrievedAt).toISOString() : nowIso,
      updatedAt: doc.updatedAt ? new Date(doc.updatedAt).toISOString() : nowIso,
    },
    sync: {
      status: 'not_synchronized',
      granularity: 'none',
      timingSource: origin,
      offsetMs: doc.syncOffsetMs ?? 0,
      alignmentMethod: doc.provider,
      confidence: doc.confidence ?? null,
    },
    tracks: [mainTrack],
    processing: {
      manualCorrectionsCount: 0,
      documentVersion: doc.documentVersion ?? 1,
      validationWarnings: [],
      originalImportedSnapshot: {
        provider: doc.provider,
        capturedAt: doc.retrievedAt ? new Date(doc.retrievedAt).toISOString() : nowIso,
        syncLevel: doc.originalSyncLevel ?? doc.syncLevel,
        timingSource: originalOrigin,
        sourceTrackId: doc.sourceTrackId ?? doc.id,
        sourceUrl: doc.sourceUrl,
        originalFormat: doc.originalFormat,
        rawSourceContent:
          doc.rawSyncedLyrics ?? (doc.syncLevel === 'plain' && doc.plainLyrics ? doc.plainLyrics : undefined),
        language: doc.language || 'en',
        tracks: JSON.parse(JSON.stringify([mainTrack])) as CanonicalTrack[],
      },
    },
  };

  const statusInfo = computeSyncStatus(canonical);
  canonical.sync.status = statusInfo.status;
  canonical.sync.granularity = statusInfo.granularity;
  canonical.sync.timingSource = statusInfo.timingSource;

  const val = validateCanonicalDocument(canonical);
  canonical.processing.validationWarnings = val.warnings;
  return canonical;
}

export function fromCanonicalToLyricsDocument(canonical: CanonicalLyricsDocument): LyricsDocument {
  const mainTrack = canonical.tracks.find(t => t.trackType === 'main') ?? canonical.tracks[0];
  const rawLines = mainTrack?.lines ?? [];

  const lines: LyricLine[] = rawLines.map((l, lIdx) => {
    const words: LyricWord[] | undefined =
      l.words.length > 0
        ? l.words.map(w => {
            const syllables: LyricSyllable[] | undefined =
              w.syllables.length > 0
                ? w.syllables.map(s => {
                    const phonemes: LyricPhoneme[] | undefined =
                      s.phonemes.length > 0
                        ? s.phonemes.map(p => ({
                            id: p.id,
                            symbol: p.symbol,
                            ipa: p.ipa,
                            type: p.type,
                            startTimeMs: p.startMs,
                            endTimeMs: p.endMs,
                            timingOrigin: p.timingOrigin,
                            confidence: p.confidence,
                            needsReview: p.needsReview,
                          }))
                        : undefined;
                    return {
                      id: s.id,
                      text: s.text,
                      startTimeMs: s.startMs,
                      endTimeMs: s.endMs,
                      confidence: s.confidence,
                      source:
                        s.timingOrigin === 'provider' || s.timingOrigin === 'manually_verified'
                          ? 'native'
                          : s.timingOrigin === 'aligned'
                          ? 'aligned'
                          : 'estimated',
                      timingOrigin: s.timingOrigin,
                      needsReview: s.needsReview,
                      phonemes,
                    };
                  })
                : undefined;

            return {
              id: w.id,
              text: w.text,
              startTimeMs: w.startMs,
              endTimeMs: w.endMs,
              timingOrigin: w.timingOrigin,
              confidence: w.confidence,
              needsReview: w.needsReview,
              syllables,
            };
          })
        : undefined;

    return {
      id: l.id,
      index: lIdx,
      text: l.text,
      startTimeMs: l.startMs,
      endTimeMs: l.endMs,
      timingOrigin: l.timingOrigin,
      confidence: l.confidence ?? undefined,
      isInstrumental: l.isInstrumental,
      isBackgroundVocal: l.isBackgroundVocal,
      speakerId: l.speakerId,
      textAlign: l.textAlign,
      translation: l.translation,
      romanized: l.romanized,
      words,
    };
  });

  const syncLevel: SyncLevel =
    canonical.sync.granularity === 'phoneme'
      ? 'phoneme'
      : canonical.sync.granularity === 'syllable'
      ? 'syllable'
      : canonical.sync.granularity === 'word'
      ? 'word'
      : canonical.sync.granularity === 'line'
      ? 'line'
      : 'plain';

  const snap = canonical.processing.originalImportedSnapshot;
  const mapOrigin = (orig?: TimingOrigin) =>
    orig === 'provider' || orig === 'manually_verified'
      ? 'native'
      : orig === 'aligned'
      ? 'aligned'
      : orig === 'estimated'
      ? 'estimated'
      : 'none';

  return {
    id: canonical.documentId,
    trackId: mainTrack?.id,
    sourceTrackId: canonical.metadata.sourceTrackId ?? snap?.sourceTrackId,
    sourceUrl: canonical.metadata.sourceUrl ?? snap?.sourceUrl,
    originalFormat: canonical.metadata.originalFormat ?? snap?.originalFormat,
    originalSyncLevel: snap?.syncLevel ?? syncLevel,
    originalTimingSource: snap ? mapOrigin(snap.timingSource) : mapOrigin(canonical.sync.timingSource),
    documentVersion: canonical.metadata.documentVersion ?? canonical.processing.documentVersion ?? 1,
    updatedAt: Date.parse(canonical.metadata.updatedAt) || Date.now(),
    title: canonical.metadata.title,
    artist: canonical.metadata.artist,
    album: canonical.metadata.album,
    durationMs: canonical.metadata.durationMs,
    provider: snap?.provider ?? canonical.metadata.provider,
    syncLevel,
    timingSource: mapOrigin(canonical.sync.timingSource),
    language: canonical.metadata.language,
    confidence: canonical.sync.confidence ?? 0.9,
    plainLyrics: rawLines.map(l => l.text).join('\n'),
    rawSyncedLyrics: snap?.rawSourceContent,
    lines,
    syncOffsetMs: canonical.sync.offsetMs,
    retrievedAt: Date.parse(snap?.capturedAt ?? canonical.metadata.createdAt) || Date.now(),
    canonicalSource: canonical,
  };
}

export function parseCanonicalLyricsJson(jsonString: string): CanonicalLyricsDocument {
  const parsed = JSON.parse(jsonString) as Partial<CanonicalLyricsDocument>;
  if (!parsed || typeof parsed !== 'object') {
    throw new Error('Invalid JSON object');
  }
  if (!parsed.schemaVersion || !parsed.documentId || !parsed.metadata || !Array.isArray(parsed.tracks)) {
    throw new Error('Missing required Canonical Lyrics JSON fields (schemaVersion, documentId, metadata, tracks)');
  }

  // Normalize missing optional containers while preserving IDs and values
  const normalized: CanonicalLyricsDocument = {
    schemaVersion: '1.0.0',
    documentId: String(parsed.documentId),
    metadata: {
      title: String(parsed.metadata.title ?? 'Untitled'),
      artist: String(parsed.metadata.artist ?? 'Unknown Artist'),
      album: parsed.metadata.album,
      language: String(parsed.metadata.language ?? 'en'),
      durationMs: Number(parsed.metadata.durationMs ?? 0),
      isrc: parsed.metadata.isrc,
      provider: String(parsed.metadata.provider ?? 'manual'),
      sourceType: parsed.metadata.sourceType ?? 'imported',
      autoDownloaded:
        typeof parsed.metadata.autoDownloaded === 'boolean'
          ? parsed.metadata.autoDownloaded
          : undefined,
      userSelected:
        typeof parsed.metadata.userSelected === 'boolean'
          ? parsed.metadata.userSelected
          : undefined,
      sourceTrackId: parsed.metadata.sourceTrackId,
      sourceUrl: parsed.metadata.sourceUrl,
      originalFormat: parsed.metadata.originalFormat,
      documentVersion: parsed.metadata.documentVersion ?? 1,
      audioReference: parsed.metadata.audioReference,
      pronunciationSystem: parsed.metadata.pronunciationSystem,
      createdAt: parsed.metadata.createdAt ?? new Date().toISOString(),
      updatedAt: parsed.metadata.updatedAt ?? new Date().toISOString(),
    },
    sync: parsed.sync ?? {
      status: 'not_synchronized',
      granularity: 'none',
      timingSource: 'none',
      offsetMs: 0,
      alignmentMethod: 'manual',
      confidence: null,
    },
    tracks: parsed.tracks.map(t => ({
      id: t.id || createStableId('trk'),
      trackType: t.trackType ?? 'main',
      speakerId: t.speakerId ?? 'lead',
      lines: (t.lines ?? []).map((l, lIdx) => ({
        id: l.id || createStableId('line'),
        sequence: l.sequence ?? lIdx + 1,
        text: String(l.text ?? ''),
        startMs: Number(l.startMs ?? 0),
        endMs: Number(l.endMs ?? 0),
        timingOrigin: l.timingOrigin ?? 'none',
        confidence: l.confidence ?? null,
        isInstrumental: l.isInstrumental,
        isBackgroundVocal: l.isBackgroundVocal,
        speakerId: l.speakerId,
        textAlign: l.textAlign,
        translation: l.translation,
        romanized: l.romanized,
        words: (l.words ?? []).map((w, wIdx) => ({
          id: w.id || createStableId('wrd'),
          sequence: w.sequence ?? wIdx + 1,
          text: String(w.text ?? ''),
          startMs: Number(w.startMs ?? 0),
          endMs: Number(w.endMs ?? 0),
          timingOrigin: w.timingOrigin ?? 'none',
          confidence: w.confidence ?? null,
          syllables: (w.syllables ?? []).map((s, sIdx) => ({
            id: s.id || createStableId('syl'),
            sequence: s.sequence ?? sIdx + 1,
            text: String(s.text ?? ''),
            startMs: Number(s.startMs ?? 0),
            endMs: Number(s.endMs ?? 0),
            stress: s.stress ?? 'none',
            timingOrigin: s.timingOrigin ?? 'none',
            confidence: s.confidence ?? null,
            phonemes: (s.phonemes ?? []).map((p, pIdx): CanonicalPhoneme => ({
              id: p.id || createStableId('phn'),
              sequence: p.sequence ?? pIdx + 1,
              symbol: String(p.symbol ?? ''),
              ipa: String(p.ipa ?? p.symbol ?? ''),
              type: p.type ?? 'consonant',
              startMs: Number(p.startMs ?? 0),
              endMs: Number(p.endMs ?? 0),
              timingOrigin: p.timingOrigin ?? 'none',
              confidence: p.confidence ?? null,
            })),
          })),
        })),
      })),
    })),
    processing: parsed.processing ?? {
      manualCorrectionsCount: 0,
      validationWarnings: [],
    },
  };

  return normalized;
}

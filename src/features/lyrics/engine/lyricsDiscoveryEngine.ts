import {LyricsDisplayMode, SyncPreferenceMode} from '@/core/types';
import {
  detectLyricsLanguage,
  getEffectiveDocumentLanguage,
  normalizeLanguageCode,
} from '@/core/utils/syllabifier';
import {lyricsCacheRepository} from '@/database/repositories/LyricsCacheRepository';
import {fromLyricsDocumentToCanonical} from '../canonical/lyricsJsonParser';
import {getEffectiveSourceSyncLevel} from '../services/trackSessionMatcher';
import {
  LyricsDocument,
  LyricsProviderCandidate,
  LyricsSearchQuery,
  SyncLevel,
} from '../models/lyrics';
import {CustomProvider} from '../providers/CustomProvider';
import {EmbeddedLyricsProvider} from '../providers/EmbeddedLyricsProvider';
import {GeniusProvider} from '../providers/GeniusProvider';
import {ILyricsProvider} from '../providers/ILyricsProvider';
import {LiriQoProvider} from '../providers/LiriQoProvider';
import {LrclibProvider} from '../providers/LrclibProvider';
import {LyricsOvhProvider} from '../providers/LyricsOvhProvider';
import {NeteaseProvider} from '../providers/NeteaseProvider';
import {buildLyrqPhonemeDownloadDocument} from '../services/lyricsPhonemeExportConverter';
import {parseLrc, parsePlainLyrics} from './lrcParser';
import {validateLyricsAlignment} from './lyricsAlignmentValidator';
import {scoreLyricsCandidate} from './lyricsMatcher';
import {parseTtml} from './ttmlParser';
import {parseYrc} from './yrcParser';

export const SYNC_PRIORITY: Record<SyncLevel, number> = {
  phoneme: 6,
  syllable: 5,
  character: 4,
  word: 3,
  line: 2,
  plain: 1,
};

const PROVIDER_TIMEOUT_MS = 10000;

export interface DiscoveryOptions {
  bypassCache?: boolean;
  onProgress?: (doc: LyricsDocument) => void;
  signal?: AbortSignal;
  autoSelectBestSync?: boolean;
  preferredSyncMode?: SyncPreferenceMode;
  preferredLanguage?: string;
  autoConvertToPhoneme?: boolean;
}

export interface DiscoveryResult {
  document: LyricsDocument | null;
  documentsByLanguage?: Record<string, LyricsDocument>;
  fromCache: boolean;
  candidatesChecked: number;
  error?: string;
}

function compareDiscoveryDocs(
  a: LyricsDocument,
  b: LyricsDocument,
  autoSelectBest: boolean,
  preferredMode: SyncPreferenceMode,
): number {
  if (autoSelectBest || preferredMode === 'auto_best') {
    const sDiff = SYNC_PRIORITY[b.syncLevel] - SYNC_PRIORITY[a.syncLevel];
    if (sDiff !== 0) return sDiff;
  } else {
    const targetRank = SYNC_PRIORITY[preferredMode as SyncLevel] ?? 3;
    const distA = Math.abs(SYNC_PRIORITY[a.syncLevel] - targetRank);
    const distB = Math.abs(SYNC_PRIORITY[b.syncLevel] - targetRank);
    if (distA !== distB) return distA - distB;
  }
  const srcA = a.timingSource === 'native' ? 2 : a.timingSource === 'aligned' ? 1 : 0;
  const srcB = b.timingSource === 'native' ? 2 : b.timingSource === 'aligned' ? 1 : 0;
  if (srcA !== srcB) return srcB - srcA;
  return b.confidence - a.confidence;
}

export function resolveEffectiveDisplayMode(
  doc: LyricsDocument | null,
  preferredMode: SyncPreferenceMode,
): LyricsDisplayMode {
  if (preferredMode !== 'auto_best') {
    return preferredMode === 'phoneme' ? 'syllable' : preferredMode;
  }
  if (!doc) return 'word';
  switch (getEffectiveSourceSyncLevel(doc)) {
    case 'phoneme':
    case 'syllable':
    case 'character':
      return 'syllable';
    case 'word':
      return 'word';
    case 'line':
    case 'plain':
    default:
      return 'line';
  }
}

export function applyAutoPhonemeEnrichment(doc: LyricsDocument): LyricsDocument {
  try {
    const baseCanonical = doc.canonicalSource ?? fromLyricsDocumentToCanonical(doc, 'downloaded');
    const phonemeCanonical = buildLyrqPhonemeDownloadDocument(doc, baseCanonical);
    return {
      ...doc,
      canonicalSource: phonemeCanonical,
    };
  } catch {
    return doc;
  }
}

/**
 * Multi-provider lyrics discovery engine.
 * Searches all configured providers concurrently, parses TTML / YRC / ELRC / YAML / LRC / Plain,
 * validates timing alignment, and selects the richest sync file:
 *   phoneme > syllable > character > word > line > plain
 */
export class LyricsDiscoveryEngine {
  readonly embeddedProvider = new EmbeddedLyricsProvider();
  readonly liriqoProvider = new LiriQoProvider();
  readonly customProvider = new CustomProvider();
  readonly lrclibProvider = new LrclibProvider();
  readonly neteaseProvider = new NeteaseProvider();
  readonly lyricsOvhProvider = new LyricsOvhProvider();
  readonly geniusProvider = new GeniusProvider();

  private getProviders(): ILyricsProvider[] {
    return [
      this.embeddedProvider,
      this.liriqoProvider,
      this.customProvider,
      this.lrclibProvider,
      this.neteaseProvider,
      this.lyricsOvhProvider,
      this.geniusProvider,
    ]
      .filter(p => p.isConfigured())
      .sort((a, b) => a.priority - b.priority);
  }

  async discover(
    query: LyricsSearchQuery,
    options: DiscoveryOptions = {},
  ): Promise<DiscoveryResult> {
    if (!query.title.trim() || !query.artist.trim()) {
      return {document: null, documentsByLanguage: {}, fromCache: false, candidatesChecked: 0};
    }

    const cancelled: DiscoveryResult = {
      document: null,
      documentsByLanguage: {},
      fromCache: false,
      candidatesChecked: 0,
    };
    if (options.signal?.aborted) return cancelled;

    const autoSelectBest = options.autoSelectBestSync ?? true;
    const preferredMode = options.preferredSyncMode ?? 'auto_best';
    const prefLang = normalizeLanguageCode(options.preferredLanguage);
    const cachedByLang = options.bypassCache
      ? {}
      : lyricsCacheRepository.findBestByTrackPerLanguage(
          query.artist, query.title, query.album, query.durationMs,
        );
    const cachedDocs = Object.values(cachedByLang).filter(
      d => d.lines.length > 0 && scoreLyricsCandidate(query, d).accepted,
    );
    cachedDocs.sort((a, b) => compareDiscoveryDocs(a, b, autoSelectBest, preferredMode));
    const cachedPreferred =
      prefLang && prefLang !== 'und'
        ? cachedDocs.find(d => getEffectiveDocumentLanguage(d) === prefLang)
        : undefined;
    const cached = cachedPreferred ?? cachedDocs[0] ?? null;

    const acceptedDocs: LyricsDocument[] = [];
    let candidatesChecked = 0;
    let shownRank = 0;
    if (cached && cached.lines.length > 0) {
      // Keep offline playback immediate when all cached languages are fresh (<24h) or syllable-timed.
      const allFreshOrSyllable = cachedDocs.every(
        c =>
          SYNC_PRIORITY[c.syncLevel] >= SYNC_PRIORITY.syllable ||
          Date.now() - c.retrievedAt < 24 * 3600000,
      );
      if (allFreshOrSyllable) {
        const docsMap: Record<string, LyricsDocument> = {};
        for (const c of cachedDocs) {
          const lang = getEffectiveDocumentLanguage(c);
          docsMap[lang] = options.autoConvertToPhoneme ? applyAutoPhonemeEnrichment(c) : c;
        }
        const bestCached =
          docsMap[getEffectiveDocumentLanguage(cached)] ?? Object.values(docsMap)[0] ?? null;
        return {
          document: bestCached,
          documentsByLanguage: docsMap,
          fromCache: true,
          candidatesChecked: 0,
        };
      }
      acceptedDocs.push(...cachedDocs);
      shownRank = SYNC_PRIORITY[cached.syncLevel];
      options.onProgress?.(cached);
    }

    await Promise.allSettled(
      this.getProviders().map(async provider => {
        const candidates = await this.searchWithRetryAndTimeout(provider, query, options.signal);
        if (options.signal?.aborted) return;
        for (const candidate of candidates) {
          candidatesChecked++;
          try {
            const match = scoreLyricsCandidate(query, candidate);
            if (!match.accepted) continue;
            const doc = this.materializeAndValidate(candidate, match.score, query.durationMs ?? 0);
            if (!doc) continue;
            acceptedDocs.push(doc);
            const rank = SYNC_PRIORITY[doc.syncLevel];
            if (rank > shownRank && rank >= SYNC_PRIORITY.line) {
              shownRank = rank;
              options.onProgress?.(doc);
            }
          } catch {
            // A malformed response must not discard another provider's timed match.
          }
        }
      }),
    );
    if (options.signal?.aborted) return cancelled;
    if (!acceptedDocs.length) return {...cancelled, candidatesChecked};

    // Group accepted docs by normalized language and select the richest sync file PER language
    const docsByLangBucket = new Map<string, LyricsDocument[]>();
    for (const doc of acceptedDocs) {
      const lang = getEffectiveDocumentLanguage(doc);
      const list = docsByLangBucket.get(lang);
      if (list) list.push(doc);
      else docsByLangBucket.set(lang, [doc]);
    }

    const winnersRaw: LyricsDocument[] = [];
    const rawByLanguage: Record<string, LyricsDocument> = {};
    docsByLangBucket.forEach((group, lang) => {
      group.sort((a, b) => compareDiscoveryDocs(a, b, autoSelectBest, preferredMode));
      const top = group[0]!;
      rawByLanguage[lang] = top;
      winnersRaw.push(top);
      if (!cachedDocs.some(c => c.id === top.id)) {
        lyricsCacheRepository.save(top);
      }
    });

    winnersRaw.sort((a, b) => compareDiscoveryDocs(a, b, autoSelectBest, preferredMode));
    const bestRaw =
      (prefLang && prefLang !== 'und' ? rawByLanguage[prefLang] : undefined) ??
      winnersRaw[0]!;

    const documentsByLanguage: Record<string, LyricsDocument> = {};
    for (const [lang, rawDoc] of Object.entries(rawByLanguage)) {
      documentsByLanguage[lang] = options.autoConvertToPhoneme
        ? applyAutoPhonemeEnrichment(rawDoc)
        : rawDoc;
    }

    const best =
      documentsByLanguage[getEffectiveDocumentLanguage(bestRaw)] ??
      (options.autoConvertToPhoneme ? applyAutoPhonemeEnrichment(bestRaw) : bestRaw);

    return {
      document: best,
      documentsByLanguage,
      fromCache: Boolean(cached && bestRaw.id === cached.id),
      candidatesChecked,
    };
  }

  private async searchWithRetryAndTimeout(
    provider: ILyricsProvider,
    query: LyricsSearchQuery,
    parentSignal?: AbortSignal,
  ): Promise<LyricsProviderCandidate[]> {
    for (let attempt = 0; attempt < 2; attempt++) {
      if (parentSignal?.aborted) return [];
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), PROVIDER_TIMEOUT_MS);
      const onParentAbort = () => controller.abort();
      parentSignal?.addEventListener('abort', onParentAbort, {once: true});

      try {
        return await provider.search(query, controller.signal);
      } catch {
        if (parentSignal?.aborted || attempt === 1) return [];
      } finally {
        clearTimeout(timer);
        parentSignal?.removeEventListener('abort', onParentAbort);
      }
    }
    return [];
  }

  materializeAndValidate(
    candidate: LyricsProviderCandidate,
    confidence: number,
    fallbackDurationMs: number,
  ): LyricsDocument | null {
    const rawDoc = this.materializeRaw(candidate, confidence, fallbackDurationMs);
    if (!rawDoc || rawDoc.lines.length === 0) return null;

    if (candidate.provider === 'netease') {
      // Some synchronized files start with a timed credit roll before the first verse.
      const firstLyric = rawDoc.lines.findIndex(line =>
        !/^\s*(?:作词|作曲|编曲|制作人|混音|词|曲)\s*[:：]/u.test(line.text),
      );
      if (firstLyric < 0) return null;
      if (firstLyric > 0) rawDoc.lines = rawDoc.lines.slice(firstLyric);
    }
    const validation = validateLyricsAlignment(rawDoc);
    const translations = candidate.translationMap;
    if (translations) {
      for (const line of validation.sanitizedLines) {
        line.translation = line.translation || translations[line.startTimeMs];
      }
    }
    return {
      ...rawDoc,
      syncLevel: validation.validatedSyncLevel,
      originalSyncLevel: validation.validatedSyncLevel,
      originalTimingSource: rawDoc.timingSource ?? 'none',
      documentVersion: rawDoc.documentVersion ?? 1,
      updatedAt: rawDoc.retrievedAt,
      confidenceCategory: validation.confidenceCategory,
      alignmentConfidence: validation.alignmentConfidence,
      lines: validation.sanitizedLines,
      processingStatus: validation.issues.length > 0 ? validation.issues.join('; ') : 'Validated',
    };
  }

  private materializeRaw(
    candidate: LyricsProviderCandidate,
    confidence: number,
    fallbackDurationMs: number,
  ): LyricsDocument {
    const timingSource = candidate.timingSource ?? 'native';

    if (candidate.ttmlLyrics && candidate.ttmlLyrics.trim().length > 0) {
      const parsed = parseTtml(candidate.ttmlLyrics);
      return {
        id: candidate.id,
        sourceTrackId: candidate.sourceTrackId,
        sourceUrl: candidate.sourceUrl,
        originalFormat: candidate.originalFormat ?? 'TTML',
        title: candidate.title,
        artist: candidate.artist,
        album: candidate.album,
        durationMs: candidate.durationMs || fallbackDurationMs,
        provider: candidate.provider,
        syncLevel: parsed.syncLevel,
        timingSource,
        language: candidate.language ?? parsed.language,
        confidence,
        plainLyrics: candidate.plainLyrics || parsed.plainLyrics,
        rawSyncedLyrics: candidate.ttmlLyrics,
        lines: parsed.lines,
        isInstrumental: candidate.isInstrumental,
        retrievedAt: Date.now(),
      };
    }

    if (candidate.yrcLyrics && candidate.yrcLyrics.trim().length > 0) {
      const parsed = parseYrc(candidate.yrcLyrics);
      if (parsed.lines.length > 0) {
        return {
          id: candidate.id,
          sourceTrackId: candidate.sourceTrackId,
          sourceUrl: candidate.sourceUrl,
          originalFormat: candidate.originalFormat ?? 'YRC',
          title: candidate.title,
          artist: candidate.artist,
          album: candidate.album,
          durationMs: candidate.durationMs || fallbackDurationMs,
          provider: candidate.provider,
          syncLevel: parsed.syncLevel,
          timingSource,
          language: candidate.language ?? parsed.language,
          confidence,
          plainLyrics: candidate.plainLyrics || parsed.plainLyrics,
          rawSyncedLyrics: candidate.yrcLyrics,
          lines: parsed.lines,
          isInstrumental: candidate.isInstrumental,
          retrievedAt: Date.now(),
        };
      }
    }

    if (candidate.syllableLines && candidate.syllableLines.length > 0) {
      const plain = candidate.plainLyrics || candidate.syllableLines.map(l => l.text).join('\n');
      return {
        id: candidate.id,
        sourceTrackId: candidate.sourceTrackId,
        sourceUrl: candidate.sourceUrl,
        originalFormat: candidate.originalFormat ?? 'Structured JSON',
        title: candidate.title,
        artist: candidate.artist,
        album: candidate.album,
        durationMs: candidate.durationMs || fallbackDurationMs,
        provider: candidate.provider,
        syncLevel: candidate.syncLevel,
        timingSource,
        language: candidate.language ?? detectLyricsLanguage(plain),
        confidence,
        plainLyrics: plain,
        rawSyncedLyrics:
          candidate.rawSourcePayload ?? JSON.stringify(candidate.syllableLines, null, 2),
        lines: candidate.syllableLines,
        isInstrumental: candidate.isInstrumental,
        retrievedAt: Date.now(),
      };
    }

    if (candidate.syncedLyrics && candidate.syncedLyrics.trim().length > 0) {
      const lang = candidate.language ?? detectLyricsLanguage(candidate.syncedLyrics);
      const parsed = parseLrc(candidate.syncedLyrics, candidate.durationMs || fallbackDurationMs, lang);
      return {
        id: candidate.id,
        sourceTrackId: candidate.sourceTrackId,
        sourceUrl: candidate.sourceUrl,
        originalFormat: candidate.originalFormat ?? 'LRC',
        title: candidate.title,
        artist: candidate.artist,
        album: candidate.album,
        durationMs: candidate.durationMs || fallbackDurationMs,
        provider: candidate.provider,
        syncLevel: parsed.syncLevel,
        timingSource,
        language: lang,
        confidence,
        plainLyrics: candidate.plainLyrics || parsed.plainLyrics,
        rawSyncedLyrics: candidate.syncedLyrics,
        lines: parsed.lines,
        isInstrumental: candidate.isInstrumental,
        retrievedAt: Date.now(),
      };
    }

    const plainText = candidate.plainLyrics ?? '';
    return {
      id: candidate.id,
      sourceTrackId: candidate.sourceTrackId,
      sourceUrl: candidate.sourceUrl,
      originalFormat: candidate.originalFormat ?? 'Plain Text',
      title: candidate.title,
      artist: candidate.artist,
      album: candidate.album,
      durationMs: candidate.durationMs || fallbackDurationMs,
      provider: candidate.provider,
      syncLevel: 'plain',
      timingSource: 'none',
      language: candidate.language ?? detectLyricsLanguage(plainText),
      confidence,
      plainLyrics: plainText,
      lines: parsePlainLyrics(plainText),
      isInstrumental: candidate.isInstrumental,
      retrievedAt: Date.now(),
    };
  }
}

export const lyricsDiscoveryEngine = new LyricsDiscoveryEngine();
export const lyricsProviderManager = lyricsDiscoveryEngine;

import {extractPrimaryArtist, stripFeaturingAndTags} from '@/core/utils/textNormalize';
import {LyricSyllable, LyricWord, LyricLine, LyricsProviderCandidate, LyricsSearchQuery, SyncLevel} from '../models/lyrics';
import {ILyricsProvider} from './ILyricsProvider';

interface LiriQoSyllable {
  text: string;
  startTime: number; // seconds or ms
  endTime: number;
}

interface LiriQoLine {
  speakerId?: string;
  textAlign?: 'left' | 'right';
  isBackgroundVocal?: boolean;
  startTime: number;
  endTime: number;
  text: string;
  syllables?: LiriQoSyllable[];
  words?: LiriQoSyllable[];
  translation?: string;
  romanized?: string;
}

interface LiriQoResponse {
  provider?: string;
  trackName?: string;
  artistName?: string;
  albumName?: string;
  duration?: number;
  synced?: boolean;
  syncType?: 'syllable' | 'character' | 'word' | 'line' | 'plain';
  language?: string;
  ttml?: string;
  lrc?: string;
  plain?: string;
  primary?: {
    lines?: LiriQoLine[];
  };
}

// Match tokens to the source line even if the provider trims every syllable.
function groupLineSyllables(text: string, parts: LiriQoSyllable[], time: (n: number) => number): LyricWord[] {
  const words: LyricWord[] = [];
  const targets = text.trim().split(/\s+/);
  let current: LyricSyllable[] = [];
  let joined = '';
  for (const part of parts) {
    if (!part.text.trim()) continue;
    const target = targets[words.length];
    joined += part.text.trim();
    if (!target?.startsWith(joined)) return [];
    current.push({
      text: part.text.trim(), startTimeMs: time(part.startTime), endTimeMs: time(part.endTime),
      confidence: 1, source: 'native', timingOrigin: 'provider',
    });
    if (joined === target) {
      words.push({
        text: target, startTimeMs: current[0]!.startTimeMs,
        endTimeMs: current[current.length - 1]!.endTimeMs,
        timingOrigin: 'provider', syllables: current,
      });
      joined = '';
      current = [];
    }
  }
  return words.length === targets.length && !current.length ? words : [];
}

function toMs(val: number): number {
  // LiriQo normalized JSON typically emits seconds (float), while some adapters emit ms
  return val > 0 && val < 10_000 ? Math.round(val * 1000) : Math.round(val);
}

/**
 * Self-hosted LiriQo multi-provider adapter (https://github.com/AlFarrizi-Studio/LiriQo, MIT License).
 * Supports native syllable, word, character, and TTML lyrics when the user configures
 * their self-hosted LiriQo server URL in Music Sources.
 */
export class LiriQoProvider implements ILyricsProvider {
  readonly id = 'liriqo';
  readonly name = 'LiriQo (Multi-Provider)';
  readonly priority = 12;
  readonly requiresCredentials = false;

  private baseUrl: string | null = null;
  private apiKey: string | null = null;

  configure(baseUrl: string | null, apiKey?: string | null): void {
    this.baseUrl = baseUrl?.trim().replace(/\/+$/, '') || null;
    this.apiKey = apiKey?.trim() || null;
  }

  isConfigured(): boolean {
    return Boolean(this.baseUrl);
  }

  async search(query: LyricsSearchQuery, signal?: AbortSignal): Promise<LyricsProviderCandidate[]> {
    if (!this.baseUrl) return [];

    const cleanTitle = stripFeaturingAndTags(query.title);
    const primaryArtist = extractPrimaryArtist(query.artist);
    const params: string[] = [
      `title=${encodeURIComponent(cleanTitle || query.title)}`,
      `artist=${encodeURIComponent(primaryArtist || query.artist)}`,
    ];
    if (query.album) params.push(`album=${encodeURIComponent(query.album)}`);
    if (query.durationMs) params.push(`duration=${encodeURIComponent(String(Math.round(query.durationMs / 1000)))}`);
    if (query.isrc) params.push(`isrc=${encodeURIComponent(query.isrc)}`);

    const headers: Record<string, string> = {Accept: 'application/json'};
    if (this.apiKey) headers.Authorization = `Bearer ${this.apiKey}`;

    const queryUrl = `${this.baseUrl}/lyrics?${params.join('&')}`;
    const res = await fetch(queryUrl, {headers, signal});
    if (!res.ok) return [];

    const data = (await res.json()) as LiriQoResponse;
    const providerAttr = data.provider ? `liriqo:${data.provider}` : this.id;
    const durationMs = data.duration ? toMs(data.duration) : query.durationMs ?? 0;
    const resolvedTitle = data.trackName ?? query.title;
    const resolvedArtist = data.artistName ?? query.artist;
    const resolvedAlbum = data.albumName ?? query.album;
    const candidates: LyricsProviderCandidate[] = [];

    if (data.ttml) {
      candidates.push({
        id: `${providerAttr}:${query.artist}:${query.title}:ttml`,
        sourceUrl: this.baseUrl,
        originalFormat: 'TTML',
        title: resolvedTitle,
        artist: resolvedArtist,
        album: resolvedAlbum,
        durationMs,
        provider: providerAttr,
        syncLevel: 'syllable',
        timingSource: 'native',
        language: data.language,
        ttmlLyrics: data.ttml,
      });
    }

    const lines = data.primary?.lines ?? [];
    if (lines.length > 0) {
      // Resolve one unit for all timestamps, including the first ten seconds.
      const lastEnd = lines.reduce((max, l) => Math.max(max, l.endTime), 0);
      const scale = lastEnd >= 10000 || (durationMs && lastEnd > durationMs / 1000 + 5) ? 1 : 1000;
      const time = (n: number) => Math.round(n * scale);
      let hasSyllable = false;
      let hasWord = false;

      const mappedLines: LyricLine[] = lines.map((line, idx) => {
        const startTimeMs = time(line.startTime);
        const endTimeMs = Math.max(startTimeMs, time(line.endTime));
        const syls = line.syllables ?? [];
        const wrds = line.words ?? [];
        const base: LyricLine = {
          id: `lq_${idx}`,
          index: idx,
          text: line.text,
          startTimeMs,
          endTimeMs,
          translation: line.translation,
          romanized: line.romanized,
          speakerId: typeof line.speakerId === 'string' ? line.speakerId : undefined,
          textAlign: line.textAlign === 'right' || line.textAlign === 'left' ? line.textAlign : undefined,
          isBackgroundVocal: line.isBackgroundVocal === true,
        };

        if (syls.length > 0) {
          hasSyllable = true;
          return {
            ...base,
            confidence: 0.95,
            words: groupLineSyllables(line.text, syls, time),
          };
        }

        if (wrds.length > 0) {
          hasWord = true;
          return {
            ...base,
            confidence: 0.92,
            words: wrds.map((w, wIdx) => ({
              id: `lqw_${idx}_${wIdx}`,
              text: w.text,
              startTimeMs: time(w.startTime),
              endTimeMs: time(w.endTime),
            })),
          };
        }

        return {...base, confidence: 0.9};
      });

      const syncLevel: SyncLevel =
        data.syncType ?? (hasSyllable ? 'syllable' : hasWord ? 'word' : 'line');

      candidates.push({
        id: `${providerAttr}:${query.artist}:${query.title}:json`,
        sourceUrl: this.baseUrl,
        originalFormat: 'LiriQo JSON',
        title: resolvedTitle,
        artist: resolvedArtist,
        album: resolvedAlbum,
        durationMs,
        provider: providerAttr,
        syncLevel,
        timingSource: 'native',
        language: data.language,
        plainLyrics: mappedLines.map(l => l.text).join('\n'),
        syllableLines: mappedLines,
        rawSourcePayload: JSON.stringify(data, null, 2),
      });
    }

    if (data.lrc) {
      candidates.push({
        id: `${providerAttr}:${query.artist}:${query.title}:lrc`,
        sourceUrl: this.baseUrl,
        originalFormat: 'LRC',
        title: resolvedTitle,
        artist: resolvedArtist,
        album: resolvedAlbum,
        durationMs,
        provider: providerAttr,
        syncLevel: 'line',
        timingSource: 'native',
        language: data.language,
        syncedLyrics: data.lrc,
        plainLyrics: data.plain ?? '',
      });
    } else if (data.plain && candidates.length === 0) {
      candidates.push({
        id: `${providerAttr}:${query.artist}:${query.title}:plain`,
        sourceUrl: this.baseUrl,
        originalFormat: 'Plain Text',
        title: resolvedTitle,
        artist: resolvedArtist,
        album: resolvedAlbum,
        durationMs,
        provider: providerAttr,
        syncLevel: 'plain',
        timingSource: 'none',
        language: data.language,
        plainLyrics: data.plain,
      });
    }

    return candidates;
  }
}

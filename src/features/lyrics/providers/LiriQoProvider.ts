import {extractPrimaryArtist, stripFeaturingAndTags} from '@/core/utils/textNormalize';
import {LyricLine, LyricsProviderCandidate, LyricsSearchQuery, SyncLevel} from '../models/lyrics';
import {ILyricsProvider} from './ILyricsProvider';

interface LiriQoSyllable {
  text: string;
  startTime: number; // seconds or ms
  endTime: number;
}

interface LiriQoLine {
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

    if (data.ttml) {
      return [
        {
          id: `${providerAttr}:${query.artist}:${query.title}`,
          sourceUrl: this.baseUrl,
          originalFormat: 'TTML',
          title: data.trackName ?? query.title,
          artist: data.artistName ?? query.artist,
          album: data.albumName ?? query.album,
          durationMs: data.duration ? toMs(data.duration) : query.durationMs ?? 0,
          provider: providerAttr,
          syncLevel: 'syllable',
          timingSource: 'native',
          language: data.language,
          ttmlLyrics: data.ttml,
        },
      ];
    }

    const lines = data.primary?.lines ?? [];
    if (lines.length > 0) {
      let hasSyllable = false;
      let hasWord = false;

      const mappedLines: LyricLine[] = lines.map((line, idx) => {
        const startTimeMs = toMs(line.startTime);
        const endTimeMs = Math.max(startTimeMs, toMs(line.endTime));
        const syls = line.syllables ?? [];
        const wrds = line.words ?? [];

        if (syls.length > 0) {
          hasSyllable = true;
          return {
            id: `lq_${idx}`,
            index: idx,
            text: line.text,
            startTimeMs,
            endTimeMs,
            confidence: 0.95,
            translation: line.translation,
            romanized: line.romanized,
            words: [
              {
                id: `lqw_${idx}_0`,
                text: line.text,
                startTimeMs,
                endTimeMs,
                syllables: syls.map((s, sIdx) => ({
                  id: `lqs_${idx}_${sIdx}`,
                  text: s.text,
                  startTimeMs: toMs(s.startTime),
                  endTimeMs: toMs(s.endTime),
                  confidence: 0.95,
                  source: 'native',
                })),
              },
            ],
          };
        }

        if (wrds.length > 0) {
          hasWord = true;
          return {
            id: `lq_${idx}`,
            index: idx,
            text: line.text,
            startTimeMs,
            endTimeMs,
            confidence: 0.92,
            translation: line.translation,
            romanized: line.romanized,
            words: wrds.map((w, wIdx) => ({
              id: `lqw_${idx}_${wIdx}`,
              text: w.text,
              startTimeMs: toMs(w.startTime),
              endTimeMs: toMs(w.endTime),
            })),
          };
        }

        return {
          id: `lq_${idx}`,
          index: idx,
          text: line.text,
          startTimeMs,
          endTimeMs,
          confidence: 0.9,
          translation: line.translation,
          romanized: line.romanized,
        };
      });

      const syncLevel: SyncLevel =
        data.syncType ?? (hasSyllable ? 'syllable' : hasWord ? 'word' : 'line');

      return [
        {
          id: `${providerAttr}:${query.artist}:${query.title}`,
          sourceUrl: this.baseUrl,
          originalFormat: 'LiriQo JSON',
          title: data.trackName ?? query.title,
          artist: data.artistName ?? query.artist,
          album: data.albumName ?? query.album,
          durationMs: data.duration ? toMs(data.duration) : query.durationMs ?? 0,
          provider: providerAttr,
          syncLevel,
          timingSource: 'native',
          language: data.language,
          plainLyrics: mappedLines.map(l => l.text).join('\n'),
          syllableLines: mappedLines,
          rawSourcePayload: JSON.stringify(data, null, 2),
        },
      ];
    }

    if (data.lrc || data.plain) {
      return [
        {
          id: `${providerAttr}:${query.artist}:${query.title}`,
          sourceUrl: this.baseUrl,
          originalFormat: data.lrc ? 'LRC' : 'Plain Text',
          title: data.trackName ?? query.title,
          artist: data.artistName ?? query.artist,
          album: data.albumName ?? query.album,
          durationMs: data.duration ? toMs(data.duration) : query.durationMs ?? 0,
          provider: providerAttr,
          syncLevel: data.lrc ? 'line' : 'plain',
          timingSource: data.lrc ? 'native' : 'none',
          language: data.language,
          syncedLyrics: data.lrc,
          plainLyrics: data.plain ?? '',
        },
      ];
    }

    return [];
  }
}

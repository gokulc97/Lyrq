import {extractPrimaryArtist, stripFeaturingAndTags} from '@/core/utils/textNormalize';
import {scoreLyricsCandidate} from '../engine/lyricsMatcher';
import {parseLrc} from '../engine/lrcParser';
import {parseLyricsfileYaml} from '../engine/lyricsfileYamlParser';
import {LyricsProviderCandidate, LyricsSearchQuery, SyncLevel} from '../models/lyrics';
import {ILyricsProvider} from './ILyricsProvider';

interface LrclibTrackResponse {
  id: number;
  trackName: string;
  artistName: string;
  albumName?: string;
  duration?: number;
  instrumental?: boolean;
  hasWordSync?: boolean;
  plainLyrics?: string;
  syncedLyrics?: string;
  lyricsfile?: string;
}

const SYNC_RANK: Record<SyncLevel, number> = {
  phoneme: 6,
  syllable: 5,
  character: 4,
  word: 3,
  line: 2,
  plain: 1,
};

function buildQuery(params: Record<string, string>): string {
  return Object.entries(params)
    .filter(([, v]) => v.trim().length > 0)
    .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`)
    .join('&');
}

/**
 * Real LRCLIB API provider (https://lrclib.net).
 * Inspects both `lyricsfile` (YAML word/syllable/line sync) and `syncedLyrics` (LRC / ELRC),
 * preferring word-level or syllable-level entries across /get and /search.
 */
export class LrclibProvider implements ILyricsProvider {
  readonly id = 'lrclib';
  readonly name = 'LRCLIB';
  readonly priority = 20;
  readonly requiresCredentials = false;

  private readonly baseUrl = 'https://lrclib.net/api';

  isConfigured(): boolean {
    return true;
  }

  async search(query: LyricsSearchQuery, signal?: AbortSignal): Promise<LyricsProviderCandidate[]> {
    const headers = {
      'User-Agent': 'Lyrq/1.0 (https://github.com/gokulc97/Lyrq)',
      Accept: 'application/json',
    };

    const cleanTitle = stripFeaturingAndTags(query.title);
    const primaryArtist = extractPrimaryArtist(query.artist);
    const byId = new Map<number, LyricsProviderCandidate>();

    // 1. Try exact /api/get when duration is known
    if (query.durationMs && query.durationMs > 0) {
      const qs = buildQuery({
        track_name: cleanTitle || query.title,
        artist_name: primaryArtist || query.artist,
        duration: String(Math.round(query.durationMs / 1000)),
        ...(query.album ? {album_name: query.album} : {}),
      });

      try {
        const res = await fetch(`${this.baseUrl}/get?${qs}`, {headers, signal});
        if (res.ok) {
          const item = (await res.json()) as LrclibTrackResponse;
          if (item && item.trackName) {
            const mapped = this.mapItem(item);
            byId.set(item.id, mapped);
            // Keep looking for native syllables when the exact hit is word-only.
            if (mapped.syncLevel === 'syllable' && scoreLyricsCandidate(query, mapped).accepted) {
              return [mapped];
            }
          }
        }
      } catch {
        // Fall through to /search
      }
    }

    if (signal?.aborted) return Array.from(byId.values());
    // 2. Structured /api/search to discover YAML word/syllable-synced versions alongside LRC
    try {
      const qs = buildQuery({
        track_name: cleanTitle || query.title,
        artist_name: primaryArtist || query.artist,
      });
      const res = await fetch(`${this.baseUrl}/search?${qs}`, {headers, signal});
      if (res.ok) {
        const items = (await res.json()) as LrclibTrackResponse[];
        if (Array.isArray(items)) {
          for (const item of items.slice(0, 12)) {
            if (item && item.trackName) {
              const previous = byId.get(item.id);
              const candidate = this.mapItem(item);
              if (!previous || SYNC_RANK[candidate.syncLevel] > SYNC_RANK[previous.syncLevel]) {
                byId.set(item.id, candidate);
              }
            }
          }
        }
      }
    } catch {
      // Fall through to free-text search
    }

    const hasSyllables = () =>
      Array.from(byId.values()).some(
        c => c.syncLevel === 'syllable' && scoreLyricsCandidate(query, c).accepted,
      );

    if (signal?.aborted || hasSyllables()) {
      return this.sortBySyncGranularity(Array.from(byId.values()));
    }

    // 3. Free-text /api/search?q= fallback to catch Artist - Title entries with YAML word/syllable sync
    try {
      const qs = buildQuery({q: `${primaryArtist} ${cleanTitle}`});
      const res = await fetch(`${this.baseUrl}/search?${qs}`, {headers, signal});
      if (res.ok) {
        const items = (await res.json()) as LrclibTrackResponse[];
        if (Array.isArray(items)) {
          for (const item of items.slice(0, 12)) {
            if (item && item.trackName) {
              const previous = byId.get(item.id);
              const candidate = this.mapItem(item);
              if (!previous || SYNC_RANK[candidate.syncLevel] > SYNC_RANK[previous.syncLevel]) {
                byId.set(item.id, candidate);
              }
            }
          }
        }
      }
    } catch {
      // Return whatever we gathered from /get and structured /search
    }

    return this.sortBySyncGranularity(Array.from(byId.values()));
  }

  private sortBySyncGranularity(candidates: LyricsProviderCandidate[]): LyricsProviderCandidate[] {
    return candidates.sort((a, b) => SYNC_RANK[b.syncLevel] - SYNC_RANK[a.syncLevel]);
  }

  private mapItem(item: LrclibTrackResponse): LyricsProviderCandidate {
    const durationMs = Math.round((item.duration ?? 0) * 1000);
    const rawLrc = item.syncedLyrics?.trim() ?? '';
    const rawYaml = item.lyricsfile?.trim() ?? '';

    const yamlParsed = rawYaml ? parseLyricsfileYaml(rawYaml, durationMs) : null;
    const lrcParsed = rawLrc ? parseLrc(rawLrc, durationMs) : null;

    const yamlRank = yamlParsed && yamlParsed.lines.length > 0 ? SYNC_RANK[yamlParsed.syncLevel] : 0;
    const lrcRank = lrcParsed && lrcParsed.lines.length > 0 ? SYNC_RANK[lrcParsed.syncLevel] : 0;

    // Prefer Lyricsfile YAML whenever it supplies word/syllable timing or beats/matches LRC
    if (yamlParsed && yamlRank > 0 && yamlRank >= lrcRank && (yamlRank >= SYNC_RANK.word || lrcRank === 0)) {
      return {
        id: `lrclib:${item.id}`,
        sourceTrackId: String(item.id),
        sourceUrl: `https://lrclib.net/api/get/${item.id}`,
        originalFormat: 'Lyricsfile YAML',
        title: item.trackName,
        artist: item.artistName,
        album: item.albumName,
        durationMs,
        provider: this.id,
        syncLevel: yamlParsed.syncLevel,
        timingSource: yamlParsed.syncLevel === 'plain' ? 'none' : 'native',
        language: yamlParsed.language,
        plainLyrics: item.plainLyrics || yamlParsed.plainLyrics,
        syncedLyrics: item.syncedLyrics,
        syllableLines: yamlParsed.lines,
        rawSourcePayload: item.lyricsfile,
        isInstrumental: Boolean(item.instrumental ?? yamlParsed.isInstrumental),
      };
    }

    const lrcLevel: SyncLevel = lrcParsed?.syncLevel ?? (rawLrc ? 'line' : 'plain');
    const hasSynced = Boolean(rawLrc);

    return {
      id: `lrclib:${item.id}`,
      sourceTrackId: String(item.id),
      sourceUrl: `https://lrclib.net/api/get/${item.id}`,
      originalFormat: hasSynced ? 'LRC' : 'Plain Text',
      title: item.trackName,
      artist: item.artistName,
      album: item.albumName,
      durationMs,
      provider: this.id,
      syncLevel: lrcLevel,
      timingSource: hasSynced ? 'native' : 'none',
      plainLyrics: item.plainLyrics ?? '',
      syncedLyrics: item.syncedLyrics,
      isInstrumental: Boolean(item.instrumental),
    };
  }
}

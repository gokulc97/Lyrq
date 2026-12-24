import {
  extractAllArtists,
  extractPrimaryArtist,
  stripFeaturingAndTags,
} from '@/core/utils/textNormalize';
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
 * Runs /get and /search concurrently, falls back to title-only and secondary-artist queries,
 * and surfaces every distinct format present per record (Lyricsfile YAML, ELRC, LRC, Plain Text).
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

    const cleanTitle = stripFeaturingAndTags(query.title) || query.title.trim();
    const artists = extractAllArtists(query.artist);
    const primaryArtist = extractPrimaryArtist(query.artist) || artists[0] || query.artist.trim();
    const byCandidateId = new Map<string, LyricsProviderCandidate>();

    const mergeTrack = (item: LrclibTrackResponse | null | undefined) => {
      if (!item || !item.trackName) return;
      for (const cand of this.mapItemCandidates(item)) {
        const previous = byCandidateId.get(cand.id);
        if (!previous || SYNC_RANK[cand.syncLevel] > SYNC_RANK[previous.syncLevel]) {
          byCandidateId.set(cand.id, cand);
        }
      }
    };

    const fetchTrackList = async (url: string) => {
      if (signal?.aborted) return;
      try {
        const res = await fetch(url, {headers, signal});
        if (!res.ok) return;
        const items = (await res.json()) as LrclibTrackResponse[];
        if (Array.isArray(items)) {
          for (const item of items.slice(0, 15)) {
            mergeTrack(item);
          }
        }
      } catch {
        // Ignore individual endpoint timeout/error
      }
    };

    // Round 1: Run exact /get and structured /search (track_name + artist_name) concurrently
    const round1Tasks: Promise<void>[] = [];

    if (query.durationMs && query.durationMs > 0) {
      const qs = buildQuery({
        track_name: cleanTitle,
        artist_name: primaryArtist,
        duration: String(Math.round(query.durationMs / 1000)),
        ...(query.album ? {album_name: query.album} : {}),
      });
      round1Tasks.push(
        (async () => {
          if (signal?.aborted) return;
          try {
            const res = await fetch(`${this.baseUrl}/get?${qs}`, {headers, signal});
            if (!res.ok) return;
            const item = (await res.json()) as LrclibTrackResponse;
            mergeTrack(item);
          } catch {
            // Fall through to concurrent search hits
          }
        })(),
      );
    }

    round1Tasks.push(
      fetchTrackList(
        `${this.baseUrl}/search?${buildQuery({
          track_name: cleanTitle,
          artist_name: primaryArtist,
        })}`,
      ),
    );

    await Promise.allSettled(round1Tasks);

    const hasSyllables = () =>
      Array.from(byCandidateId.values()).some(
        c => c.syncLevel === 'syllable' && scoreLyricsCandidate(query, c).accepted,
      );

    if (signal?.aborted || hasSyllables()) {
      return this.sortBySyncGranularity(Array.from(byCandidateId.values()));
    }

    // Round 2: Concurrent free-text /search?q= plus title-only and secondary-artist fallbacks
    // so composer-first credits or soundtrack suffixes still match across all candidates.
    const round2Tasks: Promise<void>[] = [
      fetchTrackList(
        `${this.baseUrl}/search?${buildQuery({
          q: `${primaryArtist} ${cleanTitle}`.trim(),
        })}`,
      ),
    ];

    const hasViableMatch = Array.from(byCandidateId.values()).some(
      c => scoreLyricsCandidate(query, c, {strictDuration: false}).score >= 0.55,
    );

    if (!hasViableMatch) {
      round2Tasks.push(
        fetchTrackList(`${this.baseUrl}/search?${buildQuery({track_name: cleanTitle})}`),
      );
      const secondaryArtist = artists.find(
        a => a.toLowerCase() !== primaryArtist.toLowerCase() && a.length >= 2,
      );
      if (secondaryArtist) {
        round2Tasks.push(
          fetchTrackList(
            `${this.baseUrl}/search?${buildQuery({
              q: `${secondaryArtist} ${cleanTitle}`.trim(),
            })}`,
          ),
        );
      }
      if (query.title.trim().toLowerCase() !== cleanTitle.toLowerCase()) {
        round2Tasks.push(
          fetchTrackList(`${this.baseUrl}/search?${buildQuery({q: cleanTitle})}`),
        );
      }
    }

    await Promise.allSettled(round2Tasks);

    return this.sortBySyncGranularity(Array.from(byCandidateId.values()));
  }

  private sortBySyncGranularity(candidates: LyricsProviderCandidate[]): LyricsProviderCandidate[] {
    return candidates.sort((a, b) => SYNC_RANK[b.syncLevel] - SYNC_RANK[a.syncLevel]);
  }

  private mapItemCandidates(item: LrclibTrackResponse): LyricsProviderCandidate[] {
    const out: LyricsProviderCandidate[] = [];
    const baseId = `lrclib:${item.id}`;
    const durationMs = Math.round((item.duration ?? 0) * 1000);
    const rawLrc = item.syncedLyrics?.trim() ?? '';
    const rawYaml = item.lyricsfile?.trim() ?? '';
    const rawPlain = item.plainLyrics?.trim() ?? '';

    const yamlParsed = rawYaml ? parseLyricsfileYaml(rawYaml, durationMs) : null;
    if (yamlParsed && yamlParsed.lines.length > 0) {
      out.push({
        id: out.length === 0 ? baseId : `${baseId}:yaml`,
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
      });
    }

    if (rawLrc) {
      const lrcParsed = parseLrc(rawLrc, durationMs);
      const lrcLevel: SyncLevel = lrcParsed.syncLevel ?? 'line';
      const isElrc = lrcLevel === 'word' || lrcLevel === 'syllable';
      out.push({
        id: out.length === 0 ? baseId : `${baseId}:lrc`,
        sourceTrackId: String(item.id),
        sourceUrl: `https://lrclib.net/api/get/${item.id}`,
        originalFormat: isElrc ? 'ELRC' : 'LRC',
        title: item.trackName,
        artist: item.artistName,
        album: item.albumName,
        durationMs,
        provider: this.id,
        syncLevel: lrcLevel,
        timingSource: 'native',
        plainLyrics: item.plainLyrics ?? lrcParsed.plainLyrics,
        syncedLyrics: item.syncedLyrics,
        isInstrumental: Boolean(item.instrumental),
      });
    }

    if (out.length === 0 && rawPlain) {
      out.push({
        id: baseId,
        sourceTrackId: String(item.id),
        sourceUrl: `https://lrclib.net/api/get/${item.id}`,
        originalFormat: 'Plain Text',
        title: item.trackName,
        artist: item.artistName,
        album: item.albumName,
        durationMs,
        provider: this.id,
        syncLevel: 'plain',
        timingSource: 'none',
        plainLyrics: item.plainLyrics ?? '',
        isInstrumental: Boolean(item.instrumental),
      });
    }

    return out;
  }
}

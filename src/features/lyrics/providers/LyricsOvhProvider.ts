import {
  extractAllArtists,
  extractPrimaryArtist,
  stripFeaturingAndTags,
} from '@/core/utils/textNormalize';
import {LyricsProviderCandidate, LyricsSearchQuery} from '../models/lyrics';
import {ILyricsProvider} from './ILyricsProvider';

/**
 * Public Lyrics.ovh fallback provider (https://api.lyrics.ovh).
 * Provides plain lyrics without requiring an API key when synchronized providers miss.
 */
export class LyricsOvhProvider implements ILyricsProvider {
  readonly id = 'lyricsovh';
  readonly name = 'Lyrics.ovh';
  readonly priority = 35;
  readonly requiresCredentials = false;

  isConfigured(): boolean {
    return true;
  }

  async search(query: LyricsSearchQuery, signal?: AbortSignal): Promise<LyricsProviderCandidate[]> {
    const title = stripFeaturingAndTags(query.title) || query.title.trim();
    const artists = extractAllArtists(query.artist);
    const primaryArtist = extractPrimaryArtist(query.artist) || artists[0] || '';
    if (!primaryArtist || !title) return [];

    const candidatesToTry = [primaryArtist];
    const secondary = artists.find(
      a => a.toLowerCase() !== primaryArtist.toLowerCase() && a.length >= 2,
    );
    if (secondary) candidatesToTry.push(secondary);

    for (const artist of candidatesToTry) {
      if (signal?.aborted) return [];
      try {
        const url = `https://api.lyrics.ovh/v1/${encodeURIComponent(artist)}/${encodeURIComponent(title)}`;
        const res = await fetch(url, {headers: {Accept: 'application/json'}, signal});
        if (!res.ok) continue;
        const data = (await res.json()) as {lyrics?: string};
        const text = data.lyrics?.trim();
        if (!text) continue;

        return [
          {
            id: `lyricsovh:${artist}:${title}`,
            sourceUrl: url,
            originalFormat: 'Plain Text',
            title,
            artist,
            durationMs: query.durationMs ?? 0,
            provider: this.id,
            syncLevel: 'plain',
            timingSource: 'none',
            plainLyrics: text,
          },
        ];
      } catch {
        // Try next artist or return empty
      }
    }

    return [];
  }
}

import {extractPrimaryArtist, stripFeaturingAndTags} from '@/core/utils/textNormalize';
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
    const artist = extractPrimaryArtist(query.artist);
    const title = stripFeaturingAndTags(query.title);
    if (!artist || !title) return [];

    try {
      const url = `https://api.lyrics.ovh/v1/${encodeURIComponent(artist)}/${encodeURIComponent(title)}`;
      const res = await fetch(url, {headers: {Accept: 'application/json'}, signal});
      if (!res.ok) return [];
      const data = (await res.json()) as {lyrics?: string};
      const text = data.lyrics?.trim();
      if (!text) return [];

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
      return [];
    }
  }
}

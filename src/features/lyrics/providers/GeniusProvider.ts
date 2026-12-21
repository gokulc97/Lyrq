import {LyricsProviderCandidate, LyricsSearchQuery} from '../models/lyrics';
import {ILyricsProvider} from './ILyricsProvider';

/**
 * Genius metadata/search adapter.
 * Requires a user-supplied Genius API access token stored securely at runtime.
 * Note: Genius API provides track metadata and URLs; it does not provide synchronized LRC timestamps.
 */
export class GeniusProvider implements ILyricsProvider {
  readonly id = 'genius';
  readonly name = 'Genius (Metadata)';
  readonly priority = 40;
  readonly requiresCredentials = true;

  private apiToken: string | null = null;

  setApiToken(token: string | null): void {
    this.apiToken = token?.trim() || null;
  }

  isConfigured(): boolean {
    return Boolean(this.apiToken);
  }

  async search(query: LyricsSearchQuery, signal?: AbortSignal): Promise<LyricsProviderCandidate[]> {
    if (!this.apiToken) return [];

    const q = encodeURIComponent(`${query.artist} ${query.title}`);
    const res = await fetch(`https://api.genius.com/search?q=${q}`, {
      headers: {
        Authorization: `Bearer ${this.apiToken}`,
        Accept: 'application/json',
      },
      signal,
    });
    if (!res.ok) return [];

    const json = (await res.json()) as {
      response?: {
        hits?: Array<{
          result?: {
            id: number;
            title: string;
            primary_artist?: {name?: string};
            url?: string;
          };
        }>;
      };
    };

    const hits = json.response?.hits ?? [];
    return hits.slice(0, 5).map(hit => {
      const r = hit.result;
      return {
        id: `genius:${r?.id ?? 0}`,
        sourceTrackId: r?.id ? String(r.id) : undefined,
        sourceUrl: r?.url,
        originalFormat: 'Genius API Metadata',
        title: r?.title ?? query.title,
        artist: r?.primary_artist?.name ?? query.artist,
        durationMs: 0,
        provider: this.id,
        syncLevel: 'plain',
        timingSource: 'none',
        plainLyrics: r?.url ? `Lyrics reference: ${r.url}` : '',
      };
    });
  }
}

import {LyricLine, LyricsProviderCandidate, LyricsSearchQuery, SyncLevel} from '../models/lyrics';
import {ILyricsProvider} from './ILyricsProvider';

/**
 * Configurable external lyrics provider adapter (e.g., licensed API or self-hosted
 * WhisperX / forced-alignment syllable lyrics server).
 */
export class CustomProvider implements ILyricsProvider {
  readonly id = 'custom';
  readonly name = 'Custom / Licensed API';
  readonly priority = 15;
  readonly requiresCredentials = false;

  private endpointUrl: string | null = null;
  private apiKey: string | null = null;

  configure(endpointUrl: string | null, apiKey: string | null): void {
    this.endpointUrl = endpointUrl?.trim().replace(/\/+$/, '') || null;
    this.apiKey = apiKey?.trim() || null;
  }

  isConfigured(): boolean {
    return Boolean(this.endpointUrl);
  }

  async search(query: LyricsSearchQuery, signal?: AbortSignal): Promise<LyricsProviderCandidate[]> {
    if (!this.endpointUrl) return [];

    const params: string[] = [
      `title=${encodeURIComponent(query.title)}`,
      `artist=${encodeURIComponent(query.artist)}`,
    ];
    if (query.album) params.push(`album=${encodeURIComponent(query.album)}`);
    if (query.durationMs) params.push(`durationMs=${encodeURIComponent(String(query.durationMs))}`);

    const headers: Record<string, string> = {Accept: 'application/json'};
    if (this.apiKey) headers.Authorization = `Bearer ${this.apiKey}`;

    const res = await fetch(`${this.endpointUrl}/lyrics?${params.join('&')}`, {
      headers,
      signal,
    });
    if (!res.ok) return [];

    const data = (await res.json()) as {
      id?: string;
      title?: string;
      artist?: string;
      album?: string;
      durationMs?: number;
      syncLevel?: SyncLevel;
      language?: string;
      plainLyrics?: string;
      syncedLyrics?: string;
      syllableLines?: LyricLine[];
    };

    return [
      {
        id: data.id ?? `custom:${query.artist}:${query.title}`,
        sourceTrackId: data.id,
        sourceUrl: this.endpointUrl,
        originalFormat: data.syllableLines ? 'Custom JSON (Syllable)' : data.syncedLyrics ? 'LRC' : 'Plain Text',
        title: data.title ?? query.title,
        artist: data.artist ?? query.artist,
        album: data.album,
        durationMs: data.durationMs ?? 0,
        provider: this.id,
        syncLevel: data.syncLevel ?? (data.syllableLines ? 'syllable' : data.syncedLyrics ? 'line' : 'plain'),
        language: data.language,
        plainLyrics: data.plainLyrics,
        syncedLyrics: data.syncedLyrics,
        syllableLines: data.syllableLines,
      },
    ];
  }
}

import {LyricsProviderCandidate, LyricsSearchQuery} from '../models/lyrics';
import {ILyricsProvider} from './ILyricsProvider';

/**
 * Provider adapter for legitimately available embedded/local lyrics
 * (e.g., user-selected local audio files or pre-loaded syllable-timed LRC/TTML).
 */
export class EmbeddedLyricsProvider implements ILyricsProvider {
  readonly id = 'embedded';
  readonly name = 'Embedded / Local';
  readonly priority = 10;
  readonly requiresCredentials = false;

  private localStore = new Map<string, LyricsProviderCandidate>();

  isConfigured(): boolean {
    return true;
  }

  registerLocalCandidate(key: string, candidate: LyricsProviderCandidate): void {
    this.localStore.set(key.toLowerCase(), candidate);
  }

  async search(query: LyricsSearchQuery): Promise<LyricsProviderCandidate[]> {
    const key = `${query.artist}::${query.title}`.toLowerCase();
    const hit = this.localStore.get(key);
    return hit ? [hit] : [];
  }
}

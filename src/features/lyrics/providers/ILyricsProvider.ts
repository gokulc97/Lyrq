import {LyricsProviderCandidate, LyricsSearchQuery} from '../models/lyrics';

export interface ILyricsProvider {
  readonly id: string;
  readonly name: string;
  readonly priority: number;
  readonly requiresCredentials: boolean;
  isConfigured(): boolean;
  search(query: LyricsSearchQuery, signal?: AbortSignal): Promise<LyricsProviderCandidate[]>;
}

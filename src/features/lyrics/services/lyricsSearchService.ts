import {fromCanonicalToLyricsDocument} from '../canonical/lyricsJsonParser';
import {lyricsLocalStorageService, getLibraryItemEffectiveLanguage} from './lyricsLocalStorageService';
import {normalizeForMatching} from '@/core/utils/textNormalize';
import {lyricsDiscoveryEngine, SYNC_PRIORITY} from '../engine/lyricsDiscoveryEngine';
import {scoreLyricsCandidate} from '../engine/lyricsMatcher';
import {LyricsDocument, LyricsProviderCandidate, LyricsSearchQuery} from '../models/lyrics';
import {ILyricsProvider} from '../providers/ILyricsProvider';

export type ProviderSearchStatus =
  | 'searching'
  | 'found'
  | 'not_found'
  | 'network_error'
  | 'auth_required'
  | 'unsupported';

export interface ProviderSearchItem {
  candidate: LyricsProviderCandidate;
  libraryFilePath?: string;
  document: LyricsDocument;
  confidence: number;
}

export interface ProviderSearchCardState {
  providerId: string;
  providerName: string;
  status: ProviderSearchStatus;
  statusMessage: string;
  items: ProviderSearchItem[];
}

function deduplicateCandidates(items: ProviderSearchItem[]): ProviderSearchItem[] {
  const seen = new Set<string>();
  const unique: ProviderSearchItem[] = [];
  for (const item of items) {
    const formatKey = (
      item.candidate.originalFormat ??
      item.document.originalFormat ??
      'unknown'
    ).toLowerCase();
    const key = `${normalizeForMatching(item.candidate.artist)}::${normalizeForMatching(
      item.candidate.title,
    )}::${Math.round((item.candidate.durationMs || 0) / 5000)}::${formatKey}::${
      item.document.syncLevel
    }`;
    if (!seen.has(key)) {
      seen.add(key);
      unique.push(item);
    }
  }
  return unique;
}

/**
 * Multi-provider search orchestrator returning independent per-provider status & results
 * concurrently without hiding providers that return Not Found, Auth Required, or Error.
 */
export class LyricsSearchService {
  getAllProviders(): Array<{provider: ILyricsProvider; authNote?: string}> {
    return [
      {
        provider: lyricsDiscoveryEngine.liriqoProvider,
        authNote: 'Configure Apple Music / LiriQo URL in Music Sources',
      },
      {provider: lyricsDiscoveryEngine.lrclibProvider},
      {provider: lyricsDiscoveryEngine.neteaseProvider},
      {provider: lyricsDiscoveryEngine.lyricsOvhProvider},
      {
        provider: lyricsDiscoveryEngine.customProvider,
        authNote: 'Configure Custom / Musixmatch API URL in Music Sources',
      },
      {
        provider: lyricsDiscoveryEngine.geniusProvider,
        authNote: 'Requires Genius API token in Music Sources',
      },
    ];
  }

  async searchAllProviders(
    query: LyricsSearchQuery,
    onProgress: (cards: ProviderSearchCardState[]) => void,
    signal?: AbortSignal,
  ): Promise<ProviderSearchCardState[]> {
    const descriptors = this.getAllProviders();

    const cards: ProviderSearchCardState[] = descriptors.map(({provider, authNote}) => {
      if (!provider.isConfigured()) {
        return {
          providerId: provider.id,
          providerName: provider.name,
          status: provider.requiresCredentials ? 'auth_required' : 'unsupported',
          statusMessage: authNote || 'Not configured in Music Sources',
          items: [],
        };
      }
      return {
        providerId: provider.id,
        providerName: provider.name,
        status: 'searching',
        statusMessage: 'Searching…',
        items: [],
      };
    });

    // Read saved versions directly, without reparsing a provider payload or
    // feeding edited lyrics back into automatic online upgrades.
    const localIndex = cards.length;
    const library = {providerId: 'library', providerName: 'Local Library'};
    cards.push({...library, status: 'searching', statusMessage: 'Checking Library…', items: []});
    onProgress([...cards]);

    const local = lyricsLocalStorageService.findAllForTrack(
      query.artist, query.title, query.album, query.durationMs,
    ).then(matches => {
      if (signal?.aborted) return;
      const seen = new Set<string>();
      const items: ProviderSearchItem[] = [];
      for (const {indexItem, canonical} of matches) {
        const language = getLibraryItemEffectiveLanguage(indexItem, canonical);
        if (seen.has(language)) continue;
        seen.add(language);
        const doc = fromCanonicalToLyricsDocument(canonical);
        items.push({
          candidate: doc, document: doc, confidence: doc.confidence, libraryFilePath: indexItem.filePath,
        });
      }
      cards[localIndex] = {
        ...library, items, status: items.length ? 'found' : 'not_found',
        statusMessage: items.length ? `Saved (${items.length})` : 'Not in your Library',
      };
    }).catch(() => {
      cards[localIndex] = {...library, items: [], status: 'unsupported', statusMessage: 'Library unavailable'};
    }).finally(() => {
      if (!signal?.aborted) onProgress([...cards]);
    });

    await Promise.allSettled([
      local,
      ...descriptors.map(async ({provider}, idx) => {
        if (!provider.isConfigured()) return;

        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 10000);
        const onAbort = () => controller.abort();
        signal?.addEventListener('abort', onAbort, {once: true});

        try {
          const candidates = await provider.search(query, controller.signal);
          if (signal?.aborted) return;

          const items: ProviderSearchItem[] = [];
          for (const candidate of candidates) {
            const match = scoreLyricsCandidate(query, candidate, {strictDuration: false});
            // Allow manual search to show all reasonable matches across formats/durations (>= 0.45)
            // plus direct single-result responses when artist/title didn't hard-mismatch.
            if (
              match.score >= 0.45 ||
              (candidates.length === 1 &&
                match.reason !== 'Artist mismatch' &&
                match.reason !== 'Title mismatch')
            ) {
              const doc = lyricsDiscoveryEngine.materializeAndValidate(
                candidate,
                Math.max(match.score, 0.5),
                query.durationMs ?? 0,
              );
              if (doc) {
                items.push({candidate, document: doc, confidence: doc.confidence});
              }
            }
          }

          items.sort((a, b) => SYNC_PRIORITY[b.document.syncLevel] - SYNC_PRIORITY[a.document.syncLevel]
            || b.confidence - a.confidence);
          const unique = deduplicateCandidates(items);
          if (unique.length > 0) {
            cards[idx] = {
              providerId: provider.id,
              providerName: provider.name,
              status: 'found',
              statusMessage: `Found (${unique.length})`,
              items: unique,
            };
          } else {
            cards[idx] = {
              providerId: provider.id,
              providerName: provider.name,
              status: 'not_found',
              statusMessage: 'Not Found in this provider',
              items: [],
            };
          }
        } catch (err) {
          if (signal?.aborted) return;
          const isAbort = (err as {name?: string})?.name === 'AbortError';
          cards[idx] = {
            providerId: provider.id,
            providerName: provider.name,
            status: 'network_error',
            statusMessage: isAbort ? 'Request timed out' : 'Network or provider error',
            items: [],
          };
        } finally {
          clearTimeout(timer);
          signal?.removeEventListener('abort', onAbort);
          if (!signal?.aborted) {
            onProgress([...cards]);
          }
        }
      }),
    ]);

    return cards;
  }
}

export const lyricsSearchService = new LyricsSearchService();

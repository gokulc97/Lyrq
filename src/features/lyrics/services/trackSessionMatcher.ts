import {extractAllArtists, normalizeUnicode} from '@/core/utils/textNormalize';
import {CanonicalLyricsDocument, LocalLyricsIndexItem, SyncStatus} from '../canonical/canonicalSchema';
import {scoreLyricsCandidate} from '../engine/lyricsMatcher';
import {LyricsDocument, SyncLevel, TimingProvenance, TimingSource} from '../models/lyrics';

export const SYNC_TIER_RANK: Record<SyncLevel, number> = {
  phoneme: 6,
  syllable: 5,
  character: 4,
  word: 3,
  line: 2,
  plain: 1,
};

const SOURCE_SYNC_LEVELS: ReadonlySet<string> = new Set([
  'phoneme',
  'syllable',
  'character',
  'word',
  'line',
  'plain',
]);

// Search can tolerate subtitles. File identity must retain live, acoustic,
// remix and soundtrack tags, and must never be inferred from a prefix.
const featured = /\s*[(\[]\s*(?:feat\.?|ft\.?|featuring)\s+([^)\]]+)[)\]]$/i;

export function recordingTitle(value: string): string {
  return value.normalize('NFC').replace(/[’‘]/g, "'").toLowerCase()
    .trim().replace(/\s+/g, ' ').replace(featured, '');
}

interface Recording {
  title: string;
  artist: string;
  album?: string | null;
  durationMs?: number | null;
}

function albumKey(value?: string | null) {
  return (value ?? '').normalize('NFC').toLowerCase().trim().replace(/\s+/g, ' ')
    .replace(/\s*[(\[]\s*(?:original motion picture soundtrack|soundtrack|ost)\s*[\])]/g, '')
    .replace(/\s*-\s*(?:ep|single)$/, '').trim();
}

export function sameRecording(a: Recording, b: Recording): boolean {
  const title = recordingTitle(a.title);
  if (!title || title !== recordingTitle(b.title)) return false;
  const albumA = albumKey(a.album), albumB = albumKey(b.album);
  if (albumA && albumB && albumA !== albumB) return false;
  if (a.durationMs && b.durationMs && Math.abs(a.durationMs - b.durationMs) > 5000) return false;
  const name = (s: string) => normalizeUnicode(s).replace(/\s+-\s+Topic$/i, '').toLowerCase().trim();
  const left = name(a.artist), right = name(b.artist);
  if (!left || !right) return false;
  // Some players put a featured credit in the title, others in the artist.
  // Only equate those when the full set of credits agrees.
  const featA = a.title.trim().match(featured)?.[1];
  const featB = b.title.trim().match(featured)?.[1];
  if (featA || featB) {
    const credits = (artist: string, feat?: string) => {
      const names = extractAllArtists(artist);
      if (names.length > 1) names.pop(); // extractAllArtists appends the full string
      if (feat) names.push(name(feat));
      return [...new Set(names)].sort().join('|');
    };
    return credits(left, featA) === credits(right, featB);
  }
  // Accept a single credit vs the same credit on a collaborative release.
  // Two unrelated collaborations sharing only one artist are ambiguous.
  return left === right || extractAllArtists(left).includes(right) || extractAllArtists(right).includes(left);
}

export function doesLyricsMatchActiveSession(
  session: {
    title?: string | null;
    artist?: string | null;
    album?: string | null;
    durationMs?: number | null;
  } | null | undefined,
  title?: string | null,
  artist?: string | null,
  album?: string | null,
  durationMs?: number | null,
): boolean {
  const sTitle = (session?.title ?? '').trim();
  const sArtist = (session?.artist ?? '').trim();
  const tTitle = (title ?? '').trim();
  const tArtist = (artist ?? '').trim();
  if (!sTitle && !sArtist) return false;
  if (!tTitle && !tArtist) return false;

  const match = scoreLyricsCandidate(
    {
      title: sTitle,
      artist: sArtist,
      album: session?.album ?? undefined,
      durationMs: session?.durationMs ?? undefined,
    },
    {
      id: 'session-match-check',
      title: tTitle,
      artist: tArtist,
      album: album ?? undefined,
      durationMs: durationMs ?? 0,
      provider: 'check',
      syncLevel: 'line',
    },
  );
  return match.accepted;
}

export function getEffectiveSourceSyncLevel(doc: LyricsDocument): SyncLevel {
  const analyzed = doc.canonicalSource?.processing?.conversionSummary?.analyzedSourceLevel;
  if (analyzed && SOURCE_SYNC_LEVELS.has(analyzed)) {
    return analyzed as SyncLevel;
  }
  const snapSync = doc.canonicalSource?.processing?.originalImportedSnapshot?.syncLevel;
  if (snapSync && SOURCE_SYNC_LEVELS.has(snapSync)) {
    return snapSync as SyncLevel;
  }
  if (doc.originalSyncLevel && SOURCE_SYNC_LEVELS.has(doc.originalSyncLevel)) {
    return doc.originalSyncLevel;
  }
  return doc.syncLevel;
}

export function getIndexItemSourceSyncLevel(item: LocalLyricsIndexItem): SyncLevel {
  if (item.sourceSyncLevel && SOURCE_SYNC_LEVELS.has(item.sourceSyncLevel)) {
    return item.sourceSyncLevel as SyncLevel;
  }
  const status: string = item.syncStatus ?? 'not_synchronized';
  if (status.includes('syllable')) return 'syllable';
  if (status.includes('word')) return 'word';
  if (status.includes('line')) return 'line';
  if (status.includes('phoneme') || status === 'fully_verified') return 'word';
  return 'plain';
}

export function syncLevelFromCanonical(canonical: CanonicalLyricsDocument): SyncLevel {
  const analyzed = canonical.processing?.conversionSummary?.analyzedSourceLevel;
  if (analyzed && SOURCE_SYNC_LEVELS.has(analyzed)) {
    return analyzed as SyncLevel;
  }
  const snapSync = canonical.processing?.originalImportedSnapshot?.syncLevel;
  if (snapSync && SOURCE_SYNC_LEVELS.has(snapSync)) {
    return snapSync as SyncLevel;
  }
  const status: SyncStatus = canonical.sync?.status ?? 'not_synchronized';
  if (status.includes('syllable')) return 'syllable';
  if (status.includes('word')) return 'word';
  if (status.includes('line')) return 'line';
  if (status.includes('phoneme') || status === 'fully_verified') {
    const gran = canonical.sync?.granularity;
    if (gran && gran !== 'none') return gran;
    return 'phoneme';
  }
  const gran = canonical.sync?.granularity;
  if (gran && gran !== 'none' && SOURCE_SYNC_LEVELS.has(gran)) {
    return gran as SyncLevel;
  }
  return 'plain';
}

function timingOriginRank(source?: TimingSource | TimingProvenance | string | null): number {
  switch (source) {
    case 'manually_verified':
      return 3;
    case 'native':
    case 'provider':
      return 2;
    case 'aligned':
      return 1;
    default:
      return 0;
  }
}

export function isStrictlyBetterLyrics(
  candidate: LyricsDocument,
  current: LyricsDocument,
): boolean {
  const candLevel = getEffectiveSourceSyncLevel(candidate);
  const currLevel = getEffectiveSourceSyncLevel(current);
  const candRank = SYNC_TIER_RANK[candLevel] ?? 1;
  const currRank = SYNC_TIER_RANK[currLevel] ?? 1;
  if (candRank !== currRank) return candRank > currRank;

  const candOrigin = timingOriginRank(
    candidate.originalTimingSource ?? candidate.timingSource,
  );
  const currOrigin = timingOriginRank(
    current.originalTimingSource ?? current.timingSource,
  );
  if (candOrigin !== currOrigin) return candOrigin > currOrigin;

  return (candidate.confidence ?? 0) > (current.confidence ?? 0) + 0.08;
}

export type LibraryOriginType = 'auto' | 'manual' | 'create' | 'import';

export function getLibraryOriginType(
  source: {
    category?: string | null;
    sourceType?: string | null;
    autoDownloaded?: boolean | null;
  } | null | undefined,
): LibraryOriginType {
  if (source?.sourceType === 'imported') return 'import';
  if (source?.category === 'Created' || source?.sourceType === 'created') return 'create';
  if (source?.autoDownloaded) return 'auto';
  return 'manual';
}

export function formatLibraryOriginLabel(origin: LibraryOriginType): string {
  switch (origin) {
    case 'auto':
      return 'AUTO';
    case 'create':
      return 'CREATE';
    case 'import':
      return 'IMPORT';
    case 'manual':
    default:
      return 'MANUAL';
  }
}

export function doesSearchResultMatchLibraryItem(
  item: LocalLyricsIndexItem,
  doc: LyricsDocument,
): boolean {
  if (item.category === 'Exports') return false;
  if ((item.provider ?? '').toLowerCase() !== (doc.provider ?? '').toLowerCase()) {
    return false;
  }

  const itemTrackId = (item.sourceTrackId ?? '').trim();
  const docTrackId = (doc.sourceTrackId ?? doc.id ?? '').trim();
  if (itemTrackId && docTrackId) {
    if (itemTrackId !== docTrackId) return false;
    if (
      item.originalFormat &&
      doc.originalFormat &&
      item.originalFormat.toLowerCase() !== doc.originalFormat.toLowerCase()
    ) {
      return false;
    }
    return true;
  }

  if (!sameRecording(item, doc)) return false;
  if (
    item.originalFormat &&
    doc.originalFormat &&
    item.originalFormat.toLowerCase() !== doc.originalFormat.toLowerCase()
  ) {
    return false;
  }
  return getIndexItemSourceSyncLevel(item) === getEffectiveSourceSyncLevel(doc);
}

export function isUserProtectedLibraryCanonical(
  canonical: CanonicalLyricsDocument | null | undefined,
  category?: string,
): boolean {
  if (!canonical) return false;
  if (category === 'Created') return true;
  if (canonical.metadata.sourceType === 'created' || canonical.metadata.sourceType === 'imported') return true;
  if (canonical.metadata.userSelected === true) return true;
  if (canonical.sync.timingSource === 'manually_verified') return true;
  if ((canonical.processing.manualCorrectionsCount ?? 0) > 0) return true;
  return false;
}

import {extractAllArtists, normalizeForMatching} from '@/core/utils/textNormalize';
import {LyricsProviderCandidate, LyricsSearchQuery} from '../models/lyrics';

export interface MatchScoreResult {
  score: number; // 0..1
  accepted: boolean;
  reason: string;
}

export interface MatchScoreOptions {
  strictDuration?: boolean;
}

// Title normalization strips edition labels. Check explicit performance tags
// first so automatic playback does not use a different recording's timestamps.
function performanceTag(title: string): string {
  const match = title.match(/(?:[(\[]|\s[-–—]\s)\s*(live|acoustic|unplugged|instrumental|sped[ -]up|slowed|radio edit|remix)\b/i);
  return match?.[1]?.toLowerCase().replace('-', ' ') ?? '';
}

function tokenSimilarity(a: string, b: string): number {
  if (!a || !b) return 0;
  if (a === b) return 1;
  const setA = new Set(a.split(' ').filter(Boolean));
  const setB = new Set(b.split(' ').filter(Boolean));
  if (setA.size === 0 || setB.size === 0) return 0;

  let intersection = 0;
  setA.forEach(t => {
    if (setB.has(t)) intersection++;
  });
  const union = new Set([...setA, ...setB]).size;
  return intersection / union;
}

function computeTitleSimilarity(qTitle: string, cTitle: string): number {
  const baseSim = tokenSimilarity(qTitle, cTitle);
  if (!qTitle || !cTitle || baseSim >= 0.85) return baseSim;

  const qTokens = qTitle.split(' ').filter(Boolean);
  const cTokens = cTitle.split(' ').filter(Boolean);
  if (qTokens.length === 0 || cTokens.length === 0) return baseSim;

  const [shorter, longer] =
    qTokens.length <= cTokens.length ? [qTitle, cTitle] : [cTitle, qTitle];
  const [shorterTokens, longerTokens] =
    qTokens.length <= cTokens.length ? [qTokens, cTokens] : [cTokens, qTokens];

  // Prefix / subtitle tolerance (e.g. "Appadipodu" vs "Appadipodu Gilli" or "Song" vs "Song (Version)")
  if (longer === shorter || longer.startsWith(`${shorter} `)) {
    const ratio = shorterTokens.length / Math.max(1, longerTokens.length);
    return Math.max(baseSim, Number(Math.min(0.88, 0.72 + ratio * 0.16).toFixed(3)));
  }

  if (shorterTokens.length >= 2) {
    const longerSet = new Set(longerTokens);
    if (shorterTokens.every(t => longerSet.has(t))) {
      const ratio = shorterTokens.length / Math.max(1, longerTokens.length);
      return Math.max(baseSim, Number(Math.min(0.84, 0.68 + ratio * 0.16).toFixed(3)));
    }
  }

  return baseSim;
}

function computeBestArtistSimilarity(queryArtist: string, candidateArtist: string): number {
  const qList = extractAllArtists(queryArtist).map(normalizeForMatching).filter(Boolean);
  const cList = extractAllArtists(candidateArtist).map(normalizeForMatching).filter(Boolean);
  if (qList.length === 0 || cList.length === 0) return 0;

  let best = 0;
  for (const qa of qList) {
    for (const ca of cList) {
      const sim = tokenSimilarity(qa, ca);
      if (sim > best) best = sim;
      if (best === 1) return 1;
    }
  }
  return best;
}

/**
 * Scores a lyrics candidate against the active song metadata.
 * Rejects false matches (wrong artist, large duration mismatch, low title overlap).
 */
export function scoreLyricsCandidate(
  query: LyricsSearchQuery,
  candidate: LyricsProviderCandidate,
  options: MatchScoreOptions = {},
): MatchScoreResult {
  const qTitle = normalizeForMatching(query.title);
  const cTitle = normalizeForMatching(candidate.title);

  const titleSim = computeTitleSimilarity(qTitle, cTitle);
  const artistSim = computeBestArtistSimilarity(query.artist, candidate.artist);

  if (artistSim < 0.5) {
    return {score: 0, accepted: false, reason: 'Artist mismatch'};
  }
  if (titleSim < 0.6) {
    return {score: 0, accepted: false, reason: 'Title mismatch'};
  }

  const strictDuration = options.strictDuration !== false;
  if (strictDuration && performanceTag(query.title) !== performanceTag(candidate.title)) {
    return {score: 0, accepted: false, reason: 'Different recording version'};
  }
  let durationScore = 1;
  if (query.durationMs && query.durationMs > 0 && candidate.durationMs > 0) {
    const diffSec = Math.abs(query.durationMs - candidate.durationMs) / 1000;
    if (strictDuration) {
      if (diffSec > 35) {
        return {score: 0.2, accepted: false, reason: `Duration delta too large (${Math.round(diffSec)}s)`};
      }
      durationScore = Math.max(0, 1 - diffSec / 35);
    } else {
      durationScore = Math.max(0, 1 - Math.min(diffSec, 90) / 90) * 0.85;
    }
  }

  let albumBonus = 0;
  if (query.album && candidate.album) {
    const albumSim = tokenSimilarity(
      normalizeForMatching(query.album),
      normalizeForMatching(candidate.album),
    );
    albumBonus = albumSim * 0.08;
  }

  const syncBonus =
    candidate.syncLevel === 'syllable'
      ? 0.06
      : candidate.syncLevel === 'word'
      ? 0.04
      : candidate.syncLevel === 'line'
      ? 0.02
      : 0;

  const rawScore = titleSim * 0.48 + artistSim * 0.34 + durationScore * 0.12 + albumBonus + syncBonus;
  const clamped = Math.min(1, Number(rawScore.toFixed(3)));
  const accepted = clamped >= 0.72;

  return {
    score: clamped,
    accepted,
    reason: accepted ? 'Matched' : 'Confidence below threshold',
  };
}

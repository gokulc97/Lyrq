import {extractPrimaryArtist, normalizeForMatching} from '@/core/utils/textNormalize';
import {LyricsProviderCandidate, LyricsSearchQuery} from '../models/lyrics';

export interface MatchScoreResult {
  score: number; // 0..1
  accepted: boolean;
  reason: string;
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

/**
 * Scores a lyrics candidate against the active song metadata.
 * Rejects false matches (wrong artist, large duration mismatch, low title overlap).
 */
export function scoreLyricsCandidate(
  query: LyricsSearchQuery,
  candidate: LyricsProviderCandidate,
): MatchScoreResult {
  const qTitle = normalizeForMatching(query.title);
  const cTitle = normalizeForMatching(candidate.title);
  const qArtist = normalizeForMatching(extractPrimaryArtist(query.artist));
  const cArtist = normalizeForMatching(extractPrimaryArtist(candidate.artist));

  const titleSim = tokenSimilarity(qTitle, cTitle);
  const artistSim = tokenSimilarity(qArtist, cArtist);

  if (artistSim < 0.5) {
    return {score: 0, accepted: false, reason: 'Artist mismatch'};
  }
  if (titleSim < 0.6) {
    return {score: 0, accepted: false, reason: 'Title mismatch'};
  }

  let durationScore = 1;
  if (query.durationMs && query.durationMs > 0 && candidate.durationMs > 0) {
    const diffSec = Math.abs(query.durationMs - candidate.durationMs) / 1000;
    if (diffSec > 18) {
      return {score: 0.2, accepted: false, reason: `Duration delta too large (${Math.round(diffSec)}s)`};
    }
    durationScore = Math.max(0, 1 - diffSec / 18);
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

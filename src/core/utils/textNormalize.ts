const FEAT_REGEX = /\s*[(\[]\s*(?:feat\.?|ft\.?|featuring|with)\s+[^)\]]+[)\]]|\s+(?:feat\.?|ft\.?|featuring)\s+.*$/gi;
const SOUNDTRACK_TAG_REGEX =
  /\s*[(\[]\s*(?:from\s+[^)\]]+|original\s+motion\s+picture\s+soundtrack|soundtrack|ost)\s*[)\]]/gi;
const DASH_SOUNDTRACK_REGEX =
  /\s*-\s*(?:from\s+.*|original\s+motion\s+picture\s+soundtrack.*|soundtrack.*|ost.*)$/gi;
const VERSION_SUFFIX_REGEX =
  /\s*[\(\[]((?:\d{4}\s+)?remaster(?:ed)?(?:\s*\d{4})?|deluxe(?:\s*edition)?|live(?:\s+at\s+[^\)\]]+)?|mono|stereo|radio\s+edit|explicit|clean|acoustic|version|bonus\s+track)[^\)\]]*[\)\]]/gi;
const DASH_VERSION_REGEX =
  /\s*-\s*(remaster(ed)?(\s*\d{4})?|live|radio\s+edit|acoustic|mono|stereo|deluxe.*)$/gi;

export function normalizeUnicode(input: string): string {
  return input
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[’‘]/g, "'")
    .replace(/[“”]/g, '"')
    .trim();
}

export function stripFeaturingAndTags(title: string): string {
  return normalizeUnicode(title)
    .replace(FEAT_REGEX, '')
    .replace(SOUNDTRACK_TAG_REGEX, '')
    .replace(DASH_SOUNDTRACK_REGEX, '')
    .replace(/\s*[(\[]\s*(?:official\s+)?(?:music\s+video|lyric(?:s|al)?(?:\s+video)?|audio|video|visuali[sz]er|hd|4k)\s*[)\]]/gi, '')
    .replace(VERSION_SUFFIX_REGEX, '')
    .replace(DASH_VERSION_REGEX, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export function normalizeForMatching(input: string): string {
  return stripFeaturingAndTags(input)
    .toLowerCase()
    .replace(/[^\p{L}\p{M}\p{N}\s]/gu, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export function extractPrimaryArtist(artist: string): string {
  const normalized = normalizeUnicode(artist).replace(/\s+-\s+Topic$/i, '');
  const split = normalized.split(/,|&|\band\b|\bfeat\.?\b|\bft\.?\b|\bx\b/i);
  return (split[0] ?? normalized).trim();
}

/**
 * Returns the full normalized artist string followed by individual credited artists
 * in priority order, deduplicated (helpful when composer precedes vocalist).
 */
export function extractAllArtists(artist: string): string[] {
  const normalized = normalizeUnicode(artist).replace(/\s+-\s+Topic$/i, '').trim();
  if (!normalized) return [];
  const parts = normalized
    .split(/,|&|\band\b|\bfeat\.?\b|\bft\.?\b|\bx\b|\bwith\b|\//i)
    .map(p => p.trim())
    .filter(Boolean);
  const seen = new Set<string>();
  const out: string[] = [];
  for (const entry of [...parts, normalized]) {
    const key = entry.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      out.push(entry);
    }
  }
  return out;
}

export function buildTrackKey(artist: string, title: string): string {
  return `${normalizeForMatching(extractPrimaryArtist(artist))}::${normalizeForMatching(title)}`;
}

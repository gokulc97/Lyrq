import type {CanonicalLyricsDocument} from '../canonical/canonicalSchema';

export type SyncLevel = 'phoneme' | 'syllable' | 'character' | 'word' | 'line' | 'plain';

export type TimingSource = 'native' | 'aligned' | 'estimated' | 'none';

export type TimingProvenance =
  | 'none'
  | 'provider'
  | 'estimated'
  | 'aligned'
  | 'manually_verified';

export type PhonemeUnitType = 'vowel' | 'consonant' | 'diphthong' | 'long_vowel';

export type ConfidenceCategory = 'High' | 'Medium' | 'Low';

export interface LyricPhoneme {
  id?: string;
  symbol: string;
  ipa: string;
  type: PhonemeUnitType;
  startTimeMs: number;
  endTimeMs: number;
  timingOrigin?: TimingProvenance;
  confidence?: number | null;
  needsReview?: boolean;
}

export interface LyricSyllable {
  id?: string;
  text: string;
  startTimeMs: number;
  endTimeMs: number;
  confidence: number | null;
  source?: 'native' | 'aligned' | 'estimated';
  timingOrigin?: TimingProvenance;
  needsReview?: boolean;
  phonemes?: LyricPhoneme[];
}

export interface LyricWord {
  id?: string;
  text: string;
  startTimeMs: number;
  endTimeMs: number;
  timingOrigin?: TimingProvenance;
  confidence?: number | null;
  needsReview?: boolean;
  syllables?: LyricSyllable[];
}

export interface LyricLine {
  id?: string;
  index: number;
  text: string;
  startTimeMs: number;
  endTimeMs: number;
  timingOrigin?: TimingProvenance;
  confidence?: number;
  needsReview?: boolean;
  isInstrumental?: boolean;
  isBackgroundVocal?: boolean;
  speakerId?: string;
  textAlign?: 'left' | 'right';
  words?: LyricWord[];
  translation?: string;
  romanized?: string;
}

export interface LyricsDocument {
  id: string;
  trackId?: string;
  sourceTrackId?: string;
  sourceUrl?: string;
  originalFormat?: string;
  originalSyncLevel?: SyncLevel;
  originalTimingSource?: TimingSource;
  documentVersion?: number;
  updatedAt?: number;
  title: string;
  artist: string;
  album?: string;
  durationMs: number;
  provider: string;
  syncLevel: SyncLevel;
  timingSource?: TimingSource;
  confidenceCategory?: ConfidenceCategory;
  alignmentConfidence?: number;
  language: string;
  confidence: number;
  plainLyrics: string;
  rawSyncedLyrics?: string;
  lines: LyricLine[];
  isInstrumental?: boolean;
  syncOffsetMs?: number;
  processingStatus?: string;
  retrievedAt: number;
  canonicalSource?: CanonicalLyricsDocument;
}

export interface LyricsSearchQuery {
  title: string;
  artist: string;
  album?: string;
  durationMs?: number;
  isrc?: string;
}

export interface LyricsProviderCandidate {
  id: string;
  sourceTrackId?: string;
  sourceUrl?: string;
  originalFormat?: string;
  title: string;
  artist: string;
  album?: string;
  durationMs: number;
  provider: string;
  syncLevel: SyncLevel;
  timingSource?: TimingSource;
  language?: string;
  plainLyrics?: string;
  syncedLyrics?: string;
  ttmlLyrics?: string;
  yrcLyrics?: string;
  syllableLines?: LyricLine[];
  rawSourcePayload?: string;
  translationMap?: Record<number, string>;
  isInstrumental?: boolean;
}

export interface ActiveSyncState {
  lineIndex: number;
  wordIndex: number;
  syllableIndex: number;
  phonemeIndex: number;
  lineProgress: number; // 0..1
  wordProgress: number; // 0..1
  syllableProgress: number; // 0..1
  phonemeProgress: number; // 0..1
}

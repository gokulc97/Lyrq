export type TimingOrigin =
  | 'none'
  | 'provider'
  | 'estimated'
  | 'aligned'
  | 'manually_verified';

export type SyncStatus =
  | 'not_synchronized'
  | 'line_synchronized'
  | 'word_estimated'
  | 'word_verified'
  | 'syllable_estimated'
  | 'syllable_verified'
  | 'phoneme_estimated'
  | 'phoneme_verified'
  | 'fully_verified';

export type SyncGranularity = 'none' | 'line' | 'word' | 'syllable' | 'phoneme';

export type PhonemeType = 'vowel' | 'consonant' | 'diphthong' | 'long_vowel';

export type SyllableStress = 'primary' | 'secondary' | 'unstressed' | 'none';

export type CanonicalTrackType = 'main' | 'backing' | 'instrumental' | 'harmony';

export interface CanonicalPhoneme {
  id: string;
  sequence: number;
  symbol: string;
  ipa: string;
  type: PhonemeType;
  startMs: number;
  endMs: number;
  timingOrigin: TimingOrigin;
  confidence: number | null;
  needsReview?: boolean;
}

export interface CanonicalSyllable {
  id: string;
  sequence: number;
  text: string;
  startMs: number;
  endMs: number;
  stress: SyllableStress;
  timingOrigin: TimingOrigin;
  confidence: number | null;
  needsReview?: boolean;
  phonemes: CanonicalPhoneme[];
}

export interface CanonicalWord {
  id: string;
  sequence: number;
  text: string;
  startMs: number;
  endMs: number;
  timingOrigin: TimingOrigin;
  confidence: number | null;
  needsReview?: boolean;
  syllables: CanonicalSyllable[];
}

export interface CanonicalLine {
  id: string;
  sequence: number;
  text: string;
  startMs: number;
  endMs: number;
  timingOrigin: TimingOrigin;
  confidence: number | null;
  isInstrumental?: boolean;
  isBackgroundVocal?: boolean;
  speakerId?: string;
  textAlign?: 'left' | 'right';
  translation?: string;
  romanized?: string;
  words: CanonicalWord[];
}

export interface CanonicalTrack {
  id: string;
  trackType: CanonicalTrackType;
  speakerId: string;
  lines: CanonicalLine[];
}

export interface CanonicalLyricsMetadata {
  title: string;
  artist: string;
  album?: string;
  language: string;
  durationMs: number;
  isrc?: string;
  provider: string;
  sourceType: 'downloaded' | 'created' | 'imported';
  autoDownloaded?: boolean;
  userSelected?: boolean;
  sourceTrackId?: string;
  sourceUrl?: string;
  originalFormat?: string;
  documentVersion?: number;
  audioReference?: string;
  pronunciationSystem?: string;
  createdAt: string;
  updatedAt: string;
}

export interface CanonicalSyncSummary {
  status: SyncStatus;
  granularity: SyncGranularity;
  timingSource: TimingOrigin;
  offsetMs: number;
  alignmentMethod: string;
  confidence: number | null;
}

export interface PhonemeConversionSummary {
  analyzedSourceLevel: 'plain' | 'line' | 'word' | 'character' | 'syllable' | 'phoneme';
  targetLevel: 'phoneme';
  lineConfidence: number;
  wordConfidence: number;
  syllableConfidence: number;
  phonemeConfidence: number;
}

export interface CanonicalProcessingInfo {
  manualCorrectionsCount: number;
  documentVersion?: number;
  lastEditedAt?: string;
  validationWarnings: string[];
  conversionSummary?: PhonemeConversionSummary;
  originalImportedSnapshot?: {
    provider: string;
    capturedAt: string;
    syncLevel?: 'phoneme' | 'syllable' | 'character' | 'word' | 'line' | 'plain';
    timingSource?: TimingOrigin;
    sourceTrackId?: string;
    sourceUrl?: string;
    originalFormat?: string;
    rawSourceContent?: string;
    language?: string;
    tracks: CanonicalTrack[];
  };
}

export interface CanonicalLyricsDocument {
  schemaVersion: '1.0.0';
  documentId: string;
  metadata: CanonicalLyricsMetadata;
  sync: CanonicalSyncSummary;
  tracks: CanonicalTrack[];
  processing: CanonicalProcessingInfo;
}

export interface LocalLyricsIndexItem {
  durationMs?: number;
  userProtected?: boolean;
  documentId: string;
  filePath: string;
  category: 'Downloads' | 'Created' | 'Exports';
  filename: string;
  title: string;
  artist: string;
  album?: string;
  provider: string;
  syncStatus: SyncStatus;
  sourceSyncLevel?: string;
  language?: string;
  originalFormat?: string;
  sourceTrackId?: string;
  sourceType?: string;
  autoDownloaded?: boolean;
  sourceFilePath?: string | null;
  hasEstimatedTiming: boolean;
  hasVerifiedTiming: boolean;
  updatedAt: string;
}

let idCounter = 0;

export function createStableId(prefix: string): string {
  idCounter = (idCounter + 1) % 1_000_000;
  return `${prefix}_${Date.now().toString(36)}_${idCounter.toString(36)}_${Math.random()
    .toString(36)
    .slice(2, 6)}`;
}

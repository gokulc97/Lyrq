import {LyricsDisplayMode} from '@/core/types';
import {ActiveSyncState, LyricsDocument} from '../models/lyrics';
import {resolveLyricsHierarchyForDisplay} from './lyricsHierarchyResolver';
import {computeSyncState} from './syncEngine';

export interface PlaybackClockSnapshot {
  positionMs: number;
  isPlaying: boolean;
  playbackSpeed: number;
  updatedAt: number;
  syncOffsetMs: number;
}

/**
 * Computes the authoritative playback timestamp from MediaSession metadata,
 * accounting for playbackSpeed, pause/resume, seeking, and user syncOffsetMs.
 * Uses playback timestamp as the sole source of truth for active syllable lookup.
 */
export class LyricsPlaybackSynchronizer {
  private lastSignature = '';

  computeCurrentPositionMs(snapshot: PlaybackClockSnapshot, nowMs = Date.now()): number {
    if (!snapshot.isPlaying) {
      return Math.max(0, snapshot.positionMs + snapshot.syncOffsetMs);
    }
    const elapsed = Math.max(0, nowMs - snapshot.updatedAt);
    const livePos = snapshot.positionMs + elapsed * (snapshot.playbackSpeed || 1);
    return Math.max(0, livePos + snapshot.syncOffsetMs);
  }

  evaluate(
    doc: LyricsDocument | null,
    snapshot: PlaybackClockSnapshot,
    nowMs = Date.now(),
  ): {positionMs: number; syncState: ActiveSyncState; changed: boolean} {
    const positionMs = this.computeCurrentPositionMs(snapshot, nowMs);
    const syncState = computeSyncState(doc, positionMs);

    // Quantize progress to 5% steps to prevent redundant React state updates at 60Hz
    const qLine = Math.round(syncState.lineProgress * 20);
    const qWord = Math.round(syncState.wordProgress * 20);
    const qSyl = Math.round(syncState.syllableProgress * 20);
    const qPhn = Math.round(syncState.phonemeProgress * 20);
    const sig = `${syncState.lineIndex}:${syncState.wordIndex}:${syncState.syllableIndex}:${syncState.phonemeIndex}:${qLine}:${qWord}:${qSyl}:${qPhn}`;
    const changed = sig !== this.lastSignature;
    if (changed) this.lastSignature = sig;

    return {positionMs, syncState, changed};
  }

  evaluateForMode(
    doc: LyricsDocument | null,
    mode: LyricsDisplayMode,
    snapshot: PlaybackClockSnapshot,
    nowMs = Date.now(),
  ): {positionMs: number; syncState: ActiveSyncState; changed: boolean} {
    const {resolvedDoc} = resolveLyricsHierarchyForDisplay(doc, mode);
    return this.evaluate(resolvedDoc, snapshot, nowMs);
  }

  reset(): void {
    this.lastSignature = '';
  }
}

export const lyricsPlaybackSynchronizer = new LyricsPlaybackSynchronizer();

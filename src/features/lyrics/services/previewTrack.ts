import {useMusicStore, PREVIEW_ID} from '@/app/store/useMusicStore';
import {useLyricsStore} from '@/app/store/useLyricsStore';
import {parseLrc} from '../engine/lrcParser';

const score = [
  '[00:00.00]<00:00.00>Down <00:00.75>by <00:01.25>the <00:01.75>wa<00:02.40>ter<00:03.80>',
  '[00:04.00]<00:04.00>We <00:04.60>let <00:05.10>the <00:05.60>cit<00:06.10>y <00:06.50>fade<00:07.95>',
  '[00:08.00]<00:08.00>One <00:08.80>street<00:09.45>light <00:10.35>at <00:10.80>a <00:11.15>time<00:12.00>',
  '[00:12.00]<00:12.00>Your <00:12.70>shad<00:13.40>ow <00:14.00>meets <00:14.85>mine<00:15.95>',
  '[00:16.00]<00:16.00>We <00:16.70>turn <00:17.40>the <00:17.90>cor<00:18.60>ner<00:19.60>',
  '[00:20.00]<00:20.00>The <00:20.50>riv<00:21.20>er <00:21.70>keeps <00:22.60>time<00:24.00>',
].join('\n');

export function startPreview() {
  if (useMusicStore.getState().session) return;
  const title = 'Streetlight';
  const artist = 'Lyrq';
  const durationMs = 24000;
  const track = parseLrc(score, durationMs);
  useMusicStore.getState().setSession({
    title,
    artist,
    durationMs,
    sessionId: PREVIEW_ID,
    packageName: 'com.lyrq',
    appName: 'Preview',
    album: 'Silent preview',
    artworkUri: null,
    positionMs: 4100,
    isPlaying: true,
    playbackState: 'playing',
    playbackSpeed: 1,
    canPlay: true,
    canPause: true,
    canSeek: true,
    canSkipNext: false,
    canSkipPrevious: false,
    updatedAt: Date.now(),
  });
  useLyricsStore.getState().updatePosition(4100);
  useLyricsStore.getState().setDocument({
    ...track,
    lines: track.lines.map((line, i) => ({...line, speakerId: i % 4 < 2 ? 'lead' : 'reply'})),
    title,
    artist,
    durationMs,
    id: PREVIEW_ID,
    provider: 'Lyrq',
    timingSource: 'native',
    language: 'en',
    confidence: 1,
    retrievedAt: Date.now(),
  });
}

export function stopPreview() {
  if (useMusicStore.getState().session?.sessionId !== PREVIEW_ID) return;
  useMusicStore.getState().setSession(null);
  useLyricsStore.getState().clear();
}

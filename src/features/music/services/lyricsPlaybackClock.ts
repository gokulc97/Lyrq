import {useLyricsStore} from '@/app/store/useLyricsStore';
import {PREVIEW_ID, samePlaybackTrack, useMusicStore} from '@/app/store/useMusicStore';
import {useSettingsStore} from '@/app/store/useSettingsStore';
import {isPlaybackAdvancing, playbackPositionMs} from '@/features/lyrics/synchronization/lyricsPlaybackSynchronizer';
import {readPlaybackSnapshot} from '@/native/android/LyrqNative';

export function startLyricsPlaybackClock() {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let stopped = false;
  let documentRevision = 0;

  // Keep the progress bar at its normal cadence. Wake sooner for the next line,
  // leaving continuous word and syllable animation to the native views.
  function schedule() {
    if (timer !== undefined) clearTimeout(timer);
    const {session} = useMusicStore.getState();
    if (stopped || !session || !isPlaybackAdvancing(session)) return;
    const {document, syncState} = useLyricsStore.getState();
    const next = document?.lines[syncState.lineIndex + 1];
    let wait = 100;
    if (next && document?.syncLevel !== 'plain') {
      const position = playbackPositionMs(session) + useSettingsStore.getState().lyricsSyncOffsetMs;
      const remaining = (next.startTimeMs - position) / session.playbackSpeed;
      wait = Math.max(1, Math.min(wait, Math.ceil(remaining)));
    }
    timer = setTimeout(() => {
      useMusicStore.getState().tickPosition();
      sync();
    }, wait);
  }

  function sync() {
    const {session} = useMusicStore.getState();
    if (session) {
      const {lyricsSyncOffsetMs, lyricsDisplayMode} = useSettingsStore.getState();
      useLyricsStore.getState().updatePosition(playbackPositionMs(session) + lyricsSyncOffsetMs, lyricsDisplayMode);
    }
    schedule();
  }

  // A new document may arrive seconds after the original play event. Confirm
  // the anchor without waiting to display the lyrics or starting a new search.
  function confirmPosition(revision: number) {
    const {session} = useMusicStore.getState();
    if (!session || session.sessionId === PREVIEW_ID) return;
    readPlaybackSnapshot().then(sample => {
      const current = useMusicStore.getState();
      if (stopped || revision !== documentRevision || current.session !== session || !sample ||
          sample.updatedAt < session.updatedAt || !samePlaybackTrack(session, sample)) return;
      current.setSession(sample);
    }).catch(() => {
      // Continue from the last MediaSession event if the controller went away.
    });
  }

  const offMusic = useMusicStore.subscribe((state, previous) => {
    if (state.session !== previous.session) sync();
  });
  const offLyrics = useLyricsStore.subscribe((state, previous) => {
    if (state.document === previous.document) return;
    schedule();
    documentRevision++;
    if (state.document) confirmPosition(documentRevision);
  });
  const offSettings = useSettingsStore.subscribe((state, previous) => {
    if (state.lyricsSyncOffsetMs !== previous.lyricsSyncOffsetMs) sync();
  });
  sync();
  return () => {
    stopped = true;
    if (timer !== undefined) clearTimeout(timer);
    offMusic();
    offLyrics();
    offSettings();
  };
}

import {useLyricsStore} from '@/app/store/useLyricsStore';
import {PREVIEW_ID, useMusicStore} from '@/app/store/useMusicStore';
import {useSettingsStore} from '@/app/store/useSettingsStore';
import {useSystemStore} from '@/app/store/useSystemStore';
import {lyricsDiscoveryEngine} from '@/features/lyrics/engine/lyricsDiscoveryEngine';
import {lyricsLocalStorageService} from '@/features/lyrics/services/lyricsLocalStorageService';
import {LyrqNative} from '@/native/android/LyrqNative';

export function syncProviderCredentialsFromSettings(): void {
  const s = useSettingsStore.getState();
  lyricsDiscoveryEngine.liriqoProvider.configure(
    s.liriqoEndpoint || null,
    s.liriqoApiKey || null,
  );
  lyricsDiscoveryEngine.geniusProvider.setApiToken(s.geniusApiToken || null);
  lyricsDiscoveryEngine.customProvider.configure(
    s.customLyricsEndpoint || null,
    s.customLyricsApiKey || null,
  );
}

function triggerAutoLyricsIfEnabled(session: {
  title: string;
  artist: string;
  album?: string;
  durationMs?: number;
}): void {
  const {autoLyricsSearch} = useSettingsStore.getState();
  if (!autoLyricsSearch) return;
  if (!session.title.trim() || !session.artist.trim()) return;

  useLyricsStore.getState().fetchForTrack({
    title: session.title.trim(),
    artist: session.artist.trim(),
    album: session.album?.trim() || undefined,
    durationMs: session.durationMs,
  });
}

export async function initializeMusicSessionBridge(): Promise<() => void> {
  syncProviderCredentialsFromSettings();

  const settings = useSettingsStore.getState();
  settings.refreshCustomFontsFromNative().catch(() => {});
  lyricsLocalStorageService.warmCache().catch(() => {});
  settings.syncSurfacesToNative();
  LyrqNative.setAutoRotate(settings.surfaces.inAppAutoRotate).catch(() => {});
  LyrqNative.setKeepScreenAwake(settings.surfaces.inAppKeepScreenAwake).catch(() => {});
  LyrqNative.startMonitoring().catch(() => {});

  const initialAudio = await LyrqNative.getAudioOutput().catch(() => null);
  if (initialAudio) useSystemStore.getState().setAudioOutput(initialAudio);

  const initialPerms = await LyrqNative.getPermissionStatus().catch(() => null);
  if (initialPerms) useSystemStore.getState().setPermissions(initialPerms);

  const initial = await LyrqNative.getCurrentMusicSession();
  if (initial) {
    const {lyricsSyncOffsetMs, lyricsDisplayMode} = useSettingsStore.getState();
    useMusicStore.getState().setSession(initial);
    useLyricsStore.getState().updatePosition(initial.positionMs + lyricsSyncOffsetMs, lyricsDisplayMode);
    triggerAutoLyricsIfEnabled(initial);
  }

  const unsubMusic = LyrqNative.onMusicSessionChanged(session => {
    const prev = useMusicStore.getState().session;
    if (!session && prev?.sessionId === PREVIEW_ID) return;
    if (prev?.sessionId === PREVIEW_ID) useLyricsStore.getState().clear();
    useMusicStore.getState().setSession(session);

    if (!session || (!session.title && !session.artist)) {
      return;
    }

    const {lyricsSyncOffsetMs, lyricsDisplayMode} = useSettingsStore.getState();
    const prevKey = prev ? `${prev.artist.trim().toLowerCase()}::${prev.title.trim().toLowerCase()}` : '';
    const nextKey = `${session.artist.trim().toLowerCase()}::${session.title.trim().toLowerCase()}`;
    const stabilizedPosMs = useMusicStore.getState().interpolatedPositionMs;

    useLyricsStore.getState().updatePosition(stabilizedPosMs + lyricsSyncOffsetMs, lyricsDisplayMode);

    if (prevKey !== nextKey) {
      triggerAutoLyricsIfEnabled(session);
    }
  });

  const unsubAudio = LyrqNative.onAudioOutputChanged(output => {
    useSystemStore.getState().setAudioOutput(output);
  });

  return () => {
    unsubMusic();
    unsubAudio();
    LyrqNative.stopMonitoring().catch(() => {});
  };
}

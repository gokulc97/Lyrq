import {extractAllArtists, extractPrimaryArtist, stripFeaturingAndTags} from '@/core/utils/textNormalize';
import {LyricsProviderCandidate, LyricsSearchQuery} from '../models/lyrics';
import {scoreLyricsCandidate} from '../engine/lyricsMatcher';
import {parseLrc} from '../engine/lrcParser';
import {ILyricsProvider} from './ILyricsProvider';

interface NeteaseSearchSong {
  id: number;
  name: string;
  duration?: number;
  dt?: number;
  ar?: Array<{name?: string}>;
  artists?: Array<{name?: string}>;
  album?: {name?: string};
}

interface NeteaseLyricResponse {
  lrc?: {lyric?: string};
  klyric?: {lyric?: string};
  yrc?: {lyric?: string};
  tlyric?: {lyric?: string};
  romalrc?: {lyric?: string};
}

/**
 * Independent public NetEase Cloud Music lyrics adapter.
 * Requests YRC (syllable/character karaoke), LRC (line-sync), and translated lyrics,
 * emitting distinct candidates when a track provides both YRC and LRC formats.
 */
export class NeteaseProvider implements ILyricsProvider {
  readonly id = 'netease';
  readonly name = 'NetEase Cloud Music';
  readonly priority = 25;
  readonly requiresCredentials = false;

  isConfigured(): boolean {
    return true;
  }

  async search(query: LyricsSearchQuery, signal?: AbortSignal): Promise<LyricsProviderCandidate[]> {
    const cleanTitle = stripFeaturingAndTags(query.title) || query.title.trim();
    const artists = extractAllArtists(query.artist);
    const primaryArtist = extractPrimaryArtist(query.artist) || artists[0] || '';
    const keyword = `${primaryArtist} ${cleanTitle}`.trim();
    if (!keyword) return [];

    const fetchSearchHits = async (kw: string) => {
      const searchUrl = `https://music.163.com/api/search/get?s=${encodeURIComponent(kw)}&type=1&limit=12`;
      const searchRes = await fetch(searchUrl, {
        headers: {
          Referer: 'https://music.163.com/',
          Accept: 'application/json',
        },
        signal,
      });
      if (!searchRes.ok) return [] as NeteaseSearchSong[];
      const searchJson = (await searchRes.json()) as {
        result?: {songs?: NeteaseSearchSong[]};
      };
      return searchJson.result?.songs ?? [];
    };

    const scoreSongs = (songs: NeteaseSearchSong[]) =>
      songs
        .map(song => {
          const artist =
            (song.artists ?? song.ar)?.map(a => a.name).filter(Boolean).join(', ') || '';
          const durationMs = song.duration ?? song.dt ?? 0;
          const match = scoreLyricsCandidate(
            query,
            {
              id: String(song.id),
              provider: this.id,
              title: song.name,
              artist,
              album: song.album?.name,
              durationMs,
              syncLevel: 'line',
            },
            {strictDuration: false},
          );
          return {song, artist, durationMs, score: match.score};
        })
        .filter(hit => hit.score >= 0.35)
        .sort((a, b) => b.score - a.score)
        .slice(0, 5);

    try {
      let top = scoreSongs(await fetchSearchHits(keyword));
      if (top.length === 0 && cleanTitle) {
        const secondaryArtist = artists.find(
          a => a.toLowerCase() !== primaryArtist.toLowerCase() && a.length >= 2,
        );
        const fallbackKw = secondaryArtist ? `${secondaryArtist} ${cleanTitle}` : cleanTitle;
        if (fallbackKw.toLowerCase() !== keyword.toLowerCase()) {
          top = scoreSongs(await fetchSearchHits(fallbackKw));
        }
      }
      if (top.length === 0) return [];

      const candidates: LyricsProviderCandidate[] = [];

      await Promise.all(
        top.map(async ({song, artist, durationMs}) => {
          try {
            const lyricUrl = `https://music.163.com/api/song/lyric?id=${song.id}&lv=1&kv=1&tv=-1&yv=1`;
            const lRes = await fetch(lyricUrl, {
              headers: {
                Referer: 'https://music.163.com/',
                Accept: 'application/json',
              },
              signal,
            });
            if (!lRes.ok) return;

            const lJson = (await lRes.json()) as NeteaseLyricResponse;
            const yrc = lJson.yrc?.lyric?.trim();
            const lrc = lJson.lrc?.lyric?.trim();
            const klyric = lJson.klyric?.lyric?.trim();

            if (!yrc && !lrc && !klyric) return;

            const yrcOrK = yrc || (klyric && /\(\d+,\d+,\d+\)/.test(klyric) ? klyric : undefined);
            const translationMap = lJson.tlyric?.lyric
              ? Object.fromEntries(
                  parseLrc(lJson.tlyric.lyric)
                    .lines.filter(l => !l.isInstrumental)
                    .map(l => [l.startTimeMs, l.text]),
                )
              : undefined;

            if (yrcOrK) {
              candidates.push({
                id: `netease:${song.id}:yrc`,
                sourceTrackId: String(song.id),
                sourceUrl: `https://music.163.com/song?id=${song.id}`,
                originalFormat: 'YRC (NetEase Karaoke)',
                title: song.name,
                artist,
                album: song.album?.name,
                durationMs,
                provider: this.id,
                syncLevel: 'syllable',
                timingSource: 'native',
                yrcLyrics: yrcOrK,
                syncedLyrics: lrc,
                translationMap,
              });
            }

            if (lrc) {
              candidates.push({
                id: `netease:${song.id}:lrc`,
                sourceTrackId: String(song.id),
                sourceUrl: `https://music.163.com/song?id=${song.id}`,
                originalFormat: 'LRC',
                title: song.name,
                artist,
                album: song.album?.name,
                durationMs,
                provider: this.id,
                syncLevel: 'line',
                timingSource: 'native',
                syncedLyrics: lrc,
                translationMap,
              });
            } else if (!yrcOrK && klyric) {
              candidates.push({
                id: `netease:${song.id}:plain`,
                sourceTrackId: String(song.id),
                sourceUrl: `https://music.163.com/song?id=${song.id}`,
                originalFormat: 'Plain Text',
                title: song.name,
                artist,
                album: song.album?.name,
                durationMs,
                provider: this.id,
                syncLevel: 'plain',
                timingSource: 'none',
                plainLyrics: klyric,
                translationMap,
              });
            }
          } catch {
            // Skip individual song fetch failure
          }
        }),
      );

      return candidates;
    } catch {
      return [];
    }
  }
}

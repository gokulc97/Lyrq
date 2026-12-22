import {extractPrimaryArtist, stripFeaturingAndTags} from '@/core/utils/textNormalize';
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
 * Requests YRC (syllable/character karaoke), LRC (line-sync), and translated lyrics.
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
    const cleanTitle = stripFeaturingAndTags(query.title);
    const primaryArtist = extractPrimaryArtist(query.artist);
    const keyword = `${primaryArtist} ${cleanTitle}`.trim();
    if (!keyword) return [];

    try {
      const searchUrl = `https://music.163.com/api/search/get?s=${encodeURIComponent(keyword)}&type=1&limit=12`;
      const searchRes = await fetch(searchUrl, {
        headers: {
          Referer: 'https://music.163.com/',
          Accept: 'application/json',
        },
        signal,
      });
      if (!searchRes.ok) return [];

      const searchJson = (await searchRes.json()) as {
        result?: {songs?: NeteaseSearchSong[]};
      };
      const songs = searchJson.result?.songs ?? [];
      if (songs.length === 0) return [];

      // Score the metadata before spending requests on lyric files.
      const top = songs.map(song => {
        const artist = (song.artists ?? song.ar)?.map(a => a.name).filter(Boolean).join(', ') || '';
        const durationMs = song.duration ?? song.dt ?? 0;
        const match = scoreLyricsCandidate(query, {
          id: String(song.id), provider: this.id, title: song.name, artist, album: song.album?.name,
          durationMs, syncLevel: 'line',
        });
        return {song, artist, durationMs, score: match.score};
      }).filter(hit => hit.score >= 0.55).sort((a, b) => b.score - a.score).slice(0, 4);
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

            candidates.push({
              id: `netease:${song.id}`,
              sourceTrackId: String(song.id),
              sourceUrl: `https://music.163.com/song?id=${song.id}`,
              originalFormat: yrcOrK ? 'YRC (NetEase Karaoke)' : lrc ? 'LRC' : 'Plain Text',
              title: song.name,
              artist,
              album: song.album?.name,
              durationMs,
              provider: this.id,
              syncLevel: yrcOrK ? 'syllable' : lrc ? 'line' : 'plain',
              timingSource: yrcOrK || lrc ? 'native' : 'none',
              yrcLyrics: yrcOrK,
              syncedLyrics: lrc,
              translationMap: lJson.tlyric?.lyric ? Object.fromEntries(
                parseLrc(lJson.tlyric.lyric).lines.filter(l => !l.isInstrumental).map(l => [l.startTimeMs, l.text]),
              ) : undefined,
            });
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

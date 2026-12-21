import {scoreLyricsCandidate} from '@/features/lyrics/engine/lyricsMatcher';
import {LyricsProviderCandidate} from '@/features/lyrics/models/lyrics';

describe('lyricsMatcher', () => {
  const baseCandidate: LyricsProviderCandidate = {
    id: 'lrclib:1',
    title: 'Midnight City',
    artist: 'M83',
    album: "Hurry Up, We're Dreaming",
    durationMs: 243_000,
    provider: 'lrclib',
    syncLevel: 'line',
  };

  it('accepts exact and normalized featuring/remaster matches', () => {
    const res = scoreLyricsCandidate(
      {
        title: 'Midnight City (2011 Remastered) [feat. Someone]',
        artist: 'M83',
        album: "Hurry Up, We're Dreaming",
        durationMs: 244_000,
      },
      baseCandidate,
    );
    expect(res.accepted).toBe(true);
    expect(res.score).toBeGreaterThan(0.8);
  });

  it('rejects wrong artist', () => {
    const res = scoreLyricsCandidate(
      {title: 'Midnight City', artist: 'Totally Different Artist', durationMs: 243_000},
      baseCandidate,
    );
    expect(res.accepted).toBe(false);
  });

  it('rejects large duration mismatch to prevent wrong song match', () => {
    const res = scoreLyricsCandidate(
      {title: 'Midnight City', artist: 'M83', durationMs: 120_000},
      baseCandidate,
    );
    expect(res.accepted).toBe(false);
  });
});

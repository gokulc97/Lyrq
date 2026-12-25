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

  it('separates explicit recording versions during automatic playback but allows manual search', () => {
    const acoustic = {...baseCandidate, title: 'Midnight City (Acoustic)'};
    expect(scoreLyricsCandidate(baseCandidate, acoustic).accepted).toBe(false);
    expect(scoreLyricsCandidate(acoustic, baseCandidate).accepted).toBe(false);
    expect(scoreLyricsCandidate(acoustic, {...acoustic, title: 'Midnight City - Acoustic'}).accepted).toBe(true);
    expect(scoreLyricsCandidate(baseCandidate, acoustic, {strictDuration: false}).accepted).toBe(true);
    const literal = {...baseCandidate, title: 'Live and Learn'};
    expect(scoreLyricsCandidate(literal, literal).accepted).toBe(true);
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

  it('matches soundtrack suffix (- From "Movie") and composer-first multi-artist credits', () => {
    const res = scoreLyricsCandidate(
      {
        title: 'Appadipodu - From "Gilli"',
        artist: 'Vidyasagar, KK, Anuradha Sriram, Pa. Vijay',
        durationMs: 291_000,
      },
      {
        id: 'lrclib:999',
        title: 'Appadipodu',
        artist: 'KK, Anuradha Sriram',
        durationMs: 290_000,
        provider: 'lrclib',
        syncLevel: 'word',
      },
    );
    expect(res.accepted).toBe(true);
    expect(res.score).toBeGreaterThanOrEqual(0.8);
  });

  it('keeps manual search hits across wider duration diffs when strictDuration is false', () => {
    const res = scoreLyricsCandidate(
      {title: 'Midnight City', artist: 'M83', durationMs: 180_000},
      baseCandidate,
      {strictDuration: false},
    );
    expect(res.score).toBeGreaterThan(0.75);
  });
});

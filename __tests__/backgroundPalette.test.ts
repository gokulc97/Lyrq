import {
  generateRandomBackgroundPalette,
  makeAlbumArtPalette,
  normalizeRandomBackgroundPalette,
  REFERENCE_BACKGROUND_PALETTE,
  resolveCinematicPalette,
} from '@/features/visuals/utils/backgroundPalette';

describe('cinematic background palettes', () => {
  it('creates deterministic, distinct, controlled random palettes from a stable seed', () => {
    const first = generateRandomBackgroundPalette(9_876_543);
    const second = generateRandomBackgroundPalette(9_876_543);

    expect(first).toEqual(second);
    expect(first.primary).toMatch(/^#[0-9A-F]{6}$/);
    expect(first.secondary).toMatch(/^#[0-9A-F]{6}$/);
    expect(first.primary).not.toBe(first.secondary);
    expect(first.primary).not.toBe('#000000');
    expect(first.secondary).not.toBe('#000000');
  });

  it('keeps random palettes stable when restored and repairs invalid persisted values', () => {
    const generated = generateRandomBackgroundPalette(1_234);
    expect(normalizeRandomBackgroundPalette(generated)).toEqual(generated);

    const repaired = normalizeRandomBackgroundPalette({
      id: 'broken',
      primary: '#FFFFFF',
      secondary: '#FFFFFF',
      generatedAt: 321,
    });
    expect(repaired.id).toBe('broken');
    expect(repaired.primary).not.toBe(repaired.secondary);
    expect(repaired.primary).not.toBe('#FFFFFF');
  });

  it('uses two readable dominant artwork colours and falls back cleanly when artwork is missing', () => {
    const palette = makeAlbumArtPalette('#FA174D', '#0BB7E5', 'artwork-1');
    expect(palette).not.toBeNull();
    expect(palette?.primary).not.toBe(palette?.secondary);

    const random = generateRandomBackgroundPalette(678);
    const albumRender = resolveCinematicPalette(
      'album_art_generated',
      random,
      '#FA174D',
      '#0BB7E5',
      'artwork-1',
    );
    expect(albumRender.key).toBe('artwork-artwork-1');
    expect(albumRender.primary).toBe(palette?.primary);
    expect(albumRender.secondary).toBe(palette?.secondary);

    expect(
      resolveCinematicPalette('album_art_generated', random, undefined, undefined, 'missing'),
    ).toEqual(REFERENCE_BACKGROUND_PALETTE);
  });
});

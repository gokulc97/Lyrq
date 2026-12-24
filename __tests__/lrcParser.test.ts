import {parseLrc, parsePlainLyrics} from '@/features/lyrics/engine/lrcParser';
import {lyricsDiscoveryEngine} from '@/features/lyrics/engine/lyricsDiscoveryEngine';
import {parseLyricsfileYaml} from '@/features/lyrics/engine/lyricsfileYamlParser';
import {LrclibProvider} from '@/features/lyrics/providers/LrclibProvider';

describe('lrcParser', () => {
  it('parses standard line-synchronized LRC timestamps', () => {
    const lrc = [
      '[ar:M83]',
      '[ti:Midnight City]',
      '[00:10.50]Waiting in a car',
      '[00:14.00]Waiting for a ride in the dark',
    ].join('\n');

    const res = parseLrc(lrc, 240_000);
    expect(res.syncLevel).toBe('line');
    expect(res.lines).toHaveLength(2);
    expect(res.lines[0]?.startTimeMs).toBe(10_500);
    expect(res.lines[0]?.endTimeMs).toBe(14_000);
    expect(res.lines[0]?.text).toBe('Waiting in a car');
    expect(res.lines[1]?.startTimeMs).toBe(14_000);
  });

  it('parses enhanced LRC word-level timestamps without fabricating syllable timings', () => {
    const elrc = '[00:05.00]<00:05.00>I <00:05.30>really <00:05.80>love <00:06.20>music';
    const res = parseLrc(elrc, 30_000);

    expect(res.syncLevel).toBe('word');
    expect(res.lines[0]?.words).toHaveLength(4);
    expect(res.lines[0]?.words?.[1]?.text).toBe('really');
    expect(res.lines[0]?.words?.[1]?.startTimeMs).toBe(5300);
    expect(res.lines[0]?.words?.[1]?.endTimeMs).toBe(5800);
    expect(res.lines[0]?.words?.[1]?.syllables).toBeUndefined();
  });

  it('parses plain lyrics cleanly', () => {
    const lines = parsePlainLyrics('Line one\n\nLine two');
    expect(lines).toHaveLength(2);
    expect(lines[1]?.text).toBe('Line two');
  });

  it('parses LRCLIB Lyricsfile YAML word-level and syllable-level timestamps accurately', () => {
    const yaml = [
      "version: '1.0'",
      'metadata:',
      '  title: Blinding Lights',
      '  artist: The Weeknd',
      '  album: After Hours',
      '  duration_ms: 203000',
      '  instrumental: false',
      '  language: en',
      'lines:',
      "- text: ''",
      '  start_ms: 14810',
      '  end_ms: 26950',
      "- text: I've been tryna call",
      '  start_ms: 27880',
      '  end_ms: 29400',
      '  words:',
      "  - text: 'I''ve '",
      '    start_ms: 27919',
      "  - text: 'been '",
      '    start_ms: 28308',
      "  - text: 'tryna '",
      '    start_ms: 28599',
      '  - text: call',
      '    start_ms: 28910',
      'plain: |+',
      "  I've been tryna call",
    ].join('\n');

    const res = parseLyricsfileYaml(yaml, 203000);
    expect(res.syncLevel).toBe('word');
    expect(res.language).toBe('en');
    expect(res.lines).toHaveLength(2);
    expect(res.lines[0]?.isInstrumental).toBe(true);
    expect(res.lines[1]?.words).toHaveLength(4);
    expect(res.lines[1]?.words?.[0]?.text).toBe("I've");
    expect(res.lines[1]?.words?.[0]?.startTimeMs).toBe(27919);
    expect(res.lines[1]?.words?.[0]?.endTimeMs).toBe(28308);
    expect(res.lines[1]?.words?.[3]?.text).toBe('call');
    expect(res.lines[1]?.words?.[3]?.endTimeMs).toBe(29400);

    const sylYaml = [
      "version: '1.0'",
      'lines:',
      '- text: beautiful',
      '  start_ms: 1000',
      '  end_ms: 2200',
      '  words:',
      '  - text: beautiful',
      '    start_ms: 1000',
      '    end_ms: 2200',
      '    syllables:',
      '    - text: beau',
      '      start_ms: 1000',
      '      end_ms: 1400',
      '    - text: ti',
      '      start_ms: 1400',
      '      end_ms: 1800',
      '    - text: ful',
      '      start_ms: 1800',
      '      end_ms: 2200',
    ].join('\n');

    const sylRes = parseLyricsfileYaml(sylYaml, 5000);
    expect(sylRes.syncLevel).toBe('syllable');
    expect(sylRes.lines[0]?.words?.[0]?.syllables).toHaveLength(3);
    expect(sylRes.lines[0]?.words?.[0]?.syllables?.[1]?.text).toBe('ti');
  });

  it('LrclibProvider searches both LRC and YAML and prioritizes word-level YAML over line-level LRC', async () => {
    const provider = new LrclibProvider();
    const originalFetch = globalThis.fetch;

    const lineOnlyPayload = {
      id: 101,
      trackName: 'Blinding Lights',
      artistName: 'The Weeknd',
      duration: 200,
      hasWordSync: false,
      syncedLyrics: '[00:27.88] I have been tryna call',
      plainLyrics: 'I have been tryna call',
    };

    const wordYamlPayload = {
      id: 202,
      trackName: 'Blinding Lights',
      artistName: 'The Weeknd',
      duration: 203,
      hasWordSync: true,
      syncedLyrics: '[00:27.88] I have been tryna call',
      lyricsfile: [
        "version: '1.0'",
        'lines:',
        '- text: I have been tryna call',
        '  start_ms: 27880',
        '  end_ms: 29400',
        '  words:',
        '  - text: I ',
        '    start_ms: 27880',
        '  - text: have ',
        '    start_ms: 28100',
        '  - text: been ',
        '    start_ms: 28350',
        '  - text: tryna ',
        '    start_ms: 28600',
        '  - text: call',
        '    start_ms: 28900',
      ].join('\n'),
      plainLyrics: 'I have been tryna call',
    };

    globalThis.fetch = jest.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('/api/get?')) {
        return {
          ok: true,
          json: async () => lineOnlyPayload,
        } as unknown as Response;
      }
      return {
        ok: true,
        json: async () => [lineOnlyPayload, wordYamlPayload],
      } as unknown as Response;
    }) as typeof fetch;

    try {
      const results = await provider.search({
        title: 'Blinding Lights',
        artist: 'The Weeknd',
        durationMs: 200000,
      });

      expect(results.length).toBe(3);
      expect(results[0]?.id).toBe('lrclib:202');
      expect(results[0]?.syncLevel).toBe('word');
      expect(results[0]?.originalFormat).toBe('Lyricsfile YAML');
      expect(results[0]?.timingSource).toBe('native');
      expect(results.some(r => r.id === 'lrclib:202:lrc' && r.originalFormat === 'LRC')).toBe(
        true,
      );

      const doc = lyricsDiscoveryEngine.materializeAndValidate(results[0]!, 0.98, 203000);
      expect(doc?.syncLevel).toBe('word');
      expect(doc?.originalSyncLevel).toBe('word');
      expect(doc?.originalFormat).toBe('Lyricsfile YAML');
      expect(doc?.lines[0]?.words).toHaveLength(5);
    } finally {
      globalThis.fetch = originalFetch;
    }
  });
});

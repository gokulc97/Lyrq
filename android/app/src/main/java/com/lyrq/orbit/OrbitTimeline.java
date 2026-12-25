package com.lyrq.orbit;

import java.util.ArrayList;
import java.util.List;
import java.util.regex.Pattern;

/** One continuous depth coordinate. Integer positions are stationary, in-focus cues. */
public final class OrbitTimeline {
    private static final Pattern INTERLUDE = Pattern.compile(
        "[\\s♪♫♬♩🎵🎶\uFE0F.…•–—-]*|\\s*[\\[(]?\\s*(?:instrumental|interlude)\\s*[\\])]?\\s*",
        Pattern.CASE_INSENSITIVE);

    public static boolean isInterlude(String text) {
        return INTERLUDE.matcher(text).matches();
    }

    public static final class Cue {
        public final String text;
        public final long start, end;
        final boolean phraseStart;
        final long[] beats;

        public Cue(String text, long startMs, long endMs) {
            this(text, startMs, endMs, false, null);
        }

        public Cue(String text, long startMs, long endMs, boolean phraseStart, long[] beats) {
            this.text = isInterlude(text) ? "" : text;
            this.start = startMs;
            this.end = endMs;
            this.phraseStart = phraseStart;
            this.beats = beats;
        }
    }

    final List<Cue> cues = new ArrayList<>();

    // Tile creation order changes when seeking. Resolve the sequence in song
    // order once, lazily, so text-only styles never pay for symbol lookups.
    private LyricSymbol[] symbols;

    LyricSymbol symbolAt(int index) {
        if (symbols == null) {
            symbols = new LyricSymbol[cues.size()];
            LyricSymbol.Sequence sequence = new LyricSymbol.Sequence();
            for (int i = 0; i < cues.size(); i++) {
                String text = cues.get(i).text;
                if (!text.isEmpty()) symbols[i] = sequence.next(text);
            }
        }
        return symbols[index];
    }

    // Consecutive note markers belong to one continuous break. A short break
    // keeps the last word on screen and never occupies a camera stop.
    public OrbitTimeline(List<Cue> ordered, long minimumMs, long durationMs) {
        Cue last = null;
        long sungUntil = 0;
        long markerEnd = 0;
        for (Cue cue : ordered) {
            if (cue.end <= cue.start) continue;
            if (cue.text.isEmpty()) {
                markerEnd = Math.max(markerEnd, cue.end);
                continue;
            }
            if (last != null && cue.start == last.start) {
                cues.remove(cues.size() - 1);
                String text = last.text.equals(cue.text) ? cue.text : last.text + "\n" + cue.text;
                last = new Cue(text, cue.start, Math.max(last.end, cue.end),
                    last.phraseStart || cue.phraseStart, last.beats);
            } else {
                if (cue.start - sungUntil > minimumMs) cues.add(new Cue("", sungUntil, cue.start));
                last = cue;
            }
            cues.add(last);
            sungUntil = Math.max(sungUntil, cue.end);
        }
        long end = durationMs > 0 ? durationMs : markerEnd > sungUntil ? markerEnd : Long.MAX_VALUE;
        if (!ordered.isEmpty() && end - sungUntil > minimumMs) {
            // Unknown-length outros qualify only after the minimum has actually elapsed.
            long start = end == Long.MAX_VALUE ? sungUntil + minimumMs + 1 : sungUntil;
            cues.add(new Cue("", start, end));
        }
    }

    public Cue gapAt(long position) {
        int i = indexAt(position);
        if (i < 0) return null;
        Cue cue = cues.get(i);
        return cue.text.isEmpty() && position < cue.end ? cue : null;
    }

    int indexAt(long position) {
        int lo = 0, hi = cues.size();
        while (lo < hi) {
            int mid = (lo + hi) >>> 1;
            if (cues.get(mid).start <= position) lo = mid + 1;
            else hi = mid;
        }
        return lo - 1;
    }

    private float approach(int i, boolean line) {
        long previous = i > 0 ? cues.get(i - 1).start : 0;
        return Math.min(line ? 310f : 224f, (cues.get(i).start - previous) * 0.60f);
    }

    private float settle(int i, boolean line) {
        float tail = approach(i, line) * 0.64f;
        if (i + 1 == cues.size()) return tail;
        return Math.min(tail, (cues.get(i + 1).start - cues.get(i).start) * 0.37f);
    }

    // The camera is already past the departing word at the new vocal onset.
    // Approach + settle occupy at most 97% of any interval, even on fast runs.
    float depth(long position, int index, boolean line) {
        int boundary = index >= 0 && position - cues.get(index).start < settle(index, line)
            ? index : index + 1;
        if (boundary >= cues.size()) return index;
        float lead = approach(boundary, line);
        if (lead <= 0) return index;
        float t = (position - cues.get(boundary).start + lead) / (lead + settle(boundary, line));
        if (t <= 0 || t >= 1) return index;
        return boundary - 1 + t * t * (3f - 2f * t);
    }
}

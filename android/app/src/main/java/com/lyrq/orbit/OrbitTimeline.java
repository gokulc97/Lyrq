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

    public static boolean inGap(long end, Long next, long now) {
        return next == null ? now >= end + 180
            : next - end > 850 && now >= end + 120 && now < next;
    }

    public static final class Cue {
        public final String text;
        final long start, end;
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

    public OrbitTimeline(List<Cue> ordered) {
        Cue last = null;
        for (Cue cue : ordered) {
            if (cue.end <= cue.start) continue;
            // Move the last lyric out of the way during an instrumental break.
            if (last != null && !last.text.isEmpty() && cue.start - last.end > 850) {
                cues.add(new Cue("", last.end + 120, cue.start));
            }
            if (last != null && cue.start == last.start) {
                if (cue.text.isEmpty()) continue;
                // Simultaneous voices share one stop rather than a zero-duration flash.
                cues.remove(cues.size() - 1);
                String text = last.text.isEmpty() || last.text.equals(cue.text) ? cue.text : last.text + "\n" + cue.text;
                last = new Cue(text, cue.start, last.text.isEmpty() ? cue.end : Math.max(last.end, cue.end),
                    last.phraseStart || cue.phraseStart, last.beats);
            } else {
                last = cue;
            }
            cues.add(last);
        }
        if (last != null && !last.text.isEmpty()) cues.add(new Cue("", last.end + 180, Long.MAX_VALUE));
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

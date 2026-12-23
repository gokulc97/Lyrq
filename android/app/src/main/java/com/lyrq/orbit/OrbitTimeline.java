package com.lyrq.orbit;

import java.util.ArrayList;
import java.util.List;

/** One continuous depth coordinate. Integer positions are stationary, in-focus cues. */
public final class OrbitTimeline {
    public static final class Cue {
        public final String text;
        final long start, end;

        public Cue(String text, long startMs, long endMs) {
            this.text = text;
            this.start = startMs;
            this.end = endMs;
        }
    }

    final List<Cue> cues = new ArrayList<>();

    public OrbitTimeline(List<Cue> ordered) {
        Cue last = null;
        for (Cue cue : ordered) {
            if (cue.end <= cue.start || cue.text.isEmpty()) continue;
            // Move the last lyric out of the way during an instrumental break.
            if (last != null && cue.start - last.end > 850) {
                cues.add(new Cue("", last.end + 120, cue.start));
            }
            if (last != null && cue.start == last.start) {
                // Simultaneous voices share one stop rather than a zero-duration flash.
                cues.remove(cues.size() - 1);
                String text = last.text.equals(cue.text) ? cue.text : last.text + "\n" + cue.text;
                last = new Cue(text, cue.start, Math.max(last.end, cue.end));
            } else {
                last = cue;
            }
            cues.add(last);
        }
        if (last != null) cues.add(new Cue("", last.end + 180, Long.MAX_VALUE));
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

    // Limit the flight on both sides of a boundary. Fast passages still have
    // time to settle, without queuing animations that could fall behind playback.
    private float radius(int i, boolean line) {
        long start = cues.get(i).start;
        long before = i > 0 ? start - cues.get(i - 1).start : start;
        long after = i + 1 < cues.size() ? cues.get(i + 1).start - start : Long.MAX_VALUE;
        return Math.min(line ? 185f : 117f, Math.min(before, after) * 0.32f);
    }

    float depth(long position, int index, boolean line) {
        int boundary = index + 1;
        if (index >= 0 && position - cues.get(index).start < radius(index, line)) {
            boundary = index;
        }
        if (boundary >= cues.size()) return index;
        float r = radius(boundary, line);
        if (r <= 0) return index;
        float t = 0.5f + (position - cues.get(boundary).start) / (2f * r);
        if (t <= 0 || t >= 1) return index;
        return boundary - 1 + t * t * (3f - 2f * t);
    }
}

package com.lyrq.motion;

import java.text.BreakIterator;
import java.util.Locale;

/** One display span per timed unit. Punctuation stays attached to its word. */
final class Reveal {
    final int[] ends;
    final long[] starts;
    int count;

    Reveal(MotionTrack.Line line, String mode) {
        long[] ranges = line.ranges(mode);
        int capacity = Math.max(1, ranges.length / 4);
        ends = new int[capacity];
        starts = new long[capacity];
        if (ranges.length == 0) {
            starts[0] = line.start;
            ends[0] = line.text.length();
            count = 1;
            return;
        }
        BreakIterator letters = BreakIterator.getCharacterInstance(Locale.ROOT);
        letters.setText(line.text);
        for (int i = 0; i < ranges.length; i += 4) {
            int end = i+4 < ranges.length ? (int) ranges[i+4] : line.text.length();
            if (!letters.isBoundary(end)) end = letters.following(end);
            long start = Math.max(line.start, ranges[i+2]);
            // Never animate a combining mark or half of an emoji by itself.
            if (count > 0 && (end <= ends[count-1] || starts[count-1] == start)) {
                ends[count-1] = Math.max(ends[count-1], end);
            } else {
                ends[count] = end;
                starts[count++] = start;
            }
        }
    }

    int active(long now) {
        int lo = 0, hi = count;
        while (lo < hi) {
            int mid = (lo + hi) >>> 1;
            if (starts[mid] <= now) lo = mid + 1;
            else hi = mid;
        }
        return lo - 1;
    }

    int liftMs(int index) {
        return index+1 < count ? (int) Math.min(154, starts[index+1] - starts[index]) : 154;
    }
}

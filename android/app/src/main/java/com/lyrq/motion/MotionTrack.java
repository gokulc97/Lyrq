package com.lyrq.motion;

import com.lyrq.orbit.LyricSymbol;
import com.lyrq.orbit.OrbitTimeline;

import java.util.ArrayList;
import java.util.Collections;
import java.util.List;

/** Playback is the only clock. Seeking to a phrase must produce the same stack and card. */
public final class MotionTrack {
    enum Kind { VOICE, MAP, PAY, REPLY, CASH, PASTEL }

    // A short cycle exposes all the designs, then changes the order of the exchanges.
    // Silent markers never use a slot.
    private static final Kind[] SCORE = {
        Kind.VOICE, Kind.MAP, Kind.PAY, Kind.REPLY, Kind.CASH, Kind.PASTEL,
        Kind.REPLY, Kind.MAP, Kind.VOICE, Kind.CASH, Kind.PAY, Kind.PASTEL,
        Kind.REPLY, Kind.VOICE, Kind.REPLY, Kind.PAY, Kind.MAP, Kind.CASH,
        Kind.REPLY, Kind.PASTEL, Kind.REPLY
    };
    private static final long[] WHOLE = new long[0];

    public static final class Line {
        final String text;
        final long start, end;
        private final long[] words, syllables;

        public Line(String text, long start, long end, long[] words, long[] syllables) {
            this.text = text;
            this.start = start;
            this.end = end;
            this.words = valid(words) ? words : WHOLE;
            this.syllables = valid(syllables) ? syllables : this.words;
        }

        // Packed UTF-16 start/end, onset and release. Invalid data falls back to
        // the next coarser display without discarding the sung line.
        private boolean valid(long[] a) {
            if (a == null || a.length < 4 || a.length % 4 != 0) return false;
            long cursor = 0, last = -1;
            for (int i = 0; i < a.length; i += 4) {
                if (a[i] < cursor || a[i+1] <= a[i] || a[i+1] > text.length() ||
                    a[i+2] < last || a[i+3] <= a[i+2] || a[i+2] >= end) return false;
                cursor = a[i+1];
                last = a[i+2];
            }
            return true;
        }

        long[] ranges(String mode) {
            if ("line".equals(mode)) return WHOLE;
            return "word".equals(mode) ? words : syllables;
        }
    }

    static final class Card {
        final Line line;
        final int index;
        final Kind kind;
        final LyricSymbol symbol;
        final long sungUntil;
        final int enterMs;

        Card(Line line, int index, long sungUntil, long nextStart, LyricSymbol.Sequence icons) {
            this.line = line;
            this.index = index;
            kind = SCORE[index % SCORE.length];
            symbol = kind == Kind.VOICE ? icons.next(line.text) : null;
            this.sungUntil = Math.max(sungUntil, line.end);
            long duration = Math.min(nextStart, line.end) - line.start;
            enterMs = (int) Math.max(65, Math.min(kind == Kind.REPLY ? 215 : 258, duration * .65));
        }

        long confirmation() {
            long span = line.end - line.start;
            return line.end - Math.min(255, span / 4);
        }

        float progress(long now) {
            return clamp((now - line.start) / (float) Math.max(1L, confirmation() - line.start));
        }
    }

    final List<Card> cards = new ArrayList<>();
    final long markerEnd;

    public MotionTrack(List<Line> lines) {
        List<Line> sung = new ArrayList<>();
        long lastMarker = 0;
        for (Line line : lines) {
            if (line.end <= line.start) continue;
            if (OrbitTimeline.isInterlude(line.text)) lastMarker = Math.max(lastMarker, line.end);
            else sung.add(line);
        }
        markerEnd = lastMarker;
        Collections.sort(sung, (a, b) -> Long.compare(a.start, b.start));
        LyricSymbol.Sequence icons = new LyricSymbol.Sequence();
        long through = 0;
        for (int i = 0; i < sung.size(); i++) {
            Line line = sung.get(i);
            long next = i+1 < sung.size() ? sung.get(i+1).start : line.end;
            Card card = new Card(line, i, through, next, icons);
            cards.add(card);
            through = card.sungUntil;
        }
    }

    int indexAt(long now) {
        int lo = 0, hi = cards.size();
        while (lo < hi) {
            int mid = (lo + hi) >>> 1;
            if (cards.get(mid).line.start <= now) lo = mid + 1;
            else hi = mid;
        }
        return lo - 1;
    }

    long gapStart(int index) {
        return index < 0 ? 0 : cards.get(index).sungUntil;
    }

    long gapEnd(int index, long duration) {
        if (index + 1 < cards.size()) return cards.get(index + 1).line.start;
        if (duration > 0) return duration;
        return markerEnd > gapStart(index) ? markerEnd : Long.MAX_VALUE;
    }

    static float clamp(float t) { return Math.max(0f, Math.min(t, 1f)); }
    static float smooth(float t) { t = clamp(t); return t * t * (3f - 2f * t); }
    static float spring(float t) {
        t = clamp(t) - 1f;
        return 1f + t * t * (2.45f * t + 1.45f);
    }
}

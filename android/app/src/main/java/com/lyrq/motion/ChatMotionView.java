package com.lyrq.motion;

import android.animation.ValueAnimator;
import android.content.Context;
import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.Typeface;
import android.os.Build;
import android.os.SystemClock;
import android.util.AttributeSet;
import android.view.View;

import com.lyrq.orbit.LyricInk;
import com.lyrq.orbit.MusicPulse;
import com.lyrq.orbit.SymbolArt;
import java.util.Arrays;
import static com.lyrq.motion.MotionTrack.clamp;
import static com.lyrq.motion.MotionTrack.smooth;
import static com.lyrq.motion.MotionTrack.spring;

/** Shared by the in-app player and the lock screen. No queued animations or JS frame callbacks. */
public final class ChatMotionView extends View {
    private final CardArt[] cache = new CardArt[4];
    private final SymbolArt icons = new SymbolArt();
    private final MusicPulse typing = new MusicPulse();
    private MotionTrack track;
    private String artist = "", subtitle = "", mode = "word";
    private Typeface face = Typeface.DEFAULT_BOLD;
    private float fontSize = 28, unit, em;
    private boolean dark, playing;
    private long duration, anchorTime;
    private double anchorMs, speed;
    private final Runnable wake = this::invalidate;

    public ChatMotionView(Context context, AttributeSet attrs) {
        super(context, attrs);
        LyricInk.init(context);
        setVerticalFadingEdgeEnabled(true);
        setImportantForAccessibility(IMPORTANT_FOR_ACCESSIBILITY_YES);
    }

    public void setTrack(MotionTrack value) { track = value; resetCards(); }
    public void setDurationMs(long ms) { duration = ms; invalidate(); }
    public void setArtist(String value) { if (!artist.equals(value)) { artist = value; resetCards(); } }
    public void setSubtitle(String value) { if (!subtitle.equals(value)) { subtitle = value; resetCards(); } }
    public void setMode(String value) { if (!mode.equals(value)) { mode = value; resetCards(); } }
    public void setTypeface(Typeface value) { if (face != value) { face = value; resetCards(); } }
    public void setDarkText(boolean value) { if (dark != value) { dark = value; resetCards(); } }
    public void setFontSize(float sp) { if (fontSize != sp) { fontSize = sp; resetCards(); } }

    public void setPlayback(double position, long updatedAt, boolean running, double rate) {
        speed = rate > 0 ? rate : 1;
        playing = running;
        long age = running && updatedAt > 0 ? Math.max(0, System.currentTimeMillis()-updatedAt) : 0;
        anchorMs = position + age * speed;
        anchorTime = SystemClock.elapsedRealtime();
        invalidate();
    }

    @Override protected float getTopFadingEdgeStrength() { return 1; }
    @Override public void onVisibilityAggregated(boolean visible) {
        super.onVisibilityAggregated(visible);
        if (visible) invalidate();
        else removeCallbacks(wake);
    }

    @Override protected void onSizeChanged(int w, int h, int oldW, int oldH) {
        super.onSizeChanged(w, h, oldW, oldH);
        setFadingEdgeLength(Math.round(.17f*h));
        resetCards();
    }

    private void resetCards() {
        Arrays.fill(cache, null);
        float density = getResources().getDisplayMetrics().density;
        float column = Math.min(getWidth()*.885f, Math.min(getHeight()*1.36f, density*536));
        unit = column/360;
        // Keep both large accessibility fonts and small landscape windows inside the column.
        em = Math.min(35, Math.max(16, fontSize * getResources().getDisplayMetrics().scaledDensity *
            .72f / Math.max(.01f, unit)));
        invalidate();
    }

    private CardArt art(int index) {
        int slot = index % cache.length;
        CardArt item = cache[slot];
        if (item == null || item.card.index != index) {
            item = new CardArt(track.cards.get(index), mode, face, em, artist, subtitle, icons, dark);
            cache[slot] = item;
        }
        return item;
    }

    @Override protected void onDraw(Canvas c) {
        removeCallbacks(wake);
        if (track == null || unit <= 0) return;
        long now = (long) (anchorMs + (playing ? (SystemClock.elapsedRealtime()-anchorTime)*speed : 0));
        boolean motion = Build.VERSION.SDK_INT < 26 || ValueAnimator.areAnimatorsEnabled();
        int index = track.indexAt(now);
        long start = track.gapStart(index), end = track.gapEnd(index, duration);
        boolean gap = now >= start && now < end;
        String description = gap ? "Typing" : index < 0 ? "" : track.cards.get(index).line.text;
        if (!description.equals(getContentDescription())) setContentDescription(description);

        float height = getHeight()/unit;
        float baseline = height * .76f;
        c.save();
        c.translate((getWidth()-360*unit)/2, 0);
        c.scale(unit, unit);
        float bottom = baseline;
        if (gap) {
            float visibility = motion ? com.lyrq.orbit.PulseMotion.visibility(now, start, end) : 1;
            typing.draw(c, 44, baseline-23, 1.05f, dark ? Color.BLACK : Color.WHITE,
                true, now, start, end, motion);
            bottom -= 55 * visibility;
        }

        long next = gap ? end : Math.min(start > now ? start : Long.MAX_VALUE,
            end > now ? end : Long.MAX_VALUE);
        if (gap && motion) next = now;
        for (int i = index; i >= 0 && index-i < cache.length && bottom > 0; i--) {
            CardArt item = art(i);
            MotionTrack.Card card = item.card;
            if (!gap) next = Math.min(next, item.nextFrame(now, motion));
            float t = motion ? clamp((now-card.line.start)/(float)card.enterMs) : 1;
            float p = smooth(t);
            float fit = Math.min(1, (baseline-12)/item.h);
            float rise = item.h * fit + 9;
            float y = bottom - rise + 9 + (1-p) * (rise+5);
            // The entire history moves as a unit. A newly sung word only touches
            // the clipped text layer inside its existing card.
            float fade = smooth(t*1.95f);
            if (i < index-1) {
                MotionTrack.Card following = track.cards.get(i+2);
                float progress = motion ? smooth((now-following.line.start)/(float)following.enterMs) : 1;
                if (progress >= 1) break;
                fade *= 1 - progress;
            }
            c.save();
            boolean reply = card.kind == MotionTrack.Kind.REPLY;
            boolean cash = card.kind == MotionTrack.Kind.CASH;
            float scale = 1 + (reply ? .74f : cash ? .46f : .34f)*(spring(t)-1);
            c.translate(item.left + item.w*(1-fit)*.5f, y);
            c.scale(fit, fit);
            c.scale(scale, scale, item.w*(reply ? .84f : .5f), item.h*.92f);
            if (cash && t < 1) {
                c.rotate(14*(1-t), item.w*.6f, item.h*.7f);
                c.scale(1, .55f+.45f*t, item.w*.6f, item.h*.7f);
            }
            if (fade < .999f) c.saveLayerAlpha(-14, -14, item.w+14, item.h+14, Math.round(fade*255));
            item.draw(c, now, motion);
            if (fade < .999f) c.restore();
            c.restore();
            bottom -= rise * p;
        }
        c.restore();

        if (!playing || !isShown() || getWindowVisibility() != VISIBLE) return;
        if (next <= now) postInvalidateOnAnimation();
        else if (next != Long.MAX_VALUE) postDelayed(wake, Math.max(1, (long) Math.ceil((next-now)/speed)));
    }
}

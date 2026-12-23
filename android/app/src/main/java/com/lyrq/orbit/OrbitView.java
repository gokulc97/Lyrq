package com.lyrq.orbit;

import android.animation.ValueAnimator;
import android.content.Context;
import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.Paint;
import android.graphics.Typeface;
import android.os.Build;
import android.os.SystemClock;
import android.text.Layout;
import android.text.StaticLayout;
import android.text.TextPaint;
import android.util.AttributeSet;
import android.view.View;

import java.util.Arrays;
import java.util.List;

/** A single display-synced canvas shared by the player and the lock screen. */
public final class OrbitView extends View {
    // Each stop is a distance from the camera, from the current lyric to the vanishing point.
    private static final float[] WORD_Y = {0.56f, 0.35f, 0.16f, 0.015f};
    private static final float[] LINE_Y = {0.575f, 0.32f, 0.145f, 0.015f};
    private static final float[] SCALE = {1f, 0.54f, 0.31f, 0.16f};
    private static final float[] ALPHA = {1f, 0.71f, 0.42f, 0f};

    private int textColor = Color.WHITE;
    private final OrbitStars stars = new OrbitStars();
    private final Tile[] cache = new Tile[6];
    private final float density;
    private OrbitTimeline track;
    private Typeface typeface = Typeface.DEFAULT_BOLD;
    private float fontSize = 28f;
    private boolean lineMode;
    private boolean playing;
    private double anchorMs, speed;
    private long anchorTime;
    private int described = Integer.MIN_VALUE;

    public OrbitView(Context context, AttributeSet attrs) {
        super(context, attrs);
        density = getResources().getDisplayMetrics().density;
        // Android masks only this view's content, leaving the shared player
        // background untouched, just as it does for Chat's scrolling lyrics.
        setVerticalFadingEdgeEnabled(true);
    }

    @Override protected float getTopFadingEdgeStrength() { return 1f; }
    @Override protected float getBottomFadingEdgeStrength() { return 1f; }

    public void setCues(List<OrbitTimeline.Cue> cues) {
        track = new OrbitTimeline(cues);
        described = Integer.MIN_VALUE;
        resetLayout();
    }

    public void setLineMode(boolean value) {
        if (value == lineMode) return;
        lineMode = value;
        resetLayout();
    }

    public void setFontSize(float value) {
        if (value == fontSize) return;
        fontSize = value;
        resetLayout();
    }

    public void setTypeface(Typeface value) {
        if (value == typeface) return;
        typeface = value;
        resetLayout();
    }

    public void setDarkText(boolean dark) {
        int color = dark ? 0xFF101114 : Color.WHITE;
        if (color == textColor) return;
        textColor = color;
        invalidate();
    }

    public void setPlayback(double position, long updatedAt, boolean running, double rate) {
        playing = running;
        speed = rate > 0 ? rate : 1;
        long age = running && updatedAt > 0 ? Math.max(0, System.currentTimeMillis() - updatedAt) : 0;
        anchorMs = position + age * speed;
        anchorTime = SystemClock.elapsedRealtime();
        invalidate();
    }

    private void resetLayout() {
        Arrays.fill(cache, null);
        invalidate();
    }

    @Override protected void onSizeChanged(int w, int h, int oldW, int oldH) {
        super.onSizeChanged(w, h, oldW, oldH);
        setFadingEdgeLength(Math.round(Math.min(88f * density, h * 0.22f)));
        resetLayout();
    }

    @Override public void onVisibilityAggregated(boolean visible) {
        super.onVisibilityAggregated(visible);
        if (visible) invalidate();
    }

    @Override protected void onDraw(Canvas canvas) {
        int w = getWidth(), h = getHeight();
        if (track == null || track.cues.isEmpty() || w <= 0 || h <= 0) return;
        long elapsed = playing ? SystemClock.elapsedRealtime() - anchorTime : 0;
        long now = Math.max(0, (long) (anchorMs + elapsed * speed));
        int active = track.indexAt(now);
        if (active != described) {
            described = active;
            setContentDescription(active < 0 ? "" : track.cues.get(active).text);
        }

        boolean motion = Build.VERSION.SDK_INT < 26 || ValueAnimator.areAnimatorsEnabled();
        float depth = motion ? track.depth(now, active, lineMode) : active;
        int front = (int) Math.floor(depth);
        float progress = depth - front;
        float flight = 4f * progress * (1f - progress);
        float time = motion ? now * 0.00017f + (depth + 1f) * (lineMode ? 0.16f : 0.086f) : 0;
        stars.draw(canvas, w, h, density, time, flight);

        // Draw back to front. Only the exiting lyric has a short radial motion trail.
        for (int i = Math.min(front + 3, track.cues.size() - 1); i >= Math.max(front, 0); i--) {
            String text = track.cues.get(i).text;
            if (text.isEmpty()) continue;
            int slot = i % cache.length;
            Tile tile = cache[slot];
            if (tile == null || tile.index != i) {
                tile = new Tile(i, text, w, h);
                cache[slot] = tile;
            }
            if (i == front) {
                float fade = (1f - progress) * (1f - progress);
                if (progress > 0.04f && fade > 0.025f) {
                    for (int k = 1; k <= 8; k++) {
                        tile.draw(canvas, -progress - k * flight * 0.014f, fade * flight * (0.14f - k * 0.013f));
                    }
                }
                tile.draw(canvas, -progress, fade * (1f - 0.46f * flight));
            } else {
                int step = i - front;
                float t = step == 1 ? 1f - (1f - progress) * (1f - progress) : progress;
                tile.draw(canvas, step - t, mix(ALPHA[step], ALPHA[step - 1], t));
            }
        }
        if (!playing || !isShown() || getWindowVisibility() != VISIBLE) return;
        if (motion) postInvalidateOnAnimation();
        else if (active + 1 < track.cues.size()) {
            long untilNext = track.cues.get(active + 1).start - now;
            postInvalidateDelayed(Math.max(1, (long) Math.ceil(untilNext / speed)));
        }
    }

    private static float mix(float a, float b, float t) {
        return a + (b - a) * t;
    }

    /** Shape once at the largest readable size. Transforming the result never reflows a line. */
    private final class Tile {
        final int index;
        final StaticLayout layout;
        final TextPaint paint = new TextPaint(Paint.ANTI_ALIAS_FLAG | Paint.SUBPIXEL_TEXT_FLAG);
        final float fit, shift;

        Tile(int index, String text, int w, int h) {
            this.index = index;
            paint.setTypeface(typeface);
            boolean tamil = false;
            for (int j = 0; j < text.length(); j++) {
                char c = text.charAt(j);
                if (c >= 0x0B80 && c <= 0x0BFF) tamil = true;
            }
            paint.setFakeBoldText(tamil);
            float preferred = fontSize * getResources().getDisplayMetrics().scaledDensity;
            float size = Math.min(preferred * (lineMode ? 1.4f : 2.85f), h * (lineMode ? 0.112f : 0.208f));
            paint.setTextSize(Math.max(1f, size));
            int width = Math.max(1, (int) (w * 0.855f));
            if (!lineMode) {
                float desired = Layout.getDesiredWidth(text, paint);
                if (desired > width * 0.96f) paint.setTextSize(size * width * 0.96f / desired);
                // Leave room for overhangs and rounding in Android's line breaker.
                width = Math.max(width, (int) Math.ceil(Layout.getDesiredWidth(text, paint)) + 8);
            }
            layout = StaticLayout.Builder.obtain(text, 0, text.length(), paint, width)
                .setAlignment(Layout.Alignment.ALIGN_CENTER)
                .setBreakStrategy(Layout.BREAK_STRATEGY_BALANCED)
                .setIncludePad(true)
                .build();
            fit = Math.min(1f, (lineMode ? 0.306f : 0.254f) * h / layout.getHeight());
            float slack = Math.max(0, w - Layout.getDesiredWidth(text, paint) * fit);
            shift = lineMode ? 0 : (index % 2 == 0 ? -1 : 1) * Math.min(0.066f * w, slack * 0.24f);
        }

        void draw(Canvas canvas, float distance, float opacity) {
            if (opacity < 0.004f) return;
            float[] y = lineMode ? LINE_Y : WORD_Y;
            float scale, center;
            if (distance < 0) {
                float travel = distance * distance * 0.74f - distance * 0.26f;
                scale = 1f + travel * (lineMode ? 0.95f : 1.75f);
                center = y[0] + 0.66f * travel;
            } else {
                int near = Math.min(2, (int) distance);
                float fraction = distance - near;
                scale = mix(SCALE[near], SCALE[near + 1], fraction);
                center = mix(y[near], y[near + 1], fraction);
            }
            paint.setColor(textColor);
            paint.setAlpha(Math.round(opacity * 255f));
            canvas.save();
            canvas.translate(getWidth() * 0.5f + shift * scale, getHeight() * center);
            canvas.scale(scale * fit, scale * fit);
            canvas.translate(-layout.getWidth() * 0.5f, -layout.getHeight() * 0.5f);
            layout.draw(canvas);
            canvas.restore();
        }
    }
}

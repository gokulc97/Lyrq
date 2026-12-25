package com.lyrq.orbit;

import android.animation.ValueAnimator;
import android.content.Context;
import android.graphics.Bitmap;
import android.graphics.BlurMaskFilter;
import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.Paint;
import android.graphics.Rect;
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
    private final OrbitCamera camera = new OrbitCamera();
    private final Paint trail = new Paint(Paint.FILTER_BITMAP_FLAG);
    private int textColor = Color.WHITE;
    private final OrbitStars stars = new OrbitStars();
    private final Tile[] cache = new Tile[6];
    private final float density;
    private OrbitTimeline track;
    private Typeface typeface = Typeface.DEFAULT_BOLD;
    private float fontSize = 28f;
    private boolean lineMode;
    private boolean syllableMode;
    private boolean visual;
    private FisheyeRenderer fisheye;
    private boolean playing;
    private double anchorMs, speed;
    private long anchorTime;
    private int described = Integer.MIN_VALUE;
    private final MusicPulse pulse = new MusicPulse();
    private List<OrbitTimeline.Cue> source;
    private long minimumMs = 4000, durationMs;
    private OrbitTimeline.Cue standalone;
    private boolean typing;

    public OrbitView(Context context, AttributeSet attrs) {
        super(context, attrs);
        LyricInk.init(context);
        density = getResources().getDisplayMetrics().density;
        // Android masks only this view's content, leaving the shared player
        // background untouched, just as it does for Chat's scrolling lyrics.
        setVerticalFadingEdgeEnabled(true);
    }

    @Override protected float getTopFadingEdgeStrength() { return 1f; }
    @Override protected float getBottomFadingEdgeStrength() { return 1f; }

    public void setCues(List<OrbitTimeline.Cue> cues) {
        source = cues;
        standalone = null;
        track = new OrbitTimeline(cues, minimumMs, durationMs);
        described = Integer.MIN_VALUE;
        resetLayout();
    }

    public void setGapTiming(long minimum, long duration) {
        if (minimum == minimumMs && duration == durationMs) return;
        minimumMs = minimum;
        durationMs = duration;
        if (source != null) setCues(source);
    }

    public void setBreakWindow(long start, long end, boolean chat) {
        standalone = new OrbitTimeline.Cue("", start, end);
        typing = chat;
        source = null;
        track = null;
        setVerticalFadingEdgeEnabled(false);
        invalidate();
    }

    public void setBreakColor(int color) {
        textColor = color;
        invalidate();
    }

    public void setPresentation(String style) {
        boolean withIcons = "fisheye_visual".equals(style);
        boolean lens = withIcons || "fisheye".equals(style);
        if (lens == (fisheye != null) && visual == withIcons) return;
        visual = withIcons;
        fisheye = lens ? new FisheyeRenderer() : null;
        setVerticalFadingEdgeEnabled(!lens);
        resetLayout();
    }

    public void setSyllableMode(boolean value) {
        syllableMode = value;
        invalidate();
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
        if (fisheye != null) fisheye.clear();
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
        if (w <= 0 || h <= 0) return;
        long elapsed = playing ? SystemClock.elapsedRealtime() - anchorTime : 0;
        long now = (long) (anchorMs + elapsed * speed);
        boolean motion = Build.VERSION.SDK_INT < 26 || ValueAnimator.areAnimatorsEnabled();
        float unit = Math.min(density, Math.min(w / 84f, h / 56f));
        if (standalone != null) {
            pulse.draw(canvas, w * 0.5f, h * 0.5f, unit, textColor, typing,
                now, standalone.start, standalone.end, motion);
            if (playing && motion && isShown() && now < standalone.end) postInvalidateOnAnimation();
            return;
        }
        if (track == null) return;
        int active = track.indexAt(now);
        boolean gap = active < 0 || track.cues.get(active).text.isEmpty();
        if (active != described) {
            described = active;
            setContentDescription(gap ? "Instrumental" : track.cues.get(active).text);
        }

        if (gap) {
            if (fisheye == null && !track.cues.isEmpty()) {
                camera.position(track, now, active, lineMode, motion);
                stars.draw(canvas, w, h, density, camera, motion ? now : 0);
            }
            if (active >= 0) {
                OrbitTimeline.Cue window = track.cues.get(active);
                pulse.draw(canvas, w * 0.5f, h * 0.5f, unit, textColor, false,
                    now, window.start, window.end, motion);
            }
        } else if (fisheye != null) {
            fisheye.draw(canvas, track, active, now, w, h, typeface,
                fontSize * getResources().getDisplayMetrics().scaledDensity,
                textColor, lineMode, syllableMode, visual, playing && motion);
        } else {
            drawOrbit(canvas, w, h, active, now, motion);
        }
        if (!playing || !isShown() || getWindowVisibility() != VISIBLE) return;
        if (motion && (gap || fisheye == null || fisheye.animating)) postInvalidateOnAnimation();
        else if (active + 1 < track.cues.size()) {
            long next = track.cues.get(active + 1).start;
            if (motion && fisheye != null) next = Math.min(next, fisheye.wakeAt);
            postInvalidateDelayed(Math.max(1, (long) Math.ceil((next - now) / speed)));
        }
    }

    private void drawOrbit(Canvas canvas, int w, int h, int active, long now, boolean motion) {
        camera.position(track, now, active, lineMode, motion);
        stars.draw(canvas, w, h, density, camera, motion ? now : 0);

        // All planes share one camera, including the departing lyric. A plane
        // is first shaped when it is still beyond the visible depth range.
        int last = Math.min(camera.front + (lineMode ? 3 : 4), track.cues.size() - 1);
        int first = Math.max(camera.front, 0);
        for (int i = last; i >= first; i--) {
            Tile tile = tileAt(i);
            if (tile != null) tile.draw(canvas, i > first ? tileAt(i - 1) : null);
        }
    }

    private Tile tileAt(int index) {
        String text = track.cues.get(index).text;
        if (text.isEmpty()) return null;
        int slot = index % cache.length;
        Tile tile = cache[slot];
        if (tile == null || tile.index != index) {
            tile = new Tile(index, text, getWidth(), getHeight());
            cache[slot] = tile;
        }
        return tile;
    }

    /** Shape once at the largest readable size. Transforming the result never reflows a line. */
    private final class Tile {
        final int index;
        final StaticLayout layout;
        final TextPaint paint = new TextPaint(Paint.ANTI_ALIAS_FLAG | Paint.SUBPIXEL_TEXT_FLAG);
        final float fit, worldX, maskScale;
        final float top, bottom, halfWidth;
        final Bitmap mask;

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
            layout = StaticLayout.Builder.obtain(LyricInk.style(text), 0, text.length(), paint, width)
                .setAlignment(Layout.Alignment.ALIGN_CENTER)
                .setBreakStrategy(Layout.BREAK_STRATEGY_BALANCED)
                .setIncludePad(true)
                .build();
            fit = Math.min(1f, (lineMode ? 0.306f : 0.254f) * h / layout.getHeight());
            worldX = camera.worldX(index);
            // Ink bounds exclude the font's extra padding. They allow a
            // nearer plane to obscure a distant one without moving either.
            Rect bounds = new Rect();
            int last = layout.getLineCount() - 1;
            paint.getTextBounds(text, 0, layout.getLineEnd(0), bounds);
            top = (layout.getLineBaseline(0) + bounds.top - layout.getHeight() * 0.5f) * fit;
            paint.getTextBounds(text, layout.getLineStart(last), text.length(), bounds);
            bottom = (layout.getLineBaseline(last) + bounds.bottom - layout.getHeight() * 0.5f) * fit;
            halfWidth = (last > 0 ? width : layout.getLineWidth(0)) * fit * 0.5f;

            // A small soft glyph mask is enough for the shutter samples.
            // Keep StaticLayout for the sharp text at every reading distance.
            maskScale = Math.min(0.5f, 0.56f * fit / density);
            mask = Bitmap.createBitmap((int) Math.ceil(layout.getWidth() * maskScale),
                (int) Math.ceil(layout.getHeight() * maskScale), Bitmap.Config.ALPHA_8);
            Canvas raster = new Canvas(mask);
            raster.scale(maskScale, maskScale);
            paint.setMaskFilter(new BlurMaskFilter(1.65f * density, BlurMaskFilter.Blur.NORMAL));
            layout.draw(raster);
            paint.setMaskFilter(null);
        }

        private float visibilityBehind(Tile nearer, float distance) {
            float nearScale = 1f / camera.distance(nearer.index);
            float scale = 1f / distance;
            float vertical = (camera.centerY(nearScale) - camera.centerY(scale)) * getHeight()
                + nearer.top * nearScale - bottom * scale;
            float horizontal = Math.abs((worldX - camera.x) * scale - (nearer.worldX - camera.x) * nearScale)
                * getWidth() - halfWidth * scale - nearer.halfWidth * nearScale;
            float clear = OrbitCamera.smooth((Math.max(vertical, horizontal) + density) / (4f * density));
            // Two short words stay visible in depth even when their ink
            // bounds graze. Start fading the more distant previews gradually.
            float occlusion = lineMode ? 1f : OrbitCamera.smooth((distance - 2.65f) / 0.95f);
            return 1f - (1f - clear) * occlusion;
        }

        void draw(Canvas canvas, Tile nearer) {
            float distance = camera.distance(index);
            if (distance <= 0.24f) return;
            float far = lineMode ? 4.45f : 4.8f;
            float opacity = OrbitCamera.smooth((far - distance) / (far - 1f))
                * OrbitCamera.smooth((distance - 0.24f) / 0.48f);
            if (nearer != null && camera.distance(nearer.index) >= 1f) {
                opacity *= visibilityBehind(nearer, distance);
            }
            if (opacity < 0.004f) return;
            float blur = OrbitCamera.smooth((camera.travel - 0.025f) / 0.115f)
                * OrbitCamera.smooth((1.01f - distance) / 0.29f);
            if (blur > 0.01f) {
                trail.setColor(textColor);
                final int samples = 12;
                for (int k = 0; k < samples; k++) {
                    float shutter = (k + 0.5f) / samples - 0.5f;
                    float z = distance - shutter * camera.travel;
                    float x = camera.x + shutter * camera.lateralTravel;
                    float weight = 1.5f - 4f * shutter * shutter;
                    trail.setAlpha(Math.round(255f * opacity * blur * weight / samples));
                    project(canvas, x, z, 1f / maskScale);
                    canvas.drawBitmap(mask, -mask.getWidth() * 0.5f, -mask.getHeight() * 0.5f, trail);
                    canvas.restore();
                }
            }
            if (blur >= 0.999f) return;
            paint.setColor(textColor);
            paint.setAlpha(Math.round(opacity * (1f - blur) * 255f));
            project(canvas, camera.x, distance, 1f);
            canvas.translate(-layout.getWidth() * 0.5f, -layout.getHeight() * 0.5f);
            layout.draw(canvas);
            canvas.restore();
        }

        private void project(Canvas canvas, float eyeX, float distance, float resolution) {
            float scale = 1f / distance;
            canvas.save();
            canvas.translate(getWidth() * (0.5f + (worldX - eyeX) * scale),
                getHeight() * camera.centerY(scale));
            float zoom = fit * scale * resolution;
            canvas.scale(zoom, zoom);
        }
    }
}

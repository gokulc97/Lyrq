package com.lyrq.orbit;

import android.graphics.Bitmap;
import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.Paint;
import android.graphics.Path;
import android.graphics.PorterDuff;
import android.graphics.PorterDuffColorFilter;
import android.graphics.Rect;
import android.graphics.Typeface;
import android.text.Layout;
import android.text.StaticLayout;
import android.text.TextPaint;

import java.util.Arrays;

/**
 * A strip of type rolling upward through a convex lens. At rest the newest
 * cue sits at the bottom, the previous one fills the lens, and the oldest
 * recedes above it. All poses are derived from song time so seeks are exact.
 */
final class FisheyeRenderer {
    private static final int COLS = 18, ROWS = 8;
    private static final int DARK = 0xff101114;
    private final Paint ink = new Paint(Paint.ANTI_ALIAS_FLAG | Paint.FILTER_BITMAP_FLAG);
    private final Paint paper = new Paint(Paint.ANTI_ALIAS_FLAG);
    private final PorterDuffColorFilter darkInk = new PorterDuffColorFilter(DARK, PorterDuff.Mode.SRC_IN);
    private final SymbolArt symbols = new SymbolArt();
    private final Path strip = new Path();
    private final float[] mesh = new float[(COLS + 1) * (ROWS + 1) * 2];
    private final Tile[] tiles = new Tile[5];

    boolean animating;
    long wakeAt;

    void clear() {
        Arrays.fill(tiles, null);
    }

    // Return the number of visible cues, stopping at a new lyric phrase or silence.
    private int count(OrbitTimeline track, int i, boolean line) {
        int n = 0;
        while (i >= 0 && n < 3) {
            OrbitTimeline.Cue cue = track.cues.get(i--);
            if (cue.text.isEmpty()) break;
            n++;
            if (!line && cue.phraseStart) break;
        }
        return n;
    }

    void draw(Canvas canvas, OrbitTimeline track, int active, long now, int w, int h,
              Typeface typeface, float fontPx, int foreground, boolean line,
              boolean syllable, boolean visual, boolean motion) {
        animating = false;
        wakeAt = Long.MAX_VALUE;
        if (active < 0) return;
        OrbitTimeline.Cue current = track.cues.get(active);
        int visible = count(track, active, line);
        int before = count(track, active - 1, line);
        long next = active + 1 < track.cues.size() ? track.cues.get(active + 1).start : Long.MAX_VALUE;
        float duration = Math.min(line ? 305f : 176f, (next - current.start) * 0.68f);
        float t = motion && current.start > 0 && duration > 0
            ? OrbitCamera.smooth((now - current.start) / duration) : 1f;
        animating = t < 1f;
        float pulse = 0;
        if (motion && syllable && !line && current.beats != null) {
            for (long onset : current.beats) {
                if (onset > now) {
                    wakeAt = Math.min(wakeAt, onset);
                } else if (now - onset < 158) {
                    animating = true;
                    pulse = (float) Math.sin(Math.PI * (now - onset) / 158.0);
                }
            }
        }

        float em = line ? Math.min(fontPx * 1.35f, Math.min(w * 0.113f, h * 0.13f))
                        : Math.min(fontPx * 2.28f, Math.min(w * 0.163f, h * 0.166f));
        float pitch = line ? Math.min(h * 0.25f, em * 1.98f) : em * 0.91f;
        boolean restart = visible <= 1;
        // Cross-fade a phrase boundary in place. Within a phrase, every row
        // travels together and keeps the same horizontal anchor and tilt.
        for (int age = t < 1f ? before : visible - 1; age > 0; age--) {
            float oldRow = before == 1 ? 0 : 2 - age;
            float row = restart ? oldRow : oldRow - (before == 1 ? 0 : t);
            float opacity = restart || age >= visible ? 1f - t : 1f;
            float highlight = age == 1 ? (restart ? 1f : 1f - OrbitCamera.smooth(t * 3)) : 0f;
            drawRow(canvas, track, active - age, typeface, w, h, em, pitch, foreground,
                line, visual, row, opacity, highlight, 0f);
        }
        if (visible != 0) {
            float row = (restart ? 0 : 1) + (1 - t) * (restart ? 0.16f : 0.81f);
            drawRow(canvas, track, active, typeface, w, h, em, pitch, foreground,
                line, visual, row, OrbitCamera.smooth(t * 2f), 1f, pulse);
        }
    }

    private void drawRow(Canvas canvas, OrbitTimeline track, int i, Typeface face, int w, int h,
                         float em, float pitch, int foreground, boolean line, boolean visual,
                         float row, float alpha, float highlight, float pulse) {
        if (alpha <= 0.002f) return;
        int slot = i % tiles.length;
        Tile tile = tiles[slot];
        if (tile == null || tile.index != i) {
            tile = new Tile(i, track.cues.get(i).text, face, w, em, pitch, line, visual ? track.symbolAt(i) : null);
            tiles[slot] = tile;
        }

        float depth = Math.abs(row);
        float zoom = (1 - (line ? 0.27f : 0.405f) * Math.min(1.35f, depth * depth))
            * (1f + 0.055f * pulse);
        float scale = zoom * tile.fit;
        float cx = w * 0.5f + tile.offset;
        float cy = h * 0.46f + pitch * row;
        float width = tile.glyphs.getWidth() * scale;
        float height = tile.glyphs.getHeight() * scale;
        float iconWidth = tile.symbol == null ? 0 : Math.min(em * 0.68f, tile.em * 0.72f) * zoom;
        float sign = tile.symbol != null && tile.symbol.left ? -1 : 1;
        float gap = iconWidth * 0.24f;
        // Center the word and icon as a single unit.
        cx -= sign * (iconWidth + gap) * 0.5f;
        canvas.save();
        canvas.translate(cx, cy);
        canvas.rotate(tile.tilt);

        // Warp the already shaped glyphs, never individual UTF-16 characters.
        // The paper and glyphs share the exact same curved perimeter.
        int n = 0;
        for (int y = 0; y <= ROWS; y++) {
            float dy = height * ((float) y / ROWS - 0.5f);
            float v = (dy + row * pitch) / pitch;
            for (int x = 0; x <= COLS; x++) {
                float dx = width * ((float) x / COLS - 0.5f);
                float u = dx / w;
                float lens = 1f - 0.24f * u * u - 0.023f * v * v;
                mesh[n++] = dx * lens;
                mesh[n++] = dy * lens - row * pitch * u * u * 0.52f;
            }
        }
        boolean light = foreground != Color.WHITE;
        if (highlight > 0f) {
            strip.rewind();
            strip.moveTo(mesh[0], mesh[1]);
            for (int x = 1; x <= COLS; x++) edge(x, 0);
            for (int y = 1; y <= ROWS; y++) edge(COLS, y);
            for (int x = COLS - 1; x >= 0; x--) edge(x, ROWS);
            for (int y = ROWS - 1; y > 0; y--) edge(0, y);
            strip.close();
            paper.setColor(foreground);
            paper.setAlpha(Math.round(255 * alpha * highlight));
            canvas.drawPath(strip, paper);
        }
        boolean dark = light != (highlight > 0.5f);
        ink.setColorFilter(dark && tile.darkGlyphs == null ? darkInk : null);
        ink.setAlpha(Math.round(alpha * (192f + 63f * highlight)));
        Bitmap bitmap = dark && tile.darkGlyphs != null ? tile.darkGlyphs : tile.glyphs;
        canvas.drawBitmapMesh(bitmap, COLS, ROWS, mesh, 0, null, 0, ink);

        if (tile.symbol != null) {
            float ix = sign * (width * 0.5f + gap + iconWidth * 0.5f);
            symbols.draw(canvas, tile.symbol, ix, 0, iconWidth, foreground, Math.round(255 * alpha));
        }
        canvas.restore();
    }

    private void edge(int x, int y) {
        int i = (y * (COLS + 1) + x) * 2;
        strip.lineTo(mesh[i], mesh[i + 1]);
    }

    /** Only multicolor tiles need a second raster for inverted highlight strips. */
    private static final class Tile {
        final int index;
        final LyricSymbol symbol;
        final Bitmap glyphs, darkGlyphs;
        final float em, tilt, offset, fit;

        Tile(int index, String text, Typeface face, int w, float size, float pitch,
             boolean line, LyricSymbol symbol) {
            this.index = index;
            this.symbol = symbol;
            int seed = (text.hashCode() * 31 + index) * 0x45d9f3b;
            tilt = ((seed >>> 9 & 255) / 127.5f - 1) * (line ? 0.95f : 3.1f);
            float room = w * 0.88f - (symbol == null ? 0 : size * 0.88f);
            TextPaint paint = new TextPaint(Paint.ANTI_ALIAS_FLAG | Paint.SUBPIXEL_TEXT_FLAG);
            paint.setColor(Color.WHITE);
            paint.setTypeface(face);
            for (int j = 0; j < text.length(); j++) {
                char c = text.charAt(j);
                if (c >= 0x0B80 && c <= 0x0BFF) paint.setFakeBoldText(true);
            }
            paint.setTextSize(Math.max(1f, size));
            float wanted = Layout.getDesiredWidth(text, paint);
            if (!line && wanted > room) paint.setTextSize(Math.max(1f, size * room / wanted));
            int layoutWidth = Math.max(1, (int) Math.ceil(room + 2));
            CharSequence styled = LyricInk.style(text);
            StaticLayout layout = StaticLayout.Builder.obtain(styled, 0, text.length(), paint, layoutWidth)
                .setAlignment(Layout.Alignment.ALIGN_CENTER)
                .setIncludePad(true)
                .setBreakStrategy(Layout.BREAK_STRATEGY_BALANCED)
                .build();
            Rect ink = new Rect();
            float left = layoutWidth, right = 0, top = layout.getHeight(), bottom = 0;
            for (int j = 0; j < layout.getLineCount(); j++) {
                paint.getTextBounds(text, layout.getLineStart(j), layout.getLineEnd(j), ink);
                left = Math.min(left, layout.getLineLeft(j) + Math.min(0, ink.left));
                right = Math.max(right, layout.getLineRight(j));
                top = Math.min(top, layout.getLineBaseline(j) + ink.top);
                bottom = Math.max(bottom, layout.getLineBaseline(j) + ink.bottom);
            }
            float pad = Math.max(1, paint.getTextSize() * 0.055f);
            float width = Math.max(1, right - left + 2 * pad);
            float height = Math.max(1, bottom - top + 2 * pad);
            // Bound the raster even for a malformed cue with many stacked lines.
            float raster = Math.min(1f, Math.min(1536f / width, 768f / height));
            glyphs = Bitmap.createBitmap((int) Math.ceil(width * raster), (int) Math.ceil(height * raster),
                Bitmap.Config.ARGB_8888);
            Canvas target = new Canvas(glyphs);
            target.scale(raster, raster);
            target.translate(pad - left, pad - top);
            layout.draw(target);
            if (styled == text) {
                darkGlyphs = null;
            } else {
                darkGlyphs = Bitmap.createBitmap(glyphs.getWidth(), glyphs.getHeight(), Bitmap.Config.ARGB_8888);
                Canvas inverse = new Canvas(darkGlyphs);
                inverse.scale(raster, raster);
                inverse.translate(pad - left, pad - top);
                layout.getPaint().setColor(0xFF101114);
                layout.draw(inverse);
            }
            fit = Math.min(1f, Math.min(room / width, pitch * 1.02f / height)) / raster;
            em = paint.getTextSize() * fit * raster;
            float slack = (room - fit * glyphs.getWidth()) * 0.5f;
            float drift = (seed >>> 16 & 255) / 127.5f - 1;
            offset = drift * Math.max(0, Math.min(slack, Math.min(w * 0.14f, size * 0.92f)))
                * (line ? 0.32f : 1f);
        }
    }
}

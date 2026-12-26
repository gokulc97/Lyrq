package com.lyrq.motion;

import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.Paint;
import android.graphics.Path;
import android.graphics.RectF;
import android.graphics.Typeface;
import android.text.Layout;
import android.text.StaticLayout;
import android.text.TextPaint;

import com.lyrq.orbit.LyricInk;

/** Shape the complete phrase once. Moving the selection never changes wrapping or the tail. */
final class MotionText {
    final StaticLayout layout;
    final Reveal reveal;
    private final TextPaint ink = new TextPaint(Paint.ANTI_ALIAS_FLAG | Paint.SUBPIXEL_TEXT_FLAG);
    private final Path prefix = new Path(), incoming = new Path();
    private final RectF bounds = new RectF();
    private int selection = -1;

    MotionText(MotionTrack.Line line, String mode, Typeface face, float em, float maxWidth,
               boolean centered, int paper, boolean pastel) {
        reveal = new Reveal(line, mode);
        ink.setTypeface(face);
        ink.setColor(pastel ? 0xff152038 : Color.WHITE);
        ink.setTextSize(em);
        for (int i=0; i<line.text.length(); i++) {
            char ch = line.text.charAt(i);
            if (ch >= 0x0b80 && ch <= 0x0bff) {
                ink.setFakeBoldText(true);
                break;
            }
        }
        CharSequence styled = LyricInk.style(line.text, paper);
        int width = Math.max(1, (int) Math.min(maxWidth, Math.ceil(Layout.getDesiredWidth(styled, ink)) + 2));
        layout = StaticLayout.Builder.obtain(styled, 0, styled.length(), ink, width)
            .setAlignment(centered ? Layout.Alignment.ALIGN_CENTER : Layout.Alignment.ALIGN_NORMAL)
            .setBreakStrategy(Layout.BREAK_STRATEGY_HIGH_QUALITY)
            .setHyphenationFrequency(Layout.HYPHENATION_FREQUENCY_NONE)
            .setIncludePad(false).build();
    }

    void draw(Canvas canvas, float x, float y, long now, boolean motion) {
        int i = reveal.active(now);
        if (i < 0) return;
        float p = motion ? MotionTrack.clamp((now - reveal.starts[i]) / (float) reveal.liftMs(i)) : 1f;
        canvas.save();
        canvas.translate(x, y);
        if (p == 1 && i == reveal.count-1) {
            layout.draw(canvas);
        } else {
            if (i != selection) {
                selection = i;
                int from = i > 0 ? reveal.ends[i-1] : 0;
                prefix.rewind();
                incoming.rewind();
                if (from > 0) layout.getSelectionPath(0, from, prefix);
                layout.getSelectionPath(from, reveal.ends[i], incoming);
                incoming.computeBounds(bounds, true);
            }
            if (i > 0) {
                canvas.save();
                canvas.clipPath(prefix);
                layout.draw(canvas);
                canvas.restore();
            }
            float scale = 1f + .24f * (MotionTrack.spring(p) - 1f);
            canvas.translate(0, (1f - MotionTrack.spring(p)) * ink.getTextSize() * .37f);
            canvas.scale(scale, scale, bounds.centerX(), bounds.bottom);
            canvas.clipPath(incoming);
            ink.setAlpha(Math.round(255 * MotionTrack.smooth(p * 2.35f)));
            layout.draw(canvas);
            ink.setAlpha(255);
        }
        canvas.restore();
    }
}

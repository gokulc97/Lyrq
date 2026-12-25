package com.lyrq.orbit;

import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.Paint;

/** Rounded sound-wave bars, or an incoming typing bubble for Chat. */
public final class MusicPulse {
    private final Paint paint = new Paint(Paint.ANTI_ALIAS_FLAG);

    public void draw(Canvas canvas, float cx, float cy, float unit, int ink, boolean chat,
                     long now, long start, long end, boolean motion) {
        if (now < start || now >= end) return;
        float amount = motion ? PulseMotion.visibility(now, start, end) : 1f;
        if (amount <= 0f) return;
        long elapsed = now - start;
        canvas.save();
        canvas.translate(cx, cy + (1f - amount) * 8f * unit);
        float scale = unit * (0.72f + 0.28f * amount);
        canvas.scale(scale, scale);
        if (chat) {
            boolean light = Color.red(ink) + Color.green(ink) + Color.blue(ink) < 380;
            paint.setColor(light ? 0xffe5e5ea : 0xff303036);
            paint.setAlpha(Math.round(255 * amount));
            canvas.drawRoundRect(-34, -18, 34, 18, 18, 18, paint);
            canvas.drawCircle(-29, 13, 5, paint);
            canvas.drawCircle(-36, 18, 2, paint);
            paint.setColor(light ? 0xff52525b : 0xffededf2);
            for (int i = 0; i < 3; i++) {
                float rise = motion ? PulseMotion.beat(elapsed, i * 2) : 0.5f;
                paint.setAlpha(Math.round(amount * (130 + 125 * rise)));
                canvas.drawCircle((i - 1) * 14, 2 - 5 * rise, 4.3f, paint);
            }
        } else {
            paint.setColor(ink);
            for (int i = 0; i < 7; i++) {
                float weight = 1 - Math.abs(3 - i) * 0.21f;
                float lift = motion ? PulseMotion.beat(elapsed, i) : (i % 2 == 0 ? 0.45f : 0.95f);
                float half = 3 + weight * (4 + 14 * lift);
                float x = (i - 3) * 10;
                float y = 3 - 6 * lift;
                paint.setAlpha(Math.round(amount * (165 + 90 * lift)));
                canvas.drawRoundRect(x - 3, y - half, x + 3, y + half, 3, 3, paint);
            }
        }
        canvas.restore();
    }
}

package com.lyrq.orbit;

import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.Paint;
import java.util.Random;

/** Perspective projection of stars moving toward the viewer. No per-frame objects. */
final class OrbitStars {
    private static final int COUNT = 94;
    private final float[] dx = new float[COUNT], dy = new float[COUNT];
    private final float[] phase = new float[COUNT], speed = new float[COUNT];
    private final Paint paint = new Paint(Paint.ANTI_ALIAS_FLAG);

    OrbitStars() {
        Random seed = new Random(731);
        for (int i = 0; i < COUNT; i++) {
            double angle = i * 2.39996323;
            dx[i] = (float) Math.cos(angle);
            dy[i] = (float) Math.sin(angle);
            phase[i] = seed.nextFloat();
            speed[i] = 0.55f + seed.nextFloat() * 0.85f;
        }
        paint.setStrokeCap(Paint.Cap.ROUND);
        paint.setColor(Color.WHITE);
    }

    void draw(Canvas canvas, int w, int h, float density, float time, float flight) {
        float x0 = w * 0.5f, y0 = h * 0.37f;
        for (int i = 0; i < COUNT; i++) {
            float z = (phase[i] + time * speed[i]) % 1f;
            float edge = Math.min(x0 / Math.abs(dx[i]),
                (dy[i] < 0 ? y0 : h - y0) / Math.abs(dy[i]));
            float r = (0.06f + 0.94f * z * z) * edge;
            float x = x0 + dx[i] * r, y = y0 + dy[i] * r;
            float fade = Math.min(1f, (1f - z) * 7f) * z;
            int alpha = (int) (fade * (112 + 68 * speed[i] + 50 * flight));
            float size = density * (0.38f + z * speed[i] * 0.85f);
            float tail = Math.min(r * 0.4f, z * z * edge * (0.008f + flight * 0.16f) * speed[i]);
            paint.setStrokeWidth(size);
            paint.setAlpha(alpha / 3);
            canvas.drawLine(x - dx[i] * tail, y - dy[i] * tail, x, y, paint);
            paint.setAlpha(alpha);
            canvas.drawLine(x - dx[i] * tail * 0.3f, y - dy[i] * tail * 0.3f, x, y, paint);
            canvas.drawCircle(x, y, size * 0.68f, paint);
        }
    }
}

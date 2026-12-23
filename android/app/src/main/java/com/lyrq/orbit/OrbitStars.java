package com.lyrq.orbit;

import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.Paint;
import java.util.Random;

/** Perspective projection of stars moving toward the viewer. No per-frame objects. */
final class OrbitStars {
    private static final int COUNT = 136;
    private static final float RANGE = 5.5f;
    private final float[] dx = new float[COUNT], dy = new float[COUNT];
    private final float[] phase = new float[COUNT], brightness = new float[COUNT];
    private final Paint paint = new Paint(Paint.ANTI_ALIAS_FLAG);

    OrbitStars() {
        Random seed = new Random(731);
        for (int i = 0; i < COUNT; i++) {
            double angle = i * 2.39996323;
            float radius = 0.32f + seed.nextFloat() * 1.37f;
            dx[i] = radius * (float) Math.cos(angle);
            dy[i] = radius * (float) Math.sin(angle);
            phase[i] = seed.nextFloat() * RANGE;
            brightness[i] = 0.45f + seed.nextFloat() * 0.55f;
        }
        paint.setStrokeCap(Paint.Cap.ROUND);
        paint.setColor(Color.WHITE);
    }

    void draw(Canvas canvas, int w, int h, float density, OrbitCamera camera, long now) {
        // A small drift keeps the sky alive on sustained notes. The fast
        // streaks come directly from the camera's motion past fixed stars.
        float advance = camera.z + now * 0.00013f;
        for (int i = 0; i < COUNT; i++) {
            float z = (phase[i] - advance) % RANGE;
            if (z < 0) z += RANGE;
            if (z < 0.18f) continue;
            float x = w * (0.5f + (dx[i] - camera.x) / z);
            float y = h * (camera.horizon + dy[i] / z);
            float pastZ = z + camera.travel;
            float tailX = w * (0.5f + (dx[i] - camera.x + camera.lateralTravel) / pastZ);
            float tailY = h * (camera.horizon + dy[i] / pastZ);
            float fade = Math.min(1f, RANGE - z) * Math.min(1f, 1.65f / z);
            int alpha = (int) (fade * brightness[i] * (165f + camera.travel * 270f));
            float size = density * (0.34f + Math.min(1f, 1.3f / z) * brightness[i]);
            paint.setStrokeWidth(size);
            paint.setAlpha(alpha / 3);
            canvas.drawLine(tailX, tailY, x, y, paint);
            paint.setAlpha(alpha);
            canvas.drawLine(x + (tailX - x) * 0.32f, y + (tailY - y) * 0.32f, x, y, paint);
            canvas.drawCircle(x, y, size * 0.68f, paint);
        }
    }
}

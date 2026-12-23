package com.lyrq.orbit;

/**
 * The camera looks along +Z, above a row of fixed, front-facing text planes.
 * X and Y are fractions of the viewport at the focus distance (one unit).
 * A high horizon makes near objects pass below the lens as it moves forward.
 */
final class OrbitCamera {
    float horizon, focusY, x, z, travel, lateralTravel;
    private float step, lane;
    int front;

    void position(OrbitTimeline track, long now, int active, boolean line, boolean motion) {
        step = line ? 1.3f : 1f;
        lane = line ? 0.021f : 0.059f;
        horizon = line ? 0.09f : 0.21f;
        focusY = line ? 0.575f : 0.55f;
        float depth = motion ? track.depth(now, active, line) : active;
        front = (int) Math.floor(depth);
        x = cameraX(depth);
        z = step * depth;
        // Sample the same path on both sides of the shutter. No frame history:
        // a seek, pause or dropped frame cannot leave an old trail on screen.
        if (motion) {
            long earlier = Math.max(0, now - 24);
            float from = track.depth(earlier, track.indexAt(earlier), line);
            float to = track.depth(now + 24, track.indexAt(now + 24), line);
            float span = step * (to - from);
            travel = Math.min(0.26f, span);
            lateralTravel = span > 0 ? (cameraX(to) - cameraX(from)) * travel / span : 0f;
        } else {
            travel = lateralTravel = 0f;
        }
    }

    private float cameraX(float depth) {
        int i = (int) Math.floor(depth);
        float side = (i & 1) == 0 ? -lane : lane;
        return side * (1f - 2f * (depth - i));
    }

    float distance(int index) {
        return 1f + (index * step - z);
    }

    float worldX(int index) {
        return ((index & 1) == 0 ? -2f : 2f) * lane;
    }

    float centerY(float scale) {
        return horizon + (focusY - horizon) * scale;
    }

    static float smooth(float t) {
        t = Math.max(0f, Math.min(1f, t));
        return t * t * (3f - 2f * t);
    }
}

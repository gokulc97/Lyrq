package com.lyrq.orbit;

/** Playback-time curves shared by live canvases and the compact surfaces. */
public final class PulseMotion {
    private static float ease(float t) {
        t = Math.max(0f, Math.min(t, 1f));
        return t * t * (3f - 2f * t);
    }

    public static float visibility(long now, long start, long end) {
        if (now <= start || now >= end) return 0;
        float span = end - start;
        return ease((now - start) / Math.min(480f, span * 0.36f))
             * ease((end - now) / Math.min(310f, span * 0.25f));
    }

    // A slow upward stroke, a little overshoot, then a quicker release.
    static float beat(long elapsed, int bar) {
        int t = (int) ((elapsed + 1040 - bar * 69L) % 1040);
        if (t < 580) return ease(t / 580f);
        if (t < 680) return 1f - 0.08f * ease((t - 580) / 100f);
        return 0.92f * (1f - ease((t - 680) / 360f));
    }
}

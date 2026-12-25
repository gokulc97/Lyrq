package com.lyrq.orbit;

import android.content.Context;
import android.graphics.Color;
import android.text.SpannableString;
import android.text.Spanned;
import android.text.TextPaint;
import android.text.style.CharacterStyle;

import androidx.core.graphics.ColorUtils;

import org.json.JSONObject;

import java.io.BufferedReader;
import java.io.InputStreamReader;
import java.nio.charset.StandardCharsets;
import java.text.Normalizer;
import java.util.HashMap;
import java.util.Iterator;
import java.util.Locale;
import java.util.Map;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/** Apply color without changing glyph metrics, shaping or cue offsets. */
public final class LyricInk extends CharacterStyle {
    private static final Pattern TOKEN = Pattern.compile("[\\p{L}\\p{M}\\p{N}]+");
    private static volatile Map<String, Integer> colors;
    private final int onLight;
    private final int onDark;

    public static synchronized void init(Context context) {
        if (colors != null) return;
        Map<String, Integer> result = new HashMap<>();
        try (BufferedReader reader = new BufferedReader(new InputStreamReader(
                context.getAssets().open("lyric_colors.json"), StandardCharsets.UTF_8))) {
            StringBuilder json = new StringBuilder();
            String line;
            while ((line = reader.readLine()) != null) json.append(line);
            JSONObject palette = new JSONObject(json.toString());
            Iterator<String> keys = palette.keys();
            while (keys.hasNext()) {
                String key = keys.next();
                int color = Color.parseColor(key);
                for (String word : palette.getString(key).split(" ")) result.put(word, color);
            }
        } catch (Exception e) {
            android.util.Log.w("LyricInk", "Cannot read lyric colors", e);
        }
        colors = result;
    }

    private static int readable(int color, int background) {
        int paper = background | 0xFF000000;
        int target = ColorUtils.calculateLuminance(paper) > 0.179 ? Color.BLACK : Color.WHITE;
        int rgb = color;
        for (int i = 1; i <= 16 && ColorUtils.calculateContrast(rgb, paper) < 4.5; i++) {
            rgb = ColorUtils.blendARGB(color, target, i / 16f);
        }
        return rgb;
    }

    private LyricInk(int color, Integer background) {
        // Fisheye draws the same layout twice with opposite base paints.
        // Resolve both here so drawing a frame never runs a contrast search.
        onDark = readable(color, background == null ? 0xFF101114 : background);
        onLight = background == null ? readable(color, Color.WHITE) : onDark;
    }

    @Override public void updateDrawState(TextPaint paint) {
        int alpha = paint.getAlpha();
        paint.setShader(null);
        int base = paint.getColor();
        boolean darkInk = Color.red(base) + Color.green(base) + Color.blue(base) < 384;
        paint.setColor(darkInk ? onLight : onDark);
        paint.setAlpha(alpha);
        paint.clearShadowLayer();
    }

    public static CharSequence style(String text) {
        return style(text, null);
    }

    public static CharSequence style(String text, Integer background) {
        if (colors == null) return text;
        Matcher token = TOKEN.matcher(text);
        SpannableString styled = null;
        while (token.find()) {
            Integer color = colors.get(Normalizer.normalize(
                token.group().toLowerCase(Locale.ROOT), Normalizer.Form.NFC));
            if (color == null) continue;
            if (styled == null) styled = new SpannableString(text);
            styled.setSpan(new LyricInk(color, background), token.start(), token.end(), Spanned.SPAN_EXCLUSIVE_EXCLUSIVE);
        }
        return styled == null ? text : styled;
    }
}

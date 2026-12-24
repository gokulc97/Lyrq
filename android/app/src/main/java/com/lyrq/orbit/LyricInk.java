package com.lyrq.orbit;

import android.content.Context;
import android.graphics.Color;
import android.text.SpannableString;
import android.text.Spanned;
import android.text.TextPaint;
import android.text.style.CharacterStyle;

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
    private final int rgb;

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

    private LyricInk(int color) {
        rgb = color;
    }

    @Override public void updateDrawState(TextPaint paint) {
        int alpha = paint.getAlpha();
        paint.setShader(null);
        paint.setColor(rgb);
        paint.setAlpha(alpha);
        paint.clearShadowLayer();
    }

    public static CharSequence style(String text) {
        if (colors == null) return text;
        Matcher token = TOKEN.matcher(text);
        SpannableString styled = null;
        while (token.find()) {
            Integer color = colors.get(Normalizer.normalize(
                token.group().toLowerCase(Locale.ROOT), Normalizer.Form.NFC));
            if (color == null) continue;
            if (styled == null) styled = new SpannableString(text);
            styled.setSpan(new LyricInk(color), token.start(), token.end(), Spanned.SPAN_EXCLUSIVE_EXCLUSIVE);
        }
        return styled == null ? text : styled;
    }
}

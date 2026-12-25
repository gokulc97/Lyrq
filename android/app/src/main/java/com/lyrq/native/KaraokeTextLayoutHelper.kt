package com.lyrq.native

import android.content.Context
import android.content.res.AssetManager
import android.graphics.Color
import android.graphics.Typeface
import android.text.Layout
import android.text.StaticLayout
import android.text.TextPaint
import android.util.Log
import com.facebook.react.uimanager.PixelUtil
import java.io.File
import java.util.concurrent.ConcurrentHashMap
import kotlin.math.ceil
import kotlin.math.floor

internal object KaraokeTextLayoutHelper {

    const val MAX_HIGHLIGHT_SCALE = 1.075f

    @Volatile
    private var appAssets: AssetManager? = null
    private val customFontCache = ConcurrentHashMap<String, Typeface>()
    private val uploadedFontCache = ConcurrentHashMap<String, Typeface>()

    fun init(context: Context) {
        com.lyrq.orbit.LyricInk.init(context)
        if (appAssets == null) {
            appAssets = context.applicationContext?.assets ?: context.assets
        }
    }

    fun registerCustomTypeface(fontKey: String, typeface: Typeface) {
        uploadedFontCache[fontKey] = typeface
        uploadedFontCache[fontKey.lowercase()] = typeface
    }

    fun registerCustomFontFile(fontKey: String, filePath: String?): Typeface? {
        if (filePath.isNullOrBlank()) return null
        uploadedFontCache[fontKey]?.let { return it }
        return try {
            val file = File(filePath)
            if (!file.exists()) return null
            val tf = Typeface.createFromFile(file)
            registerCustomTypeface(fontKey, tf)
            tf
        } catch (e: Exception) {
            Log.w("LyrqFont", "Unable to load custom font file: $filePath", e)
            null
        }
    }

    fun unregisterCustomTypeface(fontKey: String) {
        uploadedFontCache.remove(fontKey)
        uploadedFontCache.remove(fontKey.lowercase())
    }

    private fun loadAssetTypeface(assetPath: String): Typeface? {
        customFontCache[assetPath]?.let { return it }
        val assets = appAssets ?: return null
        return try {
            val tf = Typeface.createFromAsset(assets, assetPath)
            customFontCache.putIfAbsent(assetPath, tf) ?: tf
        } catch (e: Exception) {
            Log.w("LyrqFont", "Unable to load asset font: $assetPath", e)
            null
        }
    }

    fun loadBundledTypeface(fontName: String?): Typeface? {
        return when (fontName?.trim()?.lowercase()) {
            "poppins", "poppins-bold" -> loadAssetTypeface("fonts/Poppins-Bold.otf")
            "raybees", "raybees-regular" -> loadAssetTypeface("fonts/Raybees-Regular.otf")
            else -> null
        }
    }

    fun effectiveWrapWidthPx(availWidthPx: Int): Int {
        return floor(availWidthPx.coerceAtLeast(1) / MAX_HIGHLIGHT_SCALE)
            .toInt()
            .coerceAtLeast(1)
    }

    fun parseColorCompat(colorStr: String?, fallback: Int): Int {
        if (colorStr.isNullOrBlank()) return fallback
        val trimmed = colorStr.trim()
        return try {
            if (trimmed.startsWith("rgba(", ignoreCase = true) || trimmed.startsWith("rgb(", ignoreCase = true)) {
                val inner = trimmed.substringAfter("(").substringBeforeLast(")")
                val parts = inner.split(",").map { it.trim() }
                if (parts.size >= 3) {
                    val r = parts[0].toFloat().toInt().coerceIn(0, 255)
                    val g = parts[1].toFloat().toInt().coerceIn(0, 255)
                    val b = parts[2].toFloat().toInt().coerceIn(0, 255)
                    val a = if (parts.size >= 4) {
                        (parts[3].toFloat().coerceIn(0f, 1f) * 255f).toInt().coerceIn(0, 255)
                    } else 255
                    Color.argb(a, r, g, b)
                } else {
                    fallback
                }
            } else {
                Color.parseColor(trimmed)
            }
        } catch (_: Exception) {
            fallback
        }
    }

    fun buildTypeface(fontFamily: String?): Typeface {
        val raw = fontFamily?.trim()
        if (!raw.isNullOrEmpty()) {
            uploadedFontCache[raw]?.let { return it }
            uploadedFontCache[raw.lowercase()]?.let { return it }
        }
        return when (raw?.lowercase()) {
            "poppins", "poppins-bold" ->
                loadBundledTypeface("Poppins-Bold")
                    ?: Typeface.create(Typeface.DEFAULT, Typeface.BOLD)
            "raybees", "raybees-regular" ->
                loadBundledTypeface("Raybees-Regular")
                    ?: Typeface.create(Typeface.DEFAULT, Typeface.BOLD)
            "serif" -> Typeface.create(Typeface.SERIF, Typeface.BOLD)
            "mono", "monospace" -> Typeface.create(Typeface.MONOSPACE, Typeface.BOLD)
            "condensed", "sans-serif-condensed" -> Typeface.create("sans-serif-condensed", Typeface.BOLD)
            "casual" -> Typeface.create("casual", Typeface.BOLD)
            else -> Typeface.create(Typeface.DEFAULT, Typeface.BOLD)
        }
    }

    fun buildAlignment(textAlign: String?): Layout.Alignment {
        return when (textAlign?.lowercase()) {
            "left" -> Layout.Alignment.ALIGN_NORMAL
            "right" -> Layout.Alignment.ALIGN_OPPOSITE
            else -> Layout.Alignment.ALIGN_CENTER
        }
    }

    fun configurePaint(paint: TextPaint, fontSizeSp: Float, fontFamily: String?, syntheticBold: Boolean) {
        paint.isAntiAlias = true
        paint.isSubpixelText = true
        paint.textSize = PixelUtil.toPixelFromSP(fontSizeSp.coerceAtLeast(10f))
        paint.typeface = buildTypeface(fontFamily)
        // Some Tamil fallback faces only provide regular outlines. Use the
        // same emboldening for Yoga measurement and the animated canvas.
        paint.isFakeBoldText = syntheticBold
    }

    fun buildStaticLayout(
        text: String,
        paint: TextPaint,
        widthPx: Int,
        textAlign: String?,
        lineSpacingMult: Float,
        inkBackground: Int? = null
    ): StaticLayout {
        val safeWidth = widthPx.coerceAtLeast(1)
        val safeSpacing = lineSpacingMult.coerceIn(0.9f, 2.2f)
        return StaticLayout.Builder
            .obtain(com.lyrq.orbit.LyricInk.style(text, inkBackground), 0, text.length, paint, safeWidth)
            .setAlignment(buildAlignment(textAlign))
            .setLineSpacing(0f, safeSpacing)
            .setIncludePad(false)
            .build()
    }

    fun verticalHighlightPadPx(fontSizeSp: Float): Int {
        val glowPad = PixelUtil.toPixelFromDIP(6f)
        val scalePad = PixelUtil.toPixelFromSP(fontSizeSp.coerceAtLeast(10f)) *
            (MAX_HIGHLIGHT_SCALE - 1f) * 1.4f
        return ceil((glowPad + scalePad).toDouble()).toInt()
    }
}

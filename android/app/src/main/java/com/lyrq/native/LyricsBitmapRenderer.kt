package com.lyrq.native

import android.content.Context
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.LinearGradient
import android.graphics.Paint
import android.graphics.RectF
import android.graphics.Shader
import android.text.Layout
import android.text.StaticLayout
import android.text.TextPaint
import androidx.core.graphics.ColorUtils

/**
 * Renders live lyrics text onto a Bitmap using the user's selected Lyrics Font
 * (Poppins, Raybees, System, or uploaded custom .ttf/.otf) so Android RemoteViews
 * (Home Screen Widget and Notification Panel) display the exact chosen typeface.
 */
object LyricsBitmapRenderer {

    fun renderWidgetBitmap(
        context: Context,
        snapshot: ActiveLyricSnapshot,
        prefs: SurfacePrefsSnapshot,
        accentHex: String?,
        widthPx: Int = 780,
        heightPx: Int = 340
    ): Bitmap {
        val bmp = Bitmap.createBitmap(widthPx, heightPx, Bitmap.Config.ARGB_8888)
        val canvas = Canvas(bmp)
        val density = context.resources.displayMetrics.density

        val primaryColor = KaraokeTextLayoutHelper.parseColorCompat(prefs.primaryColor, Color.parseColor("#09090E"))
        val secondaryColor = KaraokeTextLayoutHelper.parseColorCompat(prefs.secondaryColor, Color.parseColor("#FF5E7E"))
        val artAccent = KaraokeTextLayoutHelper.parseColorCompat(accentHex, secondaryColor)

        val bgRect = RectF(0f, 0f, widthPx.toFloat(), heightPx.toFloat())
        val radius = 26f * density
        val bgPaint = Paint(Paint.ANTI_ALIAS_FLAG)

        when (prefs.widgetBackgroundMode) {
            "transparent" -> {
                bgPaint.color = Color.argb((prefs.widgetBackgroundOpacity * 90).toInt().coerceIn(20, 120), 10, 12, 18)
                canvas.drawRoundRect(bgRect, radius, radius, bgPaint)
            }
            "solid_color" -> {
                bgPaint.color = ColorUtils.setAlphaComponent(
                    primaryColor,
                    (prefs.widgetBackgroundOpacity * 255).toInt().coerceIn(180, 255)
                )
                canvas.drawRoundRect(bgRect, radius, radius, bgPaint)
            }
            else -> {
                // with_bg: rich gradient card
                val gradTop = ColorUtils.blendARGB(Color.parseColor("#090C16"), artAccent, 0.28f)
                val gradBottom = Color.parseColor("#05060B")
                bgPaint.shader = LinearGradient(0f, 0f, widthPx.toFloat(), heightPx.toFloat(), gradTop, gradBottom, Shader.TileMode.CLAMP)
                canvas.drawRoundRect(bgRect, radius, radius, bgPaint)
            }
        }

        val textMain = if (prefs.widgetBackgroundMode == "solid_color") secondaryColor else Color.WHITE
        val textDim = ColorUtils.setAlphaComponent(textMain, 145)
        val padX = (22f * density).toInt()
        val availWidth = (widthPx - padX * 2).coerceAtLeast(100)
        var cursorY = 18f * density

        val typeface = KaraokeTextLayoutHelper.buildTypeface(prefs.lyricsFontFamily)

        if (prefs.widgetShowTrackHeader && snapshot.title.isNotBlank()) {
            val metaPaint = TextPaint(Paint.ANTI_ALIAS_FLAG).apply {
                color = if (prefs.widgetBackgroundMode == "solid_color") {
                    ColorUtils.setAlphaComponent(secondaryColor, 210)
                } else {
                    artAccent
                }
                textSize = 11.5f * density
                this.typeface = typeface
            }
            val header = if (snapshot.artist.isNotBlank()) {
                "${snapshot.title} · ${snapshot.artist}"
            } else {
                snapshot.title
            }
            val headerLayout = StaticLayout.Builder
                .obtain(header, 0, header.length, metaPaint, availWidth)
                .setAlignment(Layout.Alignment.ALIGN_NORMAL)
                .setMaxLines(1)
                .build()
            canvas.save()
            canvas.translate(padX.toFloat(), cursorY)
            headerLayout.draw(canvas)
            canvas.restore()
            cursorY += headerLayout.height + 10f * density
        }

        val lineFontPx = prefs.widgetFontSize.coerceIn(12f, 26f) * density
        val activePaint = TextPaint(Paint.ANTI_ALIAS_FLAG).apply {
            color = textMain
            textSize = lineFontPx
            this.typeface = typeface
        }
        val activeLayout = StaticLayout.Builder
            .obtain(snapshot.activeLine, 0, snapshot.activeLine.length, activePaint, availWidth)
            .setAlignment(Layout.Alignment.ALIGN_NORMAL)
            .setMaxLines(2)
            .build()

        canvas.save()
        canvas.translate(padX.toFloat(), cursorY)
        activeLayout.draw(canvas)
        canvas.restore()
        cursorY += activeLayout.height + 6f * density

        val subPaint = TextPaint(Paint.ANTI_ALIAS_FLAG).apply {
            color = textDim
            textSize = (lineFontPx * 0.78f).coerceAtLeast(11f * density)
            this.typeface = typeface
        }

        val extraLines = buildList {
            val next1 = snapshot.nextLine
            val next2 = snapshot.nextLine2
            if (prefs.widgetLinesCount >= 2 && !next1.isNullOrBlank()) add(next1)
            if (prefs.widgetLinesCount >= 3 && !next2.isNullOrBlank()) add(next2)
        }
        for (extra in extraLines) {
            if (cursorY > heightPx - 20f * density) break
            val extraLayout = StaticLayout.Builder
                .obtain(extra, 0, extra.length, subPaint, availWidth)
                .setAlignment(Layout.Alignment.ALIGN_NORMAL)
                .setMaxLines(1)
                .build()
            canvas.save()
            canvas.translate(padX.toFloat(), cursorY)
            extraLayout.draw(canvas)
            canvas.restore()
            cursorY += extraLayout.height + 4f * density
        }

        return bmp
    }

    fun renderNotificationBitmap(
        context: Context,
        snapshot: ActiveLyricSnapshot,
        prefs: SurfacePrefsSnapshot,
        accentHex: String?,
        widthPx: Int = 920,
        heightPx: Int = 220
    ): Bitmap {
        val bmp = Bitmap.createBitmap(widthPx, heightPx, Bitmap.Config.ARGB_8888)
        val canvas = Canvas(bmp)
        val density = context.resources.displayMetrics.density

        val primaryColor = KaraokeTextLayoutHelper.parseColorCompat(prefs.primaryColor, Color.parseColor("#09090E"))
        val secondaryColor = KaraokeTextLayoutHelper.parseColorCompat(prefs.secondaryColor, Color.parseColor("#FF5E7E"))
        val artAccent = KaraokeTextLayoutHelper.parseColorCompat(accentHex, secondaryColor)

        val rect = RectF(0f, 0f, widthPx.toFloat(), heightPx.toFloat())
        val bgPaint = Paint(Paint.ANTI_ALIAS_FLAG)
        when (prefs.notificationBackgroundMode) {
            "transparent" -> {
                // Transparent dark glass look inside notification card
                bgPaint.color = Color.argb(40, 15, 18, 28)
                canvas.drawRoundRect(rect, 18f * density, 18f * density, bgPaint)
            }
            "solid_color" -> {
                bgPaint.color = primaryColor
                canvas.drawRoundRect(rect, 18f * density, 18f * density, bgPaint)
            }
            else -> {
                val top = ColorUtils.blendARGB(Color.parseColor("#0A0D18"), artAccent, 0.30f)
                val bottom = Color.parseColor("#05060A")
                bgPaint.shader = LinearGradient(0f, 0f, widthPx.toFloat(), heightPx.toFloat(), top, bottom, Shader.TileMode.CLAMP)
                canvas.drawRoundRect(rect, 18f * density, 18f * density, bgPaint)
            }
        }

        val textMain = if (prefs.notificationBackgroundMode == "solid_color") secondaryColor else Color.WHITE
        val textDim = ColorUtils.setAlphaComponent(textMain, 165)
        val typeface = KaraokeTextLayoutHelper.buildTypeface(prefs.lyricsFontFamily)
        val padX = (18f * density).toInt()
        val availWidth = (widthPx - padX * 2).coerceAtLeast(100)
        var cursorY = 14f * density

        val titlePaint = TextPaint(Paint.ANTI_ALIAS_FLAG).apply {
            color = if (prefs.notificationBackgroundMode == "solid_color") {
                ColorUtils.setAlphaComponent(secondaryColor, 200)
            } else {
                artAccent
            }
            textSize = 11f * density
            this.typeface = typeface
        }
        val titleLine = if (snapshot.artist.isNotBlank()) "${snapshot.title} — ${snapshot.artist}" else snapshot.title
        if (titleLine.isNotBlank()) {
            val tl = StaticLayout.Builder.obtain(titleLine, 0, titleLine.length, titlePaint, availWidth)
                .setMaxLines(1)
                .build()
            canvas.save()
            canvas.translate(padX.toFloat(), cursorY)
            tl.draw(canvas)
            canvas.restore()
            cursorY += tl.height + 6f * density
        }

        val lyricPaint = TextPaint(Paint.ANTI_ALIAS_FLAG).apply {
            color = textMain
            textSize = prefs.notificationFontSize.coerceIn(12f, 20f) * density
            this.typeface = typeface
        }
        val al = StaticLayout.Builder.obtain(snapshot.activeLine, 0, snapshot.activeLine.length, lyricPaint, availWidth)
            .setMaxLines(2)
            .build()
        canvas.save()
        canvas.translate(padX.toFloat(), cursorY)
        al.draw(canvas)
        canvas.restore()
        cursorY += al.height + 4f * density

        val nextLine = snapshot.nextLine
        if (prefs.notificationShowNextLine && !nextLine.isNullOrBlank() && cursorY < heightPx - 14f * density) {
            val nextPaint = TextPaint(Paint.ANTI_ALIAS_FLAG).apply {
                color = textDim
                textSize = (prefs.notificationFontSize * 0.85f).coerceIn(11f, 16f) * density
                this.typeface = typeface
            }
            val nl = StaticLayout.Builder.obtain(nextLine, 0, nextLine.length, nextPaint, availWidth)
                .setMaxLines(1)
                .build()
            canvas.save()
            canvas.translate(padX.toFloat(), cursorY)
            nl.draw(canvas)
            canvas.restore()
        }

        return bmp
    }
}

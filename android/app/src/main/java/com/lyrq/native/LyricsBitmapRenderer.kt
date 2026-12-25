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
import android.text.TextUtils
import androidx.core.graphics.ColorUtils
import com.lyrq.orbit.LyricSymbol
import com.lyrq.orbit.SymbolArt
import kotlin.math.ceil

internal object LyricStyle {
    fun ink(paper: Int): Int =
        if (ColorUtils.calculateLuminance(paper) > 0.18) Color.rgb(11, 16, 13) else Color.WHITE

    fun bubbleColor(outgoing: Boolean): Int =
        if (outgoing) Color.rgb(10, 104, 212) else Color.rgb(47, 48, 52)
}

/** RemoteViews update at line boundaries. Use bitmap coordinates, independent of phone DPI. */
object LyricsBitmapRenderer {
    fun renderWidgetBitmap(
        context: Context, snapshot: ActiveLyricSnapshot, prefs: SurfacePrefsSnapshot, accentHex: String?
    ) = render(context, snapshot, prefs, accentHex, widget = true)

    fun renderNotificationBitmap(
        context: Context, snapshot: ActiveLyricSnapshot, prefs: SurfacePrefsSnapshot, accentHex: String?,
        compact: Boolean = false
    ) = render(context, snapshot, prefs, accentHex, widget = false, compact = compact)

    private fun render(
        context: Context, snapshot: ActiveLyricSnapshot, prefs: SurfacePrefsSnapshot,
        accentHex: String?, widget: Boolean, compact: Boolean = false
    ): Bitmap {
        KaraokeTextLayoutHelper.init(context)
        val width = if (widget) 720 else 640
        val height = if (widget) 314 else if (compact) 96 else 184
        val bitmap = Bitmap.createBitmap(width, height, Bitmap.Config.ARGB_8888)
        val canvas = Canvas(bitmap)
        val paint = Paint(Paint.ANTI_ALIAS_FLAG)
        val background = if (widget) prefs.widgetBackgroundMode else prefs.notificationBackgroundMode
        val opacity = if (widget) prefs.widgetBackgroundOpacity else prefs.notificationBackgroundOpacity
        val primary = KaraokeTextLayoutHelper.parseColorCompat(prefs.primaryColor, Color.BLACK)
        val accent = KaraokeTextLayoutHelper.parseColorCompat(prefs.secondaryColor, Color.GREEN)
        val artwork = KaraokeTextLayoutHelper.parseColorCompat(accentHex, accent)
        val fisheye = prefs.presentation == "fisheye" || prefs.presentation == "fisheye_visual"
        val textColor = when {
            background != "solid_color" -> Color.WHITE
            fisheye -> LyricStyle.ink(primary)
            else -> accent
        }
        val bounds = RectF(0f, 0f, width.toFloat(), height.toFloat())
        when (background) {
            "transparent" -> paint.color = Color.argb((opacity * 105).toInt(), 8, 9, 10)
            "solid_color" -> paint.color = ColorUtils.setAlphaComponent(primary, (opacity * 255).toInt().coerceIn(0, 255))
            else -> paint.shader = LinearGradient(0f, 0f, bounds.right, bounds.bottom,
                ColorUtils.blendARGB(Color.rgb(19, 20, 23), artwork, 0.26f),
                Color.rgb(10, 11, 12), Shader.TileMode.CLAMP)
        }
        canvas.drawRoundRect(bounds, 24f, 24f, paint)
        paint.shader = null

        val face = KaraokeTextLayoutHelper.buildTypeface(prefs.lyricsFontFamily)
        val pad = if (widget) 24 else 15
        val header = !compact && (!widget || prefs.widgetShowTrackHeader) && snapshot.title.isNotBlank()
        val reserveControl = widget && !header
        val contentWidth = width - pad * 2 - if (reserveControl) 90 else 0
        val start = snapshot.activeLineIndex.coerceAtLeast(0)
        val chat = prefs.presentation == "chat_messages"
        val poster = prefs.presentation == "poster"
        val symbols = if (prefs.presentation == "fisheye_visual") SymbolArt() else null
        val size = if (widget) prefs.widgetFontSize * 2.35f else prefs.notificationFontSize * 2f
        val lines = buildList {
            add(snapshot.activeLine)
            if (widget && prefs.widgetLinesCount >= 2 || !widget && !compact && prefs.notificationShowNextLine) {
                snapshot.nextLine?.let { add(it) }
            }
            if (widget && prefs.widgetLinesCount >= 3) snapshot.nextLine2?.let { add(it) }
        }

        fun layout(value: CharSequence, color: Int, sizePx: Float, maxWidth: Int, maxLines: Int,
                   centered: Boolean = false): StaticLayout {
            val textPaint = TextPaint(Paint.ANTI_ALIAS_FLAG).apply {
                typeface = face
                textSize = sizePx
                this.color = color
                if (background == "transparent" && color == Color.WHITE) setShadowLayer(4f, 0f, 1f, Color.BLACK)
            }
            return StaticLayout.Builder.obtain(value, 0, value.length, textPaint, maxWidth)
                .setIncludePad(false).setEllipsize(TextUtils.TruncateAt.END).setMaxLines(maxLines)
                .setAlignment(if (centered) Layout.Alignment.ALIGN_CENTER else Layout.Alignment.ALIGN_NORMAL).build()
        }

        fun drawText(block: StaticLayout, x: Float, centerY: Float) {
            canvas.save()
            canvas.translate(x, centerY - block.height / 2f)
            block.draw(canvas)
            canvas.restore()
        }

        val top = if (header) (if (widget) 69 else 45) else 6
        if (header) {
            val title = listOf(snapshot.title, snapshot.artist).filter { it.isNotBlank() }.joinToString("  /  ")
            drawText(layout(title, textColor, if (widget) 24f else 21f, width - 2 * pad - if (widget) 96 else 0, 1),
                pad.toFloat(), top / 2f)
        }
        val available = height - top - 7
        val rowHeight = available / (lines.size + 1f)
        var y = top.toFloat()
        lines.forEachIndexed { i, value ->
            val active = i == 0
            val symbol = if (symbols != null && active) LyricSymbol.match(value) else null
            val outgoing = snapshot.allLines.getOrNull(start + i)?.outgoing ?: (i % 2 == 1)
            val slot = if (active) rowHeight * 2 else rowHeight
            if (value == "•••") {
                if (active) {
                    // RemoteViews are snapshots. Never run an animation ticker for them.
                    paint.color = textColor
                    val r = minOf(size * 0.17f, slot * 0.2f)
                    for (dot in -1..1) canvas.drawCircle(pad + contentWidth / 2f + dot * 3.2f * r,
                        y + slot / 2, r, paint)
                }
                y += slot
                return@forEachIndexed
            }
            val color = when {
                chat -> Color.WHITE
                fisheye && active -> LyricStyle.ink(textColor)
                poster && active -> LyricStyle.ink(accent)
                active -> textColor
                else -> ColorUtils.setAlphaComponent(textColor, 180)
            }
            val iconSize = if (symbol == null) 0f else minOf(size, slot * 0.5f)
            val iconSpace = iconSize * 1.35f
            val maxWidth = if (chat) (contentWidth * 0.87f).toInt() - 36 else contentWidth - 26 - iconSpace.toInt()
            val limit = if (active) 2 else 1
            val target = (if (active) size else size * 0.82f).coerceAtMost(slot * 0.64f)
            val inkBackground = when {
                chat -> LyricStyle.bubbleColor(outgoing)
                fisheye && active -> textColor
                poster && active -> accent
                background == "solid_color" -> primary
                else -> Color.rgb(16, 17, 20)
            }
            val styled = com.lyrq.orbit.LyricInk.style(value, inkBackground)
            var text = layout(styled, color, target, maxWidth, limit, fisheye)
            // Fit both wrapped lyrics and fonts with large ascent/descent metrics.
            if (text.height > slot - 17) {
                text = layout(styled, color, target * (slot - 17) / text.height, maxWidth, limit, fisheye)
            }
            var x = pad.toFloat() + 13
            if (fisheye) {
                // RemoteViews update on line changes. Keep the strip and the matched
                // symbol together without an animation loop in the background service.
                val used = (0 until text.lineCount).maxOfOrNull { text.getLineWidth(it) } ?: 0f
                val left = pad + (contentWidth - used - iconSpace) / 2f
                val textLeft = left + if (symbol?.left == true) iconSpace else 0f
                val center = y + slot / 2
                if (active) {
                    paint.color = textColor
                    val half = text.height / 2f + 3f
                    canvas.drawRect(textLeft - 5, center - half, textLeft + used + 5, center + half, paint)
                    if (symbol != null && symbols != null) {
                        val iconX = if (symbol.left) left + iconSize / 2 else left + used + iconSpace - iconSize / 2
                        symbols.draw(canvas, symbol, iconX, center, iconSize, textColor, 255)
                    }
                }
                x = textLeft - (0 until text.lineCount).minOf { text.getLineLeft(it) }
            } else if (chat) {
                val used = (0 until text.lineCount).maxOfOrNull { text.getLineWidth(it) } ?: 0f
                val fitted = ceil(used).toInt().coerceIn(1, maxWidth)
                val left = if (outgoing) pad + contentWidth - fitted - 36f else pad.toFloat()
                val bubbleHeight = (text.height + 18f).coerceAtMost(slot - 4f)
                val mid = y + slot / 2
                val rect = RectF(left, mid - bubbleHeight / 2, left + fitted + 36f, mid + bubbleHeight / 2)
                paint.color = LyricStyle.bubbleColor(outgoing)
                canvas.drawRoundRect(rect, 24f, 24f, paint)
                val corner = if (outgoing) rect.right - 20 else rect.left
                canvas.drawRect(corner, rect.bottom - 16, corner + 20, rect.bottom, paint)
                x = left + 18
                // Align RTL text to the right of its fitted bubble as well.
                if (text.getParagraphDirection(0) == -1) x -= maxWidth - fitted
            } else if (poster && active) {
                paint.color = accent
                canvas.drawRect(pad.toFloat(), y + 2, (pad + contentWidth).toFloat(), y + slot - 2, paint)
            }
            drawText(text, x, y + slot / 2)
            y += slot
        }
        return bitmap
    }
}

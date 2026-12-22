package com.lyrq.native

import android.graphics.Canvas
import android.graphics.Color
import android.graphics.LinearGradient
import android.graphics.Matrix
import android.graphics.Shader
import android.text.StaticLayout
import com.lyrq.native.KaraokeLineView.SyllableSpan
import kotlin.math.max
import kotlin.math.min

/**
 * Keep the shaped glyphs in one StaticLayout. Only the shader moves during a
 * syllable, so its neighbours never change their baselines, widths or wraps.
 */
internal class FixedLyricsSweep(
    private val layout: StaticLayout,
    spans: List<SyllableSpan>,
    private val active: Int,
    private val upcoming: Int
) {
    private val feather = (layout.paint.textSize * 0.22f).coerceAtLeast(1f)
    private val gradient = LinearGradient(-feather, 0f, feather, 0f,
        active, upcoming, Shader.TileMode.CLAMP)
    private val matrix = Matrix()

    private class Part(
        val span: SyllableSpan,
        val fromX: Float,
        val toX: Float,
        val fromFraction: Float,
        val toFraction: Float
    ) {
        fun progress(now: Double): Float {
            if (now <= span.startMs) return 0f
            if (now >= span.endMs) return 1f
            val times = span.phonemeTimes
            if (times == null || times.isEmpty()) {
                return ((now - span.startMs) / (span.endMs - span.startMs)).toFloat()
            }
            // Advance an equal slice of the written syllable per sound, pausing
            // at any timing gaps. Never split the glyphs or substitute IPA text.
            var i = 0
            while (i < times.size) {
                val end = times[i + 1]
                if (now < end) {
                    val part = ((now - times[i]) / max(1.0, end - times[i])).coerceIn(0.0, 1.0)
                    return ((i + 2 * part) / times.size).toFloat()
                }
                i += 2
            }
            return 1f
        }
    }

    private val rows = List(layout.lineCount) { row ->
        val start = layout.getLineStart(row)
        val end = layout.getLineVisibleEnd(row)
        val rtl = layout.getParagraphDirection(row) < 0
        val firstX = if (rtl) layout.getLineRight(row) else layout.getLineLeft(row)
        val lastX = if (rtl) layout.getLineLeft(row) else layout.getLineRight(row)
        val parts = ArrayList<Part>()
        for (span in spans) {
            val a = max(start, span.startChar)
            val b = min(end, span.endChar)
            if (a >= b) continue
            val length = (span.endChar - span.startChar).toFloat()
            val x1 = if (a == start) firstX else layout.getPrimaryHorizontal(a)
            val x2 = if (b == end) lastX else layout.getPrimaryHorizontal(b)
            parts.add(Part(span, x1, x2, (a - span.startChar) / length, (b - span.startChar) / length))
        }
        parts
    }

    private class Word(val start: Double, val end: Double, val left: Float, val right: Float)

    // Group adjacent syllables into whole written words. A lift never cuts a
    // ligature in two or pushes the next word along the baseline.
    private val words = rows.map { parts ->
        val result = ArrayList<Word>()
        var i = 0
        while (i < parts.size) {
            val first = parts[i]
            while (i + 1 < parts.size && parts[i].span.endChar == parts[i + 1].span.startChar) i++
            val last = parts[i++]
            if (first.fromFraction != 0f || last.toFraction != 1f) continue
            if (first.span.startChar == 0 && last.span.endChar == layout.text.length &&
                layout.text.any { it.isWhitespace() }) continue
            if (last.span.endMs - first.span.startMs < 230.0) continue
            val left = min(first.fromX, last.toX)
            val right = max(first.fromX, last.toX)
            result.add(Word(first.span.startMs, last.span.endMs, left, right))
        }
        result
    }

    private fun drawRow(canvas: Canvas, row: Int, now: Double, pad: Float) {
        val word = words[row].firstOrNull { now > it.start && now < it.end }
        if (word == null) {
            layout.draw(canvas)
            return
        }
        val ramp = min(145.0, (word.end - word.start) * 0.45)
        val t = (min(now - word.start, word.end - now) / ramp).coerceAtMost(1.0).toFloat()
        val amount = t * t * (3f - 2f * t)
        val baseline = layout.getLineBaseline(row).toFloat()
        val room = layout.paint.textSize * 0.09f
        val left = word.left - room
        val right = word.right + room
        val scaleX = 1f + amount * min(0.035f, room / max(1f, word.right - word.left))
        val bottom = layout.height + pad
        // Clip in the original coordinate system, then scale only the word.
        canvas.save()
        if (canvas.clipRect(-pad, -pad, left, bottom)) layout.draw(canvas)
        canvas.restore()
        canvas.save()
        if (canvas.clipRect(right, -pad, layout.width + pad, bottom)) layout.draw(canvas)
        canvas.restore()
        canvas.save()
        canvas.clipRect(left, -pad, right, bottom)
        canvas.scale(scaleX, 1f + amount * 0.048f, (left + right) * 0.5f, baseline)
        layout.draw(canvas)
        canvas.restore()
    }

    fun draw(canvas: Canvas, now: Double, pad: Float, liftWords: Boolean) {
        val paint = layout.paint
        for (row in rows.indices) {
            val parts = rows[row]
            var color = if (parts.isEmpty()) active else upcoming
            var edge = Float.NaN
            for (i in parts.indices) {
                val p = parts[i]
                val progress = p.progress(now)
                if (progress >= p.toFraction) {
                    color = active
                    edge = p.toX
                    continue
                }
                if (progress > p.fromFraction) {
                    val ratio = (progress - p.fromFraction) / (p.toFraction - p.fromFraction)
                    edge = p.fromX + (p.toX - p.fromX) * ratio
                }
                color = upcoming
                break
            }
            paint.shader = null
            if (color == upcoming && !edge.isNaN()) {
                matrix.setScale(if (layout.getParagraphDirection(row) < 0) -1f else 1f, 1f)
                matrix.postTranslate(edge, 0f)
                gradient.setLocalMatrix(matrix)
                paint.color = Color.WHITE
                paint.shader = gradient
            } else {
                paint.color = color
            }
            val top = if (row == 0) -pad else layout.getLineTop(row).toFloat()
            val bottom = layout.getLineBottom(row) + if (row == rows.lastIndex) pad else 0f
            canvas.save()
            canvas.clipRect(-pad, top, layout.width + pad, bottom)
            if (liftWords) drawRow(canvas, row, now, pad) else layout.draw(canvas)
            canvas.restore()
        }
        paint.shader = null
        paint.color = Color.WHITE
    }
}

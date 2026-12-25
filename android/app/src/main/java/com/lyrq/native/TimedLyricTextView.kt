package com.lyrq.native

import android.content.Context
import android.graphics.Canvas
import android.os.SystemClock
import android.text.SpannableString
import android.text.Spanned
import android.text.TextPaint
import android.text.style.CharacterStyle
import android.util.AttributeSet
import androidx.appcompat.widget.AppCompatTextView

/** Animate only the ink. Timing changes never measure, wrap or replace the line. */
class TimedLyricTextView(context: Context, attrs: AttributeSet) : AppCompatTextView(context, attrs) {
    private var anchorMs = 0L
    private var anchorTime = 0L
    private var speed = 0f
    private var position = 0L
    private var lastFadeEnd = 0L

    fun sync(positionMs: Long, playbackSpeed: Float) {
        val changed = anchorMs != positionMs || speed != playbackSpeed
        anchorMs = positionMs
        anchorTime = SystemClock.uptimeMillis()
        speed = playbackSpeed
        if (changed && lastFadeEnd > 0L && (position < lastFadeEnd || positionMs < lastFadeEnd)) {
            invalidate()
        }
    }

    fun bind(styled: CharSequence, timing: List<LyricTiming>) {
        lastFadeEnd = 0L
        if (timing.isEmpty() || timing.last().end > styled.length) {
            text = styled
            return
        }
        val line = SpannableString(styled)
        for (part in timing) {
            val fadeMs = ((part.endMs - part.startMs) / 2).coerceIn(1L, 150L)
            lastFadeEnd = maxOf(lastFadeEnd, part.startMs + fadeMs)
            line.setSpan(Highlight(part.startMs, fadeMs), part.start, part.end, Spanned.SPAN_EXCLUSIVE_EXCLUSIVE)
        }
        text = line
    }

    override fun onDraw(canvas: Canvas) {
        position = anchorMs + ((SystemClock.uptimeMillis() - anchorTime) * speed).toLong()
        super.onDraw(canvas)
        if (speed > 0f && position < lastFadeEnd && isShown) postInvalidateOnAnimation()
    }

    private inner class Highlight(val startMs: Long, val fadeMs: Long) : CharacterStyle() {
        override fun updateDrawState(paint: TextPaint) {
            val t = ((position - startMs).toFloat() / fadeMs).coerceIn(0f, 1f)
            val eased = t * t * (3f - 2f * t)
            paint.alpha = (paint.alpha * (0.52f + 0.48f * eased)).toInt()
        }
    }
}

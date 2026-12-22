package com.lyrq.native

import android.text.Layout
import android.text.TextPaint
import com.facebook.react.uimanager.LayoutShadowNode
import com.facebook.react.uimanager.annotations.ReactProp
import com.facebook.yoga.YogaMeasureFunction
import com.facebook.yoga.YogaMeasureMode
import com.facebook.yoga.YogaMeasureOutput
import com.facebook.yoga.YogaNode
import kotlin.math.ceil
import kotlin.math.floor
import kotlin.math.max
import kotlin.math.min

class KaraokeLineShadowNode : LayoutShadowNode(), YogaMeasureFunction {

    private var text: String = ""
    private var fontSize: Float = 24f
    private var fontFamily: String? = null
    private var syntheticBold = false
    private var lineSpacing: Float = 1.24f
    private var textAlign: String? = "center"

    // Owned exclusively by Yoga shadow-layout thread
    private val measurePaint = TextPaint()

    init {
        setMeasureFunction(this)
    }

    @ReactProp(name = "text")
    fun setText(value: String?) {
        val next = value ?: ""
        if (next != text) {
            text = next
            dirty()
        }
    }

    @ReactProp(name = "fontSize", defaultFloat = 24f)
    fun setFontSize(value: Float) {
        if (value != fontSize) {
            fontSize = value
            dirty()
        }
    }

    @ReactProp(name = "fontFamily")
    fun setFontFamily(value: String?) {
        if (value != fontFamily) {
            fontFamily = value
            dirty()
        }
    }

    @ReactProp(name = "syntheticBold", defaultBoolean = false)
    fun setSyntheticBold(value: Boolean) {
        if (value != syntheticBold) {
            syntheticBold = value
            dirty()
        }
    }

    @ReactProp(name = "lineSpacing", defaultFloat = 1.24f)
    fun setLineSpacing(value: Float) {
        if (value != lineSpacing) {
            lineSpacing = value
            dirty()
        }
    }

    @ReactProp(name = "textAlign")
    fun setTextAlign(value: String?) {
        if (value != textAlign) {
            textAlign = value
            dirty()
        }
    }

    override fun measure(
        node: YogaNode,
        width: Float,
        widthMode: YogaMeasureMode,
        height: Float,
        heightMode: YogaMeasureMode
    ): Long {
        runCatching { themedContext?.let { KaraokeTextLayoutHelper.init(it) } }
        KaraokeTextLayoutHelper.configurePaint(measurePaint, fontSize, fontFamily, syntheticBold)
        val padY = KaraokeTextLayoutHelper.verticalHighlightPadPx(fontSize) * 2

        if (text.isEmpty()) {
            val fm = measurePaint.fontMetrics
            val emptyH = ceil((fm.bottom - fm.top).toDouble()).toFloat() + padY
            val outW = if (widthMode == YogaMeasureMode.EXACTLY) width else 1f
            return YogaMeasureOutput.make(outW, emptyH)
        }

        val desired = ceil(Layout.getDesiredWidth(text, measurePaint).toDouble()).toInt().coerceAtLeast(1)
        val availWidth = when {
            widthMode == YogaMeasureMode.UNDEFINED || width < 0f ->
                ceil((desired * KaraokeTextLayoutHelper.MAX_HIGHLIGHT_SCALE).toDouble()).toInt()
            widthMode == YogaMeasureMode.EXACTLY -> floor(width.toDouble()).toInt().coerceAtLeast(1)
            else -> min(
                ceil((desired * KaraokeTextLayoutHelper.MAX_HIGHLIGHT_SCALE).toDouble()).toInt(),
                floor(width.toDouble()).toInt().coerceAtLeast(1)
            )
        }

        val wrapWidth = KaraokeTextLayoutHelper.effectiveWrapWidthPx(availWidth)
        val layout = KaraokeTextLayoutHelper.buildStaticLayout(
            text = text,
            paint = measurePaint,
            widthPx = wrapWidth,
            textAlign = textAlign,
            lineSpacingMult = lineSpacing
        )

        val outWidth = when (widthMode) {
            YogaMeasureMode.EXACTLY -> width
            YogaMeasureMode.AT_MOST -> {
                var maxW = 0f
                for (i in 0 until layout.lineCount) {
                    maxW = max(maxW, layout.getLineWidth(i))
                }
                min(width, ceil((maxW * KaraokeTextLayoutHelper.MAX_HIGHLIGHT_SCALE).toDouble()).toFloat())
            }
            else -> {
                var maxW = 0f
                for (i in 0 until layout.lineCount) {
                    maxW = max(maxW, layout.getLineWidth(i))
                }
                ceil((maxW * KaraokeTextLayoutHelper.MAX_HIGHLIGHT_SCALE).toDouble()).toFloat()
            }
        }

        val rawHeight = layout.height.toFloat() + padY
        val outHeight = when (heightMode) {
            YogaMeasureMode.EXACTLY -> height
            YogaMeasureMode.AT_MOST -> min(height, rawHeight)
            else -> rawHeight
        }

        return YogaMeasureOutput.make(outWidth, outHeight)
    }
}

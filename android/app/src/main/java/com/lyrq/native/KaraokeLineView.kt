package com.lyrq.native

import android.content.Context
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.LinearGradient
import android.graphics.Shader
import android.os.SystemClock
import android.text.StaticLayout
import android.text.TextPaint
import android.view.Choreographer
import android.view.View
import androidx.core.graphics.ColorUtils
import com.facebook.react.uimanager.PixelUtil
import kotlin.math.abs
import kotlin.math.max
import kotlin.math.min

class KaraokeLineView(context: Context) : View(context) {

    data class SyllableSpan(
        val startChar: Int,
        val endChar: Int,
        val startMs: Double,
        val endMs: Double,
        val phonemeTimes: DoubleArray? = null
    )

    private var lineText: String = ""
    private var syllables: List<SyllableSpan> = emptyList()
    private var fontSizeSp: Float = 24f
    private var fontFamilyName: String? = null
    private var lineSpacingMult: Float = 1.24f
    private var textAlignName: String? = "center"
    private var highlightMode: String = "syllable"
    private var fixedLayout = false
    private var syntheticBold = false
    private var sweep: FixedLyricsSweep? = null

    private var isActiveLine: Boolean = false
    private var isPastLine: Boolean = false

    private var basePositionMs: Double = 0.0
    private var baseUpdatedAtMs: Double = 0.0
    private var isPlaying: Boolean = false
    private var playbackSpeed: Double = 1.0

    private var activeColor: Int = Color.WHITE
    private var completedColor: Int = Color.argb(150, 255, 255, 255)
    private var upcomingColor: Int = Color.argb(82, 255, 255, 255)
    private var glowColor: Int = Color.argb(145, 255, 255, 255)

    private val textPaint = TextPaint()
    private var cachedLayout: StaticLayout? = null
    private var cachedLayoutWidth: Int = -1
    private var layoutDirty: Boolean = true

    private var stopPositions = FloatArray(128)
    private var stopColors = IntArray(128)
    private var stopCount = 0

    private var isAttached = false
    private var frameScheduled = false
    private var releaseStartUptimeMs = 0L
    private val releaseDurationMs = 180L

    private val frameCallback = Choreographer.FrameCallback {
        frameScheduled = false
        if (!isAttached) return@FrameCallback
        val keepPlaying = isActiveLine && isPlaying
        val keepReleasing = !isActiveLine && isReleasing()
        if (!keepPlaying && !keepReleasing) {
            if (releaseStartUptimeMs != 0L) {
                releaseStartUptimeMs = 0L
                invalidate()
            }
            return@FrameCallback
        }
        invalidate()
        scheduleNextFrameIfNeeded()
    }

    init {
        KaraokeTextLayoutHelper.init(context)
        setWillNotDraw(false)
    }

    override fun onAttachedToWindow() {
        super.onAttachedToWindow()
        isAttached = true
        scheduleNextFrameIfNeeded()
    }

    override fun onVisibilityChanged(changedView: View, visibility: Int) {
        super.onVisibilityChanged(changedView, visibility)
        if (isAttached) {
            if (isShown) scheduleNextFrameIfNeeded() else stopFrameLoop()
        }
    }

    override fun onDetachedFromWindow() {
        isAttached = false
        stopFrameLoop()
        super.onDetachedFromWindow()
    }

    override fun onSizeChanged(w: Int, h: Int, oldw: Int, oldh: Int) {
        super.onSizeChanged(w, h, oldw, oldh)
        if (w != oldw) {
            layoutDirty = true
        }
    }

    fun setLineText(value: String) {
        if (value != lineText) {
            lineText = value
            layoutDirty = true
            invalidate()
        }
    }

    fun setSyllableSpans(spans: List<SyllableSpan>) {
        syllables = spans
        sweep = null
        scheduleNextFrameIfNeeded()
        invalidate()
    }

    fun setFixedLayout(enabled: Boolean) {
        if (fixedLayout == enabled) return
        fixedLayout = enabled
        sweep = null
        releaseStartUptimeMs = 0L
        invalidate()
    }

    fun setSyntheticBold(value: Boolean) {
        if (syntheticBold == value) return
        syntheticBold = value
        layoutDirty = true
        invalidate()
    }

    fun setFontSizeSp(sp: Float) {
        if (sp != fontSizeSp) {
            fontSizeSp = sp
            layoutDirty = true
            invalidate()
        }
    }

    fun setFontFamilyName(family: String?) {
        val normalized = family?.trim()?.ifBlank { null }
        if (normalized != fontFamilyName) {
            fontFamilyName = normalized
            cachedLayout = null
            layoutDirty = true
            invalidate()
        }
    }

    fun setLineSpacingMult(mult: Float) {
        if (mult != lineSpacingMult) {
            lineSpacingMult = mult
            layoutDirty = true
            invalidate()
        }
    }

    fun setTextAlignName(align: String?) {
        if (align != textAlignName) {
            textAlignName = align
            layoutDirty = true
            invalidate()
        }
    }

    fun setHighlightMode(mode: String?) {
        val normalized = when (mode) {
            "line" -> "line"
            "word" -> "word"
            else -> "syllable"
        }
        if (normalized != highlightMode) {
            highlightMode = normalized
            scheduleNextFrameIfNeeded()
            invalidate()
        }
    }

    fun setLineStates(active: Boolean, past: Boolean) {
        if (active != isActiveLine || past != isPastLine) {
            val wasActive = isActiveLine
            isActiveLine = active
            isPastLine = past
            if (!active) sweep = null
            if (wasActive && !active && isAttached && syllables.isNotEmpty() && (!fixedLayout || past)) {
                releaseStartUptimeMs = SystemClock.uptimeMillis()
            } else if (active) {
                releaseStartUptimeMs = 0L
            }
            if ((isActiveLine && isPlaying) || (!isActiveLine && isReleasing())) {
                scheduleNextFrameIfNeeded()
            } else {
                stopFrameLoop()
            }
            invalidate()
        }
    }

    fun setPlaybackSnapshot(posMs: Double, updatedAtMs: Double, playing: Boolean, speed: Double) {
        basePositionMs = posMs
        baseUpdatedAtMs = updatedAtMs
        isPlaying = playing
        playbackSpeed = if (speed > 0.0) speed else 1.0
        if ((isActiveLine && isPlaying) || (!isActiveLine && isReleasing())) {
            scheduleNextFrameIfNeeded()
        } else {
            stopFrameLoop()
        }
        invalidate()
    }

    fun setThemeColors(active: Int, completed: Int, upcoming: Int, glow: Int) {
        if (activeColor != active || upcomingColor != upcoming) sweep = null
        activeColor = active
        completedColor = completed
        upcomingColor = upcoming
        glowColor = glow
        invalidate()
    }

    private fun isReleasing(): Boolean {
        if (releaseStartUptimeMs <= 0L) return false
        val elapsed = SystemClock.uptimeMillis() - releaseStartUptimeMs
        return elapsed in 0 until releaseDurationMs
    }

    private fun computeReleaseFactor(): Float {
        if (isActiveLine || releaseStartUptimeMs <= 0L) return 0f
        val elapsed = SystemClock.uptimeMillis() - releaseStartUptimeMs
        if (elapsed >= releaseDurationMs) {
            releaseStartUptimeMs = 0L
            return 0f
        }
        if (elapsed <= 0L) return 1f
        val remaining = 1f - (elapsed.toFloat() / releaseDurationMs.toFloat())
        return (remaining * remaining).coerceIn(0f, 1f)
    }

    private fun scheduleNextFrameIfNeeded() {
        if (!isAttached || frameScheduled || !isShown) return
        if (isActiveLine && (highlightMode == "line" || syllables.isEmpty() ||
                computeLivePositionMs() >= syllables.last().endMs)) return
        if (!(isActiveLine && isPlaying) && !(!isActiveLine && isReleasing())) return
        frameScheduled = true
        Choreographer.getInstance().postFrameCallback(frameCallback)
    }

    private fun stopFrameLoop() {
        if (frameScheduled) {
            Choreographer.getInstance().removeFrameCallback(frameCallback)
            frameScheduled = false
        }
    }

    private fun ensureLayout(): StaticLayout? {
        if (lineText.isEmpty() || width <= 0) return null
        if (!layoutDirty && cachedLayout != null && cachedLayoutWidth == width) {
            return cachedLayout
        }
        KaraokeTextLayoutHelper.configurePaint(textPaint, fontSizeSp, fontFamilyName, syntheticBold)
        val wrapWidth = KaraokeTextLayoutHelper.effectiveWrapWidthPx(width)
        sweep = null
        cachedLayout = KaraokeTextLayoutHelper.buildStaticLayout(
            text = lineText,
            paint = textPaint,
            widthPx = wrapWidth,
            textAlign = textAlignName,
            lineSpacingMult = lineSpacingMult
        )
        cachedLayoutWidth = width
        layoutDirty = false
        return cachedLayout
    }

    private fun computeInactiveLayoutOffsetX(layout: StaticLayout): Float {
        return when (textAlignName?.lowercase()) {
            "left" -> 0f
            "right" -> (width - layout.width).toFloat()
            else -> (width - layout.width) * 0.5f
        }
    }

    private fun computeStartAnchorX(scaledWidth: Float): Float {
        return when (textAlignName?.lowercase()) {
            "left" -> 0f
            "right" -> (width - scaledWidth).coerceAtLeast(0f)
            else -> (width - scaledWidth) * 0.5f
        }
    }

    private fun computeLivePositionMs(): Double {
        if (!isPlaying) return basePositionMs
        val elapsed = (System.currentTimeMillis().toDouble() - baseUpdatedAtMs).coerceAtLeast(0.0)
        return basePositionMs + elapsed * playbackSpeed
    }

    override fun onDraw(canvas: Canvas) {
        super.onDraw(canvas)
        val layout = ensureLayout() ?: return
        val padY = KaraokeTextLayoutHelper.verticalHighlightPadPx(fontSizeSp).toFloat()
        val inactiveOffsetX = computeInactiveLayoutOffsetX(layout)

        if (!isActiveLine || highlightMode == "line" || syllables.isEmpty()) {
            textPaint.shader = null
            textPaint.clearShadowLayer()
            textPaint.color = when {
                isActiveLine -> activeColor
                isPastLine -> completedColor
                else -> upcomingColor
            }
            val releaseFactor = if (!isActiveLine && syllables.isNotEmpty()) computeReleaseFactor() else 0f
            if (fixedLayout) {
                // Let sung lines fade in place as the next voice takes over.
                if (releaseFactor > 0f) {
                    textPaint.color = ColorUtils.blendARGB(textPaint.color, activeColor, releaseFactor)
                }
                canvas.save()
                canvas.translate(inactiveOffsetX, padY)
                layout.draw(canvas)
                canvas.restore()
            } else if (releaseFactor > 0.001f) {
                val relScale = 1f + (KaraokeTextLayoutHelper.MAX_HIGHLIGHT_SCALE - 1f) * releaseFactor
                val vertSlack = padY / relScale
                val edgePadX = PixelUtil.toPixelFromDIP(8f)
                for (rowIdx in 0 until layout.lineCount) {
                    val rowLeft = layout.getLineLeft(rowIdx)
                    val rowRight = layout.getLineRight(rowIdx)
                    val rowSpan = (rowRight - rowLeft).coerceAtLeast(0f)
                    if (rowSpan <= 0.5f) continue
                    val rowTop = layout.getLineTop(rowIdx).toFloat()
                    val rowBottom = layout.getLineBottom(rowIdx).toFloat()
                    val baselineY = layout.getLineBaseline(rowIdx).toFloat()
                    val startX = computeStartAnchorX(rowSpan * relScale)

                    val clipTopRow = if (rowIdx == 0) rowTop - vertSlack else rowTop
                    val clipBottomRow = if (rowIdx == layout.lineCount - 1) rowBottom + vertSlack else rowBottom

                    canvas.save()
                    canvas.translate(startX, baselineY + padY)
                    canvas.scale(relScale, relScale)
                    canvas.translate(-rowLeft, -baselineY)
                    canvas.clipRect(rowLeft - edgePadX, clipTopRow, rowRight + edgePadX, clipBottomRow)
                    layout.draw(canvas)
                    canvas.restore()
                }
                scheduleNextFrameIfNeeded()
            } else {
                canvas.save()
                canvas.translate(inactiveOffsetX, padY)
                layout.draw(canvas)
                canvas.restore()
            }
            textPaint.color = Color.WHITE
            return
        }

        val livePosMs = computeLivePositionMs()
        if (fixedLayout) {
            val renderer = sweep ?: FixedLyricsSweep(layout, syllables, activeColor, upcomingColor)
                .also { sweep = it }
            canvas.save()
            canvas.translate(inactiveOffsetX, padY)
            renderer.draw(canvas, livePosMs, padY)
            canvas.restore()
            return
        }
        for (rowIdx in 0 until layout.lineCount) {
            drawActiveRow(canvas, layout, rowIdx, livePosMs, padY)
        }

        // Guarantee paint alpha never stays tinted by a partial/inactive draw
        textPaint.shader = null
        textPaint.clearShadowLayer()
        textPaint.color = Color.WHITE

        if (isActiveLine && isPlaying) {
            scheduleNextFrameIfNeeded()
        }
    }

    private data class TimedCharSpan(
        val startChar: Int,
        val endChar: Int,
        val startMs: Double,
        val endMs: Double
    )

    private data class RowPiece(
        val startChar: Int,
        val endChar: Int,
        val xMin: Float,
        val xMax: Float,
        val isTimed: Boolean,
        val startMs: Double,
        val endMs: Double,
        val scale: Float,
        val gapLit: Boolean
    )

    private fun evalSegmentScale(startMs: Double, endMs: Double, livePosMs: Double): Float {
        if (livePosMs < startMs) return 1.0f
        if (livePosMs >= endMs) return KaraokeTextLayoutHelper.MAX_HIGHLIGHT_SCALE
        val dur = (endMs - startMs).coerceAtLeast(1.0)
        val rampMs = if (highlightMode == "word") {
            min(100.0, dur * 0.4)
        } else {
            min(125.0, dur * 0.65)
        }.coerceAtLeast(1.0)
        val t = ((livePosMs - startMs) / rampMs).coerceIn(0.0, 1.0).toFloat()
        val eased = 1f - (1f - t) * (1f - t) * (1f - t)
        return 1f + (KaraokeTextLayoutHelper.MAX_HIGHLIGHT_SCALE - 1f) * eased
    }

    private fun buildRowPieces(
        layout: StaticLayout,
        rowIdx: Int,
        livePosMs: Double
    ): List<RowPiece> {
        val rowStartChar = layout.getLineStart(rowIdx)
        val rowEndChar = layout.getLineVisibleEnd(rowIdx)
        val rowLeft = layout.getLineLeft(rowIdx)
        val rowRight = layout.getLineRight(rowIdx)

        val sortedRaw = syllables
            .mapNotNull { sp ->
                val cs = max(sp.startChar, rowStartChar).coerceIn(rowStartChar, rowEndChar)
                val ce = min(sp.endChar, rowEndChar).coerceIn(rowStartChar, rowEndChar)
                if (ce > cs) TimedCharSpan(cs, ce, sp.startMs, sp.endMs) else null
            }
            .sortedBy { it.startChar }

        val dedupTimed = ArrayList<TimedCharSpan>(sortedRaw.size)
        var charCursor = rowStartChar
        for (sp in sortedRaw) {
            val cs = max(sp.startChar, charCursor)
            if (sp.endChar > cs) {
                dedupTimed.add(TimedCharSpan(cs, sp.endChar, sp.startMs, sp.endMs))
                charCursor = sp.endChar
            }
        }

        if (dedupTimed.isEmpty()) return emptyList()

        data class RawPiece(
            val cs: Int,
            val ce: Int,
            val isTimed: Boolean,
            val startMs: Double,
            val endMs: Double,
            val scale: Float,
            val gapLit: Boolean
        )

        val rawPieces = ArrayList<RawPiece>(dedupTimed.size * 2 + 1)
        var cursor = rowStartChar

        for (i in dedupTimed.indices) {
            val sp = dedupTimed[i]
            if (sp.startChar > cursor) {
                val prevSp = if (i > 0) dedupTimed[i - 1] else null
                // Spaces/leading punctuation scale & light with the following word; trailing punctuation follows previous
                val attachSpan = sp
                val gapScale = if (livePosMs >= attachSpan.startMs) {
                    evalSegmentScale(attachSpan.startMs, attachSpan.endMs, livePosMs)
                } else {
                    1.0f
                }
                val gapLit = livePosMs >= attachSpan.startMs && (prevSp == null || livePosMs >= prevSp.startMs)
                rawPieces.add(
                    RawPiece(
                        cs = cursor,
                        ce = sp.startChar,
                        isTimed = false,
                        startMs = attachSpan.startMs,
                        endMs = attachSpan.endMs,
                        scale = gapScale,
                        gapLit = gapLit
                    )
                )
            }

            rawPieces.add(
                RawPiece(
                    cs = sp.startChar,
                    ce = sp.endChar,
                    isTimed = true,
                    startMs = sp.startMs,
                    endMs = sp.endMs,
                    scale = evalSegmentScale(sp.startMs, sp.endMs, livePosMs),
                    gapLit = false
                )
            )
            cursor = sp.endChar
        }

        if (cursor < rowEndChar) {
            val lastSp = dedupTimed.last()
            rawPieces.add(
                RawPiece(
                    cs = cursor,
                    ce = rowEndChar,
                    isTimed = false,
                    startMs = lastSp.startMs,
                    endMs = lastSp.endMs,
                    scale = evalSegmentScale(lastSp.startMs, lastSp.endMs, livePosMs),
                    gapLit = livePosMs >= lastSp.startMs
                )
            )
        }

        val mapped = rawPieces.map { rp ->
            val rawA = if (rp.cs == rowStartChar) rowLeft else layout.getPrimaryHorizontal(rp.cs)
            val rawB = if (rp.ce >= rowEndChar) rowRight else layout.getPrimaryHorizontal(rp.ce)
            RowPiece(
                startChar = rp.cs,
                endChar = rp.ce,
                xMin = min(rawA, rawB).coerceIn(rowLeft, rowRight),
                xMax = max(rawA, rawB).coerceIn(rowLeft, rowRight),
                isTimed = rp.isTimed,
                startMs = rp.startMs,
                endMs = rp.endMs,
                scale = rp.scale,
                gapLit = rp.gapLit
            )
        }.sortedBy { it.xMin }

        val monotonic = ArrayList<RowPiece>(mapped.size)
        var xCursor = rowLeft
        for (i in mapped.indices) {
            val p = mapped[i]
            val xs = xCursor.coerceIn(rowLeft, rowRight)
            val rawEnd = if (i == mapped.lastIndex) rowRight else max(xs, p.xMax)
            val xe = rawEnd.coerceIn(xs, rowRight)
            monotonic.add(p.copy(xMin = xs, xMax = xe))
            xCursor = xe
        }
        return monotonic
    }

    private fun drawActiveRow(
        canvas: Canvas,
        layout: StaticLayout,
        rowIdx: Int,
        livePosMs: Double,
        padY: Float
    ) {
        val rowStartChar = layout.getLineStart(rowIdx)
        val rowEndChar = layout.getLineVisibleEnd(rowIdx)
        val rowLeft = layout.getLineLeft(rowIdx)
        val rowRight = layout.getLineRight(rowIdx)
        val rowTop = layout.getLineTop(rowIdx).toFloat()
        val rowBottom = layout.getLineBottom(rowIdx).toFloat()
        val baselineY = layout.getLineBaseline(rowIdx).toFloat()
        val rowSpan = rowRight - rowLeft

        if (rowSpan <= 0.5f || rowEndChar <= rowStartChar) return

        val pieces = buildRowPieces(layout, rowIdx, livePosMs)
        if (pieces.isEmpty()) {
            textPaint.shader = null
            textPaint.clearShadowLayer()
            textPaint.color = activeColor
            val edgePadX = PixelUtil.toPixelFromDIP(8f)
            val offsetX = computeInactiveLayoutOffsetX(layout)
            canvas.save()
            canvas.translate(offsetX, padY)
            canvas.clipRect(rowLeft - edgePadX, rowTop - padY, rowRight + edgePadX, rowBottom + padY)
            layout.draw(canvas)
            canvas.restore()
            return
        }

        var totalScaledWidth = 0f
        for (p in pieces) {
            totalScaledWidth += (p.xMax - p.xMin) * p.scale
        }
        val rowAnchorX = computeStartAnchorX(totalScaledWidth)

        var idx = 0
        var screenCursorX = rowAnchorX
        while (idx < pieces.size) {
            val groupScale = pieces[idx].scale
            val groupStartIdx = idx
            var groupEndIdx = idx
            while (
                groupEndIdx + 1 < pieces.size &&
                abs(pieces[groupEndIdx + 1].scale - groupScale) <= 0.0015f
            ) {
                groupEndIdx++
            }

            val groupPieces = pieces.subList(groupStartIdx, groupEndIdx + 1)
            val gxStart = groupPieces.first().xMin
            val gxEnd = groupPieces.last().xMax
            val groupScaledWidth = groupPieces.sumOf { ((it.xMax - it.xMin) * it.scale).toDouble() }.toFloat()

            drawScaleGroup(
                canvas = canvas,
                layout = layout,
                groupPieces = groupPieces,
                groupScale = groupScale,
                gxStart = gxStart,
                gxEnd = gxEnd,
                groupScreenStartX = screenCursorX,
                rowLeft = rowLeft,
                rowRight = rowRight,
                rowTop = rowTop,
                rowBottom = rowBottom,
                baselineY = baselineY,
                padY = padY,
                livePosMs = livePosMs,
                isFirstGroupInRow = groupStartIdx == 0,
                isLastGroupInRow = groupEndIdx == pieces.lastIndex,
                isFirstRow = rowIdx == 0,
                isLastRow = rowIdx == layout.lineCount - 1
            )

            screenCursorX += groupScaledWidth
            idx = groupEndIdx + 1
        }
    }

    private fun drawScaleGroup(
        canvas: Canvas,
        layout: StaticLayout,
        groupPieces: List<RowPiece>,
        groupScale: Float,
        gxStart: Float,
        gxEnd: Float,
        groupScreenStartX: Float,
        rowLeft: Float,
        rowRight: Float,
        rowTop: Float,
        rowBottom: Float,
        baselineY: Float,
        padY: Float,
        livePosMs: Double,
        isFirstGroupInRow: Boolean,
        isLastGroupInRow: Boolean,
        isFirstRow: Boolean,
        isLastRow: Boolean
    ) {
        val groupSpan = gxEnd - gxStart
        val edgePadX = PixelUtil.toPixelFromDIP(8f)
        val vertSlack = padY / groupScale
        val clipLeft = if (isFirstGroupInRow) rowLeft - edgePadX else gxStart
        val clipRight = if (isLastGroupInRow) rowRight + edgePadX else gxEnd
        val clipTop = if (isFirstRow) rowTop - vertSlack else rowTop
        val clipBottom = if (isLastRow) rowBottom + vertSlack else rowBottom

        canvas.save()
        canvas.translate(groupScreenStartX, baselineY + padY)
        canvas.scale(groupScale, groupScale)
        canvas.translate(-gxStart, -baselineY)

        if (groupSpan <= 0.5f) {
            val p = groupPieces.first()
            textPaint.shader = null
            textPaint.clearShadowLayer()
            textPaint.color = if (livePosMs >= p.startMs) activeColor else upcomingColor
            canvas.clipRect(clipLeft, clipTop, clipRight, clipBottom)
            layout.draw(canvas)
            canvas.restore()
            return
        }

        val timedPieces = groupPieces.filter { it.isTimed }
        if (timedPieces.isNotEmpty() && timedPieces.all { livePosMs >= it.endMs } &&
            groupPieces.all { it.isTimed || it.gapLit }) {
            // Fast path: all segments in this group are completed -> solid bright white at groupScale
            textPaint.shader = null
            textPaint.clearShadowLayer()
            textPaint.color = activeColor
            canvas.clipRect(clipLeft, clipTop, clipRight, clipBottom)
            layout.draw(canvas)
            canvas.restore()
            return
        }

        if (timedPieces.all { livePosMs < it.startMs } && groupPieces.none { !it.isTimed && it.gapLit }) {
            // Fast path: all segments in this group are upcoming -> solid dim grey
            textPaint.shader = null
            textPaint.clearShadowLayer()
            textPaint.color = upcomingColor
            canvas.clipRect(clipLeft, clipTop, clipRight, clipBottom)
            layout.draw(canvas)
            canvas.restore()
            return
        }

        stopCount = 0
        var glowClipLeft = Float.POSITIVE_INFINITY
        var glowClipRight = Float.NEGATIVE_INFINITY
        val featherPx = PixelUtil.toPixelFromDIP(8f)

        val firstColor = if (groupPieces.first().isTimed) {
            evalCumulativeColor(groupPieces.first().startMs, livePosMs)
        } else {
            if (groupPieces.first().gapLit) activeColor else upcomingColor
        }
        addStop(0f, firstColor)

        for (i in groupPieces.indices) {
            val sp = groupPieces[i]
            val segW = (sp.xMax - sp.xMin).coerceAtLeast(1f)
            if (!sp.isTimed) {
                val c = if (sp.gapLit) activeColor else upcomingColor
                addStop((sp.xMin - gxStart) / groupSpan, c)
                addStop((sp.xMax - gxStart) / groupSpan, c)
                continue
            }

            val localFeather = min(featherPx, segW * 0.45f)
            if (livePosMs < sp.startMs) {
                addStop((sp.xMin - gxStart) / groupSpan, upcomingColor)
                addStop((sp.xMax - gxStart) / groupSpan, upcomingColor)
            } else if (livePosMs >= sp.endMs) {
                // Completed syllables/words inside the active line NEVER dim back down
                addStop((sp.xMin - gxStart) / groupSpan, activeColor)
                addStop((sp.xMax - gxStart) / groupSpan, activeColor)
            } else if (highlightMode == "word") {
                // WORD mode: illuminate & glow the COMPLETE active word uniformly
                addStop((sp.xMin - gxStart) / groupSpan, activeColor)
                addStop((sp.xMax - gxStart) / groupSpan, activeColor)
                glowClipLeft = min(glowClipLeft, sp.xMin)
                glowClipRight = max(glowClipRight, sp.xMax)
            } else {
                // SYLLABLE mode: smooth progressive liquid sweep 0% -> 100%
                val dur = (sp.endMs - sp.startMs).coerceAtLeast(1.0)
                val progress = ((livePosMs - sp.startMs) / dur).coerceIn(0.0, 1.0).toFloat()
                val mappedSweepX = (sp.xMin - localFeather) + (segW + 2f * localFeather) * progress
                val leftEdge = mappedSweepX - localFeather
                val rightEdge = mappedSweepX + localFeather

                fun sweepColorAt(x: Float): Int {
                    if (x <= leftEdge) return activeColor
                    if (x >= rightEdge) return upcomingColor
                    val t = ((x - leftEdge) / max(0.5f, rightEdge - leftEdge)).coerceIn(0f, 1f)
                    return ColorUtils.blendARGB(activeColor, upcomingColor, t)
                }

                addStop((sp.xMin - gxStart) / groupSpan, sweepColorAt(sp.xMin))
                if (leftEdge > sp.xMin + 0.25f && leftEdge < sp.xMax - 0.25f) {
                    addStop((leftEdge - gxStart) / groupSpan, activeColor)
                }
                if (rightEdge > sp.xMin + 0.25f && rightEdge < sp.xMax - 0.25f) {
                    addStop((rightEdge - gxStart) / groupSpan, upcomingColor)
                }
                addStop((sp.xMax - gxStart) / groupSpan, sweepColorAt(sp.xMax))

                if (rightEdge > sp.xMin) {
                    glowClipLeft = min(glowClipLeft, sp.xMin)
                    glowClipRight = max(glowClipRight, min(sp.xMax, rightEdge))
                }
            }
        }

        val lastPiece = groupPieces.last()
        val lastColor = if (lastPiece.isTimed) {
            if (livePosMs >= lastPiece.endMs) activeColor else upcomingColor
        } else {
            if (lastPiece.gapLit) activeColor else upcomingColor
        }
        addStop(1f, lastColor)

        val positions = stopPositions.copyOf(stopCount)
        val colors = stopColors.copyOf(stopCount)

        // Pass 1: Subtle luminous aura strictly behind the currently active segment
        if (glowClipRight > glowClipLeft) {
            val glowRadius = PixelUtil.toPixelFromDIP(9f)
            val glowPadX = PixelUtil.toPixelFromDIP(4f)
            val gLeft = max(clipLeft, glowClipLeft - glowPadX)
            val gRight = min(clipRight, glowClipRight + glowPadX)
            if (gRight > gLeft) {
                canvas.save()
                canvas.clipRect(gLeft, clipTop, gRight, clipBottom)
                textPaint.shader = null
                textPaint.color = ColorUtils.setAlphaComponent(activeColor, 110)
                textPaint.setShadowLayer(glowRadius, 0f, 0f, glowColor)
                layout.draw(canvas)
                textPaint.clearShadowLayer()
                canvas.restore()
            }
        }

        // Pass 2: Reset paint color to opaque WHITE (alpha = 255) so LinearGradient alpha is never attenuated
        textPaint.clearShadowLayer()
        textPaint.color = Color.WHITE
        textPaint.shader = LinearGradient(
            gxStart, 0f, gxEnd, 0f,
            colors, positions, Shader.TileMode.CLAMP
        )

        canvas.clipRect(clipLeft, clipTop, clipRight, clipBottom)
        layout.draw(canvas)
        canvas.restore()
        textPaint.shader = null
    }

    private fun evalCumulativeColor(startMs: Double, livePosMs: Double): Int {
        return if (livePosMs >= startMs) activeColor else upcomingColor
    }

    private fun addStop(rawFraction: Float, color: Int) {
        if (stopCount >= stopPositions.size) {
            stopPositions = stopPositions.copyOf(stopPositions.size * 2)
            stopColors = stopColors.copyOf(stopColors.size * 2)
        }
        val prev = if (stopCount > 0) stopPositions[stopCount - 1] else 0f
        val clamped = rawFraction.coerceIn(prev, 1f)
        if (
            stopCount >= 2 &&
            abs(clamped - prev) < 0.0001f &&
            abs(prev - stopPositions[stopCount - 2]) < 0.0001f
        ) {
            stopColors[stopCount - 1] = color
            return
        }
        stopPositions[stopCount] = clamped
        stopColors[stopCount] = color
        stopCount++
    }
}

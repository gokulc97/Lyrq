package com.lyrq.native

import android.graphics.Color
import com.facebook.react.bridge.ReadableArray
import com.facebook.react.uimanager.BaseViewManager
import com.facebook.react.uimanager.ThemedReactContext
import com.facebook.react.uimanager.annotations.ReactProp

class KaraokeLineViewManager : BaseViewManager<KaraokeLineView, KaraokeLineShadowNode>() {

    override fun getName(): String = "LyrqKaraokeLineView"

    override fun createViewInstance(reactContext: ThemedReactContext): KaraokeLineView {
        return KaraokeLineView(reactContext)
    }

    override fun createShadowNodeInstance(): KaraokeLineShadowNode {
        return KaraokeLineShadowNode()
    }

    override fun getShadowNodeClass(): Class<KaraokeLineShadowNode> {
        return KaraokeLineShadowNode::class.java
    }

    override fun updateExtraData(root: KaraokeLineView, extraData: Any?) = Unit

    @ReactProp(name = "text")
    fun setText(view: KaraokeLineView, text: String?) {
        view.setLineText(text ?: "")
    }

    @ReactProp(name = "syllables")
    fun setSyllables(view: KaraokeLineView, arr: ReadableArray?) {
        if (arr == null) {
            view.setSyllableSpans(emptyList())
            return
        }
        val list = ArrayList<KaraokeLineView.SyllableSpan>(arr.size())
        for (i in 0 until arr.size()) {
            val map = arr.getMap(i) ?: continue
            val sc = if (map.hasKey("startChar")) map.getInt("startChar") else 0
            val ec = if (map.hasKey("endChar")) map.getInt("endChar") else 0
            val sm = if (map.hasKey("startMs")) map.getDouble("startMs") else 0.0
            val em = if (map.hasKey("endMs")) map.getDouble("endMs") else 0.0
            val times = if (map.hasKey("phonemeTimes")) map.getArray("phonemeTimes") else null
            val phonemes = times?.let { values ->
                DoubleArray(values.size() / 2 * 2) { values.getDouble(it) }
            }
            list.add(KaraokeLineView.SyllableSpan(sc, ec, sm, em, phonemes))
        }
        view.setSyllableSpans(list)
    }

    @ReactProp(name = "fixedLayout", defaultBoolean = false)
    fun setFixedLayout(view: KaraokeLineView, enabled: Boolean) {
        view.setFixedLayout(enabled)
    }

    @ReactProp(name = "syntheticBold", defaultBoolean = false)
    fun setSyntheticBold(view: KaraokeLineView, enabled: Boolean) {
        view.setSyntheticBold(enabled)
    }

    @ReactProp(name = "fontSize", defaultFloat = 24f)
    fun setFontSize(view: KaraokeLineView, fontSize: Float) {
        view.setFontSizeSp(fontSize)
    }

    @ReactProp(name = "fontFamily")
    fun setFontFamily(view: KaraokeLineView, fontFamily: String?) {
        view.setFontFamilyName(fontFamily)
    }

    @ReactProp(name = "lineSpacing", defaultFloat = 1.24f)
    fun setLineSpacing(view: KaraokeLineView, lineSpacing: Float) {
        view.setLineSpacingMult(lineSpacing)
    }

    @ReactProp(name = "textAlign")
    fun setTextAlign(view: KaraokeLineView, textAlign: String?) {
        view.setTextAlignName(textAlign)
    }

    @ReactProp(name = "highlightMode")
    fun setHighlightMode(view: KaraokeLineView, mode: String?) {
        view.setHighlightMode(mode)
    }

    @ReactProp(name = "lineFlags")
    fun setLineFlags(view: KaraokeLineView, arr: ReadableArray?) {
        val active = arr != null && arr.size() > 0 && arr.getBoolean(0)
        val past = arr != null && arr.size() > 1 && arr.getBoolean(1)
        view.setLineStates(active, past)
    }

    @ReactProp(name = "playbackSnapshot")
    fun setPlaybackSnapshot(view: KaraokeLineView, arr: ReadableArray?) {
        if (arr == null || arr.size() < 4) return
        val posMs = arr.getDouble(0)
        val updatedAtMs = arr.getDouble(1)
        val playing = arr.getDouble(2) > 0.5
        val speed = arr.getDouble(3)
        view.setPlaybackSnapshot(posMs, updatedAtMs, playing, speed)
    }

    @ReactProp(name = "palette")
    fun setPalette(view: KaraokeLineView, arr: ReadableArray?) {
        if (arr == null) return
        val active = KaraokeTextLayoutHelper.parseColorCompat(
            if (arr.size() > 0) arr.getString(0) else null,
            Color.WHITE
        )
        val completed = KaraokeTextLayoutHelper.parseColorCompat(
            if (arr.size() > 1) arr.getString(1) else null,
            Color.argb(150, 255, 255, 255)
        )
        val upcoming = KaraokeTextLayoutHelper.parseColorCompat(
            if (arr.size() > 2) arr.getString(2) else null,
            Color.argb(82, 255, 255, 255)
        )
        val glow = KaraokeTextLayoutHelper.parseColorCompat(
            if (arr.size() > 3) arr.getString(3) else null,
            Color.argb(145, 255, 255, 255)
        )
        val background = KaraokeTextLayoutHelper.parseColorCompat(
            if (arr.size() > 4) arr.getString(4) else null,
            Color.BLACK
        )
        view.setThemeColors(active, completed, upcoming, glow, background)
    }
}

package com.lyrq.native

import com.facebook.react.bridge.ReadableArray
import com.facebook.react.uimanager.SimpleViewManager
import com.facebook.react.uimanager.ThemedReactContext
import com.facebook.react.uimanager.annotations.ReactProp
import com.lyrq.orbit.OrbitTimeline.Cue
import com.lyrq.orbit.OrbitView

class OrbitViewManager : SimpleViewManager<OrbitView>() {
    override fun getName() = "LyrqOrbitView"

    override fun createViewInstance(context: ThemedReactContext) = OrbitView(context, null)

    @ReactProp(name = "cues")
    fun setCues(view: OrbitView, values: ReadableArray?) {
        val cues = ArrayList<Cue>(values?.size() ?: 0)
        if (values != null) {
            for (i in 0 until values.size()) {
                val cue = values.getMap(i) ?: continue
                val beats = if (cue.hasKey("beatsMs")) cue.getArray("beatsMs") else null
                cues.add(Cue(
                    cue.getString("text") ?: continue,
                    cue.getDouble("startMs").toLong(),
                    cue.getDouble("endMs").toLong(),
                    cue.hasKey("phraseStart") && cue.getBoolean("phraseStart"),
                    beats?.let { array -> LongArray(array.size()) { array.getDouble(it).toLong() } }
                ))
            }
        }
        view.setCues(cues)
    }

    @ReactProp(name = "gapTiming")
    fun setGapTiming(view: OrbitView, timing: ReadableArray?) {
        if (timing != null && timing.size() >= 2) {
            view.setGapTiming(timing.getDouble(0).toLong(), timing.getDouble(1).toLong())
        }
    }

    @ReactProp(name = "breakWindow")
    fun setBreakWindow(view: OrbitView, timing: ReadableArray?) {
        if (timing != null && timing.size() >= 3) {
            view.setBreakWindow(timing.getDouble(0).toLong(), timing.getDouble(1).toLong(), timing.getBoolean(2))
        }
    }

    @ReactProp(name = "breakColor", customType = "Color")
    fun setBreakColor(view: OrbitView, color: Int) = view.setBreakColor(color)

    @ReactProp(name = "presentation")
    fun setPresentation(view: OrbitView, style: String?) = view.setPresentation(style)

    @ReactProp(name = "syllableMode")
    fun setSyllableMode(view: OrbitView, enabled: Boolean) = view.setSyllableMode(enabled)

    @ReactProp(name = "lineMode")
    fun setLineMode(view: OrbitView, lineMode: Boolean) = view.setLineMode(lineMode)

    @ReactProp(name = "darkText")
    fun setDarkText(view: OrbitView, dark: Boolean) = view.setDarkText(dark)

    @ReactProp(name = "fontSize", defaultFloat = 28f)
    fun setFontSize(view: OrbitView, sp: Float) = view.setFontSize(sp)

    @ReactProp(name = "fontFamily")
    fun setFontFamily(view: OrbitView, family: String?) =
        view.setTypeface(KaraokeTextLayoutHelper.buildTypeface(family))

    @ReactProp(name = "playbackSnapshot")
    fun setPlaybackSnapshot(view: OrbitView, clock: ReadableArray?) {
        if (clock == null || clock.size() < 4) return
        view.setPlayback(clock.getDouble(0), clock.getDouble(1).toLong(),
            clock.getDouble(2) > 0.5, clock.getDouble(3))
    }
}

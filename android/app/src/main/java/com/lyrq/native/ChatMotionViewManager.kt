package com.lyrq.native

import com.facebook.react.bridge.ReadableArray
import com.facebook.react.uimanager.SimpleViewManager
import com.facebook.react.uimanager.ThemedReactContext
import com.facebook.react.uimanager.annotations.ReactProp
import com.lyrq.motion.ChatMotionView
import com.lyrq.motion.MotionTrack

private fun ReadableArray?.packed(): LongArray? =
    this?.let { array -> LongArray(array.size()) { array.getDouble(it).toLong() } }

private fun List<LyricTiming>.packed(): LongArray = LongArray(size * 4).also { out ->
    forEachIndexed { i, timing ->
        out[4*i] = timing.start.toLong()
        out[4*i+1] = timing.end.toLong()
        out[4*i+2] = timing.startMs
        out[4*i+3] = timing.endMs
    }
}

internal fun ActiveLyricSnapshot.motionTrack() = MotionTrack(allLines.map {
    MotionTrack.Line(it.text, it.startMs, it.endMs, it.wordTiming.packed(), it.syllableTiming.packed())
})

class ChatMotionViewManager : SimpleViewManager<ChatMotionView>() {
    override fun getName() = "LyrqChatMotionView"

    override fun createViewInstance(context: ThemedReactContext) = ChatMotionView(context, null)

    @ReactProp(name = "lines")
    fun setLines(view: ChatMotionView, values: ReadableArray?) {
        val lines = ArrayList<MotionTrack.Line>(values?.size() ?: 0)
        if (values != null) {
            for (i in 0 until values.size()) {
                val row = values.getMap(i) ?: continue
                lines.add(MotionTrack.Line(
                    row.getString("text") ?: continue,
                    row.getDouble("startMs").toLong(), row.getDouble("endMs").toLong(),
                    if (row.hasKey("wordTiming")) row.getArray("wordTiming").packed() else null,
                    if (row.hasKey("syllableTiming")) row.getArray("syllableTiming").packed() else null
                ))
            }
        }
        view.setTrack(MotionTrack(lines))
    }

    @ReactProp(name = "artist")
    fun setArtist(view: ChatMotionView, artist: String?) = view.setArtist(artist.orEmpty())

    @ReactProp(name = "subtitle")
    fun setSubtitle(view: ChatMotionView, subtitle: String?) = view.setSubtitle(subtitle.orEmpty())

    @ReactProp(name = "mode")
    fun setMode(view: ChatMotionView, mode: String?) = view.setMode(mode ?: "word")

    @ReactProp(name = "durationMs")
    fun setDuration(view: ChatMotionView, ms: Double) = view.setDurationMs(ms.toLong())

    @ReactProp(name = "fontSize", defaultFloat = 28f)
    fun setFontSize(view: ChatMotionView, size: Float) = view.setFontSize(size)

    @ReactProp(name = "fontFamily")
    fun setFontFamily(view: ChatMotionView, family: String?) =
        view.setTypeface(KaraokeTextLayoutHelper.buildTypeface(family))

    @ReactProp(name = "darkText")
    fun setDarkText(view: ChatMotionView, dark: Boolean) = view.setDarkText(dark)

    @ReactProp(name = "playbackSnapshot")
    fun setPlaybackSnapshot(view: ChatMotionView, clock: ReadableArray?) {
        if (clock == null || clock.size() < 4) return
        view.setPlayback(clock.getDouble(0), clock.getDouble(1).toLong(),
            clock.getDouble(2) > 0.5, clock.getDouble(3))
    }
}

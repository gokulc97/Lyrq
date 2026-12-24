package com.lyrq.native

import android.content.Context
import org.json.JSONObject

data class SurfacePrefsSnapshot(
    val primaryColor: String = "#09090E",
    val secondaryColor: String = "#FF5E7E",
    val lyricsFontFamily: String = "poppins",
    val lyricsFontPath: String? = null,
    val lyricsSyncOffsetMs: Long = 0L,
    val presentation: String = "poster",
    val displayMode: String = "word",

    val widgetEnabled: Boolean = true,
    val widgetOnlyWhilePlaying: Boolean = true,
    val widgetBackgroundMode: String = "with_bg",
    val widgetBackgroundOpacity: Float = 0.86f,
    val widgetFontSize: Float = 16f,
    val widgetShowTrackHeader: Boolean = true,
    val widgetLinesCount: Int = 3,

    val lockscreenEnabled: Boolean = true,
    val lockscreenOnlyWhilePlaying: Boolean = true,
    val lockscreenBackgroundMode: String = "with_bg",
    val lockscreenBackgroundOpacity: Float = 0.88f,
    val lockscreenFontSize: Float = 24f,
    val lockscreenPresentation: String = "apple_music",
    val orbitFontFamily: String = "poppins",
    val lockscreenAutoShowOnLock: Boolean = true,
    val lockscreenShowTrackHeader: Boolean = true,
    val lockscreenVisualEffect: String = "reference_gradient",

    val notificationEnabled: Boolean = true,
    val notificationOnlyWhilePlaying: Boolean = true,
    val notificationBackgroundMode: String = "solid_color",
    val notificationBackgroundOpacity: Float = 0.94f,
    val notificationFontSize: Float = 14f,
    val notificationShowNextLine: Boolean = true,
    val notificationShowPlaybackControls: Boolean = true,

    val floatingEnabled: Boolean = false,
    val floatingOnlyWhilePlaying: Boolean = true,
    val floatingBackgroundMode: String = "transparent",
    val floatingBackgroundOpacity: Float = 0.80f,
    val floatingFontSize: Float = 15f,
    val floatingCompactPill: Boolean = true,
    val floatingLinesCount: Int = 2
)

object LyricsSurfacePreferences {

    private const val PREFS_NAME = "lyrq_surface_prefs"
    private const val KEY_JSON = "surface_config_json"

    fun saveConfigJson(context: Context, json: String) {
        context.applicationContext
            .getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
            .edit()
            .putString(KEY_JSON, json)
            .apply()
    }

    @Volatile private var cached: Pair<String, SurfacePrefsSnapshot>? = null

    fun load(context: Context): SurfacePrefsSnapshot {
        val raw = context.applicationContext
            .getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
            .getString(KEY_JSON, null)
            ?: return SurfacePrefsSnapshot()

        cached?.let { if (it.first == raw) return it.second }
        return try {
            val root = JSONObject(raw)
            val w = root.optJSONObject("widget")
            val l = root.optJSONObject("lockscreen")
            val n = root.optJSONObject("notification")
            val f = root.optJSONObject("floatingOverlay")

            val fontFamily = root.optString("lyricsFontFamily", "poppins")
            val fontPath = root.optString("lyricsFontPath", "").ifBlank { null }
            if (fontPath != null) {
                KaraokeTextLayoutHelper.registerCustomFontFile(fontFamily, fontPath)
            }
            val orbitFamily = l?.optString("orbitFontFamily", "poppins") ?: "poppins"
            val orbitPath = l?.optString("orbitFontPath")?.takeIf { it.isNotBlank() }
            if (orbitPath != null) KaraokeTextLayoutHelper.registerCustomFontFile(orbitFamily, orbitPath)

            SurfacePrefsSnapshot(
                primaryColor = root.optString("primaryColor", "#09090E"),
                secondaryColor = root.optString("secondaryColor", "#FF5E7E"),
                lyricsFontFamily = fontFamily,
                lyricsFontPath = fontPath,
                lyricsSyncOffsetMs = root.optLong("lyricsSyncOffsetMs", 0L),
                presentation = root.optString("presentation", "poster"),
                displayMode = l?.optString("displayMode")?.takeIf {
                    it == "line" || it == "word" || it == "syllable"
                } ?: root.optString("displayMode", "word"),

                widgetEnabled = w?.optBoolean("enabled", true) ?: true,
                widgetOnlyWhilePlaying = w?.optBoolean("onlyWhilePlaying", true) ?: true,
                widgetBackgroundMode = w?.optString("backgroundMode", "with_bg") ?: "with_bg",
                widgetBackgroundOpacity = (w?.optDouble("backgroundOpacity", 0.86) ?: 0.86).toFloat(),
                widgetFontSize = (w?.optDouble("fontSize", 16.0) ?: 16.0).toFloat(),
                widgetShowTrackHeader = w?.optBoolean("showTrackHeader", true) ?: true,
                widgetLinesCount = w?.optInt("linesCount", 3) ?: 3,

                lockscreenEnabled = l?.optBoolean("enabled", true) ?: true,
                lockscreenOnlyWhilePlaying = l?.optBoolean("onlyWhilePlaying", true) ?: true,
                lockscreenBackgroundMode = l?.optString("backgroundMode", "with_bg") ?: "with_bg",
                lockscreenBackgroundOpacity = (l?.optDouble("backgroundOpacity", 0.88) ?: 0.88).toFloat(),
                lockscreenFontSize = (l?.optDouble("fontSize", 24.0) ?: 24.0).toFloat(),
                lockscreenPresentation = l?.optString("presentation", "apple_music") ?: "apple_music",
                orbitFontFamily = orbitFamily,
                lockscreenAutoShowOnLock = l?.optBoolean("autoShowOnLock", true) ?: true,
                lockscreenShowTrackHeader = l?.optBoolean("showTrackHeader", true) ?: true,
                lockscreenVisualEffect = l?.optString("visualEffect", "reference_gradient") ?: "reference_gradient",

                notificationEnabled = n?.optBoolean("enabled", true) ?: true,
                notificationOnlyWhilePlaying = n?.optBoolean("onlyWhilePlaying", true) ?: true,
                notificationBackgroundMode = n?.optString("backgroundMode", "solid_color") ?: "solid_color",
                notificationBackgroundOpacity = (n?.optDouble("backgroundOpacity", 0.94) ?: 0.94).toFloat(),
                notificationFontSize = (n?.optDouble("fontSize", 14.0) ?: 14.0).toFloat(),
                notificationShowNextLine = n?.optBoolean("showNextLine", true) ?: true,
                notificationShowPlaybackControls = n?.optBoolean("showPlaybackControls", true) ?: true,

                floatingEnabled = f?.optBoolean("enabled", false) ?: false,
                floatingOnlyWhilePlaying = f?.optBoolean("onlyWhilePlaying", true) ?: true,
                floatingBackgroundMode = f?.optString("backgroundMode", "transparent") ?: "transparent",
                floatingBackgroundOpacity = (f?.optDouble("backgroundOpacity", 0.80) ?: 0.80).toFloat(),
                floatingFontSize = (f?.optDouble("fontSize", 15.0) ?: 15.0).toFloat(),
                floatingCompactPill = f?.optBoolean("compactPill", true) ?: true,
                floatingLinesCount = f?.optInt("linesCount", 2) ?: 2
            ).also { cached = raw to it }
        } catch (_: Exception) {
            SurfacePrefsSnapshot()
        }
    }
}

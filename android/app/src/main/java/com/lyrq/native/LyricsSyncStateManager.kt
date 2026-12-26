package com.lyrq.native

import com.lyrq.native.models.MusicSessionPayload
import com.lyrq.orbit.LyricSymbol
import com.lyrq.orbit.OrbitTimeline.Cue
import com.lyrq.orbit.OrbitTimeline
import org.json.JSONObject

data class LyricTiming(val start: Int, val end: Int, val startMs: Long, val endMs: Long)

private fun JSONObject.timing(key: String, textLength: Int): List<LyricTiming> {
    val packed = optJSONArray(key) ?: return emptyList()
    if (packed.length() % 4 != 0 || packed.length() / 4 > textLength) return emptyList()
    val result = ArrayList<LyricTiming>(packed.length() / 4)
    for (i in 0 until packed.length() step 4) {
        val start = packed.optInt(i, -1)
        val end = packed.optInt(i + 1, -1)
        val startMs = packed.optLong(i + 2, -1L)
        val endMs = packed.optLong(i + 3, -1L)
        if (start < (result.lastOrNull()?.end ?: 0) || end <= start || end > textLength ||
            startMs < 0 || endMs <= startMs) return emptyList()
        result.add(LyricTiming(start, end, startMs, endMs))
    }
    return result
}

data class NativeLyricLine(
    val text: String,
    val startMs: Long,
    val endMs: Long,
    val outgoing: Boolean = false,
    val translation: String? = null,
    val appleRight: Boolean = false,
    val symbol: LyricSymbol? = null,
    val wordTiming: List<LyricTiming> = emptyList(),
    val syllableTiming: List<LyricTiming> = emptyList()
)

data class ActiveLyricSnapshot(
    val title: String,
    val artist: String,
    val provider: String,
    val syncLevel: String,
    val isPlaying: Boolean,
    val positionMs: Long,
    val activeLineIndex: Int,
    val previousLine: String?,
    val activeLine: String,
    val nextLine: String?,
    val nextLine2: String?,
    val allLines: List<NativeLyricLine>,
    val orbitWords: List<Cue> = emptyList(),
    val breakWindow: Cue? = null,
    val durationMs: Long = 0L
) {
    val interlude: Boolean get() = breakWindow != null
}

object LyricsSyncStateManager {

    private val lock = Any()
    private var docDuration = 0L
    private var gapTimeline: OrbitTimeline? = null
    private var chatTimeline: OrbitTimeline? = null
    private var timelineMinimum = 0L
    private var timelineDuration = 0L
    private var docTitle: String = ""
    private var docArtist: String = ""
    private var docProvider: String = ""
    private var docSyncLevel: String = "plain"
    private var lines: List<NativeLyricLine> = emptyList()
    private var orbitWords: List<Cue> = emptyList()

    fun setPayloadJson(json: String?) {
        synchronized(lock) {
            orbitWords = emptyList()
            gapTimeline = null
            chatTimeline = null
            docDuration = 0L
            if (json.isNullOrBlank()) {
                docTitle = ""
                docArtist = ""
                docProvider = ""
                docSyncLevel = "plain"
                lines = emptyList()
                return
            }
            try {
                val root = JSONObject(json)
                docDuration = root.optLong("durationMs", 0L)
                docTitle = root.optString("title", "")
                docArtist = root.optString("artist", "")
                docProvider = root.optString("provider", "")
                docSyncLevel = root.optString("syncLevel", "plain")
                val arr = root.optJSONArray("lines")
                val symbols = LyricSymbol.Sequence()
                val parsed = ArrayList<NativeLyricLine>(arr?.length() ?: 0)
                if (arr != null) {
                    for (i in 0 until arr.length()) {
                        val obj = arr.optJSONObject(i) ?: continue
                        val text = obj.optString("text", "").trim()
                        if (text.isEmpty() && obj.optLong("endMs") <= obj.optLong("startMs")) continue
                        val silent = OrbitTimeline.isInterlude(text)
                        parsed.add(
                            NativeLyricLine(
                                text = if (silent) "" else text,
                                symbol = if (silent) null else symbols.next(text),
                                startMs = obj.optLong("startMs", 0L),
                                endMs = obj.optLong("endMs", 0L),
                                outgoing = obj.optBoolean("outgoing", false),
                                appleRight = obj.optBoolean("appleRight", false),
                                wordTiming = obj.timing("wordTiming", text.length),
                                syllableTiming = obj.timing("syllableTiming", text.length),
                                translation = obj.optString("translation", "").ifBlank { null }
                            )
                        )
                    }
                }
                if (parsed.isEmpty() && root.optBoolean("isInstrumental")) {
                    docSyncLevel = "line"
                    parsed.add(NativeLyricLine("", 0L, docDuration))
                }
                lines = parsed
                root.optJSONArray("orbitWords")?.let { words ->
                    val cues = ArrayList<Cue>(words.length())
                    for (i in 0 until words.length()) {
                        val word = words.optJSONObject(i) ?: continue
                        val beats = word.optJSONArray("beatsMs")
                        cues.add(Cue(
                            word.optString("text"), word.optLong("startMs"), word.optLong("endMs"),
                            word.optBoolean("phraseStart"),
                            beats?.let { array -> LongArray(array.length()) { array.optLong(it) } }
                        ))
                    }
                    orbitWords = cues
                }
            } catch (_: Exception) {
                lines = emptyList()
            }
        }
    }

    fun getCurrentSnapshot(
        session: MusicSessionPayload?,
        prefs: SurfacePrefsSnapshot,
        lockscreen: Boolean = false
    ): ActiveLyricSnapshot {
        synchronized(lock) {
            val isPlaying = session?.isPlaying == true
            val posMs = if (session != null) {
                session.positionMs + prefs.lyricsSyncOffsetMs
            } else {
                0L
            }

            val title = session?.title?.takeIf { it.isNotBlank() } ?: docTitle
            val artist = session?.artist?.takeIf { it.isNotBlank() } ?: docArtist

            if (lines.isEmpty()) {
                val fallback = if (isPlaying && title.isNotBlank()) {
                    "Searching lyrics for $title..."
                } else {
                    "Play music on Spotify, Apple Music, or YouTube"
                }
                return ActiveLyricSnapshot(
                    title = title,
                    artist = artist,
                    provider = docProvider,
                    syncLevel = docSyncLevel,
                    isPlaying = isPlaying,
                    positionMs = posMs,
                    activeLineIndex = -1,
                    previousLine = null,
                    activeLine = fallback,
                    nextLine = null,
                    nextLine2 = null,
                    allLines = emptyList()
                )
            }

            if (docSyncLevel == "plain") {
                return ActiveLyricSnapshot(
                    title = title,
                    artist = artist,
                    provider = docProvider,
                    syncLevel = docSyncLevel,
                    isPlaying = isPlaying,
                    positionMs = posMs,
                    activeLineIndex = 0,
                    previousLine = null,
                    activeLine = lines.first().text,
                    nextLine = lines.getOrNull(1)?.text,
                    nextLine2 = lines.getOrNull(2)?.text,
                    allLines = lines
                )
            }

            var low = 0
            var high = lines.size
            while (low < high) {
                val mid = (low + high) ushr 1
                if (lines[mid].startMs <= posMs) low = mid + 1 else high = mid
            }
            val idx = low - 1

            val duration = session?.durationMs?.takeIf { it > 0L } ?: docDuration
            val style = if (lockscreen) prefs.lockscreenPresentation else prefs.presentation
            val chat = style == "chat_messages" || style == "chat_motion"
            if (timelineDuration != duration || timelineMinimum != prefs.musicGapMinimumMs) {
                gapTimeline = null
                chatTimeline = null
                timelineDuration = duration
                timelineMinimum = prefs.musicGapMinimumMs
            }
            // A lock-screen style override can use a different cutoff from the player.
            val cached = if (chat) chatTimeline else gapTimeline
            val timeline = cached ?: OrbitTimeline(
                lines.map { Cue(it.text, it.startMs, it.endMs) },
                if (chat) 0L else timelineMinimum, duration
            ).also {
                if (chat) chatTimeline = it else gapTimeline = it
            }
            val gap = timeline.gapAt(posMs)
            fun lyric(index: Int) = lines.getOrNull(index)?.text?.takeIf { it.isNotBlank() }

            return ActiveLyricSnapshot(
                title = title,
                artist = artist,
                provider = docProvider,
                syncLevel = docSyncLevel,
                isPlaying = isPlaying,
                positionMs = posMs,
                activeLineIndex = idx,
                previousLine = lyric(idx - 1),
                activeLine = when {
                    gap == null -> lyric(idx).orEmpty()
                    chat -> "Typing"
                    else -> "Instrumental"
                },
                nextLine = lyric(idx + 1),
                nextLine2 = lyric(idx + 2),
                breakWindow = gap,
                durationMs = duration,
                allLines = lines,
                orbitWords = orbitWords
            )
        }
    }
}

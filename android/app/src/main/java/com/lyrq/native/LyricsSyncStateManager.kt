package com.lyrq.native

import com.lyrq.native.models.MusicSessionPayload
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
    val interlude: Boolean = false
)

object LyricsSyncStateManager {

    private val lock = Any()
    private var docTitle: String = ""
    private var docArtist: String = ""
    private var docProvider: String = ""
    private var docSyncLevel: String = "plain"
    private var lines: List<NativeLyricLine> = emptyList()
    private var orbitWords: List<Cue> = emptyList()

    fun setPayloadJson(json: String?) {
        synchronized(lock) {
            orbitWords = emptyList()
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
                docTitle = root.optString("title", "")
                docArtist = root.optString("artist", "")
                docProvider = root.optString("provider", "")
                docSyncLevel = root.optString("syncLevel", "plain")
                val arr = root.optJSONArray("lines")
                val parsed = ArrayList<NativeLyricLine>(arr?.length() ?: 0)
                if (arr != null) {
                    for (i in 0 until arr.length()) {
                        val obj = arr.optJSONObject(i) ?: continue
                        val text = obj.optString("text", "").trim()
                        if (text.isEmpty() && obj.optLong("endMs") <= obj.optLong("startMs")) continue
                        parsed.add(
                            NativeLyricLine(
                                text = if (OrbitTimeline.isInterlude(text)) "•••" else text,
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
        syncOffsetMs: Long = 0L
    ): ActiveLyricSnapshot {
        synchronized(lock) {
            val isPlaying = session?.isPlaying == true
            val posMs = if (session != null) {
                (session.positionMs + syncOffsetMs).coerceAtLeast(0L)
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

            val current = lines.getOrNull(idx)
            val interlude = current == null || current.text == "•••" ||
                OrbitTimeline.inGap(current.endMs, lines.getOrNull(idx + 1)?.startMs, posMs)

            return ActiveLyricSnapshot(
                title = title,
                artist = artist,
                provider = docProvider,
                syncLevel = docSyncLevel,
                isPlaying = isPlaying,
                positionMs = posMs,
                activeLineIndex = idx,
                previousLine = if (idx > 0) lines[idx - 1].text else null,
                activeLine = if (interlude) "•••" else lines[idx].text,
                nextLine = lines.getOrNull(idx + 1)?.text,
                nextLine2 = lines.getOrNull(idx + 2)?.text,
                interlude = interlude,
                allLines = lines,
                orbitWords = orbitWords
            )
        }
    }
}

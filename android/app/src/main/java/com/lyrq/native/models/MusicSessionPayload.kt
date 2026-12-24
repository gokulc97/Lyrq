package com.lyrq.native.models

import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.WritableMap

data class MusicSessionPayload(
    val sessionId: String,
    val packageName: String,
    val appName: String,
    val appIconUri: String? = null,
    val title: String,
    val artist: String,
    val album: String,
    val artworkUri: String?,
    val artworkPrimaryColor: String?,
    val artworkSecondaryColor: String?,
    val artworkAccentColor: String?,
    val durationMs: Long,
    val positionMs: Long,
    val isPlaying: Boolean,
    val playbackState: String,
    val playbackSpeed: Float,
    val canPlay: Boolean,
    val canPause: Boolean,
    val canSkipNext: Boolean,
    val canSkipPrevious: Boolean,
    val canSeek: Boolean,
    val updatedAt: Long
) {
    fun toWritableMap(): WritableMap = Arguments.createMap().apply {
        putString("sessionId", sessionId)
        putString("packageName", packageName)
        putString("appName", appName)
        putString("appIconUri", appIconUri)
        putString("title", title)
        putString("artist", artist)
        putString("album", album)
        putString("artworkUri", artworkUri)
        putString("artworkPrimaryColor", artworkPrimaryColor)
        putString("artworkSecondaryColor", artworkSecondaryColor)
        putString("artworkAccentColor", artworkAccentColor)
        putDouble("durationMs", durationMs.toDouble())
        putDouble("positionMs", positionMs.toDouble())
        putBoolean("isPlaying", isPlaying)
        putString("playbackState", playbackState)
        putDouble("playbackSpeed", playbackSpeed.toDouble())
        putBoolean("canPlay", canPlay)
        putBoolean("canPause", canPause)
        putBoolean("canSkipNext", canSkipNext)
        putBoolean("canSkipPrevious", canSkipPrevious)
        putBoolean("canSeek", canSeek)
        putDouble("updatedAt", updatedAt.toDouble())
    }
}

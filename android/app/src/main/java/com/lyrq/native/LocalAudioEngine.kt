package com.lyrq.native

import android.content.Context
import android.media.MediaCodec
import android.media.MediaExtractor
import android.media.MediaFormat
import android.media.MediaPlayer
import android.media.PlaybackParams
import android.net.Uri
import android.os.Build
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.WritableArray
import com.facebook.react.bridge.WritableMap
import java.nio.ByteOrder
import kotlin.math.abs
import kotlin.math.max

class LocalAudioEngine(private val context: Context) {

    private var mediaPlayer: MediaPlayer? = null
    private var loadedUri: String? = null
    private var currentSpeed: Float = 1.0f

    fun loadAudio(uriStr: String): WritableMap {
        release()
        val uri = Uri.parse(uriStr)
        val player = MediaPlayer().apply {
            setDataSource(context, uri)
            prepare()
        }
        mediaPlayer = player
        loadedUri = uriStr
        val durationMs = player.duration.coerceAtLeast(0)
        val peaks = extractWaveformPeaks(uri, 80)

        return Arguments.createMap().apply {
            putString("uri", uriStr)
            putInt("durationMs", durationMs)
            putArray("peaks", peaks)
        }
    }

    fun control(action: String, value: Double): WritableMap {
        val player = mediaPlayer
        if (player != null) {
            when (action) {
                "play" -> if (!player.isPlaying) player.start()
                "pause" -> if (player.isPlaying) player.pause()
                "seekTo" -> player.seekTo(value.toInt().coerceIn(0, player.duration.coerceAtLeast(0)))
                "speed" -> {
                    val spd = value.toFloat().coerceIn(0.5f, 2.0f)
                    currentSpeed = spd
                    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                        val wasPlaying = player.isPlaying
                        player.playbackParams = PlaybackParams().setSpeed(spd)
                        if (!wasPlaying) player.pause()
                    }
                }
                "release" -> release()
            }
        }
        return getState()
    }

    fun getState(): WritableMap {
        val player = mediaPlayer
        return Arguments.createMap().apply {
            putBoolean("loaded", player != null)
            putString("uri", loadedUri)
            putBoolean("isPlaying", player?.isPlaying == true)
            putInt("positionMs", player?.currentPosition?.coerceAtLeast(0) ?: 0)
            putInt("durationMs", player?.duration?.coerceAtLeast(0) ?: 0)
            putDouble("speed", currentSpeed.toDouble())
        }
    }

    fun release() {
        try {
            mediaPlayer?.stop()
        } catch (_: Exception) {
        }
        try {
            mediaPlayer?.release()
        } catch (_: Exception) {
        }
        mediaPlayer = null
        loadedUri = null
    }

    private fun extractWaveformPeaks(uri: Uri, barCount: Int): WritableArray {
        val result = Arguments.createArray()
        val peaks = FloatArray(barCount) { 0.12f }
        var extractor: MediaExtractor? = null
        var codec: MediaCodec? = null

        try {
            extractor = MediaExtractor()
            extractor.setDataSource(context, uri, null)

            var audioTrackIndex = -1
            var format: MediaFormat? = null
            for (i in 0 until extractor.trackCount) {
                val f = extractor.getTrackFormat(i)
                val mime = f.getString(MediaFormat.KEY_MIME) ?: ""
                if (mime.startsWith("audio/")) {
                    audioTrackIndex = i
                    format = f
                    break
                }
            }

            if (audioTrackIndex >= 0 && format != null) {
                extractor.selectTrack(audioTrackIndex)
                val mime = format.getString(MediaFormat.KEY_MIME)!!
                val durationUs = if (format.containsKey(MediaFormat.KEY_DURATION)) {
                    format.getLong(MediaFormat.KEY_DURATION).coerceAtLeast(1L)
                } else {
                    180_000_000L
                }

                codec = MediaCodec.createDecoderByType(mime)
                codec.configure(format, null, null, 0)
                codec.start()

                val info = MediaCodec.BufferInfo()
                val stepUs = durationUs / barCount
                for (b in 0 until barCount) {
                    val targetUs = b * stepUs
                    extractor.seekTo(targetUs, MediaExtractor.SEEK_TO_CLOSEST_SYNC)
                    val inIdx = codec.dequeueInputBuffer(8_000)
                    if (inIdx >= 0) {
                        val inBuf = codec.getInputBuffer(inIdx)
                        if (inBuf != null) {
                            val size = extractor.readSampleData(inBuf, 0)
                            if (size > 0) {
                                codec.queueInputBuffer(inIdx, 0, size, extractor.sampleTime, 0)
                            } else {
                                codec.queueInputBuffer(inIdx, 0, 0, 0, 0)
                            }
                        }
                    }

                    val outIdx = codec.dequeueOutputBuffer(info, 8_000)
                    if (outIdx >= 0) {
                        val outBuf = codec.getOutputBuffer(outIdx)
                        if (outBuf != null && info.size >= 2) {
                            outBuf.order(ByteOrder.LITTLE_ENDIAN)
                            val shortCount = (info.size / 2).coerceAtMost(256)
                            var maxAmp = 0
                            for (s in 0 until shortCount) {
                                val sample = abs(outBuf.getShort(info.offset + s * 2).toInt())
                                if (sample > maxAmp) maxAmp = sample
                            }
                            peaks[b] = max(0.08f, (maxAmp / 32768f).coerceIn(0f, 1f))
                        }
                        codec.releaseOutputBuffer(outIdx, false)
                    }
                }
            }
        } catch (_: Exception) {
        } finally {
            try { codec?.stop(); codec?.release() } catch (_: Exception) {}
            try { extractor?.release() } catch (_: Exception) {}
        }

        for (p in peaks) {
            result.pushDouble(p.toDouble())
        }
        return result
    }
}

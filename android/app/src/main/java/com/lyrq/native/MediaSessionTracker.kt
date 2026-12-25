package com.lyrq.native

import android.app.Activity
import android.app.ActivityOptions
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Canvas
import android.graphics.Color
import android.media.MediaMetadata
import android.media.session.MediaController
import android.media.session.MediaSessionManager
import android.media.session.PlaybackState
import android.net.Uri
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.os.SystemClock
import com.lyrq.native.models.MusicSessionPayload
import java.io.ByteArrayOutputStream
import java.io.File
import java.io.FileOutputStream
import java.net.HttpURLConnection
import java.net.URL
import java.security.MessageDigest
import java.util.LinkedHashMap
import java.util.concurrent.Executors
import kotlin.math.abs
import kotlin.math.roundToInt
import kotlin.math.sqrt

class MediaSessionTracker private constructor(private val context: Context) {

    private val mediaSessionManager: MediaSessionManager? =
        context.getSystemService(Context.MEDIA_SESSION_SERVICE) as? MediaSessionManager

    private val listenerComponent =
        ComponentName(context, LyrqNotificationListenerService::class.java)

    private val mainHandler = Handler(Looper.getMainLooper())
    @Volatile private var activeController: MediaController? = null
    private var isRegistered = false
    private var lastArtworkIdentity: String? = null
    private var lastResolvedArtwork = ArtworkResolution(null, null)
    private val artworkExecutor = Executors.newSingleThreadExecutor()
    @Volatile private var pendingArtworkKey: String? = null
    private val artworkResolutionLock = Any()
    private val artworkResolutionCache = object : LinkedHashMap<String, ArtworkResolution>(
        MAX_ARTWORK_CACHE_ENTRIES,
        0.75f,
        true
    ) {
        override fun removeEldestEntry(
            eldest: MutableMap.MutableEntry<String, ArtworkResolution>?
        ): Boolean = size > MAX_ARTWORK_CACHE_ENTRIES
    }

    var onSessionChanged: ((MusicSessionPayload?) -> Unit)? = null
    var onSurfaceSessionChanged: ((MusicSessionPayload?) -> Unit)? = null

    private val knownMusicPackages = setOf(
        "com.spotify.music",
        "com.apple.android.music",
        "com.google.android.apps.youtube.music",
        "com.google.android.youtube",
        "com.amazon.mp3",
        "com.aspiro.tidal",
        "deezer.android.app",
        "com.soundcloud.android",
        "com.bandcamp.android",
        "org.videolan.vlc",
        "com.maxmpz.audioplayer"
    )

    private val sessionsChangedListener =
        MediaSessionManager.OnActiveSessionsChangedListener { controllers ->
            selectPrimaryController(controllers ?: emptyList())
        }

    private val controllerCallback = object : MediaController.Callback() {
        override fun onPlaybackStateChanged(state: PlaybackState?) {
            emitCurrentSession()
        }

        override fun onMetadataChanged(metadata: MediaMetadata?) {
            emitCurrentSession()
        }

        override fun onSessionDestroyed() {
            activeController?.unregisterCallback(this)
            activeController = null
            refreshActiveSessions()
        }
    }

    fun onListenerConnected() {
        startTracking()
    }

    fun onListenerDisconnected() {
        stopTracking()
        onSessionChanged?.invoke(null)
        onSurfaceSessionChanged?.invoke(null)
    }

    fun startTracking() {
        val manager = mediaSessionManager ?: return
        if (!isRegistered) {
            try {
                manager.addOnActiveSessionsChangedListener(sessionsChangedListener, listenerComponent, mainHandler)
                isRegistered = true
            } catch (_: SecurityException) {
                isRegistered = false
                return
            }
        }
        refreshActiveSessions()
    }

    fun stopTracking() {
        val manager = mediaSessionManager ?: return
        if (isRegistered) {
            try {
                manager.removeOnActiveSessionsChangedListener(sessionsChangedListener)
            } catch (_: Exception) {
            }
            isRegistered = false
        }
        activeController?.unregisterCallback(controllerCallback)
        activeController = null
    }

    fun refreshActiveSessions() {
        val manager = mediaSessionManager ?: return
        try {
            val controllers = manager.getActiveSessions(listenerComponent)
            selectPrimaryController(controllers)
        } catch (_: SecurityException) {
            onSessionChanged?.invoke(null)
            onSurfaceSessionChanged?.invoke(null)
        }
    }

    fun getCurrentPayload(): MusicSessionPayload? {
        val controller = activeController ?: return null
        return buildPayload(controller)
    }

    fun dispatchTransportAction(action: String, seekPositionMs: Long = 0L): Boolean {
        val controls = activeController?.transportControls ?: return false
        return when (action) {
            "play" -> { controls.play(); true }
            "pause" -> { controls.pause(); true }
            "togglePlayPause" -> {
                val playing = getCurrentPayload()?.isPlaying == true
                if (playing) controls.pause() else controls.play()
                true
            }
            "next" -> { controls.skipToNext(); true }
            "previous" -> { controls.skipToPrevious(); true }
            "seekTo" -> { controls.seekTo(seekPositionMs.coerceAtLeast(0L)); true }
            "seekForward" -> {
                val current = getCurrentPayload()?.positionMs ?: 0L
                controls.seekTo(current + 10_000L)
                true
            }
            "seekBackward" -> {
                val current = getCurrentPayload()?.positionMs ?: 0L
                controls.seekTo((current - 10_000L).coerceAtLeast(0L))
                true
            }
            else -> false
        }
    }

    fun openSourceSessionUi(
        targetPackageName: String? = null,
        callerActivity: Activity? = null
    ): Boolean {
        val pkg = targetPackageName?.takeIf { it.isNotBlank() } ?: activeController?.packageName
        val matchingController = when {
            pkg == null -> activeController
            activeController?.packageName == pkg -> activeController
            else -> try {
                mediaSessionManager?.getActiveSessions(listenerComponent)
                    ?.firstOrNull { it.packageName == pkg }
            } catch (_: SecurityException) {
                null
            } ?: activeController
        }

        val sessionActivityIntent = matchingController
            ?.takeIf { pkg == null || it.packageName == pkg }
            ?.sessionActivity
        if (sessionActivityIntent != null) {
            try {
                val senderContext: Context = callerActivity ?: context
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) {
                    val opts = ActivityOptions.makeBasic()
                        .setPendingIntentBackgroundActivityStartMode(
                            ActivityOptions.MODE_BACKGROUND_ACTIVITY_START_ALLOWED
                        )
                        .toBundle()
                    sessionActivityIntent.send(senderContext, 0, null, null, null, null, opts)
                } else {
                    sessionActivityIntent.send()
                }
                return true
            } catch (_: Exception) {
                // Fall back to package launcher if sessionActivity could not be dispatched.
            }
        }

        val launchPackage = pkg ?: return false
        return try {
            val launchIntent = context.packageManager.getLaunchIntentForPackage(launchPackage)?.apply {
                addFlags(
                    Intent.FLAG_ACTIVITY_NEW_TASK or
                        Intent.FLAG_ACTIVITY_SINGLE_TOP or
                        Intent.FLAG_ACTIVITY_CLEAR_TOP
                )
            } ?: return false
            (callerActivity ?: context).startActivity(launchIntent)
            true
        } catch (_: Exception) {
            false
        }
    }

    private fun selectPrimaryController(controllers: List<MediaController>) {
        if (controllers.isEmpty()) {
            activeController?.unregisterCallback(controllerCallback)
            activeController = null
            onSessionChanged?.invoke(null)
            onSurfaceSessionChanged?.invoke(null)
            return
        }

        val scored = controllers.sortedByDescending { controller ->
            var score = 0
            val state = controller.playbackState?.state
            if (state == PlaybackState.STATE_PLAYING || state == PlaybackState.STATE_BUFFERING) {
                score += 100
            } else if (state == PlaybackState.STATE_PAUSED) {
                score += 40
            }
            if (knownMusicPackages.contains(controller.packageName)) {
                score += 20
            }
            if (!controller.metadata?.getString(MediaMetadata.METADATA_KEY_TITLE).isNullOrBlank()) {
                score += 10
            }
            score
        }

        val chosen = scored.firstOrNull()
        if (chosen?.sessionToken != activeController?.sessionToken) {
            activeController?.unregisterCallback(controllerCallback)
            activeController = chosen
            chosen?.registerCallback(controllerCallback, mainHandler)
        }
        emitCurrentSession()
    }

    private fun emitCurrentSession() {
        val controller = activeController
        if (controller == null) {
            onSessionChanged?.invoke(null)
            onSurfaceSessionChanged?.invoke(null)
            return
        }
        val payload = buildPayload(controller)
        onSessionChanged?.invoke(payload)
        onSurfaceSessionChanged?.invoke(payload)
    }

    private fun buildPayload(controller: MediaController): MusicSessionPayload {
        val metadata = controller.metadata
        val state = controller.playbackState

        val title = metadata?.getString(MediaMetadata.METADATA_KEY_TITLE)
            ?: metadata?.getString(MediaMetadata.METADATA_KEY_DISPLAY_TITLE)
            ?: ""
        val artist = metadata?.getString(MediaMetadata.METADATA_KEY_ARTIST)
            ?: metadata?.getString(MediaMetadata.METADATA_KEY_ALBUM_ARTIST)
            ?: ""
        val album = metadata?.getString(MediaMetadata.METADATA_KEY_ALBUM) ?: ""
        val durationMs = metadata?.getLong(MediaMetadata.METADATA_KEY_DURATION) ?: 0L

        val trackKey = "$artist::$title"
        val artworkIdentity = artworkIdentity(metadata, trackKey)
        val hasDirectBitmap = metadata?.let(::directArtworkBitmap) != null
        val artworkResult = if (
            artworkIdentity != null &&
            artworkIdentity == lastArtworkIdentity &&
            (lastResolvedArtwork.colors != null || !hasDirectBitmap)
        ) {
            if (lastResolvedArtwork.colors == null) {
                lastResolvedArtwork.uri?.let { uri ->
                    scheduleArtworkColorResolution(trackKey, artworkIdentity, uri)
                }
            }
            lastResolvedArtwork
        } else {
            val resolved = resolveArtworkAndColors(metadata, trackKey, artworkIdentity)
            lastArtworkIdentity = artworkIdentity
            lastResolvedArtwork = resolved
            resolved
        }
        val artworkUri = artworkResult.uri
        val artworkColors = artworkResult.colors

        val nowElapsedMs = SystemClock.elapsedRealtime()
        val nowWallMs = System.currentTimeMillis()
        val playbackStateInt = state?.state ?: PlaybackState.STATE_NONE
        val isPlaying = playbackStateInt == PlaybackState.STATE_PLAYING ||
            playbackStateInt == PlaybackState.STATE_BUFFERING

        val playbackStateStr = when (playbackStateInt) {
            PlaybackState.STATE_PLAYING -> "playing"
            PlaybackState.STATE_PAUSED -> "paused"
            PlaybackState.STATE_BUFFERING -> "buffering"
            PlaybackState.STATE_STOPPED -> "stopped"
            else -> "none"
        }

        val basePos = state?.position ?: 0L
        // Keep buffering controls visible, but never extrapolate a silent interval.
        val speed = if (playbackStateInt == PlaybackState.STATE_PLAYING && basePos >= 0L) {
            state?.playbackSpeed?.takeIf { it.isFinite() && it > 0f } ?: 0f
        } else 0f
        val lastUpdate = state?.lastPositionUpdateTime ?: 0L
        val computedPosition = if (speed > 0f && lastUpdate > 0L) {
            val elapsed = (nowElapsedMs - lastUpdate).coerceAtLeast(0L)
            (basePos + (elapsed * speed).toLong()).coerceAtLeast(0L)
        } else {
            basePos.coerceAtLeast(0L)
        }

        val actions = state?.actions ?: 0L

        return MusicSessionPayload(
            sessionId = controller.sessionToken.toString(),
            packageName = controller.packageName,
            appName = resolveAppName(controller.packageName),
            appIconUri = resolveAppIconUri(controller.packageName),
            title = title,
            artist = artist,
            album = album,
            artworkUri = artworkUri,
            artworkPrimaryColor = artworkColors?.first,
            artworkSecondaryColor = artworkColors?.second,
            artworkAccentColor = artworkColors?.third,
            durationMs = durationMs.coerceAtLeast(0L),
            positionMs = if (durationMs > 0L) computedPosition.coerceAtMost(durationMs) else computedPosition,
            isPlaying = isPlaying,
            playbackState = playbackStateStr,
            playbackSpeed = speed,
            canPlay = (actions and PlaybackState.ACTION_PLAY) != 0L || (actions and PlaybackState.ACTION_PLAY_PAUSE) != 0L,
            canPause = (actions and PlaybackState.ACTION_PAUSE) != 0L || (actions and PlaybackState.ACTION_PLAY_PAUSE) != 0L,
            canSkipNext = (actions and PlaybackState.ACTION_SKIP_TO_NEXT) != 0L,
            canSkipPrevious = (actions and PlaybackState.ACTION_SKIP_TO_PREVIOUS) != 0L,
            canSeek = (actions and PlaybackState.ACTION_SEEK_TO) != 0L,
            updatedAt = nowWallMs
        )
    }

    private val appLabels = java.util.concurrent.ConcurrentHashMap<String, String>()
    private val appIcons = java.util.concurrent.ConcurrentHashMap<String, String>()

    private fun resolveAppName(packageName: String): String {
        appLabels[packageName]?.let { return it }
        return try {
            val pm = context.packageManager
            val appInfo = pm.getApplicationInfo(packageName, 0)
            pm.getApplicationLabel(appInfo).toString().also { appLabels[packageName] = it }
        } catch (_: PackageManager.NameNotFoundException) {
            packageName
        }
    }

    private fun resolveAppIconUri(packageName: String): String? {
        if (packageName.isBlank()) return null
        appIcons[packageName]?.let { return it.ifEmpty { null } }
        return try {
            val safePkg = packageName.replace(Regex("[^a-zA-Z0-9._-]"), "_")
            val dir = File(context.cacheDir, "app_icons").apply { mkdirs() }
            val file = File(dir, "icon_$safePkg.png")
            if (file.exists() && file.length() > 0L) {
                val uri = "file://${file.absolutePath}"
                appIcons[packageName] = uri
                return uri
            }
            val drawable = context.packageManager.getApplicationIcon(packageName)
            val iconSize = 72
            val bitmap = Bitmap.createBitmap(iconSize, iconSize, Bitmap.Config.ARGB_8888)
            try {
                val canvas = Canvas(bitmap)
                drawable.setBounds(0, 0, iconSize, iconSize)
                drawable.draw(canvas)
                FileOutputStream(file).use { out ->
                    bitmap.compress(Bitmap.CompressFormat.PNG, 100, out)
                }
            } finally {
                bitmap.recycle()
            }
            if (file.exists() && file.length() > 0L) {
                val uri = "file://${file.absolutePath}"
                appIcons[packageName] = uri
                uri
            } else {
                appIcons[packageName] = ""
                null
            }
        } catch (_: Exception) {
            appIcons[packageName] = ""
            null
        }
    }

    private fun resolveArtworkAndColors(
        metadata: MediaMetadata?,
        trackKey: String,
        artworkIdentity: String?
    ): ArtworkResolution {
        if (metadata == null || artworkIdentity == null) return ArtworkResolution(null, null)

        cachedArtworkResolution(artworkIdentity)?.takeIf { it.colors != null }?.let { return it }

        val uriStr = artworkUri(metadata)
        val directBitmap = directArtworkBitmap(metadata)

        val resolved = when {
            uriStr != null && (
                uriStr.startsWith("http://", ignoreCase = true) ||
                    uriStr.startsWith("https://", ignoreCase = true)
                ) && (directBitmap == null || (directBitmap.width < 320 && directBitmap.height < 320)) -> {
                val quickColors = directBitmap?.let(::extractDominantColors)
                if (quickColors == null) {
                    scheduleArtworkColorResolution(trackKey, artworkIdentity, uriStr)
                }
                ArtworkResolution(uriStr, quickColors)
            }
            directBitmap != null -> {
                val cachedUri = cacheBitmapToFile(directBitmap, artworkIdentity)
                ArtworkResolution(cachedUri ?: uriStr, extractDominantColors(directBitmap))
            }
            uriStr != null && uriStr.startsWith("content://") -> {
                val cachedOrigUri = cacheContentUriOriginal(uriStr, artworkIdentity)
                val sampled = loadSampledBitmapFromUri(cachedOrigUri ?: uriStr)
                val colors = sampled?.let(::extractDominantColors)
                sampled?.recycle()
                if (colors == null) {
                    scheduleArtworkColorResolution(trackKey, artworkIdentity, uriStr)
                }
                ArtworkResolution(cachedOrigUri ?: uriStr, colors)
            }
            uriStr != null && uriStr.startsWith("file://") -> {
                val sampled = loadSampledBitmapFromUri(uriStr)
                val colors = sampled?.let(::extractDominantColors)
                sampled?.recycle()
                if (colors == null) {
                    scheduleArtworkColorResolution(trackKey, artworkIdentity, uriStr)
                }
                ArtworkResolution(uriStr, colors)
            }
            !uriStr.isNullOrBlank() -> ArtworkResolution(uriStr, null)
            else -> ArtworkResolution(null, null)
        }

        if (resolved.colors != null) {
            cacheArtworkResolution(artworkIdentity, resolved)
        }
        return resolved
    }

    private fun scheduleArtworkColorResolution(
        trackKey: String,
        artworkIdentity: String,
        uriStr: String
    ) {
        if (pendingArtworkKey == artworkIdentity) return
        pendingArtworkKey = artworkIdentity
        artworkExecutor.execute {
            if (pendingArtworkKey != artworkIdentity) return@execute
            var sampled: Bitmap? = null
            try {
                sampled = if (
                    uriStr.startsWith("http://", ignoreCase = true) ||
                    uriStr.startsWith("https://", ignoreCase = true)
                ) {
                    downloadSampledBitmapFromHttp(uriStr)
                } else {
                    Thread.sleep(180)
                    if (pendingArtworkKey != artworkIdentity) return@execute
                    loadSampledBitmapFromUri(uriStr) ?: run {
                        Thread.sleep(280)
                        if (pendingArtworkKey != artworkIdentity) return@execute
                        loadSampledBitmapFromUri(uriStr)
                    }
                }
                val colors = sampled?.let(::extractDominantColors) ?: return@execute
                val resolvedUri = if (uriStr.startsWith("content://")) {
                    cacheContentUriOriginal(uriStr, artworkIdentity) ?: uriStr
                } else {
                    uriStr
                }
                val resolution = ArtworkResolution(resolvedUri, colors)
                cacheArtworkResolution(artworkIdentity, resolution)
                mainHandler.post {
                    val controller = activeController ?: return@post
                    val currentMeta = controller.metadata
                    val currentTitle = currentMeta?.getString(MediaMetadata.METADATA_KEY_TITLE)
                        ?: currentMeta?.getString(MediaMetadata.METADATA_KEY_DISPLAY_TITLE)
                        ?: ""
                    val currentArtist = currentMeta?.getString(MediaMetadata.METADATA_KEY_ARTIST)
                        ?: currentMeta?.getString(MediaMetadata.METADATA_KEY_ALBUM_ARTIST)
                        ?: ""
                    val currentTrackKey = "$currentArtist::$currentTitle"
                    val currentIdentity = artworkIdentity(currentMeta, currentTrackKey)
                    if (currentTrackKey == trackKey || currentIdentity == artworkIdentity) {
                        lastArtworkIdentity = artworkIdentity
                        lastResolvedArtwork = resolution
                        emitCurrentSession()
                    }
                }
            } catch (_: Exception) {
            } finally {
                sampled?.recycle()
                if (pendingArtworkKey == artworkIdentity) {
                    pendingArtworkKey = null
                }
            }
        }
    }

    private fun artworkUri(metadata: MediaMetadata): String? =
        metadata.getString(MediaMetadata.METADATA_KEY_ALBUM_ART_URI)
            ?: metadata.getString(MediaMetadata.METADATA_KEY_ART_URI)
            ?: metadata.getString(MediaMetadata.METADATA_KEY_DISPLAY_ICON_URI)

    private fun directArtworkBitmap(metadata: MediaMetadata): Bitmap? {
        val candidates = listOfNotNull(
            metadata.getBitmap(MediaMetadata.METADATA_KEY_ALBUM_ART),
            metadata.getBitmap(MediaMetadata.METADATA_KEY_ART),
            metadata.getBitmap(MediaMetadata.METADATA_KEY_DISPLAY_ICON)
        )
        return candidates.maxByOrNull { it.width.toLong() * it.height.toLong() }
    }

    private fun artworkIdentity(metadata: MediaMetadata?, trackKey: String): String? {
        if (metadata == null) return null
        artworkUri(metadata)?.takeIf { it.isNotBlank() }?.let { uri ->
            // Players using content:// URIs often reuse a single path across track changes.
            return if (uri.startsWith("content://")) "uri:$uri|$trackKey" else "uri:$uri"
        }
        val bitmap = directArtworkBitmap(metadata) ?: return null
        return "bitmap:$trackKey:${bitmap.width}x${bitmap.height}:${sampledBitmapFingerprint(bitmap)}"
    }

    private fun sampledBitmapFingerprint(bitmap: Bitmap): String {
        var hash = 1125899906842597L
        val sampleColumns = 8
        val sampleRows = 8
        for (row in 0 until sampleRows) {
            val y = if (bitmap.height <= 1) 0 else row * (bitmap.height - 1) / (sampleRows - 1)
            for (column in 0 until sampleColumns) {
                val x = if (bitmap.width <= 1) 0 else column * (bitmap.width - 1) / (sampleColumns - 1)
                hash = 31L * hash + bitmap.getPixel(x, y).toLong()
            }
        }
        return hash.toString(16)
    }

    private fun cachedArtworkResolution(identity: String): ArtworkResolution? =
        synchronized(artworkResolutionLock) { artworkResolutionCache[identity] }

    private fun cacheArtworkResolution(identity: String, resolution: ArtworkResolution) {
        synchronized(artworkResolutionLock) { artworkResolutionCache[identity] = resolution }
    }

    private fun cacheBitmapToFile(bitmap: Bitmap, artworkIdentity: String): String? {
        return try {
            val hash = MessageDigest.getInstance("MD5").digest(artworkIdentity.toByteArray())
                .joinToString("") { "%02x".format(it) }
            val dir = File(context.cacheDir, "artwork").apply { mkdirs() }
            val file = File(dir, "art_orig_$hash.png")
            if (!file.exists()) {
                FileOutputStream(file).use { out ->
                    bitmap.compress(Bitmap.CompressFormat.PNG, 100, out)
                }
            }
            "file://${file.absolutePath}"
        } catch (_: Exception) {
            null
        }
    }

    private fun cacheContentUriOriginal(uriStr: String, artworkIdentity: String): String? {
        return try {
            val hash = MessageDigest.getInstance("MD5").digest(artworkIdentity.toByteArray())
                .joinToString("") { "%02x".format(it) }
            val dir = File(context.cacheDir, "artwork").apply { mkdirs() }
            val file = File(dir, "art_orig_$hash.img")
            if (!file.exists() || file.length() <= 0L) {
                context.contentResolver.openInputStream(Uri.parse(uriStr))?.use { input ->
                    FileOutputStream(file).use { out ->
                        input.copyTo(out)
                    }
                } ?: return null
                if (file.length() <= 0L) {
                    file.delete()
                    return null
                }
            }
            "file://${file.absolutePath}"
        } catch (_: Exception) {
            null
        }
    }

    private fun downloadSampledBitmapFromHttp(urlStr: String, hopsLeft: Int = 2): Bitmap? {
        var conn: HttpURLConnection? = null
        return try {
            conn = (URL(urlStr).openConnection() as HttpURLConnection).apply {
                connectTimeout = 5000
                readTimeout = 5000
                instanceFollowRedirects = false
                setRequestProperty("User-Agent", "Lyrq/1.0")
            }
            val code = conn.responseCode
            if (code in 300..399 && hopsLeft > 0) {
                val location = conn.getHeaderField("Location")
                if (!location.isNullOrBlank()) {
                    val resolvedRedirect = URL(URL(urlStr), location).toString()
                    conn.disconnect()
                    conn = null
                    return downloadSampledBitmapFromHttp(resolvedRedirect, hopsLeft - 1)
                }
            }
            if (code !in 200..299) return null
            val bytes = conn.inputStream.use { input ->
                val out = ByteArrayOutputStream()
                val buf = ByteArray(8192)
                var total = 0
                val maxBytes = 3 * 1024 * 1024
                while (true) {
                    val read = input.read(buf)
                    if (read <= 0) break
                    total += read
                    if (total > maxBytes) return null
                    out.write(buf, 0, read)
                }
                out.toByteArray()
            }
            if (bytes.isEmpty()) return null
            val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
            BitmapFactory.decodeByteArray(bytes, 0, bytes.size, bounds)
            var sampleSize = 1
            val maxDim = maxOf(bounds.outWidth, bounds.outHeight)
            while (maxDim / sampleSize > 128) {
                sampleSize *= 2
            }
            val decodeOpts = BitmapFactory.Options().apply { inSampleSize = sampleSize }
            BitmapFactory.decodeByteArray(bytes, 0, bytes.size, decodeOpts)
        } catch (_: Exception) {
            null
        } finally {
            conn?.disconnect()
        }
    }

    private fun loadSampledBitmapFromUri(uriStr: String?): Bitmap? {
        if (uriStr.isNullOrBlank()) return null
        return try {
            val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
            if (uriStr.startsWith("content://")) {
                context.contentResolver.openInputStream(Uri.parse(uriStr))?.use {
                    BitmapFactory.decodeStream(it, null, bounds)
                }
            } else if (uriStr.startsWith("file://")) {
                BitmapFactory.decodeFile(Uri.parse(uriStr).path, bounds)
            } else {
                return null
            }
            var sampleSize = 1
            val maxDim = maxOf(bounds.outWidth, bounds.outHeight)
            if (maxDim > 0) {
                while (maxDim / sampleSize > 128) {
                    sampleSize *= 2
                }
            } else {
                sampleSize = 4
            }
            val opts = BitmapFactory.Options().apply { inSampleSize = sampleSize }
            if (uriStr.startsWith("content://")) {
                context.contentResolver.openInputStream(Uri.parse(uriStr))?.use {
                    BitmapFactory.decodeStream(it, null, opts)
                }
            } else {
                BitmapFactory.decodeFile(Uri.parse(uriStr).path, opts)
            }
        } catch (_: Exception) {
            null
        }
    }

    private fun extractDominantColors(bitmap: Bitmap): Triple<String, String, String> {
        if (bitmap.width <= 0 || bitmap.height <= 0) return FALLBACK_ARTWORK_COLORS

        val targetSamples = 1_600
        val stride = sqrt((bitmap.width.toDouble() * bitmap.height.toDouble()) / targetSamples)
            .roundToInt()
            .coerceAtLeast(1)
        val buckets = HashMap<Int, ColorBucket>()
        val allBuckets = HashMap<Int, ColorBucket>()
        var sampledCount = 0
        var totalOpaque = 0

        var y = 0
        while (y < bitmap.height) {
            var x = 0
            while (x < bitmap.width) {
                val pixel = bitmap.getPixel(x, y)
                if (Color.alpha(pixel) >= 128) {
                    val r = Color.red(pixel)
                    val g = Color.green(pixel)
                    val b = Color.blue(pixel)
                    val key = ((r shr 4) shl 8) or ((g shr 4) shl 4) or (b shr 4)
                    allBuckets.getOrPut(key) { ColorBucket() }.add(r, g, b)
                    totalOpaque++
                    val hsv = FloatArray(3)
                    Color.RGBToHSV(r, g, b, hsv)
                    if (hsv[2] >= 0.09f && !(hsv[1] < 0.08f && hsv[2] > 0.94f)) {
                        buckets.getOrPut(key) { ColorBucket() }.add(r, g, b)
                        sampledCount++
                    }
                }
                x += stride
            }
            y += stride
        }

        val activeBuckets = if (sampledCount > 0 && buckets.isNotEmpty()) buckets else allBuckets
        val activeTotal = if (sampledCount > 0 && buckets.isNotEmpty()) sampledCount else totalOpaque
        if (activeTotal == 0 || activeBuckets.isEmpty()) return FALLBACK_ARTWORK_COLORS

        val minimumPopulation = (activeTotal / 160).coerceAtLeast(2)
        val candidates = activeBuckets.values
            .asSequence()
            .filter { it.count >= minimumPopulation }
            .map(::candidateFrom)
            .filter { it.value >= 0.12f }
            .sortedByDescending { it.score }
            .toList()
            .ifEmpty {
                activeBuckets.values
                    .asSequence()
                    .map(::candidateFrom)
                    .sortedByDescending { it.score }
                    .toList()
            }

        val primaryCandidate = candidates.firstOrNull() ?: return FALLBACK_ARTWORK_COLORS
        val secondaryCandidate = candidates.firstOrNull { candidate ->
            candidate !== primaryCandidate && colorsAreDistinct(primaryCandidate.color, candidate.color)
        }

        val primary = normalizeArtworkColor(primaryCandidate.color, fallbackHue = 214f)
        val secondary = normalizeArtworkColor(
            secondaryCandidate?.color ?: deriveCompanionColor(primary),
            fallbackHue = 252f
        )
        val distinctSecondary = if (colorsAreDistinct(primary, secondary)) {
            secondary
        } else {
            deriveCompanionColor(primary)
        }
        val accent = blendColors(primary, distinctSecondary, 0.5f)
        return Triple(colorToHex(primary), colorToHex(distinctSecondary), colorToHex(accent))
    }

    private fun candidateFrom(bucket: ColorBucket): PaletteCandidate {
        val color = Color.rgb(
            (bucket.redTotal / bucket.count).toInt().coerceIn(0, 255),
            (bucket.greenTotal / bucket.count).toInt().coerceIn(0, 255),
            (bucket.blueTotal / bucket.count).toInt().coerceIn(0, 255)
        )
        val hsv = FloatArray(3)
        Color.RGBToHSV(Color.red(color), Color.green(color), Color.blue(color), hsv)
        val score = bucket.count * (0.72f + hsv[1] * 0.28f) * (0.58f + hsv[2] * 0.42f)
        return PaletteCandidate(color, hsv[0], hsv[1], hsv[2], score)
    }

    private fun colorsAreDistinct(first: Int, second: Int): Boolean {
        val firstHsv = FloatArray(3)
        val secondHsv = FloatArray(3)
        Color.RGBToHSV(Color.red(first), Color.green(first), Color.blue(first), firstHsv)
        Color.RGBToHSV(Color.red(second), Color.green(second), Color.blue(second), secondHsv)
        val hueDistance = abs(firstHsv[0] - secondHsv[0]).let { minOf(it, 360f - it) }
        val colorDistance = sqrt(
            ((Color.red(first) - Color.red(second)).toDouble().let { it * it } +
                (Color.green(first) - Color.green(second)).toDouble().let { it * it } +
                (Color.blue(first) - Color.blue(second)).toDouble().let { it * it })
        )
        return colorDistance >= 54.0 &&
            (hueDistance >= 18f || abs(firstHsv[1] - secondHsv[1]) >= 0.18f || abs(firstHsv[2] - secondHsv[2]) >= 0.16f)
    }

    private fun normalizeArtworkColor(color: Int, fallbackHue: Float): Int {
        val hsv = FloatArray(3)
        Color.RGBToHSV(Color.red(color), Color.green(color), Color.blue(color), hsv)
        if (hsv[1] < 0.14f) {
            hsv[0] = fallbackHue
            hsv[1] = 0.28f
        } else {
            hsv[1] = hsv[1].coerceIn(0.22f, 0.82f)
        }
        hsv[2] = hsv[2].coerceIn(0.28f, 0.72f)
        return Color.HSVToColor(hsv)
    }

    private fun deriveCompanionColor(primary: Int): Int {
        val hsv = FloatArray(3)
        Color.RGBToHSV(Color.red(primary), Color.green(primary), Color.blue(primary), hsv)
        hsv[0] = (hsv[0] + 34f) % 360f
        hsv[1] = (hsv[1] * 0.88f + 0.08f).coerceIn(0.26f, 0.76f)
        hsv[2] = (hsv[2] * 0.84f).coerceIn(0.30f, 0.64f)
        return Color.HSVToColor(hsv)
    }

    private fun blendColors(first: Int, second: Int, amount: Float): Int {
        val t = amount.coerceIn(0f, 1f)
        return Color.rgb(
            (Color.red(first) + (Color.red(second) - Color.red(first)) * t).roundToInt(),
            (Color.green(first) + (Color.green(second) - Color.green(first)) * t).roundToInt(),
            (Color.blue(first) + (Color.blue(second) - Color.blue(first)) * t).roundToInt()
        )
    }

    private fun colorToHex(color: Int): String = String.format(
        "#%02X%02X%02X",
        Color.red(color),
        Color.green(color),
        Color.blue(color)
    )

    private data class ArtworkResolution(
        val uri: String?,
        val colors: Triple<String, String, String>?
    )

    private data class ColorBucket(
        var count: Int = 0,
        var redTotal: Long = 0,
        var greenTotal: Long = 0,
        var blueTotal: Long = 0
    ) {
        fun add(red: Int, green: Int, blue: Int) {
            count++
            redTotal += red
            greenTotal += green
            blueTotal += blue
        }
    }

    private data class PaletteCandidate(
        val color: Int,
        val hue: Float,
        val saturation: Float,
        val value: Float,
        val score: Float
    )

    companion object {
        private const val MAX_ARTWORK_CACHE_ENTRIES = 24
        private val FALLBACK_ARTWORK_COLORS = Triple("#07549B", "#2685D2", "#156BAE")

        @Volatile
        private var INSTANCE: MediaSessionTracker? = null

        fun getInstance(context: Context): MediaSessionTracker {
            return INSTANCE ?: synchronized(this) {
                INSTANCE ?: MediaSessionTracker(context.applicationContext).also { INSTANCE = it }
            }
        }
    }
}

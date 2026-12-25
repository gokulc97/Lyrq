package com.lyrq.native

import android.Manifest
import android.app.Activity
import android.app.NotificationManager
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.content.pm.ActivityInfo
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import android.os.PowerManager
import android.provider.Settings
import android.view.WindowManager
import androidx.core.content.ContextCompat
import com.facebook.react.bridge.*
import com.facebook.react.modules.core.DeviceEventManagerModule
import java.util.concurrent.Executors

class LyrqNativeModule(private val reactContext: ReactApplicationContext) :
    ReactContextBaseJavaModule(reactContext), LifecycleEventListener, ActivityEventListener {

    private val mediaTracker = MediaSessionTracker.getInstance(reactContext)
    private val audioMonitor = AudioOutputMonitor.getInstance(reactContext)
    private val lyricsStorage = LyricsFileStorageManager(reactContext)
    private val fontStorage = CustomFontStorageManager(reactContext)
    private val localAudio = LocalAudioEngine(reactContext)
    private val ioExecutor = Executors.newSingleThreadExecutor()

    private var pendingSafExportPromise: Promise? = null
    private var pendingSafExportContent: String? = null
    private var pendingSafImportPromise: Promise? = null
    private var pendingSafAudioPromise: Promise? = null
    private var pendingFontPickPromise: Promise? = null
    private var pendingFontPickName: String = ""

    override fun getName(): String = "LyrqNative"

    // Safe-area insets alone cannot distinguish a centered camera from a wide notch.
    @ReactMethod
    fun getPlayerCutout(promise: Promise) {
        val activity = reactContext.currentActivity
        if (activity == null || Build.VERSION.SDK_INT < Build.VERSION_CODES.P) {
            promise.resolve(null)
            return
        }
        activity.runOnUiThread {
            val view = activity.window.decorView
            val rect = view.rootWindowInsets?.displayCutout?.boundingRects?.singleOrNull()
            if (rect == null) {
                promise.resolve(null)
                return@runOnUiThread
            }
            val density = view.resources.displayMetrics.density.toDouble()
            promise.resolve(Arguments.createMap().apply {
                putDouble("width", view.width / density)
                putDouble("height", view.height / density)
                putDouble("left", rect.left / density)
                putDouble("right", rect.right / density)
                putDouble("top", rect.top / density)
                putDouble("bottom", rect.bottom / density)
            })
        }
    }

    init {
        reactContext.addLifecycleEventListener(this)
        reactContext.addActivityEventListener(this)
    }

    @ReactMethod
    fun addListener(eventName: String) {
        // Required for NativeEventEmitter
    }

    @ReactMethod
    fun removeListeners(count: Int) {
        // Required for NativeEventEmitter
    }

    @ReactMethod
    fun startMonitoring(promise: Promise) {
        try {
            mediaTracker.onSessionChanged = { payload ->
                emitEvent("MusicSessionChanged", payload?.toWritableMap())
            }
            mediaTracker.startTracking()

            audioMonitor.onAudioOutputChanged = { payload ->
                emitEvent("AudioOutputChanged", payload.toWritableMap())
            }
            audioMonitor.start()

            if (!LyrqLyricsService.isRunning) {
                try {
                    ContextCompat.startForegroundService(
                        reactContext,
                        Intent(reactContext, LyrqLyricsService::class.java)
                    )
                } catch (_: Exception) {
                }
            }
            promise.resolve(true)
        } catch (e: Exception) {
            promise.reject("START_MONITORING_ERROR", e.message, e)
        }
    }

    @ReactMethod
    fun stopMonitoring(promise: Promise) {
        try {
            if (!LyrqLyricsService.isRunning) {
                mediaTracker.stopTracking()
                audioMonitor.stop()
            }
            promise.resolve(true)
        } catch (e: Exception) {
            promise.reject("STOP_MONITORING_ERROR", e.message, e)
        }
    }

    @ReactMethod
    fun getCurrentMusicSession(promise: Promise) {
        mediaTracker.refreshActiveSessions()
        val payload = mediaTracker.getCurrentPayload()
        promise.resolve(payload?.toWritableMap())
    }

    // Read the selected controller only. Refreshing the session list would also
    // publish an event, which can race a newer seek or a different song.
    @ReactMethod
    fun readPlaybackSnapshot(promise: Promise) {
        try {
            promise.resolve(mediaTracker.getCurrentPayload()?.toWritableMap())
        } catch (error: Exception) {
            promise.reject("PLAYBACK_SNAPSHOT_ERROR", error)
        }
    }

    @ReactMethod
    fun getAudioOutput(promise: Promise) {
        val route = audioMonitor.getCurrentRoute()
        promise.resolve(route.toWritableMap())
    }

    @ReactMethod
    fun getPermissionStatus(promise: Promise) {
        val enabledListeners = Settings.Secure.getString(
            reactContext.contentResolver,
            "enabled_notification_listeners"
        ) ?: ""
        val listenerComponent = ComponentName(reactContext, LyrqNotificationListenerService::class.java)
        val hasNotificationAccess = enabledListeners.contains(listenerComponent.flattenToString())

        val hasPostNotifications = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            ContextCompat.checkSelfPermission(
                reactContext, Manifest.permission.POST_NOTIFICATIONS
            ) == PackageManager.PERMISSION_GRANTED
        } else true

        val hasBluetoothConnect = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            ContextCompat.checkSelfPermission(
                reactContext, Manifest.permission.BLUETOOTH_CONNECT
            ) == PackageManager.PERMISSION_GRANTED
        } else true

        val pm = reactContext.getSystemService(Context.POWER_SERVICE) as? PowerManager
        val ignoringBatteryOpt = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            pm?.isIgnoringBatteryOptimizations(reactContext.packageName) ?: false
        } else true

        val canDrawOverlays = Settings.canDrawOverlays(reactContext)

        val nm = reactContext.getSystemService(Context.NOTIFICATION_SERVICE) as? NotificationManager
        val canUseFullScreenIntent = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) {
            nm?.canUseFullScreenIntent() ?: false
        } else true

        val map = Arguments.createMap().apply {
            putBoolean("notificationListener", hasNotificationAccess)
            putBoolean("listenerConnected", LyrqNotificationListenerService.isConnected())
            putBoolean("postNotifications", hasPostNotifications)
            putBoolean("bluetoothConnect", hasBluetoothConnect)
            putBoolean("batteryOptimizationExempt", ignoringBatteryOpt)
            putBoolean("overlayPermission", canDrawOverlays)
            putBoolean("fullScreenIntent", canUseFullScreenIntent)
        }
        promise.resolve(map)
    }

    @ReactMethod
    fun getServiceDiagnostics(promise: Promise) {
        val session = mediaTracker.getCurrentPayload()
        val lock = LyrqLyricsService.lastLockState
        val logs = Arguments.createArray().apply {
            pushString("Service running: ${LyrqLyricsService.isRunning}")
            pushString("Overlay running: ${FloatingLyricsOverlayService.isRunning}")
            pushString("Widgets active: ${LyrqWidgetProvider.getWidgetCount(reactContext)}")
            pushString("Lockscreen visible: ${LockscreenLyricsActivity.isShowing}")
        }
        val map = Arguments.createMap().apply {
            putBoolean("isBackgroundServiceRunning", LyrqLyricsService.isRunning)
            putBoolean("isFloatingOverlayRunning", FloatingLyricsOverlayService.isRunning)
            putInt("activeWidgetCount", LyrqWidgetProvider.getWidgetCount(reactContext))
            putBoolean("isScreenLocked", lock?.isKeyguardLocked ?: false)
            putBoolean("isScreenOn", lock?.isScreenOn ?: true)
            putString("activeMediaApp", session?.appName ?: "None")
            putArray("recentLogs", logs)
        }
        promise.resolve(map)
    }

    @ReactMethod
    fun dispatchMediaAction(action: String, seekPositionMs: Double, promise: Promise) {
        val ok = mediaTracker.dispatchTransportAction(action, seekPositionMs.toLong())
        promise.resolve(ok)
    }

    @ReactMethod
    fun openMusicSourceApp(packageName: String?, promise: Promise) {
        val ok = mediaTracker.openSourceSessionUi(packageName, reactContext.currentActivity)
        promise.resolve(ok)
    }

    @ReactMethod
    fun openNotificationListenerSettings(promise: Promise) {
        val intent = Intent(Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS).apply {
            flags = Intent.FLAG_ACTIVITY_NEW_TASK
        }
        reactContext.startActivity(intent)
        promise.resolve(true)
    }

    @ReactMethod
    fun openBatteryOptimizationSettings(promise: Promise) {
        val intent = Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS).apply {
            data = Uri.parse("package:${reactContext.packageName}")
            flags = Intent.FLAG_ACTIVITY_NEW_TASK
        }
        reactContext.startActivity(intent)
        promise.resolve(true)
    }

    @ReactMethod
    fun openOverlaySettings(promise: Promise) {
        val intent = Intent(Settings.ACTION_MANAGE_OVERLAY_PERMISSION).apply {
            data = Uri.parse("package:${reactContext.packageName}")
            flags = Intent.FLAG_ACTIVITY_NEW_TASK
        }
        reactContext.startActivity(intent)
        promise.resolve(true)
    }

    @ReactMethod
    fun setKeepScreenAwake(keepAwake: Boolean, promise: Promise) {
        val activity = reactContext.currentActivity
        if (activity == null) {
            promise.resolve(false)
            return
        }
        activity.runOnUiThread {
            if (keepAwake) {
                activity.window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
            } else {
                activity.window.clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
            }
            promise.resolve(true)
        }
    }

    @ReactMethod
    fun setAutoRotate(autoRotate: Boolean, promise: Promise) {
        val activity = reactContext.currentActivity
        if (activity == null) {
            promise.resolve(false)
            return
        }
        activity.runOnUiThread {
            activity.requestedOrientation = if (autoRotate) {
                ActivityInfo.SCREEN_ORIENTATION_UNSPECIFIED
            } else {
                ActivityInfo.SCREEN_ORIENTATION_PORTRAIT
            }
            promise.resolve(true)
        }
    }

    @ReactMethod
    fun setForegroundServiceEnabled(enabled: Boolean, promise: Promise) {
        val intent = Intent(reactContext, LyrqLyricsService::class.java)
        try {
            if (enabled) {
                ContextCompat.startForegroundService(reactContext, intent)
            } else {
                reactContext.stopService(intent)
            }
            promise.resolve(true)
        } catch (e: Exception) {
            promise.resolve(false)
        }
    }

    @ReactMethod
    fun setActiveLyricsPayload(payloadJson: String?, promise: Promise) {
        LyricsSyncStateManager.setPayloadJson(payloadJson)
        LyrqLyricsService.triggerImmediateRefresh(reactContext)
        promise.resolve(true)
    }

    @ReactMethod
    fun syncSurfaceConfig(configJson: String, promise: Promise) {
        LyricsSurfacePreferences.saveConfigJson(reactContext, configJson)
        val prefs = LyricsSurfacePreferences.load(reactContext)
        val session = mediaTracker.getCurrentPayload()

        if (prefs.floatingEnabled && Settings.canDrawOverlays(reactContext) &&
            (session?.isPlaying == true || (!prefs.floatingOnlyWhilePlaying && session != null))
        ) {
            try {
                reactContext.startService(Intent(reactContext, FloatingLyricsOverlayService::class.java))
            } catch (_: Exception) {}
        } else if (FloatingLyricsOverlayService.isRunning) {
            try {
                reactContext.stopService(Intent(reactContext, FloatingLyricsOverlayService::class.java))
            } catch (_: Exception) {}
        }

        LyrqLyricsService.triggerImmediateRefresh(reactContext)
        promise.resolve(true)
    }

    @ReactMethod
    fun openLockscreenLyricsPreview(promise: Promise) {
        LockscreenLyricsActivity.launch(reactContext, previewMode = true)
        promise.resolve(true)
    }

    @ReactMethod
    fun refreshWidgets(promise: Promise) {
        LyrqWidgetProvider.updateAllWidgets(reactContext)
        promise.resolve(true)
    }

    @ReactMethod
    fun importCustomFontWithSaf(displayName: String, promise: Promise) {
        val activity = reactContext.currentActivity
        if (activity == null) {
            promise.reject("NO_ACTIVITY", "No active Activity for font picker")
            return
        }
        pendingFontPickPromise = promise
        pendingFontPickName = displayName
        val intent = Intent(Intent.ACTION_OPEN_DOCUMENT).apply {
            addCategory(Intent.CATEGORY_OPENABLE)
            type = "*/*"
            putExtra(
                Intent.EXTRA_MIME_TYPES,
                arrayOf("font/ttf", "font/otf", "application/x-font-ttf", "application/x-font-opentype", "application/octet-stream")
            )
        }
        activity.startActivityForResult(intent, REQ_SAF_FONT)
    }

    @ReactMethod
    fun listCustomFonts(promise: Promise) {
        ioExecutor.execute {
            try {
                promise.resolve(fontStorage.listFonts())
            } catch (e: Exception) {
                promise.reject("LIST_FONTS_ERROR", e.message, e)
            }
        }
    }

    @ReactMethod
    fun deleteCustomFont(fontId: String, promise: Promise) {
        ioExecutor.execute {
            try {
                promise.resolve(fontStorage.deleteFont(fontId))
            } catch (e: Exception) {
                promise.reject("DELETE_FONT_ERROR", e.message, e)
            }
        }
    }

    @ReactMethod
    fun saveLyricsJson(
        category: String,
        artist: String,
        songTitle: String,
        customFilename: String?,
        jsonContent: String,
        promise: Promise
    ) {
        ioExecutor.execute {
            try {
                promise.resolve(lyricsStorage.saveLyricsJson(category, artist, songTitle, customFilename, jsonContent))
            } catch (e: Exception) {
                promise.reject("SAVE_LYRICS_ERROR", e.message, e)
            }
        }
    }

    @ReactMethod
    fun saveSourceFile(
        category: String,
        artist: String,
        songTitle: String,
        sourceFilename: String,
        rawContent: String,
        promise: Promise
    ) {
        ioExecutor.execute {
            try {
                promise.resolve(lyricsStorage.saveSourceFile(category, artist, songTitle, sourceFilename, rawContent))
            } catch (e: Exception) {
                promise.reject("SAVE_SOURCE_ERROR", e.message, e)
            }
        }
    }

    @ReactMethod
    fun checkLyricsFileExists(
        category: String,
        artist: String,
        songTitle: String,
        customFilename: String?,
        promise: Promise
    ) {
        ioExecutor.execute {
            promise.resolve(lyricsStorage.checkFileExists(category, artist, songTitle, customFilename))
        }
    }

    @ReactMethod
    fun listLocalLyrics(promise: Promise) {
        ioExecutor.execute {
            try {
                promise.resolve(lyricsStorage.listAllLyricsFiles())
            } catch (e: Exception) {
                promise.reject("LIST_LYRICS_ERROR", e.message, e)
            }
        }
    }

    @ReactMethod
    fun readLyricsJson(filePath: String, promise: Promise) {
        ioExecutor.execute {
            promise.resolve(lyricsStorage.readLyricsJson(filePath))
        }
    }

    @ReactMethod
    fun deleteLyricsJson(filePath: String, promise: Promise) {
        ioExecutor.execute {
            promise.resolve(lyricsStorage.deleteLyricsJson(filePath))
        }
    }

    @ReactMethod
    fun renameLyricsJson(filePath: String, newFilename: String, promise: Promise) {
        ioExecutor.execute {
            promise.resolve(lyricsStorage.renameLyricsJson(filePath, newFilename))
        }
    }

    @ReactMethod
    fun exportLyricsWithSaf(suggestedFilename: String, jsonContent: String, promise: Promise) {
        launchSafExport(suggestedFilename, jsonContent, "application/json", promise)
    }

    @ReactMethod
    fun exportFileWithSaf(
        suggestedFilename: String,
        content: String,
        mimeType: String,
        promise: Promise
    ) {
        launchSafExport(
            suggestedFilename,
            content,
            mimeType.ifBlank { "application/octet-stream" },
            promise
        )
    }

    private fun launchSafExport(
        suggestedFilename: String,
        content: String,
        mimeType: String,
        promise: Promise
    ) {
        val activity = reactContext.currentActivity
        if (activity == null) {
            promise.reject("NO_ACTIVITY", "No active Activity for SAF export")
            return
        }
        pendingSafExportPromise = promise
        pendingSafExportContent = content
        val intent = Intent(Intent.ACTION_CREATE_DOCUMENT).apply {
            addCategory(Intent.CATEGORY_OPENABLE)
            type = mimeType
            putExtra(Intent.EXTRA_TITLE, suggestedFilename)
        }
        activity.startActivityForResult(intent, REQ_SAF_EXPORT)
    }

    @ReactMethod
    fun importLyricsWithSaf(promise: Promise) {
        val activity = reactContext.currentActivity
        if (activity == null) {
            promise.reject("NO_ACTIVITY", "No active Activity for SAF import")
            return
        }
        pendingSafImportPromise = promise
        val intent = Intent(Intent.ACTION_OPEN_DOCUMENT).apply {
            addCategory(Intent.CATEGORY_OPENABLE)
            type = "*/*"
            putExtra(Intent.EXTRA_MIME_TYPES, arrayOf("application/json", "text/plain"))
        }
        activity.startActivityForResult(intent, REQ_SAF_IMPORT)
    }

    @ReactMethod
    fun pickLocalAudioWithSaf(promise: Promise) {
        val activity = reactContext.currentActivity
        if (activity == null) {
            promise.reject("NO_ACTIVITY", "No active Activity for audio picker")
            return
        }
        pendingSafAudioPromise = promise
        val intent = Intent(Intent.ACTION_OPEN_DOCUMENT).apply {
            addCategory(Intent.CATEGORY_OPENABLE)
            type = "audio/*"
        }
        activity.startActivityForResult(intent, REQ_SAF_AUDIO)
    }

    @ReactMethod
    fun localAudioControl(action: String, value: Double, promise: Promise) {
        try {
            promise.resolve(localAudio.control(action, value))
        } catch (e: Exception) {
            promise.reject("LOCAL_AUDIO_ERROR", e.message, e)
        }
    }

    @ReactMethod
    fun getLocalAudioState(promise: Promise) {
        promise.resolve(localAudio.getState())
    }

    override fun onActivityResult(activity: Activity?, requestCode: Int, resultCode: Int, data: Intent?) {
        val uri: Uri? = data?.data
        when (requestCode) {
            REQ_SAF_EXPORT -> {
                val p = pendingSafExportPromise
                val content = pendingSafExportContent
                pendingSafExportPromise = null
                pendingSafExportContent = null
                if (resultCode == Activity.RESULT_OK && uri != null && content != null) {
                    ioExecutor.execute {
                        try {
                            reactContext.contentResolver.openOutputStream(uri)?.use { out ->
                                out.write(content.toByteArray(Charsets.UTF_8))
                            }
                            p?.resolve(uri.toString())
                        } catch (e: Exception) {
                            p?.reject("SAF_EXPORT_WRITE_ERROR", e.message, e)
                        }
                    }
                } else {
                    p?.resolve(null)
                }
            }
            REQ_SAF_IMPORT -> {
                val p = pendingSafImportPromise
                pendingSafImportPromise = null
                if (resultCode == Activity.RESULT_OK && uri != null) {
                    ioExecutor.execute {
                        try {
                            val text = reactContext.contentResolver.openInputStream(uri)?.bufferedReader()?.use { it.readText() }
                            p?.resolve(text)
                        } catch (e: Exception) {
                            p?.reject("SAF_IMPORT_READ_ERROR", e.message, e)
                        }
                    }
                } else {
                    p?.resolve(null)
                }
            }
            REQ_SAF_AUDIO -> {
                val p = pendingSafAudioPromise
                pendingSafAudioPromise = null
                if (resultCode == Activity.RESULT_OK && uri != null) {
                    try {
                        reactContext.contentResolver.takePersistableUriPermission(
                            uri,
                            Intent.FLAG_GRANT_READ_URI_PERMISSION
                        )
                    } catch (_: Exception) {
                    }
                    ioExecutor.execute {
                        try {
                            p?.resolve(localAudio.loadAudio(uri.toString()))
                        } catch (e: Exception) {
                            p?.reject("AUDIO_LOAD_ERROR", e.message, e)
                        }
                    }
                } else {
                    p?.resolve(null)
                }
            }
            REQ_SAF_FONT -> {
                val p = pendingFontPickPromise
                val name = pendingFontPickName
                pendingFontPickPromise = null
                pendingFontPickName = ""
                if (resultCode == Activity.RESULT_OK && uri != null) {
                    ioExecutor.execute {
                        try {
                            p?.resolve(fontStorage.importFontFromUri(uri, name))
                        } catch (e: Exception) {
                            p?.reject("FONT_IMPORT_ERROR", e.message, e)
                        }
                    }
                } else {
                    p?.resolve(null)
                }
            }
        }
    }

    @ReactMethod
    fun consumeLyricsRequest(promise: Promise) {
        reactContext.runOnUiQueueThread {
            val activity = reactContext.currentActivity as? com.lyrq.MainActivity
            promise.resolve(activity?.consumeLyricsRequest() == true)
        }
    }

    override fun onNewIntent(intent: Intent?) {
        if (com.lyrq.MainActivity.requestsLyrics(intent)) emitEvent("OpenExpandedLyrics", null)
    }

    override fun onHostResume() {
        if (com.lyrq.MainActivity.requestsLyrics(reactContext.currentActivity?.intent)) {
            emitEvent("OpenExpandedLyrics", null)
        }
        mediaTracker.refreshActiveSessions()
    }

    override fun onHostPause() = Unit

    override fun onHostDestroy() = Unit

    private fun emitEvent(eventName: String, params: WritableMap?) {
        if (!reactContext.hasActiveReactInstance()) return
        reactContext
            .getJSModule(DeviceEventManagerModule.RCTDeviceEventEmitter::class.java)
            .emit(eventName, params)
    }

    companion object {
        private const val REQ_SAF_EXPORT = 7101
        private const val REQ_SAF_IMPORT = 7102
        private const val REQ_SAF_AUDIO = 7103
        private const val REQ_SAF_FONT = 7104
    }
}

package com.lyrq.native

import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.os.Build
import android.os.Handler
import android.os.IBinder
import android.os.Looper
import android.provider.Settings
import androidx.core.app.ServiceCompat
import com.lyrq.native.models.MusicSessionPayload

/**
 * Foreground Service keeping Lyrq's external lyric surfaces synchronized while audio plays:
 * - Notification Panel Lyrics
 * - Home Screen AppWidget
 * - Lockscreen Lyrics (when screen wakes while locked)
 * - Floating Lyrics Pill Overlay (SYSTEM_ALERT_WINDOW)
 */
class LyrqLyricsService : Service() {

    private val mainHandler = Handler(Looper.getMainLooper())
    private var screenLockMonitor: ScreenLockMonitor? = null
    private var lastRenderedLineIndex: Int = -999
    private var lastInterlude = false
    private var lastRenderedTrack: String = ""

    private val syncTicker = object : Runnable {
        override fun run() {
            val session = MediaSessionTracker.getInstance(applicationContext).getCurrentPayload()
            val prefs = LyricsSurfacePreferences.load(applicationContext)

            if (session?.isPlaying == true) {
                val snapshot = LyricsSyncStateManager.getCurrentSnapshot(session, prefs.lyricsSyncOffsetMs)
                val trackKey = "${session.artist}::${session.title}"
                val lineChanged = snapshot.activeLineIndex != lastRenderedLineIndex || trackKey != lastRenderedTrack

                if (lineChanged || snapshot.interlude != lastInterlude) {
                    lastInterlude = snapshot.interlude
                    lastRenderedLineIndex = snapshot.activeLineIndex
                    lastRenderedTrack = trackKey
                    if (prefs.notificationEnabled) {
                        LyricsNotificationManager.updateNotification(applicationContext, session)
                    }
                    if (prefs.widgetEnabled && LyrqWidgetProvider.getWidgetCount(applicationContext) > 0) {
                        LyrqWidgetProvider.updateAllWidgets(applicationContext)
                    }
                }
                mainHandler.postDelayed(this, 260L)
            }
        }
    }

    override fun onCreate() {
        super.onCreate()
        isRunning = true
        val tracker = MediaSessionTracker.getInstance(applicationContext)
        val initial = tracker.getCurrentPayload()
        ServiceCompat.startForeground(
            this,
            LyricsNotificationManager.NOTIFICATION_ID,
            LyricsNotificationManager.buildNotification(applicationContext, initial),
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) {
                ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE
            } else {
                0
            }
        )

        tracker.onSurfaceSessionChanged = { session ->
            handleSessionUpdate(session)
        }
        tracker.startTracking()
        AudioOutputMonitor.getInstance(applicationContext).start()

        val lockMonitor = ScreenLockMonitor(applicationContext) { lock ->
            lastLockState = lock
            val prefs = LyricsSurfacePreferences.load(applicationContext)
            val session = tracker.getCurrentPayload()
            if (
                lock.isScreenOn &&
                lock.isKeyguardLocked &&
                prefs.lockscreenEnabled &&
                prefs.lockscreenAutoShowOnLock &&
                (session?.isPlaying == true || !prefs.lockscreenOnlyWhilePlaying) &&
                !LockscreenLyricsActivity.isShowing
            ) {
                LockscreenLyricsActivity.launch(applicationContext, previewMode = false)
            }
        }
        lockMonitor.start()
        screenLockMonitor = lockMonitor
        lastLockState = lockMonitor.readCurrentLockState()

        handleSessionUpdate(initial)
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        val session = MediaSessionTracker.getInstance(applicationContext).getCurrentPayload()
        handleSessionUpdate(session)
        return START_STICKY
    }

    override fun onDestroy() {
        isRunning = false
        mainHandler.removeCallbacks(syncTicker)
        screenLockMonitor?.stop()
        screenLockMonitor = null
        MediaSessionTracker.getInstance(applicationContext).onSurfaceSessionChanged = null
        try {
            stopService(Intent(this, FloatingLyricsOverlayService::class.java))
        } catch (_: Exception) {
        }
        super.onDestroy()
    }

    override fun onBind(intent: Intent?): IBinder? = null

    private fun handleSessionUpdate(session: MusicSessionPayload?) {
        val prefs = LyricsSurfacePreferences.load(applicationContext)
        val snapshot = LyricsSyncStateManager.getCurrentSnapshot(session, prefs.lyricsSyncOffsetMs)
        lastRenderedLineIndex = snapshot.activeLineIndex
        lastInterlude = snapshot.interlude
        lastRenderedTrack = "${session?.artist}::${session?.title}"

        LyricsNotificationManager.updateNotification(applicationContext, session)
        if (LyrqWidgetProvider.getWidgetCount(applicationContext) > 0) {
            LyrqWidgetProvider.updateAllWidgets(applicationContext)
        }

        val shouldRunOverlay = prefs.floatingEnabled &&
            Settings.canDrawOverlays(applicationContext) &&
            (session?.isPlaying == true || (!prefs.floatingOnlyWhilePlaying && session != null))

        if (shouldRunOverlay) {
            val intent = Intent(applicationContext, FloatingLyricsOverlayService::class.java)
            try { startService(intent) } catch (_: Exception) {}
        } else if (FloatingLyricsOverlayService.isRunning) {
            try { stopService(Intent(applicationContext, FloatingLyricsOverlayService::class.java)) } catch (_: Exception) {}
        }

        mainHandler.removeCallbacks(syncTicker)
        if (session?.isPlaying == true) {
            mainHandler.postDelayed(syncTicker, 260L)
        }
    }

    companion object {
        @Volatile
        var isRunning: Boolean = false
            private set

        @Volatile
        var lastLockState: com.lyrq.native.models.ScreenLockPayload? = null
            private set

        fun triggerImmediateRefresh(context: Context) {
            val app = context.applicationContext
            val session = MediaSessionTracker.getInstance(app).getCurrentPayload()
            LyricsNotificationManager.updateNotification(app, session)
            LyrqWidgetProvider.updateAllWidgets(app)
        }
    }
}

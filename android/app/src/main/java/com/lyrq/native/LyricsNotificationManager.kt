package com.lyrq.native

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.os.Build
import android.view.View
import android.widget.RemoteViews
import androidx.core.app.NotificationCompat
import com.lyrq.MainActivity
import com.lyrq.R
import com.lyrq.native.models.MusicSessionPayload

object LyricsNotificationManager {

    const val CHANNEL_ID = "lyrq_live_lyrics"
    const val NOTIFICATION_ID = 5101

    fun ensureChannel(context: Context) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            val nm = context.getSystemService(Context.NOTIFICATION_SERVICE) as? NotificationManager ?: return
            if (nm.getNotificationChannel(CHANNEL_ID) == null) {
                val ch = NotificationChannel(
                    CHANNEL_ID,
                    "Lyrq Live Lyrics",
                    NotificationManager.IMPORTANCE_LOW
                ).apply {
                    description = "Shows synchronized lyrics in the notification panel while audio is playing"
                    setShowBadge(false)
                }
                nm.createNotificationChannel(ch)
            }
        }
    }

    fun buildNotification(context: Context, session: MusicSessionPayload?): Notification {
        ensureChannel(context)
        val prefs = LyricsSurfacePreferences.load(context)

        val openIntent = Intent(context, MainActivity::class.java).apply {
            flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP
            putExtra("lyrq_route", "FullScreenLyrics")
        }
        val openPending = PendingIntent.getActivity(
            context,
            3101,
            openIntent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )

        val activeSession = if (
            prefs.notificationEnabled &&
            session != null &&
            (session.isPlaying || !prefs.notificationOnlyWhilePlaying)
        ) {
            session
        } else {
            null
        }

        if (activeSession == null) {
            return NotificationCompat.Builder(context, CHANNEL_ID)
                .setSmallIcon(R.drawable.ic_lyrq_note)
                .setContentTitle("Lyrq Lyrics Listener")
                .setContentText("Waiting for music playback")
                .setOngoing(true)
                .setSilent(true)
                .setContentIntent(openPending)
                .build()
        }

        val snapshot = LyricsSyncStateManager.getCurrentSnapshot(activeSession, prefs.lyricsSyncOffsetMs)
        val bmp = LyricsBitmapRenderer.renderNotificationBitmap(
            context = context,
            snapshot = snapshot,
            prefs = prefs,
            accentHex = activeSession.artworkAccentColor ?: activeSession.artworkSecondaryColor
        )

        val remoteViews = RemoteViews(context.packageName, R.layout.lyrq_notification_lyrics)
        remoteViews.setImageViewBitmap(R.id.lyrq_notif_bitmap, bmp)
        remoteViews.setContentDescription(R.id.lyrq_notif_bitmap, snapshot.activeLine)
        val small = RemoteViews(context.packageName, R.layout.lyrq_notification_compact)
        small.setImageViewBitmap(R.id.lyrq_notif_bitmap, LyricsBitmapRenderer.renderNotificationBitmap(
            context, snapshot, prefs, activeSession.artworkAccentColor, compact = true
        ))
        small.setContentDescription(R.id.lyrq_notif_bitmap, snapshot.activeLine)

        if (prefs.notificationShowPlaybackControls) {
            remoteViews.setViewVisibility(R.id.lyrq_notif_controls, View.VISIBLE)
            remoteViews.setImageViewResource(
                R.id.lyrq_notif_play_pause,
                if (activeSession.isPlaying) android.R.drawable.ic_media_pause else android.R.drawable.ic_media_play
            )
            remoteViews.setOnClickPendingIntent(
                R.id.lyrq_notif_prev,
                broadcastAction(context, LyrqMediaActionReceiver.ACTION_PREV, 3102)
            )
            remoteViews.setOnClickPendingIntent(
                R.id.lyrq_notif_play_pause,
                broadcastAction(context, LyrqMediaActionReceiver.ACTION_PLAY_PAUSE, 3103)
            )
            remoteViews.setOnClickPendingIntent(
                R.id.lyrq_notif_next,
                broadcastAction(context, LyrqMediaActionReceiver.ACTION_NEXT, 3104)
            )
            // Provide an explicit way to open lyrics when background launches are restricted.
            if (prefs.lockscreenEnabled && (activeSession.isPlaying || !prefs.lockscreenOnlyWhilePlaying)) {
                val lockIntent = Intent(context, LockscreenLyricsActivity::class.java).apply {
                    flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP
                }
                remoteViews.setViewVisibility(R.id.lyrq_notif_lockscreen, View.VISIBLE)
                remoteViews.setOnClickPendingIntent(
                    R.id.lyrq_notif_lockscreen,
                    PendingIntent.getActivity(context, 3105, lockIntent,
                        PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
                )
            } else {
                remoteViews.setViewVisibility(R.id.lyrq_notif_lockscreen, View.GONE)
            }
        } else {
            remoteViews.setViewVisibility(R.id.lyrq_notif_controls, View.GONE)
        }

        return NotificationCompat.Builder(context, CHANNEL_ID)
            .setSmallIcon(R.drawable.ic_lyrq_note)
            .setContentTitle(snapshot.activeLine)
            .setContentText("${snapshot.title} · ${snapshot.artist}")
            .setCustomContentView(small)
            .setOnlyAlertOnce(true)
            .setShowWhen(false)
            .setCustomBigContentView(remoteViews)
            .setStyle(NotificationCompat.DecoratedCustomViewStyle())
            .setOngoing(true)
            .setSilent(true)
            .setContentIntent(openPending)
            .build()
    }

    fun updateNotification(context: Context, session: MusicSessionPayload?) {
        val nm = context.getSystemService(Context.NOTIFICATION_SERVICE) as? NotificationManager ?: return
        nm.notify(NOTIFICATION_ID, buildNotification(context, session))
    }

    private fun broadcastAction(context: Context, actionName: String, reqCode: Int): PendingIntent {
        val intent = Intent(context, LyrqMediaActionReceiver::class.java).apply {
            action = actionName
        }
        return PendingIntent.getBroadcast(
            context,
            reqCode,
            intent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )
    }
}

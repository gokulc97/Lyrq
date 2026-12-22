package com.lyrq.native

import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.widget.RemoteViews
import com.lyrq.MainActivity
import com.lyrq.R

class LyrqWidgetProvider : AppWidgetProvider() {

    override fun onUpdate(
        context: Context,
        appWidgetManager: AppWidgetManager,
        appWidgetIds: IntArray
    ) {
        updateAllWidgets(context)
    }

    companion object {
        fun getWidgetCount(context: Context): Int {
            return try {
                val mgr = AppWidgetManager.getInstance(context)
                val comp = ComponentName(context, LyrqWidgetProvider::class.java)
                mgr.getAppWidgetIds(comp).size
            } catch (_: Exception) {
                0
            }
        }

        fun updateAllWidgets(context: Context) {
            val mgr = AppWidgetManager.getInstance(context)
            val comp = ComponentName(context, LyrqWidgetProvider::class.java)
            val ids = mgr.getAppWidgetIds(comp)
            if (ids.isEmpty()) return

            val prefs = LyricsSurfacePreferences.load(context)
            val session = MediaSessionTracker.getInstance(context).getCurrentPayload()
            val shouldShowLyrics = prefs.widgetEnabled &&
                (session?.isPlaying == true || (!prefs.widgetOnlyWhilePlaying && session != null))

            val snapshot = if (shouldShowLyrics) {
                LyricsSyncStateManager.getCurrentSnapshot(session, prefs.lyricsSyncOffsetMs)
            } else {
                ActiveLyricSnapshot(
                    title = if (prefs.widgetEnabled) "Lyrq" else "Widget Lyrics Off",
                    artist = "",
                    provider = "",
                    syncLevel = "plain",
                    isPlaying = false,
                    positionMs = 0L,
                    activeLineIndex = -1,
                    previousLine = null,
                    activeLine = if (prefs.widgetEnabled) {
                        "Play a song on Spotify, Apple Music, or YouTube"
                    } else {
                        "Enable Home Widget in Lyrq Settings"
                    },
                    nextLine = null,
                    nextLine2 = null,
                    allLines = emptyList()
                )
            }

            val bmp = LyricsBitmapRenderer.renderWidgetBitmap(
                context = context,
                snapshot = snapshot,
                prefs = prefs,
                accentHex = session?.artworkAccentColor ?: session?.artworkSecondaryColor
            )

            val openIntent = Intent(context, MainActivity::class.java).apply {
                flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP
                putExtra("lyrq_route", "FullScreenLyrics")
            }
            val openPending = PendingIntent.getActivity(
                context,
                2101,
                openIntent,
                PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
            )

            val playIntent = Intent(context, LyrqMediaActionReceiver::class.java).apply {
                action = LyrqMediaActionReceiver.ACTION_PLAY_PAUSE
            }
            val playPending = PendingIntent.getBroadcast(
                context,
                2102,
                playIntent,
                PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
            )

            for (appWidgetId in ids) {
                val views = RemoteViews(context.packageName, R.layout.lyrq_widget)
                views.setContentDescription(R.id.lyrq_widget_bitmap, snapshot.activeLine)
                views.setImageViewBitmap(R.id.lyrq_widget_bitmap, bmp)
                views.setImageViewResource(
                    R.id.lyrq_widget_play_pause,
                    if (session?.isPlaying == true) android.R.drawable.ic_media_pause else android.R.drawable.ic_media_play
                )
                views.setOnClickPendingIntent(R.id.lyrq_widget_root, openPending)
                views.setOnClickPendingIntent(R.id.lyrq_widget_play_pause, playPending)
                mgr.updateAppWidget(appWidgetId, views)
            }
        }
    }
}

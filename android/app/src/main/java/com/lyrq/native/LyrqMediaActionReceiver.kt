package com.lyrq.native

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent

class LyrqMediaActionReceiver : BroadcastReceiver() {

    override fun onReceive(context: Context, intent: Intent?) {
        val action = intent?.action ?: return
        val tracker = MediaSessionTracker.getInstance(context)
        when (action) {
            ACTION_PLAY_PAUSE -> tracker.dispatchTransportAction("togglePlayPause")
            ACTION_NEXT -> tracker.dispatchTransportAction("next")
            ACTION_PREV -> tracker.dispatchTransportAction("previous")
        }
        LyrqLyricsService.triggerImmediateRefresh(context)
    }

    companion object {
        const val ACTION_PLAY_PAUSE = "com.lyrq.ACTION_PLAY_PAUSE"
        const val ACTION_NEXT = "com.lyrq.ACTION_NEXT"
        const val ACTION_PREV = "com.lyrq.ACTION_PREV"
    }
}

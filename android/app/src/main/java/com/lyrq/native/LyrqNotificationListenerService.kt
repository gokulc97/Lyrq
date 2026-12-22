package com.lyrq.native

import android.content.ComponentName
import android.os.Handler
import android.os.Looper
import android.service.notification.NotificationListenerService
import android.service.notification.StatusBarNotification

class LyrqNotificationListenerService : NotificationListenerService() {

    private val mainHandler = Handler(Looper.getMainLooper())
    private var pendingRefresh: Runnable? = null

    override fun onListenerConnected() {
        super.onListenerConnected()
        instance = this
        MediaSessionTracker.getInstance(applicationContext).onListenerConnected()
    }

    override fun onListenerDisconnected() {
        super.onListenerDisconnected()
        if (instance === this) {
            instance = null
        }
        MediaSessionTracker.getInstance(applicationContext).onListenerDisconnected()
        requestRebind(ComponentName(this, LyrqNotificationListenerService::class.java))
    }

    override fun onNotificationPosted(sbn: StatusBarNotification?) {
        if (sbn?.packageName != packageName) scheduleDebouncedRefresh()
    }

    override fun onNotificationRemoved(sbn: StatusBarNotification?) {
        if (sbn?.packageName != packageName) scheduleDebouncedRefresh()
    }

    private fun scheduleDebouncedRefresh() {
        pendingRefresh?.let { mainHandler.removeCallbacks(it) }
        val task = Runnable {
            MediaSessionTracker.getInstance(applicationContext).refreshActiveSessions()
        }
        pendingRefresh = task
        mainHandler.postDelayed(task, 250L)
    }

    companion object {
        @Volatile
        var instance: LyrqNotificationListenerService? = null
            private set

        fun isConnected(): Boolean = instance != null
    }
}

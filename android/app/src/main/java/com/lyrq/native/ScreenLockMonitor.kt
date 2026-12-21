package com.lyrq.native

import android.app.KeyguardManager
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.os.Build
import android.os.PowerManager
import androidx.core.content.ContextCompat
import com.lyrq.native.models.ScreenLockPayload

class ScreenLockMonitor(
    private val context: Context,
    private val onLockStateChanged: (ScreenLockPayload) -> Unit
) : BroadcastReceiver() {

    private var isRegistered = false

    fun start() {
        if (!isRegistered) {
            val filter = IntentFilter().apply {
                addAction(Intent.ACTION_SCREEN_OFF)
                addAction(Intent.ACTION_SCREEN_ON)
                addAction(Intent.ACTION_USER_PRESENT)
            }
            ContextCompat.registerReceiver(
                context,
                this,
                filter,
                ContextCompat.RECEIVER_EXPORTED
            )
            isRegistered = true
        }
        onLockStateChanged(readCurrentLockState())
    }

    fun stop() {
        if (isRegistered) {
            try {
                context.unregisterReceiver(this)
            } catch (_: Exception) {
            }
            isRegistered = false
        }
    }

    override fun onReceive(context: Context, intent: Intent?) {
        onLockStateChanged(readCurrentLockState())
    }

    fun readCurrentLockState(): ScreenLockPayload {
        val pm = context.getSystemService(Context.POWER_SERVICE) as? PowerManager
        val km = context.getSystemService(Context.KEYGUARD_SERVICE) as? KeyguardManager

        val isScreenOn = pm?.isInteractive ?: true
        val isKeyguardLocked = km?.isKeyguardLocked ?: false
        val isDeviceSecurelyLocked = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.LOLLIPOP_MR1) {
            km?.isDeviceLocked ?: isKeyguardLocked
        } else {
            isKeyguardLocked
        }

        val label = when {
            !isScreenOn && (isKeyguardLocked || isDeviceSecurelyLocked) -> "screen_off_locked"
            !isScreenOn -> "screen_off_unlocked"
            isKeyguardLocked -> "lock_screen"
            else -> "unlocked"
        }

        return ScreenLockPayload(
            isScreenOn = isScreenOn,
            isKeyguardLocked = isKeyguardLocked || isDeviceSecurelyLocked,
            isDeviceSecurelyLocked = isDeviceSecurelyLocked,
            lockStateLabel = label
        )
    }
}

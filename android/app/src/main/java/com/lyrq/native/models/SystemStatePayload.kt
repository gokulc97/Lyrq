package com.lyrq.native.models

import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.WritableMap

data class ScreenLockPayload(
    val isScreenOn: Boolean,
    val isKeyguardLocked: Boolean,
    val isDeviceSecurelyLocked: Boolean,
    val lockStateLabel: String
)

data class AudioOutputPayload(
    val category: String,
    val deviceName: String,
    val isExternal: Boolean,
    val connectionType: String,
    val bluetoothCodec: String?,
    val codecStateLabel: String,
    val sampleRateHz: Int?,
    val bitsPerSample: Int?,
    val channelMode: String?,
    val maxSupportedSampleRateHz: Int?,
    val isLossyBluetooth: Boolean,
    val transferBitrateNote: String
) {
    fun toWritableMap(): WritableMap = Arguments.createMap().apply {
        putString("category", category)
        putString("deviceName", deviceName)
        putBoolean("isExternal", isExternal)
        putString("connectionType", connectionType)
        putString("bluetoothCodec", bluetoothCodec)
        putString("codecStateLabel", codecStateLabel)
        if (sampleRateHz != null) putInt("sampleRateHz", sampleRateHz) else putNull("sampleRateHz")
        if (bitsPerSample != null) putInt("bitsPerSample", bitsPerSample) else putNull("bitsPerSample")
        putString("channelMode", channelMode)
        if (maxSupportedSampleRateHz != null) putInt("maxSupportedSampleRateHz", maxSupportedSampleRateHz) else putNull("maxSupportedSampleRateHz")
        putBoolean("isLossyBluetooth", isLossyBluetooth)
        putString("transferBitrateNote", transferBitrateNote)
    }
}

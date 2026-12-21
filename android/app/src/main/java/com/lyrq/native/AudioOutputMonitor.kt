package com.lyrq.native

import android.Manifest
import android.bluetooth.BluetoothA2dp
import android.bluetooth.BluetoothAdapter
import android.bluetooth.BluetoothDevice
import android.bluetooth.BluetoothManager
import android.bluetooth.BluetoothProfile
import android.content.Context
import android.content.pm.PackageManager
import android.media.AudioAttributes
import android.media.AudioDeviceCallback
import android.media.AudioDeviceInfo
import android.media.AudioFormat
import android.media.AudioManager
import android.os.Build
import android.os.Handler
import android.os.Looper
import androidx.core.content.ContextCompat
import com.lyrq.native.models.AudioOutputPayload

class AudioOutputMonitor private constructor(private val context: Context) {

    private val audioManager = context.getSystemService(Context.AUDIO_SERVICE) as? AudioManager
    private val mainHandler = Handler(Looper.getMainLooper())
    private var isRegistered = false
    private var lastPayload: AudioOutputPayload? = null

    @Volatile
    private var bluetoothA2dp: BluetoothA2dp? = null
    private var a2dpListenerRegistered = false

    var onAudioOutputChanged: ((AudioOutputPayload) -> Unit)? = null

    private val deviceCallback = object : AudioDeviceCallback() {
        override fun onAudioDevicesAdded(addedDevices: Array<out AudioDeviceInfo>?) {
            emitCurrentRoute()
        }

        override fun onAudioDevicesRemoved(removedDevices: Array<out AudioDeviceInfo>?) {
            emitCurrentRoute()
        }
    }

    private val a2dpServiceListener = object : BluetoothProfile.ServiceListener {
        override fun onServiceConnected(profile: Int, proxy: BluetoothProfile?) {
            if (profile == BluetoothProfile.A2DP && proxy is BluetoothA2dp) {
                bluetoothA2dp = proxy
                emitCurrentRoute()
            }
        }

        override fun onServiceDisconnected(profile: Int) {
            if (profile == BluetoothProfile.A2DP) {
                bluetoothA2dp = null
                emitCurrentRoute()
            }
        }
    }

    fun start() {
        if (!isRegistered) {
            audioManager?.registerAudioDeviceCallback(deviceCallback, mainHandler)
            isRegistered = true
        }
        initBluetoothA2dpProxy()
        emitCurrentRoute()
    }

    fun stop() {
        if (isRegistered) {
            try {
                audioManager?.unregisterAudioDeviceCallback(deviceCallback)
            } catch (_: Exception) {
            }
            isRegistered = false
        }
    }

    private fun initBluetoothA2dpProxy() {
        if (a2dpListenerRegistered) return
        try {
            val bm = context.getSystemService(Context.BLUETOOTH_SERVICE) as? BluetoothManager
            val adapter: BluetoothAdapter? = bm?.adapter
            if (adapter != null && adapter.isEnabled) {
                adapter.getProfileProxy(context, a2dpServiceListener, BluetoothProfile.A2DP)
                a2dpListenerRegistered = true
            }
        } catch (_: Exception) {
        }
    }

    fun getCurrentRoute(): AudioOutputPayload {
        val am = audioManager ?: return unavailablePayload()

        val candidateDevices: List<AudioDeviceInfo> = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            val mediaAttrs = AudioAttributes.Builder()
                .setUsage(AudioAttributes.USAGE_MEDIA)
                .setContentType(AudioAttributes.CONTENT_TYPE_MUSIC)
                .build()
            am.getAudioDevicesForAttributes(mediaAttrs)
        } else {
            am.getDevices(AudioManager.GET_DEVICES_OUTPUTS).toList()
        }

        val resolved = resolveBestDevice(candidateDevices)
        lastPayload = resolved
        return resolved
    }

    private fun emitCurrentRoute() {
        val prev = lastPayload
        val current = getCurrentRoute()
        if (prev != current) {
            onAudioOutputChanged?.invoke(current)
        }
    }

    private fun resolveBestDevice(devices: List<AudioDeviceInfo>): AudioOutputPayload {
        if (devices.isEmpty()) return unavailablePayload()

        val usb = devices.firstOrNull {
            it.type == AudioDeviceInfo.TYPE_USB_DEVICE ||
                it.type == AudioDeviceInfo.TYPE_USB_HEADSET ||
                it.type == AudioDeviceInfo.TYPE_USB_ACCESSORY
        }
        if (usb != null) {
            return buildWiredOrUsbPayload(usb, "usb_dac", "USB DAC", "USB Audio DAC")
        }

        val bt = devices.firstOrNull {
            it.type == AudioDeviceInfo.TYPE_BLUETOOTH_A2DP ||
                (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S &&
                    (it.type == AudioDeviceInfo.TYPE_BLE_HEADSET ||
                        it.type == AudioDeviceInfo.TYPE_BLE_SPEAKER ||
                        it.type == AudioDeviceInfo.TYPE_BLE_BROADCAST))
        }
        if (bt != null) {
            val isSpeaker = Build.VERSION.SDK_INT >= Build.VERSION_CODES.S &&
                bt.type == AudioDeviceInfo.TYPE_BLE_SPEAKER
            return buildBluetoothPayload(bt, if (isSpeaker) "bluetooth_speaker" else "bluetooth_headphones")
        }

        val wired = devices.firstOrNull {
            it.type == AudioDeviceInfo.TYPE_WIRED_HEADPHONES ||
                it.type == AudioDeviceInfo.TYPE_WIRED_HEADSET
        }
        if (wired != null) {
            return buildWiredOrUsbPayload(wired, "wired_headphones", "Wired", "Wired Headphones")
        }

        val external = devices.firstOrNull {
            it.type == AudioDeviceInfo.TYPE_HDMI ||
                it.type == AudioDeviceInfo.TYPE_LINE_ANALOG ||
                it.type == AudioDeviceInfo.TYPE_LINE_DIGITAL ||
                it.type == AudioDeviceInfo.TYPE_AUX_LINE
        }
        if (external != null) {
            return buildWiredOrUsbPayload(external, "external", "External", "External Audio")
        }

        val speaker = devices.firstOrNull { it.type == AudioDeviceInfo.TYPE_BUILTIN_SPEAKER }
        if (speaker != null) {
            val maxSr = speaker.sampleRates.maxOrNull()
            return AudioOutputPayload(
                category = "phone_speaker",
                deviceName = "Phone Speaker",
                isExternal = false,
                connectionType = "Built-in",
                bluetoothCodec = null,
                codecStateLabel = "Native PCM",
                sampleRateHz = maxSr,
                bitsPerSample = maxBitsFromEncodings(speaker.encodings),
                channelMode = if (speaker.channelCounts.any { it >= 2 }) "Stereo" else "Mono",
                maxSupportedSampleRateHz = maxSr,
                isLossyBluetooth = false,
                transferBitrateNote = "Direct internal DAC"
            )
        }

        return unavailablePayload()
    }

    private fun buildWiredOrUsbPayload(
        device: AudioDeviceInfo,
        category: String,
        connectionType: String,
        fallbackName: String
    ): AudioOutputPayload {
        val maxSr = device.sampleRates.maxOrNull()
        val bits = maxBitsFromEncodings(device.encodings)
        val channels = if (device.channelCounts.any { it >= 2 }) "Stereo" else "Mono"
        return AudioOutputPayload(
            category = category,
            deviceName = extractProductName(device, fallbackName),
            isExternal = true,
            connectionType = connectionType,
            bluetoothCodec = null,
            codecStateLabel = "Native PCM",
            sampleRateHz = maxSr,
            bitsPerSample = bits,
            channelMode = channels,
            maxSupportedSampleRateHz = maxSr,
            isLossyBluetooth = false,
            transferBitrateNote = "Live transfer rate unavailable via Android AudioManager"
        )
    }

    private fun buildBluetoothPayload(device: AudioDeviceInfo, category: String): AudioOutputPayload {
        val name = extractProductName(device, "Bluetooth Audio")
        val maxSr = device.sampleRates.maxOrNull()

        var codecName: String? = null
        var codecSr: Int? = null
        var codecBits: Int? = null
        var codecChannels: String? = null
        var codecLabel = "Unavailable"

        val hasBtPerm = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            ContextCompat.checkSelfPermission(context, Manifest.permission.BLUETOOTH_CONNECT) ==
                PackageManager.PERMISSION_GRANTED
        } else {
            true
        }

        if (hasBtPerm && Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            try {
                val a2dp = bluetoothA2dp
                val connected = a2dp?.connectedDevices ?: emptyList()
                val target = connected.firstOrNull { it.name == name } ?: connected.firstOrNull()
                if (a2dp != null && target != null) {
                    val getCodecStatusMethod = BluetoothA2dp::class.java.getMethod(
                        "getCodecStatus",
                        BluetoothDevice::class.java
                    )
                    val status = getCodecStatusMethod.invoke(a2dp, target)
                    val getCodecConfigMethod = status?.javaClass?.getMethod("getCodecConfig")
                    val cfg = getCodecConfigMethod?.invoke(status)
                    if (cfg != null) {
                        val codecType = cfg.javaClass.getMethod("getCodecType").invoke(cfg) as? Int ?: -1
                        val sr = cfg.javaClass.getMethod("getSampleRate").invoke(cfg) as? Int ?: 0
                        val bits = cfg.javaClass.getMethod("getBitsPerSample").invoke(cfg) as? Int ?: 0
                        val ch = cfg.javaClass.getMethod("getChannelMode").invoke(cfg) as? Int ?: 0

                        codecName = mapCodecType(codecType)
                        codecSr = mapSampleRate(sr)
                        codecBits = mapBitsPerSample(bits)
                        codecChannels = if (ch == 1) "Mono" else "Stereo"
                        codecLabel = "Negotiated"
                    }
                }
            } catch (_: SecurityException) {
                codecLabel = "Permission required"
            } catch (_: Exception) {
                codecLabel = "Unavailable (OS restricted)"
            }
        } else if (!hasBtPerm) {
            codecLabel = "Permission required"
        }

        return AudioOutputPayload(
            category = category,
            deviceName = name,
            isExternal = true,
            connectionType = "Bluetooth",
            bluetoothCodec = codecName,
            codecStateLabel = codecLabel,
            sampleRateHz = codecSr ?: maxSr,
            bitsPerSample = codecBits,
            channelMode = codecChannels ?: "Stereo",
            maxSupportedSampleRateHz = maxSr,
            isLossyBluetooth = true,
            transferBitrateNote = "Live Bluetooth transfer KB/s not exposed by Android"
        )
    }

    private fun mapCodecType(type: Int): String = when (type) {
        0 -> "SBC"
        1 -> "AAC"
        2 -> "aptX"
        3 -> "aptX HD"
        4 -> "LDAC"
        5 -> "LC3"
        6 -> "Opus"
        else -> "Bluetooth Codec"
    }

    private fun mapSampleRate(sr: Int): Int? = when (sr) {
        1 -> 44100
        2 -> 48000
        4 -> 88200
        8 -> 96000
        16 -> 176400
        32 -> 192000
        else -> null
    }

    private fun mapBitsPerSample(bits: Int): Int? = when (bits) {
        1 -> 16
        2 -> 24
        4 -> 32
        else -> null
    }

    private fun maxBitsFromEncodings(encodings: IntArray): Int? {
        return when {
            encodings.contains(AudioFormat.ENCODING_PCM_FLOAT) -> 32
            Build.VERSION.SDK_INT >= Build.VERSION_CODES.S &&
                encodings.contains(AudioFormat.ENCODING_PCM_24BIT_PACKED) -> 24
            Build.VERSION.SDK_INT >= Build.VERSION_CODES.S &&
                encodings.contains(AudioFormat.ENCODING_PCM_32BIT) -> 32
            encodings.contains(AudioFormat.ENCODING_PCM_16BIT) -> 16
            else -> null
        }
    }

    private fun extractProductName(info: AudioDeviceInfo, fallback: String): String {
        val raw = info.productName?.toString()?.trim()
        return if (raw.isNullOrBlank()) fallback else raw
    }

    private fun unavailablePayload() = AudioOutputPayload(
        category = "unavailable",
        deviceName = "Audio output unavailable",
        isExternal = false,
        connectionType = "Unavailable",
        bluetoothCodec = null,
        codecStateLabel = "Unavailable",
        sampleRateHz = null,
        bitsPerSample = null,
        channelMode = null,
        maxSupportedSampleRateHz = null,
        isLossyBluetooth = false,
        transferBitrateNote = "Unavailable"
    )

    companion object {
        @Volatile
        private var INSTANCE: AudioOutputMonitor? = null

        fun getInstance(context: Context): AudioOutputMonitor {
            return INSTANCE ?: synchronized(this) {
                INSTANCE ?: AudioOutputMonitor(context.applicationContext).also { INSTANCE = it }
            }
        }
    }
}

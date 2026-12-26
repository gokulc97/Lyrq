package com.lyrq.native

import android.app.Service
import android.content.Context
import android.content.Intent
import android.graphics.Color
import android.graphics.PixelFormat
import android.graphics.drawable.GradientDrawable
import android.os.Build
import android.os.Handler
import android.os.IBinder
import android.os.Looper
import android.provider.Settings
import android.view.Gravity
import android.view.LayoutInflater
import android.view.MotionEvent
import android.view.View
import android.view.WindowManager
import android.widget.LinearLayout
import android.widget.TextView
import androidx.core.graphics.ColorUtils
import com.lyrq.MainActivity
import com.lyrq.R
import com.lyrq.orbit.LyricInk
import com.lyrq.orbit.OrbitView
import kotlin.math.roundToInt

/**
 * Draggable Floating Lyrics Pill Overlay (SYSTEM_ALERT_WINDOW).
 * Displays live synchronized lyrics over any app while music is playing.
 */
class FloatingLyricsOverlayService : Service() {

    private var windowManager: WindowManager? = null
    private var overlayView: View? = null
    private var lastPrefs: SurfacePrefsSnapshot? = null
    private var lastSnapshot: ActiveLyricSnapshot? = null
    private var lastAccent: String? = null
    private var layoutParams: WindowManager.LayoutParams? = null
    private val handler = Handler(Looper.getMainLooper())

    private val updateRunnable = object : Runnable {
        override fun run() {
            renderOverlay()
            handler.postDelayed(this, 240L)
        }
    }

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onCreate() {
        super.onCreate()
        isRunning = true
        if (!Settings.canDrawOverlays(this)) {
            stopSelf()
            return
        }
        attachOverlay()
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        if (!Settings.canDrawOverlays(this)) {
            stopSelf()
            return START_NOT_STICKY
        }
        if (overlayView == null) attachOverlay()
        renderOverlay()
        handler.removeCallbacks(updateRunnable)
        handler.post(updateRunnable)
        return START_STICKY
    }

    override fun onDestroy() {
        isRunning = false
        handler.removeCallbacks(updateRunnable)
        detachOverlay()
        super.onDestroy()
    }

    private fun attachOverlay() {
        val wm = getSystemService(Context.WINDOW_SERVICE) as? WindowManager ?: return
        windowManager = wm
        val view = LayoutInflater.from(this).inflate(R.layout.lyrq_floating_overlay, null)
        val type = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY
        } else {
            @Suppress("DEPRECATION")
            WindowManager.LayoutParams.TYPE_PHONE
        }

        val params = WindowManager.LayoutParams(
            WindowManager.LayoutParams.WRAP_CONTENT,
            WindowManager.LayoutParams.WRAP_CONTENT,
            type,
            WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE or WindowManager.LayoutParams.FLAG_LAYOUT_IN_SCREEN,
            PixelFormat.TRANSLUCENT
        ).apply {
            gravity = Gravity.TOP or Gravity.START
            x = 40
            y = 180
        }

        var initX = 0
        var initY = 0
        var touchX = 0f
        var touchY = 0f
        view.setOnTouchListener { _, event ->
            when (event.action) {
                MotionEvent.ACTION_DOWN -> {
                    initX = params.x
                    initY = params.y
                    touchX = event.rawX
                    touchY = event.rawY
                    true
                }
                MotionEvent.ACTION_MOVE -> {
                    params.x = initX + (event.rawX - touchX).toInt()
                    params.y = initY + (event.rawY - touchY).toInt()
                    wm.updateViewLayout(view, params)
                    true
                }
                else -> false
            }
        }

        view.findViewById<TextView>(R.id.floating_play_btn).setOnClickListener {
            MediaSessionTracker.getInstance(this).dispatchTransportAction("togglePlayPause")
            renderOverlay()
        }
        view.findViewById<TextView>(R.id.floating_open_btn).setOnClickListener {
            val open = MainActivity.openLyrics(this)
            startActivity(open)
        }
        view.findViewById<TextView>(R.id.floating_close_btn).setOnClickListener {
            stopSelf()
        }

        wm.addView(view, params)
        overlayView = view
        layoutParams = params
    }

    private fun detachOverlay() {
        val view = overlayView ?: return
        try {
            windowManager?.removeView(view)
        } catch (_: Exception) {
        }
        overlayView = null
        lastPrefs = null
        lastSnapshot = null
    }

    private fun renderOverlay() {
        val view = overlayView ?: return
        val prefs = LyricsSurfacePreferences.load(this)
        val session = MediaSessionTracker.getInstance(this).getCurrentPayload()

        if (!prefs.floatingEnabled || (prefs.floatingOnlyWhilePlaying && session?.isPlaying != true)) {
            view.visibility = View.GONE
            return
        }
        view.visibility = View.VISIBLE

        val snapshot = LyricsSyncStateManager.getCurrentSnapshot(session, prefs)
        val previous = lastSnapshot
        val pulse = view.findViewById<OrbitView>(R.id.floating_break)
        val gap = snapshot.breakWindow
        if (gap != null) {
            pulse.setPlayback(snapshot.positionMs.toDouble(), session?.updatedAt ?: 0L,
                snapshot.isPlaying && (session?.playbackSpeed ?: 0f) > 0f, session?.playbackSpeed?.toDouble() ?: 1.0)
        }
        val accent = session?.artworkAccentColor ?: session?.artworkSecondaryColor
        val params = layoutParams ?: return
        val metrics = resources.displayMetrics
        fun dp(value: Int) = (value * metrics.density).roundToInt()
        val compact = prefs.floatingCompactPill
        val width = dp(if (compact) 290 else 344).coerceAtMost((metrics.widthPixels - dp(16)).coerceAtLeast(1))
        if (lastPrefs == prefs && previous != null && lastAccent == accent && params.width == width &&
            previous.breakWindow === gap && previous.allLines === snapshot.allLines && previous.activeLineIndex == snapshot.activeLineIndex &&
            previous.activeLine == snapshot.activeLine && previous.nextLine == snapshot.nextLine &&
            previous.title == snapshot.title && previous.artist == snapshot.artist) return

        val root = view.findViewById<LinearLayout>(R.id.floating_root)
        val metaView = view.findViewById<TextView>(R.id.floating_track_meta)
        val activeView = view.findViewById<TextView>(R.id.floating_active_line)
        val nextView = view.findViewById<TextView>(R.id.floating_next_line)
        val playBtn = view.findViewById<TextView>(R.id.floating_play_btn)
        val openBtn = view.findViewById<TextView>(R.id.floating_open_btn)
        val closeBtn = view.findViewById<TextView>(R.id.floating_close_btn)

        if (params.width != width || lastPrefs?.floatingCompactPill != compact) {
            params.width = width
            params.x = params.x.coerceIn(0, (metrics.widthPixels - width).coerceAtLeast(0))
            val horizontal = dp(if (compact) 14 else 18)
            val vertical = dp(if (compact) 10 else 16)
            root.setPadding(horizontal, vertical, horizontal, vertical)
            activeView.maxLines = if (compact) 2 else 4
            nextView.maxLines = if (compact) 1 else 2
            windowManager?.updateViewLayout(view, params)
        }
        lastSnapshot = snapshot
        lastPrefs = prefs
        lastAccent = accent

        val primaryColor = KaraokeTextLayoutHelper.parseColorCompat(prefs.primaryColor, Color.parseColor("#09090E"))
        val secondaryColor = KaraokeTextLayoutHelper.parseColorCompat(prefs.secondaryColor, Color.parseColor("#FF5E7E"))
        val artAccent = KaraokeTextLayoutHelper.parseColorCompat(
            accent,
            secondaryColor
        )

        val bgDrawable = when (prefs.floatingBackgroundMode) {
            "transparent" -> GradientDrawable().apply {
                cornerRadius = 42f
                val alpha = (prefs.floatingBackgroundOpacity * 125).toInt().coerceIn(30, 175)
                setColor(Color.argb(alpha, 10, 12, 18))
                setStroke(2, ColorUtils.setAlphaComponent(Color.WHITE, 60))
            }
            "solid_color" -> GradientDrawable().apply {
                cornerRadius = 42f
                setColor(primaryColor)
                setStroke(2, ColorUtils.setAlphaComponent(secondaryColor, 90))
            }
            else -> GradientDrawable(
                GradientDrawable.Orientation.TL_BR,
                intArrayOf(
                    ColorUtils.blendARGB(Color.parseColor("#0B0E17"), artAccent, 0.35f),
                    Color.parseColor("#05060A")
                )
            ).apply {
                cornerRadius = 42f
            }
        }
        root.background = bgDrawable

        val mainText = if (prefs.floatingBackgroundMode == "solid_color") secondaryColor else Color.WHITE
        val dimText = ColorUtils.setAlphaComponent(mainText, 165)
        val typeface = KaraokeTextLayoutHelper.buildTypeface(prefs.lyricsFontFamily)

        metaView.typeface = typeface
        activeView.typeface = typeface
        nextView.typeface = typeface

        activeView.textSize = prefs.floatingFontSize.coerceIn(12f, 22f)
        nextView.textSize = (prefs.floatingFontSize * 0.8f).coerceIn(10f, 17f)

        metaView.setTextColor(if (prefs.floatingBackgroundMode == "solid_color") secondaryColor else artAccent)
        activeView.setTextColor(mainText)
        nextView.setTextColor(dimText)
        playBtn.setTextColor(mainText)
        openBtn.setTextColor(mainText)
        closeBtn.setTextColor(mainText)

        val inkBackground = if (prefs.floatingBackgroundMode == "solid_color") primaryColor else null
        metaView.text = if (snapshot.artist.isNotBlank()) "${snapshot.title} · ${snapshot.artist}" else snapshot.title
        LyricInk.init(this)
        pulse.visibility = if (gap == null) View.GONE else View.VISIBLE
        activeView.visibility = if (gap == null) View.VISIBLE else View.GONE
        if (gap != null) {
            pulse.setBreakWindow(gap.start, gap.end, prefs.presentation == "chat_messages" || prefs.presentation == "chat_motion")
            pulse.setBreakColor(mainText)
        }
        activeView.text = LyricInk.style(snapshot.activeLine, inkBackground)

        if (prefs.floatingLinesCount >= 2 && !snapshot.nextLine.isNullOrBlank()) {
            nextView.visibility = View.VISIBLE
            nextView.text = LyricInk.style(snapshot.nextLine, inkBackground)
        } else {
            nextView.visibility = View.GONE
        }
    }

    companion object {
        @Volatile
        var isRunning: Boolean = false
            private set
    }
}

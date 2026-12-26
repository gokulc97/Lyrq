package com.lyrq.native

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.graphics.Color
import android.graphics.drawable.GradientDrawable
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.view.Gravity
import android.view.View
import android.view.WindowManager
import android.widget.Button
import android.widget.FrameLayout
import android.widget.ImageButton
import android.widget.LinearLayout
import android.widget.TextView
import androidx.appcompat.app.AppCompatActivity
import androidx.core.content.ContextCompat
import androidx.core.graphics.ColorUtils
import com.lyrq.MainActivity
import com.lyrq.R
import com.lyrq.orbit.OrbitTimeline.Cue
import com.lyrq.orbit.OrbitView
import com.lyrq.motion.ChatMotionView
import com.lyrq.orbit.LyricInk

/**
 * Lockscreen Lyrics display surface supporting:
 * - Transparent (frosted translucent over wallpaper)
 * - With Background (atmospheric gradient using artwork accent)
 * - Solid Color (selected Primary / Secondary ColorPair)
 * Uses the Lyrics Font configured in Lyrics Animation Studio.
 */
class LockscreenLyricsActivity : AppCompatActivity() {

    private val handler = Handler(Looper.getMainLooper())
    private var isPreviewMode = false

    private lateinit var rootView: FrameLayout
    private lateinit var headerView: LinearLayout
    private lateinit var trackTitleView: TextView
    private lateinit var trackArtistView: TextView
    private lateinit var prevLineView: TextView
    private lateinit var activeLineView: TimedLyricTextView
    private lateinit var nextLineView: TextView
    private lateinit var nextLine2View: TextView
    private lateinit var orbit: OrbitView
    private lateinit var motionChat: ChatMotionView
    private lateinit var linesContainer: View
    private lateinit var playPauseBtn: ImageButton
    private lateinit var prevBtn: ImageButton
    private lateinit var nextBtn: ImageButton
    private lateinit var openAppBtn: Button
    private lateinit var closeBtn: Button

    private var lastPrefs: SurfacePrefsSnapshot? = null
    private var lastSnapshot: ActiveLyricSnapshot? = null

    private val unlockReceiver = object : BroadcastReceiver() {
        override fun onReceive(context: Context?, intent: Intent?) {
            if (!isPreviewMode && intent?.action == Intent.ACTION_USER_PRESENT) {
                finish()
            }
        }
    }

    private val tickRunnable = object : Runnable {
        override fun run() {
            renderSnapshot()
            handler.postDelayed(this, 220L)
        }
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O_MR1) {
            setShowWhenLocked(true)
        } else {
            @Suppress("DEPRECATION")
            window.addFlags(WindowManager.LayoutParams.FLAG_SHOW_WHEN_LOCKED)
        }

        isPreviewMode = intent?.getBooleanExtra("preview_mode", false) == true
        setContentView(R.layout.activity_lockscreen_lyrics)

        rootView = findViewById(R.id.lockscreen_root)
        headerView = findViewById(R.id.lockscreen_header)
        trackTitleView = findViewById(R.id.lockscreen_track_title)
        trackArtistView = findViewById(R.id.lockscreen_track_artist)
        prevLineView = findViewById(R.id.lockscreen_prev_line)
        activeLineView = findViewById(R.id.lockscreen_active_line)
        nextLineView = findViewById(R.id.lockscreen_next_line)
        nextLine2View = findViewById(R.id.lockscreen_next_line_2)
        orbit = findViewById(R.id.lockscreen_orbit)
        motionChat = findViewById(R.id.lockscreen_chat_motion)
        linesContainer = findViewById(R.id.lockscreen_lines)
        playPauseBtn = findViewById(R.id.lockscreen_play_btn)
        prevBtn = findViewById(R.id.lockscreen_prev_btn)
        nextBtn = findViewById(R.id.lockscreen_next_btn)
        openAppBtn = findViewById(R.id.lockscreen_open_app_btn)
        closeBtn = findViewById(R.id.lockscreen_close_btn)

        closeBtn.setOnClickListener { finish() }
        openAppBtn.setOnClickListener {
            val launch = MainActivity.openLyrics(this)
            startActivity(launch)
            finish()
        }
        playPauseBtn.setOnClickListener {
            MediaSessionTracker.getInstance(this).dispatchTransportAction("togglePlayPause")
            renderSnapshot()
        }
        prevBtn.setOnClickListener {
            MediaSessionTracker.getInstance(this).dispatchTransportAction("previous")
        }
        nextBtn.setOnClickListener {
            MediaSessionTracker.getInstance(this).dispatchTransportAction("next")
        }

        ContextCompat.registerReceiver(
            this,
            unlockReceiver,
            IntentFilter(Intent.ACTION_USER_PRESENT),
            ContextCompat.RECEIVER_EXPORTED
        )
        renderSnapshot()
    }

    override fun onResume() {
        super.onResume()
        isShowing = true
        handler.removeCallbacks(tickRunnable)
        handler.post(tickRunnable)
    }

    override fun onPause() {
        super.onPause()
        isShowing = false
        activeLineView.sync(lastSnapshot?.positionMs ?: 0L, 0f)
        handler.removeCallbacks(tickRunnable)
    }

    override fun onDestroy() {
        isShowing = false
        handler.removeCallbacks(tickRunnable)
        try { unregisterReceiver(unlockReceiver) } catch (_: Exception) {}
        super.onDestroy()
    }

    private fun renderSnapshot() {
        val prefs = LyricsSurfacePreferences.load(this)
        val session = MediaSessionTracker.getInstance(this).getCurrentPayload()

        if (!isPreviewMode && (!prefs.lockscreenEnabled || (prefs.lockscreenOnlyWhilePlaying && session?.isPlaying != true))) {
            finish()
            return
        }

        val snapshot = LyricsSyncStateManager.getCurrentSnapshot(session, prefs, lockscreen = true)
        val previous = lastSnapshot
        val style = prefs.lockscreenPresentation
        val canvasLyrics = (style == "orbit" || style == "fisheye" || style == "fisheye_visual") &&
            snapshot.orbitWords.isNotEmpty()
        val animatedChat = style == "chat_motion" && snapshot.allLines.isNotEmpty() && snapshot.syncLevel != "plain"
        val showCanvas = animatedChat || canvasLyrics || snapshot.interlude
        val speed = if (!showCanvas && snapshot.isPlaying) session?.playbackSpeed ?: 1f else 0f
        activeLineView.sync(snapshot.positionMs, speed)
        if (animatedChat) {
            if (previous?.allLines !== snapshot.allLines || lastPrefs?.lockscreenPresentation != style) {
                motionChat.setTrack(snapshot.motionTrack())
            }
            if (lastPrefs != prefs || previous?.allLines !== snapshot.allLines || previous?.durationMs != snapshot.durationMs) {
                motionChat.setArtist(snapshot.artist)
                motionChat.setSubtitle(session?.album?.takeIf { it.isNotBlank() } ?: snapshot.title)
                motionChat.setDurationMs(snapshot.durationMs)
                motionChat.setMode(prefs.displayMode)
                motionChat.setFontSize(prefs.lockscreenFontSize.coerceIn(16f, 40f))
                motionChat.setTypeface(KaraokeTextLayoutHelper.buildTypeface(prefs.orbitFontFamily))
            }
            motionChat.setPlayback(snapshot.positionMs.toDouble(), session?.updatedAt ?: 0L,
                snapshot.isPlaying && session?.playbackState != "buffering" && (session?.playbackSpeed ?: 0f) > 0f,
                session?.playbackSpeed?.toDouble() ?: 1.0)
        } else if (showCanvas) {
            // A seek within one line must also update the word animation.
            if (previous?.allLines !== snapshot.allLines || lastPrefs != prefs ||
                previous?.durationMs != snapshot.durationMs ||
                (!canvasLyrics && previous?.breakWindow !== snapshot.breakWindow)) {
                val lineMode = prefs.displayMode == "line"
                orbit.setPresentation(if (canvasLyrics) style else "fisheye")
                orbit.setSyllableMode(prefs.displayMode == "syllable")
                orbit.setLineMode(lineMode)
                if (canvasLyrics) {
                    orbit.setGapTiming(prefs.musicGapMinimumMs, snapshot.durationMs)
                    orbit.setCues(if (lineMode) {
                        snapshot.allLines.sortedBy { it.startMs }.map { Cue(it.text, it.startMs, it.endMs) }
                    } else snapshot.orbitWords)
                } else {
                    snapshot.breakWindow?.let { orbit.setBreakWindow(it.start, it.end, style == "chat_messages") }
                }
                orbit.setFontSize(prefs.lockscreenFontSize.coerceIn(16f, 40f))
                orbit.setTypeface(KaraokeTextLayoutHelper.buildTypeface(prefs.orbitFontFamily))
            }
            orbit.setPlayback(((session?.positionMs ?: 0L) + prefs.lyricsSyncOffsetMs).toDouble(),
                session?.updatedAt ?: 0L, snapshot.isPlaying && (session?.playbackSpeed ?: 0f) > 0f,
                session?.playbackSpeed?.toDouble() ?: 1.0)
        }
        if (previous != null && lastPrefs == prefs && previous.allLines === snapshot.allLines &&
            previous.durationMs == snapshot.durationMs && previous.interlude == snapshot.interlude &&
            previous.activeLineIndex == snapshot.activeLineIndex && previous.isPlaying == snapshot.isPlaying &&
            previous.title == snapshot.title && previous.artist == snapshot.artist) return
        lastPrefs = prefs
        lastSnapshot = snapshot
        motionChat.visibility = if (animatedChat) View.VISIBLE else View.GONE
        orbit.visibility = if (showCanvas && !animatedChat) View.VISIBLE else View.GONE
        linesContainer.visibility = if (showCanvas) View.GONE else View.VISIBLE

        val primaryColor = KaraokeTextLayoutHelper.parseColorCompat(prefs.primaryColor, Color.parseColor("#09090E"))
        val secondaryColor = KaraokeTextLayoutHelper.parseColorCompat(prefs.secondaryColor, Color.parseColor("#FF5E7E"))
        if (showCanvas) {
            val dark = prefs.lockscreenBackgroundMode == "solid_color" &&
                ColorUtils.calculateLuminance(primaryColor) > 0.42
            if (animatedChat) motionChat.setDarkText(dark) else orbit.setDarkText(dark)
        }
        val artAccent = KaraokeTextLayoutHelper.parseColorCompat(
            session?.artworkAccentColor ?: session?.artworkSecondaryColor,
            secondaryColor
        )

        when (prefs.lockscreenBackgroundMode) {
            "transparent" -> {
                val alpha = (prefs.lockscreenBackgroundOpacity * 145).toInt().coerceIn(30, 185)
                rootView.setBackgroundColor(Color.argb(alpha, 8, 10, 16))
            }
            "solid_color" -> {
                rootView.setBackgroundColor(primaryColor)
            }
            else -> {
                val top = ColorUtils.blendARGB(Color.parseColor("#080B14"), artAccent, 0.34f)
                val bottom = Color.parseColor("#030408")
                rootView.background = GradientDrawable(
                    GradientDrawable.Orientation.TOP_BOTTOM,
                    intArrayOf(top, bottom)
                )
            }
        }

        val mainTextColor = if (prefs.lockscreenBackgroundMode == "solid_color") secondaryColor else Color.WHITE
        val dimTextColor = ColorUtils.setAlphaComponent(mainTextColor, 145)
        val softerDimColor = ColorUtils.setAlphaComponent(mainTextColor, 95)

        val typeface = KaraokeTextLayoutHelper.buildTypeface(prefs.lyricsFontFamily)
        val baseSizeSp = prefs.lockscreenFontSize.coerceIn(16f, 40f)

        prevLineView.typeface = typeface
        activeLineView.typeface = typeface
        nextLineView.typeface = typeface
        nextLine2View.typeface = typeface

        val immersive = style == "fullscreen_immersive"
        val apple = style == "apple_music"
        activeLineView.textSize = if (immersive) baseSizeSp * 1.12f else baseSizeSp
        prevLineView.textSize = (baseSizeSp * 0.72f).coerceAtLeast(13f)
        nextLineView.textSize = (baseSizeSp * 0.74f).coerceAtLeast(13f)
        nextLine2View.textSize = (baseSizeSp * 0.65f).coerceAtLeast(12f)

        activeLineView.setTextColor(mainTextColor)
        prevLineView.setTextColor(softerDimColor)
        nextLineView.setTextColor(dimTextColor)
        nextLine2View.setTextColor(softerDimColor)

        trackTitleView.setTextColor(mainTextColor)
        trackArtistView.setTextColor(dimTextColor)
        openAppBtn.setTextColor(if (prefs.lockscreenBackgroundMode == "solid_color") secondaryColor else artAccent)
        closeBtn.setTextColor(mainTextColor)
        playPauseBtn.setColorFilter(mainTextColor)
        prevBtn.setColorFilter(mainTextColor)
        nextBtn.setColorFilter(mainTextColor)

        // Keep the dismiss and open actions reachable when track metadata is hidden.
        trackTitleView.visibility = if (prefs.lockscreenShowTrackHeader) View.VISIBLE else View.GONE
        trackArtistView.visibility = trackTitleView.visibility
        trackTitleView.text = snapshot.title.ifBlank { "Lyrq Lockscreen Preview" }
        trackArtistView.text = snapshot.artist.ifBlank { "No active song" }

        val isFocused = prefs.lockscreenPresentation == "active_word"
        val isMinimal = prefs.lockscreenPresentation == "minimal_centered"

        val lines = listOf(
            if (isFocused || isMinimal) "" else snapshot.previousLine.orEmpty(),
            snapshot.activeLine,
            if (isFocused) "" else snapshot.nextLine.orEmpty(),
            if (isFocused || isMinimal) "" else snapshot.nextLine2.orEmpty()
        )

        val chat = style == "chat_messages" || style == "chat_motion"
        val poster = prefs.lockscreenPresentation == "poster"
        val density = resources.displayMetrics.density
        val inset = (14 * density).toInt()
        val corner = 22 * density
        val firstIndex = snapshot.activeLineIndex.coerceAtLeast(0)
        listOf(prevLineView, activeLineView, nextLineView, nextLine2View).forEachIndexed { index, view ->
            val active = index == 1
            val line = snapshot.allLines.getOrNull(firstIndex + index - 1)
            val outgoing = line?.outgoing ?: (index % 2 == 0)
            val inkBackground = when {
                chat -> LyricStyle.bubbleColor(outgoing)
                poster && active -> secondaryColor
                prefs.lockscreenBackgroundMode == "solid_color" -> primaryColor
                else -> Color.rgb(16, 17, 20)
            }
            val styled = LyricInk.style(lines[index], inkBackground)
            if (active) {
                val timing = when {
                    showCanvas || line == null || prefs.displayMode == "line" -> emptyList()
                    prefs.displayMode == "syllable" -> line.syllableTiming.ifEmpty { line.wordTiming }
                    else -> line.wordTiming
                }
                activeLineView.bind(styled, timing)
            } else {
                view.text = styled
            }
            val params = view.layoutParams as LinearLayout.LayoutParams
            params.width = if (chat) LinearLayout.LayoutParams.WRAP_CONTENT else LinearLayout.LayoutParams.MATCH_PARENT
            params.gravity = if (chat && outgoing) Gravity.RIGHT else Gravity.LEFT
            view.layoutParams = params
            view.maxWidth = (resources.displayMetrics.widthPixels * 0.74f).toInt()
            view.visibility = if (view.text.isBlank()) View.GONE else View.VISIBLE
            view.gravity = when {
                apple -> if (line?.appleRight == true) Gravity.RIGHT else Gravity.LEFT
                chat || poster -> Gravity.START
                else -> Gravity.CENTER
            }
            view.alpha = when {
                active -> 1f
                immersive -> 0.65f
                chat -> 0.73f
                else -> 1f
            }
            val plate = chat || (poster && active)
            val x = if (plate) inset else 0
            view.setPadding(x, x * 2 / 3, x, x * 2 / 3)
            view.background = when {
                chat -> GradientDrawable().apply {
                    setColor(LyricStyle.bubbleColor(outgoing))
                    val left = if (outgoing) corner else corner / 5
                    val right = if (outgoing) corner / 5 else corner
                    cornerRadii = floatArrayOf(corner, corner, corner, corner, right, right, left, left)
                }
                poster && active -> GradientDrawable().apply { setColor(secondaryColor) }
                else -> null
            }
            if (chat) view.setTextColor(Color.WHITE)
            if (poster && active) view.setTextColor(LyricStyle.ink(secondaryColor))
        }
        if (previous?.activeLineIndex != snapshot.activeLineIndex) {
            activeLineView.translationY = 10 * density
            activeLineView.animate().translationY(0f).setDuration(180).start()
        }

        playPauseBtn.setImageResource(
            if (session?.isPlaying == true) android.R.drawable.ic_media_pause else android.R.drawable.ic_media_play
        )
    }

    companion object {
        @Volatile
        var isShowing: Boolean = false
            private set

        fun launch(context: Context, previewMode: Boolean = false) {
            val intent = Intent(context, LockscreenLyricsActivity::class.java).apply {
                flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP
                putExtra("preview_mode", previewMode)
            }
            context.startActivity(intent)
        }
    }
}

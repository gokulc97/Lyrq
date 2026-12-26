# Lyrq

Real-time synchronized song lyrics for Android across the in-app player, lock screen, home screen widget, notification panel, and draggable floating overlay.

Lyrq connects to Android's system `MediaSession` API to detect what is currently playing in external apps (Spotify, Apple Music, YouTube Music, YouTube, Amazon Music, TIDAL, Deezer, SoundCloud, Bandcamp, VLC, Poweramp), fetches and ranks multi-granularity lyrics across multiple providers, and renders live word-, syllable-, phoneme-, or line-synchronized lyrics using custom native Android drawing pipelines.

---

## Key Features

### Live Playback & Audio Telemetry
- **Active Media Session Tracking (`LyrqNotificationListenerService` + `MediaSessionTracker`)**: Automatically prioritizes playing/buffering sessions over paused players without polling playback audio, extrapolates sub-second playback position (`playbackSpeed`-aware), stabilizes OS position jitter, and supports full transport control (`play`, `pause`, `next`, `previous`, `seekTo`, `±10s`).
- **Original-Quality Album Art & Palette Extraction**: Reads high-resolution remote artwork URLs or caches embedded `MediaMetadata` bitmaps losslessly (`PNG` / raw `content://` streams) while extracting perceptually distinct primary, secondary, and accent colors for reactive backdrops and system surfaces.
- **Audio Output & Codec Inspection (`AudioOutputMonitor`)**: Tracks route changes across **USB DAC**, **Bluetooth (A2DP / BLE)**, **Wired Headphones**, **HDMI/Line External**, and **Phone Speaker**, reading negotiated Bluetooth codecs (`SBC`, `AAC`, `aptX`, `aptX HD`, `LDAC`, `LC3`, `Opus`), sample rates (`44.1–192 kHz`), and bit depths (`16 / 24 / 32-bit`) when exposed by Android.

### Multi-Provider Lyrics Discovery & Parsing
- **Manual search** checks the local Library and six provider adapters in parallel.
  - **Local Library** opens the matching saved JSON for each language, including edits and timing. Automatic playback also checks saved files and the cache.
  - `LiriQoProvider` — Self-hosted LiriQo adapter supporting native `TTML` XML and structured syllable/word JSON (e.g., Apple Music lyrics)
  - `CustomProvider` connects to a user-configured lyrics endpoint.
  - `LrclibProvider` — Public `lrclib.net` `/api/get` & `/api/search` supporting `Lyricsfile YAML` (`1.0`), `LRC`, Enhanced `ELRC`, and plain lyrics
  - `NeteaseProvider` — NetEase Cloud Music (`music.163.com`) supporting karaoke `YRC`, `Klyric`, `LRC`, translations (`tlyric`), and romanized (`romalrc`) tracks
  - `LyricsOvhProvider` — Plain lyrics fallback (`api.lyrics.ovh`)
  - `GeniusProvider` — Metadata and lyrics reference lookup (requires user API token)
- **Format Parsers**: Native parsers for **TTML**, **NetEase YRC**, **LRCLIB Lyricsfile YAML**, **LRC / Enhanced LRC (`<mm:ss.xx>`)**, **Canonical JSON**, and plain text.
- **Strict Candidate Scoring & Alignment Validation**: Normalizes Unicode diacritics, featured artists, and remaster/deluxe tags; enforces duration-delta gates (`<= 18s`) and token similarity thresholds; validates monotonic timestamps and downgrades overlapping syllable timing rather than rendering corrupt sync.
- **Offline SQLite Cache & Search History**: Persists validated provider hits in SQLite (`lyrics_cache`) and keeps deduplicated search and download history (`60` entries each) in MMKV.

### Synchronization Hierarchy & Native Renderers

Open **Lyrics Presentation Style → Lyrics Sync Offset** during playback. If highlighting comes before the voice, tap **Later** to delay it by 25 ms. Tap **Earlier** to advance it by 25 ms or **Reset** to return to zero. This setting applies to all songs and Android lyric surfaces. It leaves the audio and saved timestamps untouched.

Lyrq checks the current playback position when synced lyrics arrive from the Library or a provider. It holds the lyric clock during buffering. Estimated word timings and differences between recordings or audio devices can still affect alignment.

- **5 Sync Granularities**:
  - `line` — Full-verse highlight
  - `word` — Discrete per-word highlighting
  - `syllable` — Continuous liquid sweep across individual syllables
  - `phoneme` — IPA phoneme breakdown (`/ipa/`) rendered with active unit emphasis
  - `plain` — Unsynchronized static lyrics fallback
- **Non-Mutating Hierarchy Resolver (`resolveLyricsHierarchyForDisplay`)**: WeakMap-cached on-demand expansion that leaves source provider timestamps untouched while synthetically estimating missing child segments via Largest-Remainder integer-millisecond allocation (`allocateProportionalTimings`), visually flagging whether the active sync level is **source-native/verified** or **estimated**.
- **Native 60fps Android Sweep (`KaraokeLineView` + `FixedLyricsSweep`)**: Hardware-synchronized `Choreographer` rendering with shaped `StaticLayout` text, fixed-baseline gradient wipes (`phonemeTimes` support so ligatures and Indic scripts like Tamil stay intact with zero reflow), and smooth quadratic release fades.

### 10 Presentation Modes
Switchable inside the app (and mirrored across lock screen / surface styles):
1. **Poster (`poster`)** — Default editorial mode highlighting active verses inside a bold accent band with verse ordinals, beat bars, and tap-to-seek verses.
2. **Apple Music Inspired (`apple_music`)** — Alternating left/right singer & background-vocal alignment (`appleLyricSides`), pre-scroll lookahead, and smooth gradient word sweeps.
3. **Orbit (`orbit`)** — Native 3D perspective camera (`OrbitView.java`, `OrbitCamera.java`, `OrbitStars.java`, `OrbitTimeline.java`) flying past fixed lyric planes and `136` perspective stars with velocity-based shutter trail blur.
4. **Minimal Lyrics (`minimal_centered`)** — Centered distraction-free typography without glow.
5. **Immersive Visual (`fullscreen_immersive`)** keeps the active lyric centered over the selected background.
6. **Word Focus (`active_word`)** — Each word expands from the center, settles, then shrinks and fades while the next one arrives. The animation adapts to the word duration and playback speed.
7. **Chat (`chat_messages`)** — Inverted virtualized messaging feed featuring iMessage-style incoming/outgoing bubbles with curved SVG tails, animated vocal-gap typing indicators (`• • •`), vector Apple Maps lyric cards, radial-gradient music share cards with jump-to-line playback buttons, and live word pop-in animations.

8. **Fisheye (`fisheye`)** — A tilted strip marks the sung word or line. It magnifies as it rolls through the center and shrinks as it leaves. Syllable mode pulses the whole word at each syllable onset.
9. **Fisheye Visual (`fisheye_visual`)** — The same motion with an icon beside matching words. In Line mode one icon represents the line. All 141 icons have English and Tamil keywords in `LyricSymbol.java`. Matching works offline. After an icon appears, the next two lyric words cannot reuse it, even if they match another keyword for the same icon. Unmatched words stay text-only.
10. **Chat Motion (`chat_motion`)** uses a compact stack of voice notes, map previews, payment confirmations, blue replies, cash cards and pastel cards. Each card reserves the full lyric’s width before revealing its line, words or syllables. The maps are illustrations and the payment controls are decorative. They use song metadata and never request location or payment access.

Choose **Chat Motion** in the style picker or Animation Studio. The player and lock screen animate from the playback clock. Plain lyrics open in the scrollable Chat reader. Widgets and notifications use compact chat bubbles. The original **Chat** remains a separate choice.

Both Fisheye styles use the app font and the existing player background. The player and lock screen animate timed lyrics. Widgets and notifications show a still highlight at each line change. Untimed lyrics remain scrollable in the player.

During instrumental breaks longer than four seconds, a seven-bar music wave rises slowly and pulls back faster. Choose a cutoff from 1 to 10 seconds in **Lyrics Settings → Instrumental Breaks**. Consecutive ♪ markers count as one break. Chat and Chat Motion show a typing bubble for every break and leave it out of the message history. Widgets and notifications show a still frame.

English and Tamil color words use the shared palette in `android/app/src/main/assets/lyric_colors.json`. Matching preserves word and syllable offsets. A light or dark shadow keeps each color visible on contrasting backgrounds.

### Source Downloads, Master JSON, Phoneme Enrichment & Sync Editor
- **Raw Original Source Preview & Download (`extractSourceRawFile`)**: Inspect and save raw `.ttml`, `.yrc`, `.yaml`, `.lrc` / Enhanced `.lrc`, `.json`, or `.txt` files directly via Android Storage Access Framework (`SAF`), reconstructing Enhanced LRC cleanly when cached raw source strings are absent.
- **Canonical Master JSON (`schemaVersion: "1.0.0"`)**: Hierarchical `tracks -> lines -> words -> syllables -> phonemes` JSON format preserving an untouched `originalImportedSnapshot`, validated against 11 timing/sequence/text integrity rules (`validateCanonicalDocument`).
- **Phoneme Enrichment Converter (`buildLyrqPhonemeDownloadDocument`)**: Preserves all provider/aligned/verified timings at `confidence: 1` (`100%`) and generates missing child levels down to IPA phonemes at `confidence: 0` (`0%`) using multilingual script-aware syllabification (Tamil/Hindi/Malayalam/Telugu/Kannada Aksharas, Japanese Morae, Hangul/Hanzi, English/Latin) and G2P mapping, exporting downloadable `*_Phoneme_Lyrq.json` files.
- **Authoring & 4-Stage Sync Editor (`useLyricsEditorStore` + `LocalAudioEngine`)**: Create lyrics from scratch, load local device audio via SAF with `MediaCodec`/`MediaExtractor` `80`-bar waveform peak analysis and `0.5x–2.0x` variable speed playback, refine timing at `Line`, `Word`, `Syllable`, and `Phoneme` stages with `30`-step undo/redo and auto-save.

### Android System Surfaces & Personalization
- **Background Foreground Service (`LyrqLyricsService`)**: Drives external surfaces strictly while audio is playing (configurable per surface), rendering with your chosen lyrics font and `Transparent`, `With Background`, or `Solid Color` themes:
  - **Lock screen** follows the player style by default. Apple Scroll uses singer alignment and Immersive centers the active line. Line mode lights the whole line. Word and Syllable use the player’s timing and fall back to whole lines when timing is unavailable.
  - **Home Screen Widget (`LyrqWidgetProvider`)**: Bitmap-rendered `RemoteViews` (`1–3` lines, optional header, play/pause toggle).
  - **Notification Panel (`LyricsNotificationManager`)**: Expanded and compact custom lyric cards with `Prev` / `Play-Pause` / `Next` broadcast controls and quick lockscreen launch.
  - **Floating Lyrics Pill** is draggable and supports one or two lyrics. Turn off Compact Pill Layout for a wider panel and extra wrapping.
- **Fonts, Color Pairs & Backdrops**: Built-in `Poppins-Bold` and `Raybees-Regular` OTFs, Android system fonts, SAF `.ttf`/`.otf` custom font upload (`CustomFontStorageManager`), separate App UI vs. Lyrics-Only font settings, `11` built-in curated duotone color pairs (plus custom hex pairs with WCAG contrast readout and instant Primary <-> Secondary swap), and `5` GPU/SVG backdrop treatments (`Solid Color`, `Reference Gradient`, `Album Art Generated`, `Random`, `None`) with edge-to-edge immersive notch/cutout layout handling (`playerEdges.ts`).

---

## Project Structure

```text
Lyrq/
├── .github/workflows/
│   └── build-apk.yml                # GitHub Actions CI: typecheck, Jest, release APK build & verify
├── __tests__/                       # 12 Jest test suites (parsers, sync engine, Orbit, editor, features)
├── android/app/src/main/
│   ├── AndroidManifest.xml          # Permissions, Lockscreen Activity, Foreground/Listener/Overlay Services
│   ├── assets/fonts/                # Bundled Poppins-Bold.otf & Raybees-Regular.otf
│   ├── java/com/lyrq/
│   │   ├── MainActivity.kt          # Edge-to-edge immersive display cutout setup
│   │   ├── MainApplication.kt       # Runtime font preloading & LyrqPackage registration
│   │   ├── native/                  # MediaSessionTracker, AudioOutputMonitor, KaraokeLineView, FixedLyricsSweep,
│   │   │                            # LyrqLyricsService, Widget/Notification/Lockscreen/Overlay, SAF & storage
│   │   └── orbit/                   # Native 3D perspective lyrics renderer (OrbitView, Camera, Stars, Timeline)
│   └── res/                         # Layouts for widget, notification (expanded/compact), lockscreen, overlay
└── src/
    ├── app/
    │   ├── navigation/              # Native stack navigator (17 screens across player, search, editor, settings)
    │   ├── providers/               # GestureHandler, SafeArea, ThemeProvider
    │   └── store/                   # Zustand stores (Music, Lyrics, Settings, System)
    ├── core/                        # Color pairs, defaults, known music apps, themes, syllabifier, tokens
    ├── database/                    # SQLite client, schema migrations, LyricsCacheRepository
    ├── features/
    │   ├── lyrics/
    │   │   ├── canonical/           # Schema v1.0.0, parser, 11-rule validator
    │   │   ├── components/          # SynchronizedLyricsView, ChatLyricsView, OrbitLyricsView, KaraokeLineText,
    │   │   │                        # ActiveWordSpotlightView, SyllableText, chatConversationModel
    │   │   ├── engine/              # Discovery engine, matcher, alignment validator & LRC/TTML/YRC/YAML parsers
    │   │   ├── providers/           # LiriQo, LRCLIB, NetEase, Lyrics.ovh, Genius, Custom adapters
    │   │   ├── screens/             # HomeLyrics, Search, Library, Create, SyncEditor, Studio, Details
    │   │   ├── services/            # Download, Export, Phoneme Enrichment, Provenance, G2P, Syllabification
    │   │   └── synchronization/     # Hierarchy resolver, syncEngine, karaokeLineSpec, Orbit cues, font/color resolvers
    │   ├── music/                   # Audio output badge, audio quality panel, player session bridge
    │   ├── settings/                # Settings Hub, Font, Color, Lyrics, Sync Settings, Surface Customization, Diagnostics
    │   └── visuals/                 # MusicVisualEffectsLayer, color harmonization & palette utilities
    ├── native/android/              # JS NativeModules bridge (`LyrqNative`) & Jest mock adapter
    └── services/                    # MMKV storage & Android permission helpers
```

---

## Navigation Flows

Defined in [RootNavigator.tsx](src/app/navigation/RootNavigator.tsx):
- **Playback** starts at `Splash` and opens `PermissionSetup` when needed. `HomeLyrics` contains the expanded player and lyrics views. The widget, notification, lock screen and floating pill can open expanded lyrics directly. Back collapses the view.
- **Discovery & Library**: `LyricsSearch`, `LyricsLibrary`, `LyricsDetails`
- **Authoring & Timing**: `CreateLyrics`, `LyricsSyncEditor`
- **Customization & Setup**: `SettingsHub` -> `FontSettings`, `ColorSettings`, `LyricsSettings`, `SurfaceCustomization` (`widget` / `lockscreen` / `notification` / `floatingOverlay`), `LyricsSyncSettings`, `LyricsAnimationStudio`, `MusicSources`, `AboutDiagnostics`

---

## Tech Stack & Build Configuration

| Component | Version / Value |
|---|---|
| Node.js | `>= 18` (`20` in CI) |
| React / React Native | `18.3.1` / `0.75.4` (Hermes enabled, New Architecture disabled) |
| TypeScript | `5.6.2` (`strict: true`) |
| Android SDK | `minSdkVersion 24` · `targetSdkVersion 34` · `compileSdkVersion 35` |
| Build Tools / Gradle / Kotlin / NDK | `34.0.0` · Gradle `8.8` (AGP `8.6.0`) · Kotlin `1.9.24` · NDK `26.1.10909125` · JDK `17` |
| ABIs | `arm64-v8a`, `armeabi-v7a` |
| Application ID / Version | `com.lyrq` · `versionName "1.1.0"` (`versionCode 2`) |

---

## Getting Started & Scripts

### Prerequisites
- Node.js `18+` and npm
- JDK `17` and Android SDK (`platforms;android-35`, `platforms;android-34`, `build-tools;34.0.0`, `ndk;26.1.10909125`) for Android builds

### Setup & Verification
```bash
# Install dependencies
npm install

# Run strict TypeScript typechecking
npm run typecheck

# Run the regression suite
npm test -- --runInBand

# Check for lint errors using the React Native configuration
npm run lint -- --quiet
```

### Running & Building on Android
```bash
# Start Metro & install debug build on a connected device/emulator
npm run android

# Build release APK locally via Gradle
gradle -p android assembleRelease --no-daemon
```

The release APK is generated at `android/app/build/outputs/apk/release/app-release.apk`.

---

### Android regression checks

- With the app closed, open lyrics from a widget or notification. Repeat from Settings while playback is running. Confirm that Home expands once, Back collapses it and a normal launch stays collapsed.
- Switch the lock screen between Apple Scroll, Immersive, Poster, Chat and the canvas styles. Check Line, Word and Syllable, then pause, seek within a line and resume. Check an instrumental gap and a Tamil line with repeated words.
- Switch Compact Pill Layout on and off in both orientations. Drag the panel, try one and two lines, and check playback and dismiss controls.
- Save two languages for one recording, search offline and open each saved file. Check that timings and sources are intact. Verify that an older install retains its customized colors.

## CI / GitHub Actions Release Signing

Workflow [`.github/workflows/build-apk.yml`](.github/workflows/build-apk.yml) triggers on pushes/PRs to `main` / `master` and manual dispatch, running `npm run typecheck`, `npm test -- --runInBand`, and `assembleRelease`, then verifying and uploading `Lyrq-Android-APK`.

Optional repository secrets for consistent release signatures (otherwise CI generates a temporary debug keystore):
- `ANDROID_KEYSTORE_BASE64`
- `ANDROID_KEYSTORE_PASSWORD`
- `ANDROID_KEY_ALIAS`
- `ANDROID_KEY_PASSWORD`

---

## Required Android Permissions

- `BIND_NOTIFICATION_LISTENER_SERVICE` (**Required for automatic song detection**): Lets `MediaSessionTracker` read active player metadata & playback state from Android's `NotificationListenerService`. Without it, search, local preview (`previewTrack`), and manual editing still work.
- `POST_NOTIFICATIONS` (Android 13+): Displays the live notification lyrics card and foreground service status.
- `BLUETOOTH_CONNECT` (Android 12+): Reads negotiated Bluetooth audio codec and sample rate metadata.
- `SYSTEM_ALERT_WINDOW`: Required only when enabling the draggable Floating Lyrics Pill overlay.
- `FOREGROUND_SERVICE` / `FOREGROUND_SERVICE_SPECIAL_USE`: Keeps external lyric surfaces updating while Lyrq is backgrounded.
- `WAKE_LOCK` / Battery Optimization Exemption (optional): Prevents OEM power managers from pausing background updates while listening.

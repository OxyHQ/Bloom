package so.oxy.bloom.ui

import android.app.Activity
import android.content.Context
import android.content.ContextWrapper
import android.content.pm.ActivityInfo
import android.graphics.drawable.ColorDrawable
import androidx.activity.compose.BackHandler
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.core.animateDpAsState
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.tween
import androidx.compose.animation.expandVertically
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.shrinkVertically
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.focusable
import androidx.compose.foundation.focusGroup
import androidx.compose.foundation.gestures.awaitEachGesture
import androidx.compose.foundation.gestures.awaitFirstDown
import androidx.compose.foundation.gestures.waitForUpOrCancellation
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.WindowInsetsSides
import androidx.compose.foundation.layout.only
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.safeDrawing
import androidx.compose.foundation.layout.windowInsetsPadding
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.requiredSize
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicText
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.setValue
import androidx.compose.runtime.withFrameNanos
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.graphics.drawscope.scale
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.FocusDirection
import androidx.compose.ui.focus.focusProperties
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.focus.onFocusChanged
import androidx.compose.ui.input.key.KeyEventType
import androidx.compose.ui.input.key.onKeyEvent
import androidx.compose.ui.input.key.type
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.layout.onGloballyPositioned
import androidx.compose.ui.layout.positionInRoot
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalFocusManager
import androidx.compose.ui.platform.LocalView
import androidx.compose.ui.semantics.ProgressBarRangeInfo
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.progressBarRangeInfo
import androidx.compose.ui.semantics.role
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.setProgress
import androidx.compose.ui.semantics.stateDescription
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import androidx.core.view.WindowInsetsControllerCompat
import kotlinx.coroutines.delay
import kotlinx.coroutines.withTimeoutOrNull

/**
 * The words a video's controls say (`.labels({ … })`), each left out keeping Bloom's English: the DOM's `VideoLabels`.
 */
data class VideoLabels(
  val play: String? = null,
  val pause: String? = null,
  val seek: String? = null,
  val mute: String? = null,
  val unmute: String? = null,
  val volume: String? = null,
  val fullscreen: String? = null,
  val exitFullscreen: String? = null,
  val pictureInPicture: String? = null,
  val exitPictureInPicture: String? = null,
  val playbackSpeed: String? = null,
  val skipBack: String? = null,
  val skipForward: String? = null,
  val unavailable: String? = null,
  val retry: String? = null,
  val settings: String? = null,
  val captions: String? = null,
  val captionsOff: String? = null,
  val chapters: String? = null,
  val autoplay: String? = null,
  val cast: String? = null,
  val upNext: String? = null,
  val cancel: String? = null,
  val replay: String? = null,
  val playNext: String? = null,
  val quality: String? = null,
  val qualityAuto: String? = null,
  val loop: String? = null,
  val sleepTimer: String? = null,
  val sleepTimerOff: String? = null,
  val endOfVideo: String? = null,
  val previous: String? = null,
  val next: String? = null,
)

/** The words drawn and announced: the app's, else Bloom's. */
internal class VideoWords(labels: VideoLabels?) {
  val play = labels?.play ?: "Play"
  val pause = labels?.pause ?: "Pause"
  val seek = labels?.seek ?: "Playback position"
  val mute = labels?.mute ?: "Mute"
  val unmute = labels?.unmute ?: "Unmute"
  val fullscreen = labels?.fullscreen ?: "Full screen"
  val exitFullscreen = labels?.exitFullscreen ?: "Exit full screen"
  val playbackSpeed = labels?.playbackSpeed ?: "Playback speed"
  val unavailable = labels?.unavailable ?: "Video unavailable"
  val retry = labels?.retry ?: "Retry"
  val settings = labels?.settings ?: "Settings"
  val chapters = labels?.chapters ?: "Chapters"
  val autoplay = labels?.autoplay ?: "Autoplay"
  val upNext = labels?.upNext ?: "Up next"
  val cancel = labels?.cancel ?: "Cancel"
  val replay = labels?.replay ?: "Replay"
  val playNext = labels?.playNext ?: "Play now"
  val captions = labels?.captions ?: "Captions"
  val captionsOff = labels?.captionsOff ?: "Off"
  val quality = labels?.quality ?: "Quality"
  val qualityAuto = labels?.qualityAuto ?: "Auto"
  val loop = labels?.loop ?: "Loop"
  val sleepTimer = labels?.sleepTimer ?: "Sleep timer"
  val sleepTimerOff = labels?.sleepTimerOff ?: "Off"
  val endOfVideo = labels?.endOfVideo ?: "End of video"
  val previous = labels?.previous ?: "Previous"
  val next = labels?.next ?: "Next"
}

internal fun videoWords(labels: VideoLabels?) = VideoWords(labels)

/** The sleep timer's choices in minutes (the DOM's `SLEEP_MINUTES`); the menu also has Off and the end of the video. */
internal val SLEEP_MINUTES = listOf(10, 15, 20, 30, 45, 60)

/** Minutes as the sleep timer's menu writes them, in the device's language: `15 minutes`. */
internal fun formatMinutes(minutes: Int): String =
  android.icu.text.MeasureFormat.getInstance(java.util.Locale.getDefault(), android.icu.text.MeasureFormat.FormatWidth.WIDE)
    .format(android.icu.util.Measure(minutes, android.icu.util.MeasureUnit.MINUTE))

/** The rates of the speed menu, slowest first (the DOM's `PLAYBACK_RATES`). */
internal val PLAYBACK_RATES = listOf(0.5f, 0.75f, 1f, 1.25f, 1.5f, 1.75f, 2f, 2.5f, 3f)
internal const val CONTROLS_HIDE_MS = 3000L
internal const val SEEK_SETTLE_MS = 300L
internal const val SKIP_SECONDS = 10.0
/** How long it waits for data before Bloom's spinner shows (a quick load never flashes it). */
internal const val BUSY_DELAY_MS = 400L
/** How long the middle's play or pause glyph pulses after a tap. */
internal const val PULSE_MS = 450L
/** How long a TV player's next or previous video takes to slide in (the vertical pager, `docs/tv.mdx` §4): a screen's push. */
internal const val VIDEO_PAGE_MS = 300

/** Seconds as a clock: `m:ss` under an hour, `h:mm:ss` from an hour, floored; anything not a finite positive number is `0:00`. */
fun formatClock(seconds: Double): String {
  val total = if (seconds.isFinite() && seconds > 0) seconds.toLong() else 0L
  val h = total / 3600
  val m = (total % 3600) / 60
  val s = (total % 60).toString().padStart(2, '0')
  return if (h > 0) "$h:${m.toString().padStart(2, '0')}:$s" else "$m:$s"
}

/** A rate as the menu writes it: `1×`, `1.25×`, `0.5×`. */
fun formatRate(rate: Float): String {
  val text = if (rate == rate.toLong().toFloat()) rate.toLong().toString() else rate.toString().trimEnd('0').trimEnd('.')
  return "$text×"
}

// ---- the controls' model: the DOM's `video-controls-model.ts`, rule for rule ---------------------------------------------

/** A chapter of a video (`VideoChapter(title:start:)`, `.chapters([…])`): its title and where it starts, in seconds from the start. */
data class VideoChapter(val title: String, val start: Double)

/** A caption track of a video (`VideoCaption(url:lang:label:)`, `.captions([…])`): its WebVTT file, its language and its name. */
data class VideoCaption(val url: String, val lang: String, val label: String? = null)


/** The caption showing ([text]): the media's ink on its scrim, centred over the foot of the picture, clear of the controls' toolbar. */
@androidx.compose.runtime.Composable
internal fun VideoCue(text: String, modifier: Modifier = Modifier) {
  BasicText(
    text,
    modifier
      .padding(start = 16.dp, end = 16.dp, bottom = 84.dp)
      .background(MediaTokens.scrim, androidx.compose.foundation.shape.RoundedCornerShape(4.dp))
      .padding(horizontal = 8.dp, vertical = 2.dp),
    style = Font.body.copy(fontSize = 16.sp, lineHeight = 22.sp, color = MediaTokens.ink, textAlign = androidx.compose.ui.text.style.TextAlign.Center),
  )
}

/** What a video says is playing to the system's media controls (`VideoNowPlaying(title:artist:artwork:)`, `.nowPlaying(…)`). */
data class VideoNowPlaying(val title: String, val artist: String? = null, val artwork: String? = null)

/**
 * An app's action in the control bar (`VideoAction(label:icon:count:on:)`, `.playerActions([…])`), beside play: its name (what assistive
 * technology reads), its glyph, the count drawn beside it (already written as the app counts) and its state (liked, saved).
 */
data class VideoAction(val label: String, val icon: IconData, val count: String? = null, val on: Boolean = false)

/** The next video an app offers when this one ends (`VideoUpNext(title:poster:)`, `.upNext(…)`). */
data class VideoUpNext(val title: String, val poster: String? = null)

/** A stretch the controls offer to skip (`VideoSkipRange(start:end:label:)`, `.skipRanges([…])`): a film's opening titles, Skip intro. */
data class VideoSkipRange(val start: Double, val end: Double, val label: String)

/** How long the countdown to the next video runs, in seconds. */
internal const val UP_NEXT_SECONDS = 5f

/** A chapter placed on the media: from its start to where the next one starts (the last one to the end). */
internal data class PlacedChapter(val title: String, val start: Double, val end: Double)

/** A segment of the bar: its share of it, and its played and buffered parts (0 to 1 each). */
internal data class BarSegment(val share: Float, val played: Float, val buffered: Float)

/** Below this width (dp) the player is a phone's: the compact toolbar. */
internal const val COMPACT_WIDTH = 600f
/** From this width the compact toolbar has room for the chapter pill. */
internal const val CHAPTER_PILL_WIDTH = 360f

/** The chapters on a media of [duration] seconds: sorted, the first at 0, each to the next one's start, the ones at or past the end dropped. */
internal fun placeChapters(chapters: List<VideoChapter>?, duration: Double): List<PlacedChapter> {
  if (chapters.isNullOrEmpty()) return emptyList()
  val known = duration.isFinite() && duration > 0
  val sorted = chapters
    .filter { it.start.isFinite() && (!known || it.start < duration) }
    .map { it.title to maxOf(0.0, it.start) }
    .sortedBy { it.second }
  val kept = mutableListOf<Pair<String, Double>>()
  for (c in sorted) if (kept.isEmpty() || c.second > kept.last().second) kept.add(c)
  if (kept.isNotEmpty()) kept[0] = kept[0].first to 0.0
  return kept.mapIndexed { i, c ->
    PlacedChapter(c.first, c.second, kept.getOrNull(i + 1)?.second ?: if (known) duration else Double.POSITIVE_INFINITY)
  }
}

/** The index of the chapter [seconds] falls in (-1 with none). */
internal fun chapterIndexAt(chapters: List<PlacedChapter>, seconds: Double): Int {
  if (chapters.isEmpty()) return -1
  var at = 0
  for ((i, c) in chapters.withIndex()) if (c.start <= seconds) at = i else break
  return at
}

/**
 * The stretch the playhead at [seconds] is inside (from its start, up to but not at its end), the first one given; null with none. One that
 * ends at or before it starts is never offered, nor, once the length is known, one that starts at or past the end (`skipRangeAt` in
 * `video-controls-model.ts`).
 */
internal fun skipRangeAt(ranges: List<VideoSkipRange>?, seconds: Double, duration: Double): VideoSkipRange? {
  if (ranges.isNullOrEmpty() || !seconds.isFinite()) return null
  val known = duration.isFinite() && duration > 0
  return ranges.firstOrNull { r ->
    r.start.isFinite() && r.end.isFinite() && r.end > r.start && !(known && r.start >= duration) &&
      seconds >= maxOf(0.0, r.start) && seconds < r.end
  }
}

/** Where skipping [range] goes: its end, never past the media's end once that is known. */
internal fun skipTarget(range: VideoSkipRange, duration: Double): Double =
  if (duration.isFinite() && duration > 0) minOf(range.end, duration) else range.end

private fun unit(v: Double): Float = if (v.isFinite()) v.coerceIn(0.0, 1.0).toFloat() else 0f

/** The bar's segments: one per chapter, or one across the bar with none. */
internal fun barSegments(chapters: List<PlacedChapter>, seconds: Double, buffered: Double, duration: Double): List<BarSegment> {
  val length = if (duration.isFinite() && duration > 0) duration else 0.0
  val parts = if (chapters.isNotEmpty() && length > 0) chapters else listOf(PlacedChapter("", 0.0, length))
  return parts.map { c ->
    val span = c.end - c.start
    BarSegment(
      share = if (length > 0) unit(span / length) else 1f,
      played = if (span > 0) unit((seconds - c.start) / span) else 0f,
      buffered = if (span > 0) unit((buffered - c.start) / span) else 0f,
    )
  }
}

/** The badge on the settings button for a picture [height] lines tall: `4K`, `HD` or none. */
internal fun qualityBadge(height: Int): String? = when {
  height >= 2160 -> "4K"
  height >= 720 -> "HD"
  else -> null
}

/** A rendition's row in the quality menu (the DOM's `qualityLabel`): "2160p 4K", "1080p HD", "480p". */
internal fun qualityLabel(height: Int): String = qualityBadge(height)?.let { "${height}p $it" } ?: "${height}p"

/** A row of the quality menu: the rendition's index among [VideoSlot.levels], its height and its words. */
internal data class QualityRow(val index: Int, val height: Int, val label: String)

/** The quality menu's rows (the DOM's `qualityRows`): one per picture height, the highest first, each its highest bitrate. */
internal fun qualityRows(levels: List<VideoLevel>): List<QualityRow> {
  val best = LinkedHashMap<Int, Int>()
  levels.forEachIndexed { index, level ->
    if (level.height <= 0) return@forEachIndexed
    val at = best[level.height]
    if (at == null || levels[at].bitrate < level.bitrate) best[level.height] = index
  }
  return best.entries.sortedByDescending { it.key }.map { QualityRow(it.value, it.key, qualityLabel(it.key)) }
}

internal enum class PlayerItem { play, mute, volume, time, chapter, autoplay, captions, settings, cast, pictureInPicture, fullscreen }

/** What the platform and the media offer: a control is drawn only for what is really there. */
internal data class PlayerCapabilities(
  val chapters: Boolean,
  val autoplay: Boolean,
  val captions: Boolean = false,
  val cast: Boolean = false,
  val pictureInPicture: Boolean = false,
  val volumeRail: Boolean = false,
)

/** The toolbar's items for a player [width] dp wide, leading first, then the trailing group's. */
internal fun playerItems(width: Float, caps: PlayerCapabilities): List<PlayerItem> {
  val compact = width < COMPACT_WIDTH
  val items = mutableListOf(PlayerItem.play, PlayerItem.mute)
  if (!compact && caps.volumeRail) items.add(PlayerItem.volume)
  items.add(PlayerItem.time)
  if (caps.chapters && (!compact || width >= CHAPTER_PILL_WIDTH)) items.add(PlayerItem.chapter)
  if (!compact) {
    if (caps.autoplay) items.add(PlayerItem.autoplay)
    if (caps.captions) items.add(PlayerItem.captions)
  }
  items.add(PlayerItem.settings)
  if (!compact) {
    if (caps.cast) items.add(PlayerItem.cast)
    if (caps.pictureInPicture) items.add(PlayerItem.pictureInPicture)
  }
  items.add(PlayerItem.fullscreen)
  return items
}

/** What the settings menu holds besides the speed: what the toolbar left out. */
internal fun settingsExtras(items: List<PlayerItem>, caps: PlayerCapabilities): List<PlayerItem> = buildList {
  if (caps.autoplay && PlayerItem.autoplay !in items) add(PlayerItem.autoplay)
  if (caps.pictureInPicture && PlayerItem.pictureInPicture !in items) add(PlayerItem.pictureInPicture)
  if (caps.cast && PlayerItem.cast !in items) add(PlayerItem.cast)
}

// The play glyph and the pause glyph as two four-point shapes each, so one turns into the other point by point (the DOM's
// `PLAY_SHAPE` and `PAUSE_SHAPE`): the play triangle (x 8 to 19.6, its tip at y 12) cut at its middle, and the pause bars
// widened to the triangle's weight (3 × 16 each).
private val PLAY_POINTS = floatArrayOf(
  8f, 4.43f, 13.8f, 8.215f, 13.8f, 15.785f, 8f, 19.57f,
  13.8f, 8.215f, 19.6f, 12f, 19.6f, 12f, 13.8f, 15.785f,
)
private val PAUSE_POINTS = floatArrayOf(
  6f, 4f, 9f, 4f, 9f, 20f, 6f, 20f,
  15f, 4f, 18f, 4f, 18f, 20f, 15f, 20f,
)

/** The play glyph turned [t] of the way into the pause glyph, in the 24 box. */
internal fun playPausePath(t: Float, path: Path = Path()): Path {
  path.reset()
  for (shape in 0 until 2) {
    for (point in 0 until 4) {
      val i = (shape * 4 + point) * 2
      val x = PLAY_POINTS[i] + (PAUSE_POINTS[i] - PLAY_POINTS[i]) * t
      val y = PLAY_POINTS[i + 1] + (PAUSE_POINTS[i + 1] - PLAY_POINTS[i + 1]) * t
      if (point == 0) path.moveTo(x, y) else path.lineTo(x, y)
    }
    path.close()
  }
  return path
}

/** The scrim under the foot: black at 56% fading to nothing over 160 dp (or 60% of the height when that is less). */
/**
 * What media sits on, its ink and its one scrim (`spec.glass.media`, the web's `--media-canvas`, `--media-ink` and `--media-scrim`): every
 * scheme the same, from the generated `GlassTokens`.
 */
internal object MediaTokens {
  val canvas = Color(so.oxy.bloom.glassmenu.render.GlassTokens.MediaCanvas)
  val ink = Color(so.oxy.bloom.glassmenu.render.GlassTokens.MediaInk)
  val scrim = canvas.copy(alpha = so.oxy.bloom.glassmenu.render.GlassTokens.MediaScrimAlpha)
}

private val SCRIM = MediaTokens.scrim

/**
 * Bloom's player over a video (`.controls(.automatic)`), the DOM's `video-controls.ts` on Bloom's toolbar and its islands of glass
 * ([BottomToolbar], [ChromeButton], [ButtonGroup]): at the foot, 12 in from the sides, the progress bar (a segment per chapter, the
 * played part in the tint, the buffered part lighter, the knob at the playhead) over a floating toolbar: play / pause and the speaker,
 * each its own round island, the time ("0:07 / 6:14", a group holding a text), the chapter pill when the media has chapters, and one
 * group with the autoplay switch (`.autoplayNext`), settings (the speed, and what a phone's toolbar left out; a "4K" / "HD" badge from
 * the picture's height) and full screen. A player under 600 dp (a phone) draws fewer ([playerItems]). The controls show while it is
 * paused, hide 3 s after it plays or after the last touch of them, and a tap on the picture shows or hides them; a double tap on its
 * left or right third skips ten seconds. In the middle nothing stays but Bloom's spinner while it waits for data (after 400 ms, so a
 * quick load never flashes it): a tap pulses the glyph of what it did for a moment, and at the end the kit's round button is the replay. A video that fails
 * says so, with a retry. Captions (`.captions`) have a button and a settings menu; the volume is the device's own buttons, as on every phone player; Android offers no cast or picture
 * in picture here, so the controls draw none.
 */
@Composable @androidx.compose.ui.UiComposable
internal fun VideoControlsLayer(
  player: VideoPlayer,
  slot: VideoSlot,
  labels: VideoLabels?,
  fullscreen: Boolean,
  onFullscreen: (Boolean) -> Unit,
  modifier: Modifier = Modifier,
  chapters: List<VideoChapter>? = null,
  autoplayNext: so.oxy.bloom.std.Binding<Boolean>? = null,
  upNext: VideoUpNext? = null,
  onAutoplayNext: (() -> Unit)? = null,
  endScreen: List<VideoUpNext>? = null,
  onEndScreen: ((Long) -> Unit)? = null,
  remote: Boolean = false,
  onPrevious: (() -> Unit)? = null,
  onNext: (() -> Unit)? = null,
  actions: List<VideoAction> = emptyList(),
  onAction: ((Long) -> Unit)? = null,
  shelf: (@Composable () -> Unit)? = null,
  skipRanges: List<VideoSkipRange> = emptyList(),
) {
  val words = remember(labels) { videoWords(labels) }
  var shown by remember { mutableStateOf(true) }
  var touched by remember { mutableIntStateOf(0) }
  var scrub by remember { mutableStateOf<Double?>(null) }
  var settle by remember { mutableStateOf<Double?>(null) }
  var menus by remember { mutableIntStateOf(0) }
  var rate by remember { mutableFloatStateOf(slot.rate) }
  val playing = player.isPlaying
  LaunchedEffect(shown, playing, touched, scrub, menus) {
    if (shown && playing && scrub == null && menus == 0) {
      delay(CONTROLS_HIDE_MS)
      shown = false
    }
  }
  LaunchedEffect(playing) { if (!playing) shown = true }
  LaunchedEffect(settle) {
    if (settle != null) {
      delay(SEEK_SETTLE_MS)
      settle = null
    }
  }
  val touch: () -> Unit = { touched++ }
  val duration = player.duration
  val placed = remember(chapters, duration) { placeChapters(chapters, duration) }
  val seekTo = { seconds: Double ->
    if (duration > 0 && seconds.isFinite()) {
      val to = seconds.coerceIn(0.0, duration)
      settle = to
      player.seek(to)
      touch()
    }
  }
  val togglePlay = {
    if (player.isPlaying) {
      player.held = true
      player.pause()
    } else {
      player.held = false
      if (duration > 0 && player.currentTime >= duration - 0.25) player.seek(0.0)
      player.play()
    }
    touch()
  }
  if (slot.failed) {
    VideoUnavailable(
      words,
      retry = {
        VideoPool.reload(slot)
        player.held = false
        player.play()
      },
      modifier = modifier,
    )
    return
  }
  // Every menu of the controls keeps them shown while it is open.
  fun menuBinding(open: () -> Boolean, set: (Boolean) -> Unit) = so.oxy.bloom.std.Binding(open) { next ->
    if (next != open()) menus = (menus + if (next) 1 else -1).coerceAtLeast(0)
    set(next)
    touch()
  }
  // A tap on the picture pulses the glyph of what it did in the middle for a moment (YouTube's): the count of pulses, and the glyph.
  var pulses by remember { mutableIntStateOf(0) }
  var pulsePlay by remember { mutableStateOf(true) }
  val pulse = {
    pulsePlay = player.isPlaying
    pulses++
  }
  val waitingNow = slot.waiting && playing
  var busy by remember { mutableStateOf(false) }
  LaunchedEffect(waitingNow) {
    if (waitingNow) {
      delay(BUSY_DELAY_MS)
      busy = true
    } else {
      busy = false
    }
  }
  // The end: the centre button is the replay; with the autoplay switch on and a next video offered, its card counts down to it.
  val ended = !playing && duration > 0 && player.currentTime >= duration - 0.25
  var cancelled by remember { mutableStateOf(false) }
  LaunchedEffect(ended) { if (!ended) cancelled = false }
  // The sleep timer (the settings'): when its minutes run out the video pauses; set to the end of the video, it ends there and nothing
  // plays next (the timer is spent). The slot keeps it, so full screen and back keep it running.
  LaunchedEffect(slot.sleepUntil) {
    val until = slot.sleepUntil
    if (until > 0) {
      delay(maxOf(0L, until - System.currentTimeMillis()))
      slot.sleepUntil = 0L
      slot.sleepChoice = 0
      player.held = true
      player.pause()
    }
  }
  LaunchedEffect(ended) {
    if (ended && slot.sleepChoice < 0) {
      slot.sleepChoice = 0
      slot.slept = true
    } else if (!ended) {
      slot.slept = false
    }
  }
  val upNextShown = ended && !cancelled && !slot.slept && slot.sleepChoice >= 0 && upNext != null && onAutoplayNext != null &&
    autoplayNext?.get() == true
  var chaptersOpen by remember { mutableStateOf(false) }
  var settingsOpen by remember { mutableStateOf(false) }
  var captionsOpen by remember { mutableStateOf(false) }
  // The TV's remote (`docs/tv.mdx` §4, [remoteAction]), a TV app's player: the picture takes the focus as the player is drawn and
  // whenever the chrome hides, and any key shows the chrome. Playing, up and down page through the app's queue; paused, the chrome rises
  // over the app's shelf, up goes to its actions (the first focused; left and right move along them, down comes back) and down to its
  // shelf (up from its top comes back). Both are inside the picture's bounds, where no move of the focus finds them, so the keys go there.
  // Back closes the deepest layer first: the actions or the shelf, then the chrome, then the screen leaves.
  val picture = remember { FocusRequester() }
  val bar = remember { FocusRequester() }
  val shelfFocus = remember { FocusRequester() }
  var onPicture by remember { mutableStateOf(false) }
  var inActions by remember { mutableStateOf(false) }
  var inShelf by remember { mutableStateOf(false) }
  val focusManager = LocalFocusManager.current
  // Skip (`.skipRanges`): the stretch the playhead is inside, none while the end's layers are up. On a TV its Button takes the focus from
  // the picture as it appears and as the controls hide (a frame after they hand the picture the focus); when it goes with the focus on it,
  // the picture takes it back.
  val skipping = if (upNextShown || (ended && !endScreen.isNullOrEmpty() && onEndScreen != null)) null
  else skipRangeAt(skipRanges, scrub ?: settle ?: player.currentTime, duration)
  val skipOpen = rememberUpdatedState(skipping != null)
  val skipFocus = remember { FocusRequester() }
  var skipHeld by remember { mutableStateOf(false) }
  var onSkip by remember { mutableStateOf(false) }
  if (remote) {
    LaunchedEffect(skipping != null, shown) {
      withFrameNanos {}
      if (skipping != null) {
        if (onPicture) runCatching { skipFocus.requestFocus() }
      } else if (skipHeld) {
        skipHeld = false
        runCatching { picture.requestFocus() }
      }
    }
  }
  // Where the shown chrome's content starts and where the picture ends (in the window): the skip stands over the chrome.
  var chromeTop by remember { mutableFloatStateOf(Float.NaN) }
  var pictureBottom by remember { mutableFloatStateOf(Float.NaN) }
  if (remote) {
    LaunchedEffect(Unit) {
      withFrameNanos {}
      runCatching { picture.requestFocus() }
    }
    // The picture again, and nothing else holding the focus (a layer that goes as it hides says nothing more).
    fun toPicture() {
      runCatching { picture.requestFocus() }
      inActions = false
      inShelf = false
    }
    LaunchedEffect(shown) { if (!shown) toPicture() }
    // Playing again, the arrows are the pager's: the focus leaves the actions and the shelf (which goes) for the picture.
    LaunchedEffect(playing) { if (playing && (inActions || inShelf)) toPicture() }
    val front = LocalBackInFront.current
    BackHandler(enabled = shown && front) { shown = false }
    // Registered after the chrome's, so it answers first: Back from the actions or the shelf comes back to the picture.
    BackHandler(enabled = (inActions || inShelf) && front) { runCatching { picture.requestFocus() } }
  }
  val keys = if (!remote) Modifier else Modifier
    .focusRequester(picture)
    .onKeyEvent { event ->
      val code = event.nativeKeyEvent.keyCode
      // Back is the activity's (the back handlers close a layer, then the stack pops): never a key that shows the controls, which would
      // turn the handler on between the key's down and its up and keep Back from ever leaving.
      if (code == android.view.KeyEvent.KEYCODE_BACK || code == android.view.KeyEvent.KEYCODE_ESCAPE) return@onKeyEvent false
      val down = event.type == KeyEventType.KeyDown
      val up = code == android.view.KeyEvent.KEYCODE_DPAD_UP
      // In the actions: left and right move along their row (never out of it), down comes back to the picture, up stays.
      if (inActions && (up || code == android.view.KeyEvent.KEYCODE_DPAD_DOWN)) {
        if (down && !up) runCatching { picture.requestFocus() }
        return@onKeyEvent true
      }
      // In the shelf: the app's views move as they do, never out of it; up from its top comes back to the picture.
      if (inShelf && up) {
        if (down && !focusManager.moveFocus(FocusDirection.Up)) runCatching { picture.requestFocus() }
        return@onKeyEvent true
      }
      val actionsRow = actions.isNotEmpty() || player.captions.isNotEmpty()
      // On Skip its Button takes the centre (a press); every other key is the picture's, the focus staying on Skip.
      val action = remoteAction(code, onPicture || onSkip, playing, onPrevious != null, onNext != null, actionsRow, shelf != null)
      if (!down) return@onKeyEvent action != null
      if (action == null) {
        if (!shown) shown = true
        touch()
        return@onKeyEvent false
      }
      when (action) {
        RemoteAction.playPause -> togglePlay()
        RemoteAction.play -> if (!player.isPlaying) togglePlay()
        RemoteAction.pause -> if (player.isPlaying) togglePlay()
        RemoteAction.back -> seekTo(player.currentTime - SKIP_SECONDS)
        RemoteAction.forward -> seekTo(player.currentTime + SKIP_SECONDS)
        RemoteAction.previous -> onPrevious?.invoke()
        RemoteAction.next -> onNext?.invoke()
        RemoteAction.captions -> if (player.captions.isNotEmpty()) slot.chooseCaption(if (slot.captionChoice >= 0) -1 else 0)
        // The chrome hidden (Back hid it), the key shows it first; shown, the focus goes in.
        RemoteAction.actions -> if (shown) runCatching { bar.requestFocus() }
        RemoteAction.shelf -> if (shown) runCatching { shelfFocus.requestFocus() }
        RemoteAction.show -> Unit
      }
      if (action != RemoteAction.previous && action != RemoteAction.next) shown = true
      touch()
      true
    }
    .onFocusChanged {
      onPicture = it.isFocused
      if (it.isFocused) skipHeld = false
      // The focus gone from the player while the skip stands (the app's panel took it): the skip's end leaves it there.
      if (!it.hasFocus && skipOpen.value) skipHeld = false
    }
    .focusable()
  Box(
    // A tap on the picture plays or pauses it and shows the controls; a double tap on a side third skips ten seconds. A tap there waits the
    // double tap's moment before it plays or pauses; a tap in the middle never waits (the DOM's rule).
    modifier.then(keys).onGloballyPositioned { pictureBottom = it.positionInRoot().y + it.size.height }.pointerInput(duration, upNextShown) {
      if (upNextShown) return@pointerInput
      awaitEachGesture {
        awaitFirstDown()
        val up = waitForUpOrCancellation() ?: return@awaitEachGesture
        val third = size.width / 3f
        val side = when {
          up.position.x < third -> -1
          up.position.x > size.width - third -> 1
          else -> 0
        }
        if (side == 0) {
          togglePlay()
          pulse()
          shown = true
          return@awaitEachGesture
        }
        val second = withTimeoutOrNull(viewConfiguration.doubleTapTimeoutMillis) { awaitFirstDown() }
        if (second != null) {
          waitForUpOrCancellation()
          seekTo(player.currentTime + side * SKIP_SECONDS)
        } else {
          togglePlay()
          pulse()
        }
        shown = true
      }
    },
  ) {
    // Bloom's spinner over the middle while it waits for data, after a moment (a quick load never flashes it), in the centre button's place.
    if (busy) {
      BloomSpinner(44.dp, MediaTokens.ink, Modifier.align(Alignment.Center))
    }
    if (pulses > 0) PulseGlyph(pulses, pulsePlay, Modifier.align(Alignment.Center))
    if (upNextShown && upNext != null) {
      UpNextLayer(upNext, words, go = { onAutoplayNext?.invoke() }, cancel = { cancelled = true }, modifier = Modifier.fillMaxSize())
      return@Box
    }
    // At the end with no next video counting down: the app's suggestions (`.endScreen`) and the replay.
    if (ended && !endScreen.isNullOrEmpty() && onEndScreen != null) {
      EndScreenLayer(endScreen, words, go = onEndScreen, replay = {
        player.held = false
        player.seek(0.0)
        player.play()
      }, modifier = Modifier.fillMaxSize())
      return@Box
    }
    AnimatedVisibility(shown, enter = fadeIn(tween(150)), exit = fadeOut(tween(150)), modifier = Modifier.fillMaxSize()) {
      // White on the dark palette whatever the app's scheme: its text, tint, lines and glass.
      ColorScope(scope = ColorScopeMode.dark) {
        BoxWithConstraints(Modifier.fillMaxSize()) {
          // A TV's player (`docs/tv.mdx` §4): the picture's own chrome at its foot, not the phone's toolbar.
          if (remote) {
            // Paused: the play glyph in the middle, out of the focus's way (the picture's centre plays).
            if (!playing && !busy) TvPausedGlyph(words.play, Modifier.align(Alignment.Center))
            TvPlayerChrome(
              now = player.nowPlaying,
              shownTime = scrub ?: settle ?: player.currentTime,
              duration = duration,
              actions = actions,
              onAction = { index ->
                onAction?.invoke(index.toLong())
                touch()
              },
              bar = bar,
              words = words,
              captions = player.captions,
              captionChoice = slot.captionChoice,
              onCaption = { index ->
                slot.chooseCaption(index)
                touch()
              },
              captionsOpen = menuBinding({ captionsOpen }) { captionsOpen = it },
              paused = !playing,
              shelf = shelf,
              shelfFocus = shelfFocus,
              onActionsFocus = { inActions = it },
              onShelfFocus = { inShelf = it },
              modifier = Modifier.fillMaxSize(),
              onTop = { chromeTop = it },
            )
            return@BoxWithConstraints
          }
          val width = maxWidth.value
          val scrimTo = with(LocalDensity.current) { minOf(160.dp.toPx(), constraints.maxHeight * 0.6f) }
          val caps = PlayerCapabilities(chapters = placed.isNotEmpty(), autoplay = autoplayNext != null, captions = player.captions.isNotEmpty())
          val items = playerItems(width, caps)
          val extras = settingsExtras(items, caps)
          // The centre: the kit's round play button, shown and hidden with the controls.
          // The replay, once it has played to its end; nothing stays in the middle at rest or paused.
          if (!busy && ended) {
            PlayPauseButton(
              playing, ended, if (ended) words.replay else if (playing) words.pause else words.play, togglePlay, Modifier.align(Alignment.Center),
            )
          }
          Column(
            Modifier
              .fillMaxSize()
              .drawBehind {
                drawRect(Brush.verticalGradient(listOf(Color.Transparent, SCRIM), startY = size.height - scrimTo, endY = size.height))
              }
              .padding(start = 12.dp, end = 12.dp, bottom = 12.dp),
            verticalArrangement = Arrangement.spacedBy(8.dp, Alignment.Bottom),
          ) {
            val shownTime = scrub ?: settle ?: player.currentTime
            ProgressBar(
              value = shownTime,
              max = duration,
              buffered = slot.buffered,
              chapters = placed,
              label = words.seek,
              onPreview = { scrub = it },
              onCommit = {
                scrub = null
                seekTo(it)
              },
              modifier = Modifier.fillMaxWidth().height(20.dp).onGloballyPositioned { chromeTop = it.positionInRoot().y },
            )
            BottomToolbar(
              presentation = TopToolbarPresentation.floating,
              actions = {
                ButtonGroup {
                  if (PlayerItem.autoplay in items && autoplayNext != null) {
                    Toggle(autoplayNext, label = words.autoplay, tint = Tone.neutral, thumbIcon = Icons.playFill)
                  }
                  // Captions: on (the last one chosen, else the first) or off.
                  if (PlayerItem.captions in items) {
                    ChromeButton(
                      content = { Icon(if (slot.captionChoice >= 0) Icons.closedCaptioningFill else Icons.closedCaptioning, foreground = Colors.foreground) },
                      onPress = {
                        slot.chooseCaption(if (slot.captionChoice >= 0) -1 else 0)
                        touch()
                      },
                      modifier = Modifier.semantics { contentDescription = words.captions },
                    )
                  }
                  Menu(
                    trigger = {
                      ChromeButton(
                        content = { Icon(Icons.settings3, foreground = Colors.foreground) },
                        onPress = null,
                        modifier = Modifier.semantics { contentDescription = words.settings },
                        badge = qualityBadge(slot.size.height),
                      )
                    },
                    presented = menuBinding({ settingsOpen }) { settingsOpen = it },
                    label = words.settings,
                  ) {
                    Section {
                      if (PlayerItem.autoplay in extras && autoplayNext != null) {
                        Item(words.autoplay, checked = autoplayNext.get(), keepOpen = true, onPress = { autoplayNext.set(!autoplayNext.get()) })
                      }
                      // Loop: the video starts again at its end (no up next then).
                      Item(words.loop, checked = player.loops, keepOpen = true, onPress = {
                        player.loops = !player.loops
                        touch()
                      })
                    }
                    if (caps.captions) {
                      val name = player.captions.getOrNull(slot.captionChoice)?.let { it.label ?: it.lang } ?: words.captionsOff
                      Submenu("${words.captions} · $name") {
                        Section(selection = MenuSelection({ slot.captionChoice }, { next: Int -> slot.chooseCaption(next) })) {
                          Item(words.captionsOff, tag = -1)
                          player.captions.forEachIndexed { i, c -> Item(c.label ?: c.lang, tag = i) }
                        }
                      }
                    }
                    // The quality: Auto, then a row per height of the playlist's renditions (media3's video tracks), once there are two.
                    val qualities = qualityRows(slot.levels)
                    if (qualities.size >= 2) {
                      val lines = slot.size.height
                      val summary = when {
                        slot.qualityChoice >= 0 -> qualityLabel(lines)
                        lines > 0 -> "${words.qualityAuto} · ${lines}p"
                        else -> words.qualityAuto
                      }
                      Submenu("${words.quality} · $summary") {
                        Section(selection = MenuSelection({ slot.qualityChoice }, { next: Int -> slot.chooseQuality(next) })) {
                          Item(words.qualityAuto, tag = -1)
                          for (row in qualities) Item(row.label, tag = row.index)
                        }
                      }
                    }
                    Submenu("${words.playbackSpeed} · ${formatRate(rate)}") {
                      Section(
                        selection = MenuSelection({ rate }, { next: Float ->
                          rate = next
                          slot.rate = next
                          VideoPool.sync(slot)
                        }),
                      ) {
                        for (r in PLAYBACK_RATES) Item(formatRate(r), tag = r)
                      }
                    }
                    val sleepNow = when {
                      slot.sleepChoice > 0 -> formatMinutes(slot.sleepChoice)
                      slot.sleepChoice < 0 -> words.endOfVideo
                      else -> words.sleepTimerOff
                    }
                    Submenu("${words.sleepTimer} · $sleepNow") {
                      Section(
                        selection = MenuSelection({ slot.sleepChoice }, { next: Int ->
                          slot.sleepChoice = next
                          slot.sleepUntil = if (next > 0) System.currentTimeMillis() + next * 60_000L else 0L
                          touch()
                        }),
                      ) {
                        Item(words.sleepTimerOff, tag = 0)
                        for (m in SLEEP_MINUTES) Item(formatMinutes(m), tag = m)
                        Item(words.endOfVideo, tag = -1)
                      }
                    }
                  }
                  // A TV's player is the whole screen already.
                  if (!remote) {
                    ChromeButton(
                      content = { Icon(if (fullscreen) Icons.collapseDiagonal else Icons.expandDiagonalS, foreground = Colors.foreground) },
                      onPress = {
                        onFullscreen(!fullscreen)
                        touch()
                      },
                      modifier = Modifier.semantics { contentDescription = if (fullscreen) words.exitFullscreen else words.fullscreen },
                    )
                  }
                }
              },
            ) {
              PlayPauseIsland(playing, busy, if (playing) words.pause else words.play, togglePlay)
              // The app's actions, beside play (on a TV, one press of right from it): Replies, a channel.
              actions.forEachIndexed { index, action ->
                ChromeButton(
                  content = { Icon(action.icon, foreground = Colors.foreground) },
                  onPress = {
                    onAction?.invoke(index.toLong())
                    touch()
                  },
                  modifier = Modifier.semantics { contentDescription = action.label },
                )
              }
              // The sound is the app's ([BloomAudio]): the speaker turns it on or off for every video, now and at the next launch.
              val silent = player.isSilent
              ChromeButton(
                content = { Icon(if (silent) Icons.volumeMute else Icons.volumeUp, foreground = Colors.foreground) },
                onPress = {
                  BloomAudio.toggle()
                  if (!BloomAudio.muted) player.isMuted = false
                  touch()
                },
                modifier = Modifier.semantics { contentDescription = if (silent) words.unmute else words.mute },
              )
              ButtonGroup { GroupText("${formatClock(shownTime)} / ${formatClock(duration)}") }
              val at = chapterIndexAt(placed, shownTime)
              if (PlayerItem.chapter in items && at >= 0) {
                Menu(
                  trigger = {
                    ChromeButton(
                      content = {
                        BasicText(
                          placed[at].title,
                          Modifier.widthIn(max = 180.dp),
                          style = Font.body.copy(fontSize = 14.sp, lineHeight = 20.sp, fontWeight = FontWeight.Medium, color = Colors.foreground),
                          maxLines = 1,
                          overflow = TextOverflow.Ellipsis,
                        )
                        Icon(Icons.arrowRightS, foreground = Colors.foreground)
                      },
                      onPress = null,
                      modifier = Modifier.semantics { contentDescription = "${words.chapters}: ${placed[at].title}" },
                    )
                  },
                  presented = menuBinding({ chaptersOpen }) { chaptersOpen = it },
                  label = words.chapters,
                ) {
                  Section(selection = MenuSelection({ chapterIndexAt(placed, player.currentTime) }, { i: Int -> placed.getOrNull(i)?.let { seekTo(it.start) } })) {
                    for ((i, c) in placed.withIndex()) Item("${c.title} · ${formatClock(c.start)}", tag = i)
                  }
                }
              }
            }
          }
        }
      }
    }
    if (skipping != null) {
      val density = LocalDensity.current
      // At rest 12 in from the picture's corner (a TV's safe area); with the chrome shown, 8 over its content, moving with it.
      val rest = if (remote) with(density) { bloomSafeDrawing.getBottom(this).toDp() } else 12.dp
      val over = if (shown && chromeTop.isFinite() && pictureBottom.isFinite()) with(density) { (pictureBottom - chromeTop).toDp() } + 8.dp else rest
      val lift by animateDpAsState(maxOf(rest, over), tween(150), label = "skip-lift")
      Box(
        Modifier
          .align(Alignment.BottomEnd)
          .then(if (remote) Modifier.windowInsetsPadding(bloomSafeDrawing.only(WindowInsetsSides.End)) else Modifier.padding(end = 12.dp))
          .padding(bottom = lift),
      ) {
        SkipRangeButton(
          skipping.label,
          onPress = {
            // The picture holds the focus as the Button goes.
            if (remote) runCatching { picture.requestFocus() }
            seekTo(skipTarget(skipping, duration))
          },
          modifier = Modifier.focusRequester(skipFocus).onFocusChanged {
            onSkip = it.isFocused
            if (it.isFocused) skipHeld = true
          },
        )
      }
    }
  }
}

/**
 * Skip (`.skipRanges`): while the playhead is inside one of the app's stretches (a film's opening titles), Bloom's Button in glass with its
 * label and the skip glyph at the picture's bottom trailing corner, shown with the controls or not; a press seeks to the stretch's end. On a
 * TV it takes the focus as it appears ([VideoControlsLayer]), so the D-pad's centre skips, and the focus inverts it.
 */
@Composable @androidx.compose.ui.UiComposable
private fun SkipRangeButton(label: String, onPress: () -> Unit, modifier: Modifier = Modifier) {
  // White on the dark palette, as the controls are, whatever the app's scheme.
  ColorScope(scope = ColorScopeMode.dark) {
    Button(
      content = {
        ButtonRow {
          BasicText(label, style = Font.body2Medium.copy(color = currentForeground), maxLines = 1)
          Icon(Icons.skipForward, IconSize.md)
        }
      },
      onPress = onPress,
      style = ButtonStyle.glass,
      foreground = Colors.foreground,
      modifier = modifier.semantics { contentDescription = label },
    )
  }
}

/**
 * A TV's player chrome (`docs/tv.mdx` §4), over a scrim at the picture's foot inside the TV's safe area: who posted it and what it says
 * (`.nowPlaying`: the artwork, the artist, the title) at the leading side, the app's actions (`.playerActions`: Bloom's Buttons, each its
 * glyph and its count, selected while it is on, and a key's focus inverts it in its pill) at the trailing side, then Captions when the
 * video has tracks (`.captions`): a Button naming the track on, whose menu (on a TV the anchored panel the D-pad moves through) is Off and
 * each track; and under them the progress, a thin line between the two times. Paused, the scrim reaches higher and the app's shelf
 * (`.playerShelf`) comes in under the progress, so the chrome rises over it. The actions' row (Captions its last stop) and the shelf are
 * each a focus group the D-pad never leaves (the player's keys take the focus back to the picture). Nothing is drawn over the middle of
 * the picture but the paused glyph.
 */
@Composable @androidx.compose.ui.UiComposable
private fun TvPlayerChrome(
  now: VideoNowPlaying?,
  shownTime: Double,
  duration: Double,
  actions: List<VideoAction>,
  onAction: (Int) -> Unit,
  /** Where up from the paused picture goes: the first action, else Captions. */
  bar: FocusRequester,
  words: VideoWords,
  captions: List<VideoCaption>,
  /** The track on (-1: off), and choosing one. */
  captionChoice: Int,
  onCaption: (Int) -> Unit,
  /** The Captions menu is open (the controls stay shown while it is). */
  captionsOpen: so.oxy.bloom.std.Binding<Boolean>,
  paused: Boolean,
  shelf: (@Composable () -> Unit)?,
  /** Where down from the paused picture goes: the shelf, as a section (its own first view, or the one it left). */
  shelfFocus: FocusRequester,
  onActionsFocus: (Boolean) -> Unit,
  onShelfFocus: (Boolean) -> Unit,
  modifier: Modifier = Modifier,
  /** Where its content starts, in the window: the skip stands over it. */
  onTop: (Float) -> Unit = {},
) {
  val ink = Colors.foreground
  val faint = ink.copy(alpha = 0.7f)
  val scrimFrom by animateFloatAsState(if (paused) TV_SCRIM_PAUSED else TV_SCRIM_PLAYING, tween(TV_RISE_MS), label = "tv-scrim")
  val sides = bloomSafeDrawing
  Column(
    modifier
      .drawBehind { drawRect(Brush.verticalGradient(listOf(Color.Transparent, SCRIM), startY = size.height * scrimFrom, endY = size.height)) }
      .windowInsetsPadding(sides.only(WindowInsetsSides.Vertical)),
    verticalArrangement = Arrangement.spacedBy(Space.md, Alignment.Bottom),
  ) {
    Column(
      Modifier.fillMaxWidth().windowInsetsPadding(sides.only(WindowInsetsSides.Horizontal)),
      verticalArrangement = Arrangement.spacedBy(Space.md),
    ) {
      Row(
        Modifier.fillMaxWidth().onGloballyPositioned { onTop(it.positionInRoot().y) },
        horizontalArrangement = Arrangement.spacedBy(Space.lg),
        verticalAlignment = Alignment.Bottom,
      ) {
        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(Space.xs)) {
          val artist = now?.artist
          if (artist != null) {
            Row(horizontalArrangement = Arrangement.spacedBy(Space.sm), verticalAlignment = Alignment.CenterVertically) {
              Avatar(now.artwork, size = AvatarSize.md, name = artist)
              BasicText(artist, style = Font.headlineSemibold.copy(color = ink), maxLines = 1, overflow = TextOverflow.Ellipsis)
            }
          }
          if (now != null && now.title.isNotEmpty()) {
            BasicText(
              now.title,
              Modifier.widthIn(max = TV_CAPTION_WIDTH),
              style = Font.body2Regular.copy(color = faint),
              maxLines = 2,
              overflow = TextOverflow.Ellipsis,
            )
          }
        }
        // The actions: one row the focus moves along and never leaves by left or right (down and up are the player's keys).
        Row(
          Modifier
            .onFocusChanged { onActionsFocus(it.hasFocus) }
            .focusProperties { onExit = { if (isDpadMove(requestedFocusDirection)) cancelFocusChange() } }
            .focusGroup(),
          horizontalArrangement = Arrangement.spacedBy(Space.xs),
          verticalAlignment = Alignment.CenterVertically,
        ) {
          actions.forEachIndexed { index, action ->
            val count = action.count
            Button(
              content = {
                ButtonRow {
                  Icon(action.icon, IconSize.md)
                  if (count != null) BasicText(count, style = Font.body2Medium.copy(color = currentForeground), maxLines = 1)
                }
              },
              onPress = { onAction(index) },
              size = ButtonSize.compact,
              style = ButtonStyle.plain,
              foreground = ink,
              selected = action.on,
              label = action.label,
              iconOnly = count == null,
              modifier = if (index == 0) Modifier.focusRequester(bar) else Modifier,
            )
          }
          // Captions: the row's last stop (the first when there are no actions).
          if (captions.isNotEmpty()) {
            val on = captions.getOrNull(captionChoice)
            Menu(
              trigger = {
                Button(
                  content = {
                    ButtonRow {
                      Icon(if (on != null) Icons.closedCaptioningFill else Icons.closedCaptioning, IconSize.md)
                      BasicText(on?.let { it.label ?: it.lang } ?: words.captions, style = Font.body2Medium.copy(color = currentForeground), maxLines = 1)
                    }
                  },
                  onPress = null,
                  size = ButtonSize.compact,
                  style = ButtonStyle.plain,
                  foreground = ink,
                  modifier = (if (actions.isEmpty()) Modifier.focusRequester(bar) else Modifier).semantics { contentDescription = words.captions },
                )
              },
              presented = captionsOpen,
              label = words.captions,
            ) {
              Section(selection = MenuSelection({ captionChoice }, { next: Int -> onCaption(next) })) {
                Item(words.captionsOff, tag = -1)
                captions.forEachIndexed { i, c -> Item(c.label ?: c.lang, tag = i) }
              }
            }
          }
        }
      }
      val share = if (duration > 0) (shownTime / duration).coerceIn(0.0, 1.0).toFloat() else 0f
      Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(Space.md), verticalAlignment = Alignment.CenterVertically) {
        BasicText(formatClock(shownTime), style = Font.caption1Medium.copy(color = faint))
        Box(Modifier.weight(1f).height(TV_PROGRESS_HEIGHT).clip(CircleShape).background(ink.copy(alpha = 0.3f))) {
          Box(Modifier.fillMaxWidth(share).fillMaxHeight().background(ink))
        }
        BasicText(formatClock(duration), style = Font.caption1Medium.copy(color = faint))
      }
    }
    // Paused: the app's shelf under the chrome (a row of other videos), from the safe area's leading edge to the screen's trailing one.
    AnimatedVisibility(
      paused && shelf != null,
      enter = fadeIn(tween(TV_RISE_MS)) + expandVertically(tween(TV_RISE_MS), expandFrom = Alignment.Top),
      exit = fadeOut(tween(TV_RISE_MS)) + shrinkVertically(tween(TV_RISE_MS), shrinkTowards = Alignment.Top),
    ) {
      Box(
        Modifier
          .fillMaxWidth()
          .windowInsetsPadding(sides.only(WindowInsetsSides.Start))
          .focusRequester(shelfFocus)
          .onFocusChanged { onShelfFocus(it.hasFocus) }
          .focusProperties { onExit = { if (isDpadMove(requestedFocusDirection)) cancelFocusChange() } }
          .focusGroup(),
      ) { shelf?.invoke() }
    }
  }
}

/**
 * A move of the D-pad, which never takes the focus out of the TV chrome's actions or its shelf; a request for the focus elsewhere (the
 * player's keys sending it back to the picture, `Enter`) leaves them.
 */
private fun isDpadMove(direction: FocusDirection): Boolean =
  direction == FocusDirection.Left || direction == FocusDirection.Right || direction == FocusDirection.Up || direction == FocusDirection.Down

/** The paused TV player's glyph over the middle: play on a disc of the media's scrim, a sign and no stop of the focus. */
@Composable @androidx.compose.ui.UiComposable
private fun TvPausedGlyph(label: String, modifier: Modifier = Modifier) {
  val path = remember { Path() }
  Box(modifier.size(TV_PAUSED_DISC).background(MediaTokens.scrim, CircleShape).semantics { contentDescription = label }, contentAlignment = Alignment.Center) {
    Canvas(Modifier.size(TV_PAUSED_GLYPH)) {
      val k = size.width / 24f
      scale(k, k, pivot = Offset.Zero) { drawPath(playPausePath(0f, path), MediaTokens.ink) }
    }
  }
}

/** The TV chrome's caption at most this wide, and its progress line this thick. */
private val TV_CAPTION_WIDTH = 420.dp
private val TV_PROGRESS_HEIGHT = 3.dp
/** The paused glyph's disc and its glyph (the pulse's). */
private val TV_PAUSED_DISC = 64.dp
private val TV_PAUSED_GLYPH = 32.dp
/** Where the TV chrome's scrim starts, a share of the picture's height from its top: playing, and paused (the chrome risen over the shelf). */
private const val TV_SCRIM_PLAYING = 0.5f
private const val TV_SCRIM_PAUSED = 0.15f
/** How long the chrome takes to rise over the shelf, and the shelf to come in. */
private const val TV_RISE_MS = 250

/** The play button over the middle: Bloom's Button (ADR 0015: glass, a circle, `xl`), its glyph turning between play and pause, the replay at the end. */
@Composable @androidx.compose.ui.UiComposable
private fun PlayPauseButton(playing: Boolean, ended: Boolean, label: String, onPress: () -> Unit, modifier: Modifier = Modifier) {
  val t by animateFloatAsState(if (playing) 1f else 0f, tween(160), label = "play-pause-centre")
  Button(
    content = {
      val ink = LocalForeground.current ?: Colors.foreground
      if (ended) {
        Icon(Icons.refresh, IconSize.xl, ink)
      } else {
        val path = remember { Path() }
        Canvas(Modifier.size(LocalIconSize.current ?: 24.dp)) {
          val s = size.width / 24f
          scale(s, s, pivot = Offset.Zero) { drawPath(playPausePath(t, path), ink) }
        }
      }
    },
    onPress = onPress,
    size = ButtonSize.xl,
    style = ButtonStyle.glass,
    tint = Tone.neutral,
    label = label,
    iconOnly = true,
    shape = ButtonShape.circle,
    modifier = modifier,
  )
}

/**
 * Up next (the DOM's `.bl-video-upnext`): over the whole picture, 64% black, a column in its middle: "Up next", the next video's card
 * (its poster 16:9, 112 wide, rounded 8, and its title on two lines), the countdown ring round a play button (64, the tint filling it
 * over [UP_NEXT_SECONDS]) and Cancel. At the ring's end, or a press of its play, [go] runs. It takes every tap on the picture.
 */
@Composable @androidx.compose.ui.UiComposable
private fun UpNextLayer(next: VideoUpNext, words: VideoWords, go: () -> Unit, cancel: () -> Unit, modifier: Modifier = Modifier) {
  val progress = remember(next) { androidx.compose.animation.core.Animatable(0f) }
  val goNow by androidx.compose.runtime.rememberUpdatedState(go)
  LaunchedEffect(next) {
    progress.animateTo(1f, tween((UP_NEXT_SECONDS * 1000).toInt(), easing = androidx.compose.animation.core.LinearEasing))
    goNow()
  }
  ColorScope(scope = ColorScopeMode.dark) {
    Column(
      modifier
        .background(MediaTokens.scrim)
        .pointerInput(Unit) { awaitEachGesture { awaitFirstDown().consume() } }
        .padding(12.dp),
      verticalArrangement = Arrangement.spacedBy(12.dp, Alignment.CenterVertically),
      horizontalAlignment = Alignment.CenterHorizontally,
    ) {
      BasicText(words.upNext, style = Font.body.copy(fontSize = 13.sp, lineHeight = 18.sp, fontWeight = FontWeight.Medium, color = Colors.foreground.copy(alpha = 0.72f)))
      Row(horizontalArrangement = Arrangement.spacedBy(12.dp), verticalAlignment = Alignment.CenterVertically, modifier = Modifier.widthIn(max = 420.dp)) {
        if (next.poster != null) {
          BloomImage(next.poster, ContentFit.cover, Modifier.width(112.dp).height(63.dp).clip(RoundedCornerShape(8.dp)), benchMark = false)
        }
        BasicText(
          next.title,
          style = Font.body.copy(fontSize = 15.sp, lineHeight = 20.sp, fontWeight = FontWeight.SemiBold, color = Colors.foreground),
          maxLines = 2,
          overflow = TextOverflow.Ellipsis,
        )
      }
      val tint = Colors.primary
      val track = Colors.foreground.copy(alpha = 0.24f)
      // The play button: Bloom's Button (glass, a circle, `xl`), the countdown ring 4 round it its decoration.
      Button(
        content = { Icon(Icons.playFill) },
        onPress = go,
        size = ButtonSize.xl,
        style = ButtonStyle.glass,
        tint = Tone.neutral,
        label = "${words.playNext}: ${next.title}",
        iconOnly = true,
        shape = ButtonShape.circle,
        decoration = {
          Canvas(Modifier.requiredSize(64.dp)) {
            val stroke = androidx.compose.ui.graphics.drawscope.Stroke(4.dp.toPx(), cap = androidx.compose.ui.graphics.StrokeCap.Round)
            val inset = 2.dp.toPx()
            val box = Size(size.width - inset * 2, size.height - inset * 2)
            drawArc(track, 0f, 360f, false, Offset(inset, inset), box, style = stroke)
            drawArc(tint, -90f, 360f * progress.value, false, Offset(inset, inset), box, style = stroke)
          }
        },
      )
      Button(words.cancel, onPress = cancel, size = ButtonSize.compact, style = ButtonStyle.glass, tint = Tone.neutral)
    }
  }
}

/** The most videos the end screen offers (the DOM's): two on a phone's player (under [COMPACT_WIDTH]), four on a wider one. */
internal const val END_SCREEN_COMPACT = 2
internal const val END_SCREEN_REGULAR = 4

/**
 * The end screen (the DOM's `.bl-video-endscreen`): over the whole picture, the media's scrim, a row of the app's suggestions (each its
 * poster 16:9, rounded 8, and its title on two lines, a press that goes there) and the replay under them.
 */
@Composable @androidx.compose.ui.UiComposable
private fun EndScreenLayer(list: List<VideoUpNext>, words: VideoWords, go: (Long) -> Unit, replay: () -> Unit, modifier: Modifier = Modifier) {
  ColorScope(scope = ColorScopeMode.dark) {
    BoxWithConstraints(modifier.background(MediaTokens.scrim).pointerInput(Unit) { awaitEachGesture { awaitFirstDown().consume() } }) {
      val most = if (maxWidth.value < COMPACT_WIDTH) END_SCREEN_COMPACT else END_SCREEN_REGULAR
      val compact = maxWidth.value < COMPACT_WIDTH
      Column(
        Modifier.fillMaxSize().padding(12.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp, Alignment.CenterVertically),
        horizontalAlignment = Alignment.CenterHorizontally,
      ) {
        Row(horizontalArrangement = Arrangement.spacedBy(12.dp, Alignment.CenterHorizontally), modifier = Modifier.fillMaxWidth()) {
          for ((i, v) in list.take(most).withIndex()) {
            Column(
              Modifier
                .weight(1f, fill = false)
                .widthIn(max = if (compact) 140.dp else 200.dp)
                .clip(RoundedCornerShape(8.dp))
                .clickable { go(i.toLong()) }
                .semantics { contentDescription = "${words.playNext}: ${v.title}" },
              verticalArrangement = Arrangement.spacedBy(6.dp),
            ) {
              Box(Modifier.fillMaxWidth().aspectRatio(16f / 9f).clip(RoundedCornerShape(8.dp)).background(Colors.muted)) {
                if (v.poster != null) BloomImage(v.poster, ContentFit.cover, Modifier.fillMaxSize(), benchMark = false)
              }
              BasicText(
                v.title,
                style = Font.body.copy(fontSize = 13.sp, lineHeight = 18.sp, fontWeight = FontWeight.SemiBold, color = Colors.foreground),
                maxLines = if (compact) 1 else 2,
                overflow = TextOverflow.Ellipsis,
              )
            }
          }
        }
        Button(
          content = {
            Icon(Icons.refresh)
            BasicText(words.replay, style = Font.body.copy(fontSize = 14.sp, lineHeight = 20.sp, fontWeight = FontWeight.Medium, color = Colors.foreground))
          },
          onPress = replay,
          size = ButtonSize.compact,
          style = ButtonStyle.glass,
          tint = Tone.neutral,
          label = words.replay,
        )
      }
    }
  }
}

/** The pulse (the DOM's `.bl-video-pulse`): a 64 disc of the media's scrim with the 32 glyph of what a tap did, scaling from 0.85 to 1.25 as it fades over [PULSE_MS], on the layer only. */
@Composable @androidx.compose.ui.UiComposable
private fun PulseGlyph(key: Int, play: Boolean, modifier: Modifier = Modifier) {
  val t = remember { androidx.compose.animation.core.Animatable(1f) }
  LaunchedEffect(key) {
    t.snapTo(0f)
    t.animateTo(1f, tween(PULSE_MS.toInt(), easing = androidx.compose.animation.core.CubicBezierEasing(0.2f, 0f, 0f, 1f)))
  }
  val path = remember { Path() }
  Box(
    modifier
      .size(64.dp)
      .graphicsLayer {
        alpha = 1f - t.value
        val s = 0.85f + 0.4f * t.value
        scaleX = s
        scaleY = s
      }
      .background(MediaTokens.scrim, CircleShape),
    contentAlignment = Alignment.Center,
  ) {
    Canvas(Modifier.size(32.dp)) {
      val k = size.width / 24f
      scale(k, k, pivot = Offset.Zero) { drawPath(playPausePath(if (play) 0f else 1f, path), MediaTokens.ink) }
    }
  }
}

/** Play / pause, its own round island of glass: its glyph turns between the two shapes. */
@Composable @androidx.compose.ui.UiComposable
private fun PlayPauseIsland(playing: Boolean, busy: Boolean, label: String, onPress: () -> Unit) {
  val t by animateFloatAsState(if (playing) 1f else 0f, tween(160), label = "play-pause")
  val ink = Colors.foreground
  ChromeButton(
    content = {
      // Busy (`.loading`): Bloom's spinner in the glyph's place, and no press.
      if (busy) {
        BloomSpinner(20.dp, ink)
      } else {
        val path = remember { Path() }
        Canvas(Modifier.size(20.dp)) {
          val s = size.width / 24f
          scale(s, s, pivot = Offset.Zero) { drawPath(playPausePath(t, path), ink) }
        }
      }
    },
    onPress = if (busy) null else onPress,
    modifier = Modifier.semantics { contentDescription = label },
  )
}

/**
 * The progress bar (`MediaTrack`, segmented): a segment per chapter, 2 apart, each a 4 rail (6 while dragged) with its buffered part
 * and its played part in the tint, and a 12 knob in the tint at the playhead. A press moves it there and a drag follows the finger;
 * lifting it seeks. A slider to assistive technology, its value "1:23 / 3:45".
 */
@Composable @androidx.compose.ui.UiComposable
private fun ProgressBar(
  value: Double,
  max: Double,
  buffered: Double,
  chapters: List<PlacedChapter>,
  label: String,
  onPreview: (Double) -> Unit,
  onCommit: (Double) -> Unit,
  modifier: Modifier = Modifier,
) {
  var dragging by remember { mutableStateOf(false) }
  val track = Colors.foreground.copy(alpha = 0.28f)
  val load = Colors.foreground.copy(alpha = 0.48f)
  val fill = Colors.primary
  val enabled = max > 0
  Canvas(
    modifier
      .semantics {
        contentDescription = label
        stateDescription = "${formatClock(value)} / ${formatClock(max)}"
        progressBarRangeInfo = ProgressBarRangeInfo(value.toFloat(), 0f..maxOf(max.toFloat(), 0f))
        if (enabled) setProgress { to -> onCommit(to.toDouble()); true }
      }
      .pointerInput(max) {
        if (!enabled) return@pointerInput
        awaitEachGesture {
          val down = awaitFirstDown()
          val at = { x: Float -> (x / size.width).coerceIn(0f, 1f) * max }
          var to = at(down.position.x)
          dragging = true
          onPreview(to)
          down.consume()
          while (true) {
            val event = awaitPointerEvent()
            val change = event.changes.firstOrNull { it.id == down.id } ?: break
            if (!change.pressed) break
            to = at(change.position.x)
            onPreview(to)
            change.consume()
          }
          dragging = false
          onCommit(to)
        }
      },
  ) {
    val h = (if (dragging) 6.dp else 4.dp).toPx()
    val gap = 2.dp.toPx()
    val top = (size.height - h) / 2f
    val r = CornerRadius(h / 2f, h / 2f)
    val segments = barSegments(chapters, value, buffered, max)
    val room = size.width - gap * (segments.size - 1)
    var x = 0f
    for (seg in segments) {
      val w = room * seg.share
      drawRoundRect(track, Offset(x, top), Size(w, h), r, alpha = if (enabled) 1f else 0.5f)
      if (seg.buffered > 0f) drawRoundRect(load, Offset(x, top), Size(w * seg.buffered, h), r)
      if (seg.played > 0f) drawRoundRect(fill, Offset(x, top), Size(w * seg.played, h), r)
      x += w + gap
    }
    val f = if (max > 0) (value / max).toFloat().coerceIn(0f, 1f) else 0f
    drawCircle(fill, (if (dragging) 7.dp else 6.dp).toPx(), Offset(size.width * f, size.height / 2f))
  }
}

/** An unavailable video (the media's scrim, its words and, under the controls, a retry). */
@Composable @androidx.compose.ui.UiComposable
internal fun VideoUnavailable(words: VideoWords, retry: (() -> Unit)?, modifier: Modifier = Modifier) {
  Column(
    modifier.background(MediaTokens.scrim).padding(12.dp),
    verticalArrangement = Arrangement.spacedBy(12.dp, Alignment.CenterVertically),
    horizontalAlignment = Alignment.CenterHorizontally,
  ) {
    BasicText(words.unavailable, style = Font.body.copy(fontSize = 14.sp, lineHeight = 20.sp, color = MediaTokens.ink, textAlign = TextAlign.Center))
    if (retry != null) {
      ColorScope(scope = ColorScopeMode.dark) {
        Button(words.retry, onPress = retry, size = ButtonSize.compact, style = ButtonStyle.subtle, tint = Tone.neutral)
      }
    }
  }
}

/** The activity a context belongs to (a composition's context may be a wrapper of it). */
internal tailrec fun Context.activity(): Activity? = when (this) {
  is Activity -> this
  is ContextWrapper -> baseContext.activity()
  else -> null
}

/**
 * The player full screen: the picture moves to a window of its own over everything (the same decoder and surface, so it
 * plays on), black around the picture drawn whole, with the system bars hidden (a swipe shows them for a moment) and a
 * wide video turning the phone on its side; Back or the button leaves it, and the orientation the app had comes back.
 */
@Composable @androidx.compose.ui.UiComposable
internal fun VideoFullScreen(
  player: VideoPlayer,
  slot: VideoSlot,
  labels: VideoLabels?,
  chapters: List<VideoChapter>? = null,
  autoplayNext: so.oxy.bloom.std.Binding<Boolean>? = null,
  upNext: VideoUpNext? = null,
  onAutoplayNext: (() -> Unit)? = null,
  endScreen: List<VideoUpNext>? = null,
  onEndScreen: ((Long) -> Unit)? = null,
  actions: List<VideoAction> = emptyList(),
  onAction: ((Long) -> Unit)? = null,
  skipRanges: List<VideoSkipRange> = emptyList(),
  onExit: () -> Unit,
) {
  val activity = LocalContext.current.activity()
  // The next video swapped in has no shape until its first frame: the turn the one before asked for holds until then.
  var lastWide by remember { mutableStateOf(false) }
  if (slot.ratio > 0f) lastWide = slot.ratio > 1f
  val wide = lastWide
  DisposableEffect(activity, wide) {
    val before = activity?.requestedOrientation
    if (wide) activity?.requestedOrientation = ActivityInfo.SCREEN_ORIENTATION_SENSOR_LANDSCAPE
    onDispose { if (activity != null && before != null) activity.requestedOrientation = before }
  }
  Dialog(onDismissRequest = onExit, properties = DialogProperties(usePlatformDefaultWidth = false, decorFitsSystemWindows = false)) {
    val view = LocalView.current
    // Edge to edge (`PresentationWindow`), the picture under the cutout too; the bars hidden until a swipe shows them, light over it.
    val window = presentationWindow(lightBars = false)
    DisposableEffect(window) {
      if (window != null) {
        window.setBackgroundDrawable(ColorDrawable(android.graphics.Color.BLACK))
        window.setDimAmount(0f)
        WindowCompat.getInsetsController(window, view).apply {
          systemBarsBehavior = WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE
          hide(WindowInsetsCompat.Type.systemBars())
        }
      }
      onDispose {}
    }
    Box(Modifier.fillMaxSize().background(MediaTokens.canvas)) {
      VideoPicture(slot, Modifier.fillMaxSize())
      if (slot.cue.isNotEmpty()) VideoCue(slot.cue, Modifier.align(Alignment.BottomCenter))
      VideoControlsLayer(
        player, slot, labels, fullscreen = true, onFullscreen = { if (!it) onExit() }, modifier = Modifier.fillMaxSize(),
        chapters = chapters, autoplayNext = autoplayNext, upNext = upNext, onAutoplayNext = onAutoplayNext,
        endScreen = endScreen, onEndScreen = onEndScreen, actions = actions, onAction = onAction,
        skipRanges = skipRanges,
      )
    }
  }
}

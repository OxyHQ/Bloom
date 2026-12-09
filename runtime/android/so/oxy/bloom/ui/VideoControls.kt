package so.oxy.bloom.ui

import android.app.Activity
import android.content.Context
import android.content.ContextWrapper
import android.content.pm.ActivityInfo
import android.graphics.drawable.ColorDrawable
import android.view.ViewGroup
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.tween
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.gestures.awaitEachGesture
import androidx.compose.foundation.gestures.awaitFirstDown
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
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
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.drawscope.scale
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalView
import androidx.compose.ui.semantics.ProgressBarRangeInfo
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.progressBarRangeInfo
import androidx.compose.ui.semantics.role
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.setProgress
import androidx.compose.ui.semantics.stateDescription
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import androidx.compose.ui.window.DialogWindowProvider
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import androidx.core.view.WindowInsetsControllerCompat
import kotlinx.coroutines.delay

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
  val skipBack = labels?.skipBack ?: "Back 10 seconds"
  val skipForward = labels?.skipForward ?: "Forward 10 seconds"
  val unavailable = labels?.unavailable ?: "Video unavailable"
  val retry = labels?.retry ?: "Retry"
}

internal fun videoWords(labels: VideoLabels?) = VideoWords(labels)

/** The rates of the speed menu, slowest first (the DOM's `PLAYBACK_RATES`). */
internal val PLAYBACK_RATES = listOf(0.5f, 0.75f, 1f, 1.25f, 1.5f, 1.75f, 2f, 2.5f, 3f)
internal const val CONTROLS_HIDE_MS = 3000L
internal const val SEEK_SETTLE_MS = 300L
internal const val SKIP_SECONDS = 10.0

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

private val SCRIM_DARK = Color(0f, 0f, 0f, 0.82f)
private val TINT = Color(0f, 0f, 0f, 0.12f)
private val SKIP_FILL = Color(15 / 255f, 18 / 255f, 24 / 255f, 0.68f)
private val SPEED_FILL = Color(15 / 255f, 18 / 255f, 24 / 255f, 0.8f)

private val TIME_STYLE
  @Composable get() = Font.body.copy(
    fontSize = 12.sp,
    lineHeight = 16.sp,
    fontWeight = FontWeight.Medium,
    color = Color.White,
    fontFeatureSettings = "tnum",
    textAlign = TextAlign.Center,
  )

/**
 * Bloom's player over a video (`.controls(.automatic)`), the DOM's `video-controls.ts`: a scrim (12% black, and black at 82%
 * fading up to nothing at 48% of the height), the speed menu at the top trailing corner, back ten seconds, the play button
 * and forward ten seconds in the middle, and at the foot the timeline over the bar (the time, the length, mute and full
 * screen). The controls show while it is paused, hide 3 s after it plays or after the last touch of them, and a tap on the
 * picture shows or hides them; a double tap on its left or right third skips ten seconds. While it waits for data the play
 * button turns to Bloom's spinner (alone over the picture while the controls are hidden). A video that fails says so, with
 * a retry. The volume is the device's own buttons, as on every phone player.
 */
@Composable
internal fun VideoControlsLayer(
  player: VideoPlayer,
  slot: VideoSlot,
  labels: VideoLabels?,
  fullscreen: Boolean,
  onFullscreen: (Boolean) -> Unit,
  modifier: Modifier = Modifier,
) {
  val words = remember(labels) { videoWords(labels) }
  var shown by remember { mutableStateOf(true) }
  var touched by remember { mutableIntStateOf(0) }
  var scrub by remember { mutableStateOf<Double?>(null) }
  var settle by remember { mutableStateOf<Double?>(null) }
  var menuOpen by remember { mutableStateOf(false) }
  var rate by remember { mutableFloatStateOf(slot.rate) }
  val playing = player.isPlaying
  LaunchedEffect(shown, playing, touched, scrub, menuOpen) {
    if (shown && playing && scrub == null && !menuOpen) {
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
  Box(
    modifier.pointerInput(duration) {
      detectTapGestures(
        onTap = { shown = !shown },
        onDoubleTap = { at ->
          val third = size.width / 3f
          when {
            at.x < third -> seekTo(player.currentTime - SKIP_SECONDS)
            at.x > size.width - third -> seekTo(player.currentTime + SKIP_SECONDS)
          }
          shown = true
        },
      )
    },
  ) {
    if (!shown && slot.waiting && playing) {
      BloomSpinner(44.dp, Color.White, Modifier.align(Alignment.Center))
    }
    AnimatedVisibility(shown, enter = fadeIn(tween(150)), exit = fadeOut(tween(150)), modifier = Modifier.fillMaxSize()) {
      // White on the dark scrim whatever the app's scheme: the dark palette's text, accent and lines.
      ColorScope(scope = ColorScopeMode.dark) {
        Column(
          Modifier
            .fillMaxSize()
            .background(TINT)
            .background(Brush.verticalGradient(0f to Color.Transparent, 0.52f to Color.Transparent, 1f to SCRIM_DARK)),
        ) {
          // The speed, at the top trailing corner; the transport in the middle of the picture (the rows around it are equal).
          Row(Modifier.fillMaxWidth().weight(1f).padding(12.dp), horizontalArrangement = Arrangement.End) {
            Menu(
              trigger = {
                Box(
                  Modifier.clip(RoundedCornerShape(16.dp)).background(SPEED_FILL).padding(horizontal = 7.dp, vertical = 6.dp),
                ) {
                  BasicText(
                    formatRate(rate),
                    Modifier.widthIn(min = 36.dp),
                    style = TIME_STYLE.copy(color = if (rate != 1f) Colors.accent else Color.White),
                  )
                }
              },
              presented = so.oxy.bloom.std.Binding({ menuOpen }, { menuOpen = it; touch() }),
              label = "${words.playbackSpeed}, ${formatRate(rate)}",
            ) {
              Section(
                selection = MenuSelection({ rate }, { next: Float ->
                  rate = next
                  slot.rate = next
                  VideoPool.sync(slot)
                }),
                title = words.playbackSpeed,
              ) {
                for (r in PLAYBACK_RATES) Item(formatRate(r), tag = r)
              }
            }
          }
          Row(
            Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.spacedBy(17.dp, Alignment.CenterHorizontally),
            verticalAlignment = Alignment.CenterVertically,
          ) {
            SkipButton(Icons.replay10, words.skipBack) { seekTo(player.currentTime - SKIP_SECONDS) }
            PlayPauseButton(playing, slot.waiting && playing, if (playing) words.pause else words.play, togglePlay)
            SkipButton(Icons.forward10, words.skipForward) { seekTo(player.currentTime + SKIP_SECONDS) }
          }
          Column(
            Modifier.fillMaxWidth().weight(1f).padding(start = 12.dp, end = 12.dp, bottom = 8.dp),
            verticalArrangement = Arrangement.Bottom,
          ) {
            val shownTime = scrub ?: settle ?: player.currentTime
            VideoTrack(
              value = shownTime,
              max = duration,
              buffered = slot.buffered,
              label = words.seek,
              onPreview = { scrub = it },
              onCommit = {
                scrub = null
                seekTo(it)
              },
              modifier = Modifier.fillMaxWidth().height(23.dp).padding(horizontal = 7.dp),
            )
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(3.dp)) {
              Row(Modifier.weight(1f), horizontalArrangement = Arrangement.spacedBy(3.dp)) {
                BasicText(formatClock(shownTime), Modifier.widthIn(min = 36.dp), style = TIME_STYLE)
                BasicText("/ ${formatClock(duration)}", Modifier.widthIn(min = 36.dp), style = TIME_STYLE)
              }
              ToolButton(if (player.isMuted) Icons.volumeMute else Icons.volumeUp, if (player.isMuted) words.unmute else words.mute) {
                player.isMuted = !player.isMuted
                touch()
              }
              ToolButton(
                if (fullscreen) Icons.collapseDiagonal else Icons.expandDiagonalS,
                if (fullscreen) words.exitFullscreen else words.fullscreen,
              ) {
                onFullscreen(!fullscreen)
                touch()
              }
            }
          }
        }
      }
    }
  }
}

@Composable
private fun SkipButton(icon: IconData, label: String, onPress: () -> Unit) {
  Box(
    Modifier
      .clip(CircleShape)
      .background(SKIP_FILL)
      .clickable(role = Role.Button, onClickLabel = label, onClick = onPress)
      .semantics { contentDescription = label }
      .padding(10.dp),
  ) {
    Icon(icon, IconSize.lg, Color.White)
  }
}

@Composable
private fun ToolButton(icon: IconData, label: String, onPress: () -> Unit) {
  Box(
    Modifier
      .clip(CircleShape)
      .clickable(role = Role.Button, onClickLabel = label, onClick = onPress)
      .semantics { contentDescription = label }
      .padding(4.dp),
  ) {
    Icon(icon, IconSize.md, Color.White)
  }
}

/** The round play button (`PlayButton`, inverse, large): the text colour's 56 disc, the background's 28 glyph turning between play and pause. */
@Composable
private fun PlayPauseButton(playing: Boolean, busy: Boolean, label: String, onPress: () -> Unit) {
  val t by animateFloatAsState(if (playing) 1f else 0f, tween(160), label = "play-pause")
  val ink = Colors.background
  Box(
    Modifier
      .size(56.dp)
      .clip(CircleShape)
      .background(Colors.foreground)
      .clickable(role = Role.Button, onClickLabel = label, onClick = onPress)
      .semantics { contentDescription = label },
    contentAlignment = Alignment.Center,
  ) {
    if (busy) {
      BloomSpinner(28.dp, ink)
    } else {
      val path = remember { Path() }
      Canvas(Modifier.size(28.dp)) {
        val s = size.width / 24f
        scale(s, s, pivot = Offset.Zero) { drawPath(playPausePath(t, path), ink) }
      }
    }
  }
}

/**
 * The scrubber (`MediaTrack`): a 4 rail centred in its height, the buffered part and the fill over it (the text colour, the
 * accent while dragged), and a 12 thumb while dragged. A press moves the fill to it and a drag follows the finger; lifting
 * it seeks. A slider to assistive technology, its value "1:23 / 3:45".
 */
@Composable
private fun VideoTrack(
  value: Double,
  max: Double,
  buffered: Double,
  label: String,
  onPreview: (Double) -> Unit,
  onCommit: (Double) -> Unit,
  modifier: Modifier = Modifier,
) {
  var dragging by remember { mutableStateOf(false) }
  val rail = Colors.foreground.copy(alpha = 0.24f)
  val load = Colors.foreground.copy(alpha = 0.44f)
  val fill = if (dragging) Colors.accent else Colors.foreground
  val thumb = Colors.foreground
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
    val h = 4.dp.toPx()
    val top = (size.height - h) / 2f
    val r = CornerRadius(h / 2f, h / 2f)
    val f = if (max > 0) (value / max).toFloat().coerceIn(0f, 1f) else 0f
    val b = if (max > 0) (buffered / max).toFloat().coerceIn(0f, 1f) else 0f
    drawRoundRect(rail, Offset(0f, top), Size(size.width, h), r, alpha = if (enabled) 1f else 0.5f)
    if (b > 0f) drawRoundRect(load, Offset(0f, top), Size(size.width * b, h), r)
    if (f > 0f) drawRoundRect(fill, Offset(0f, top), Size(size.width * f, h), r)
    if (dragging) drawCircle(thumb, 6.dp.toPx(), Offset(size.width * f, size.height / 2f))
  }
}

/** An unavailable video (60% black, its words and, under the controls, a retry). */
@Composable
internal fun VideoUnavailable(words: VideoWords, retry: (() -> Unit)?, modifier: Modifier = Modifier) {
  Column(
    modifier.background(Color(0f, 0f, 0f, 0.6f)).padding(12.dp),
    verticalArrangement = Arrangement.spacedBy(12.dp, Alignment.CenterVertically),
    horizontalAlignment = Alignment.CenterHorizontally,
  ) {
    BasicText(words.unavailable, style = Font.body.copy(fontSize = 14.sp, lineHeight = 20.sp, color = Color.White, textAlign = TextAlign.Center))
    if (retry != null) {
      ColorScope(scope = ColorScopeMode.dark) {
        Button(words.retry, onPress = retry, size = ControlSize.sm, style = ButtonStyle.subtle, tint = Tone.neutral)
      }
    }
  }
}

/** The activity a context belongs to (a composition's context may be a wrapper of it). */
private tailrec fun Context.activity(): Activity? = when (this) {
  is Activity -> this
  is ContextWrapper -> baseContext.activity()
  else -> null
}

/**
 * The player full screen: the picture moves to a window of its own over everything (the same decoder and surface, so it
 * plays on), black around the picture drawn whole, with the system bars hidden (a swipe shows them for a moment) and a
 * wide video turning the phone on its side; Back or the button leaves it, and the orientation the app had comes back.
 */
@Composable
internal fun VideoFullScreen(player: VideoPlayer, slot: VideoSlot, labels: VideoLabels?, onExit: () -> Unit) {
  val activity = LocalContext.current.activity()
  val wide = slot.ratio > 1f
  DisposableEffect(activity, wide) {
    val before = activity?.requestedOrientation
    if (wide) activity?.requestedOrientation = ActivityInfo.SCREEN_ORIENTATION_SENSOR_LANDSCAPE
    onDispose { if (activity != null && before != null) activity.requestedOrientation = before }
  }
  Dialog(onDismissRequest = onExit, properties = DialogProperties(usePlatformDefaultWidth = false, decorFitsSystemWindows = false)) {
    val view = LocalView.current
    val window = (view.parent as? DialogWindowProvider)?.window
    DisposableEffect(window) {
      if (window != null) {
        window.setLayout(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT)
        window.setBackgroundDrawable(ColorDrawable(android.graphics.Color.BLACK))
        window.setDimAmount(0f)
        WindowCompat.setDecorFitsSystemWindows(window, false)
        WindowCompat.getInsetsController(window, view).apply {
          systemBarsBehavior = WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE
          hide(WindowInsetsCompat.Type.systemBars())
        }
      }
      onDispose {}
    }
    Box(Modifier.fillMaxSize().background(Color.Black)) {
      VideoPicture(slot, Modifier.fillMaxSize())
      VideoControlsLayer(player, slot, labels, fullscreen = true, onFullscreen = { if (!it) onExit() }, modifier = Modifier.fillMaxSize())
    }
  }
}

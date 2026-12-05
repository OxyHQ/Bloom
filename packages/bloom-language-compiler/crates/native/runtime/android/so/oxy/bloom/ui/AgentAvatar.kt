// `AgentAvatar({ preset: "blue_beret", color: "violet", accessory: "none" })`: Bloom's agent avatar, drawn from the
// frames Bloom's own renderer produces for its presets (`AvatarBav.kt`, baked by `scripts/generate-agent-avatars.mjs`):
// the character in its paint (a named `color` or a `bodyColor`, eyes inked to read on it) and accessory, alive as
// React Native's is, with the same clips: it idles (a gesture, a blink), a change of `reactionKey` plays its reaction,
// of `workingKey` its work at the computer, of `entranceKey` it fades in. `.portrait()` is the still; the system's
// animations off, `.paused()`, an accessory the preset is not authored with, and an avatar out of view or an app out
// of the foreground draw the still, and a still costs nothing after its first draw.
package so.oxy.bloom.ui

import android.animation.ValueAnimator
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.layout.size
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.BlendMode
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.StrokeJoin
import androidx.compose.ui.graphics.drawscope.DrawScope
import androidx.compose.ui.graphics.drawscope.Fill
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.drawscope.clipPath
import androidx.compose.ui.graphics.drawscope.scale
import androidx.compose.ui.graphics.drawscope.translate
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.input.pointer.PointerEventPass
import androidx.compose.foundation.gestures.awaitEachGesture
import androidx.compose.foundation.gestures.awaitFirstDown
import androidx.compose.foundation.gestures.waitForUpOrCancellation
import androidx.compose.ui.layout.onVisibilityChanged
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalLifecycleOwner
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.lifecycle.Lifecycle
import bloom.bloomthemeengine.colorengine.hctFrom
import bloom.bloomthemeengine.colorengine.hctFromInt
import bloom.bloomthemeengine.colorengine.lstarFromArgb
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.delay
import kotlinx.coroutines.isActive
import kotlinx.coroutines.withContext
import kotlin.math.max
import kotlin.math.min
import kotlin.math.pow

/** The crop every character is drawn through (Bloom's `VECTOR_AVATAR_VIEWBOX`): x, y and the side. */
internal const val AvatarCropX = 52f
internal const val AvatarCropY = 70f
internal const val AvatarCropSide = 216f

/** A gap cut round a character's silhouette, [width] wide: painted in [color], or (without one) cut out of what is behind. */
class AvatarHalo(val width: Dp, val color: Color? = null)

// ---- paint -----------------------------------------------------------------------------------------------

private val skinCache = HashMap<Int, Int>()

/** `normalizeAvatarSkinColor`: a body paint keeps its RGB unless it is darker than L* 45, which it is lifted to. */
internal fun avatarSkinColor(rgb: Int): Int = synchronized(skinCache) {
  skinCache.getOrPut(rgb) {
    val argb = 0xFF000000L or rgb.toLong()
    if (lstarFromArgb(argb) >= 45.0) return@getOrPut rgb
    val c = hctFromInt(argb)
    var target = 45.2
    var lifted = hctFrom(c.hue, c.chroma, target)
    while (lifted.tone < 45.0 && target < 100.0) {
      target += 0.2
      lifted = hctFrom(c.hue, c.chroma, target)
    }
    (lifted.toInt() and 0xFFFFFFL).toInt()
  }
}

/**
 * The body paint: the account's colour ([accountColor]: a Bloom colour preset's key, `amber`, or a hex: what `User.color` holds,
 * which is a gemie's paint, `avatarCharacterInColor`), else a hex `bodyColor` (both lifted to the skin floor), else a named
 * `color` (`"violet"`: the character's own swatches, or a hex), else the preset's own.
 */
internal fun avatarBodyPaint(file: BavFile, color: String?, bodyColor: String?, accountColor: String? = null): Int {
  fun hex(text: String): Int? {
    val t = text.trim()
    return when {
      Regex("#[0-9a-fA-F]{6}").matches(t) -> t.substring(1).toInt(16)
      Regex("#[0-9a-fA-F]{3}").matches(t) -> t.substring(1).map { "$it$it" }.joinToString("").toInt(16)
      else -> null
    }
  }
  accountColor?.let { AgentAvatarPresets.accountColors[it.trim().lowercase()] ?: hex(it) }?.let { return avatarSkinColor(it) }
  bodyColor?.let { hex(it) }?.let { return avatarSkinColor(it) }
  color?.let { AgentAvatarPresets.colors[it] ?: hex(it)?.let(::avatarSkinColor) }?.let { return it }
  return file.body
}

private fun channel(v: Int): Double {
  val c = v / 255.0
  return if (c <= 0.03928) c / 12.92 else ((c + 0.055) / 1.055).pow(2.4)
}
private fun luminance(rgb: Int) =
  0.2126 * channel(rgb shr 16 and 0xff) + 0.7152 * channel(rgb shr 8 and 0xff) + 0.0722 * channel(rgb and 0xff)
private fun contrast(a: Int, b: Int): Double {
  val (l1, l2) = luminance(a) to luminance(b)
  return (max(l1, l2) + 0.05) / (min(l1, l2) + 0.05)
}
private const val EyeLight = 0xF6F7F2

/** A slot as it is drawn: its fill and stroke as colours, its stroke's width in canvas units. */
internal class AvatarInk(val fill: Color, val stroke: Color?, val strokeWidth: Float)

/**
 * The slots' colours for a body paint: the body's slots take it, and an eye's ink is made readable on it (light ink on a
 * dark body, an outline round the dark base of a glinting eye), as `paintVectorCharacter` does.
 */
internal fun avatarInks(file: BavFile, body: Int): Array<AvatarInk> {
  val eyes = file.slots.filter { it.paint == 2 }.map { it.fill }.toSet()
  val ink = eyes.singleOrNull()
  val lighter = ink != null && contrast(ink, body) < 3.0 && contrast(EyeLight, body) > contrast(ink, body)
  return Array(file.slots.size) { i ->
    val s = file.slots[i]
    when (s.paint) {
      1 -> AvatarInk(Color(0xFF000000L or body.toLong()), strokeOf(s, body), s.strokeWidth)
      2 -> {
        val outline = s.glint && contrast(s.fill, body) < 3.0 && contrast(EyeLight, body) >= 3.0 && contrast(s.fill, EyeLight) >= 3.0
        AvatarInk(
          Color(0xFF000000L or (if (lighter) EyeLight else s.fill).toLong()),
          if (outline) Color(0xFF000000L or EyeLight.toLong()) else null,
          2f,
        )
      }
      else -> AvatarInk(Color(0xFF000000L or s.fill.toLong()), strokeOf(s, s.fill), s.strokeWidth)
    }
  }
}

private fun strokeOf(s: BavSlot, own: Int): Color? = when (s.strokeKind) {
  1 -> Color(0xFF000000L or own.toLong())
  2 -> Color(0xFF000000L or s.stroke.toLong())
  else -> null
}

// ---- drawing ---------------------------------------------------------------------------------------------

/** Draws [frame] through the avatar crop into this scope's square. */
internal fun DrawScope.drawAvatarFrame(
  frame: BavFrame,
  inks: Array<AvatarInk>,
  file: BavFile,
  alpha: Float = 1f,
  halo: AvatarHalo? = null,
) {
  val unit = size.minDimension / AvatarCropSide
  val paths = frame.outlines(file)
  val clips = frame.clips(file)
  val entries = frame.entries
  scale(unit, unit, pivot = Offset.Zero) {
    translate(-AvatarCropX, -AvatarCropY) {
      if (halo != null && halo.width.value > 0f) {
        val gap = halo.width.toPx() / unit
        val outline = frame.silhouette(file)
        if (halo.color == null) {
          drawPath(outline, Color.Black, alpha, Fill, blendMode = BlendMode.Clear)
          drawPath(outline, Color.Black, alpha, Stroke(gap * 2f, join = StrokeJoin.Round), blendMode = BlendMode.Clear)
        } else {
          drawPath(outline, halo.color, alpha, Fill)
          drawPath(outline, halo.color, alpha, Stroke(gap * 2f, join = StrokeJoin.Round))
        }
      }
      for (i in paths.indices) {
        val slot = file.slots[entries[i * BavEntryInts]]
        val ink = inks[entries[i * BavEntryInts]]
        val opacity = entries[i * BavEntryInts + 3] / 255f * alpha
        if (opacity <= 0f) continue
        val fill = slot.fillOpacity * opacity
        val clip = clips[i]
        if (clip != null) {
          clipPath(clip) { drawEntry(paths[i], ink, fill, opacity) }
        } else {
          drawEntry(paths[i], ink, fill, opacity)
        }
      }
    }
  }
}

private fun DrawScope.drawEntry(path: Path, ink: AvatarInk, fill: Float, opacity: Float) {
  if (fill > 0f) drawPath(path, ink.fill, fill, Fill)
  if (ink.stroke != null && ink.strokeWidth > 0f) {
    drawPath(path, ink.stroke, opacity, Stroke(ink.strokeWidth, cap = StrokeCap.Butt, join = StrokeJoin.Miter))
  }
}

/** A character's silhouette filled in [color], in the box of the avatar it is the selection mark of. */
internal fun DrawScope.drawAvatarSilhouette(frame: BavFrame, file: BavFile, color: Color) {
  val unit = size.minDimension / AvatarCropSide
  scale(unit, unit, pivot = Offset.Zero) {
    translate(-AvatarCropX, -AvatarCropY) {
      drawPath(frame.silhouette(file), color, 1f, Fill)
    }
  }
}

// ---- playback --------------------------------------------------------------------------------------------

internal const val ClipIdle = 0
internal const val ClipReaction = 1
internal const val ClipWork = 2

/** The clock of one avatar: which clip is playing and where, advanced by [sample]. */
internal class AvatarPlayback {
  private var clip = ClipIdle
  private var start = 0L
  private var cycles = 1
  private var entranceStart = Long.MIN_VALUE

  fun play(next: Int, now: Long, repeats: Int = 1) {
    clip = next
    start = now
    cycles = max(1, repeats)
  }

  fun enter(now: Long) {
    entranceStart = now
    play(ClipIdle, now)
  }

  /** How far the character has faded in: 1 once it has, and with no entrance asked. */
  fun entrance(now: Long): Float =
    if (entranceStart == Long.MIN_VALUE) 1f else ((now - entranceStart) / ENTRANCE_NANOS.toFloat()).coerceIn(0f, 1f)

  val entering: Boolean get() = entranceStart != Long.MIN_VALUE

  /** The stored frame the clock is on, after it has run on to [now]: a clip that ends hands over to idle (or loops work). */
  fun sample(clips: Array<BavClip?>, now: Long): BavFrame? {
    var current = clips[clip] ?: clips[ClipIdle] ?: return null
    var elapsed = (now - start) / 1e9f
    if (clip != ClipIdle) {
      while (elapsed >= current.duration) {
        cycles--
        start += (current.duration * 1e9f).toLong()
        if (clip == ClipWork && cycles > 0) {
          current = clips[ClipWork] ?: break
        } else {
          clip = ClipIdle
          start = now
          cycles = 1
          current = clips[ClipIdle] ?: return null
        }
        elapsed = (now - start) / 1e9f
      }
    }
    val seconds = if (clip == ClipIdle) elapsed % current.duration else min(elapsed, current.duration)
    val slot = min(current.count - 1, (seconds / current.duration * current.count).toInt())
    return current.frames[current.grid[max(0, slot)]]
  }

  /** The nanoseconds to the next grid frame of the playing clip. */
  fun untilNextFrame(clips: Array<BavClip?>, now: Long): Long {
    val current = clips[clip] ?: clips[ClipIdle] ?: return 1_000_000_000L / GRID_FPS
    val step = 1e9f * current.duration / current.count
    val into = (now - start).toFloat() % step
    return max(1_000_000L, (step - into).toLong())
  }

  companion object {
    const val GRID_FPS = 30
    const val ENTRANCE_NANOS = 250_000_000L
  }
}

/**
 * `AgentAvatar`: [preset]'s character, [size] a side (Bloom's 64 when none), named [label]. [color] and [bodyColor] paint
 * it, [accessory] wears another's. A preset the app does not pack draws nothing (its box is still there).
 *
 * It moves unless [portrait] or [paused] (a still), the system's animations are off, [accessory] is not the preset's own, or it
 * is out of view or the app out of the foreground. A change of [reactionKey] plays its reaction, of [workingKey] its work at
 * the computer ([workingCycles] times), of [idleKey] brings it back to rest, of [entranceKey] fades it in; [interactive] makes
 * a tap on it play the reaction (the tap goes on to whatever is under it).
 */
@Composable
fun AgentAvatar(
  preset: String,
  size: AvatarSize? = null,
  label: String? = null,
  modifier: Modifier = Modifier,
  color: String? = null,
  bodyColor: String? = null,
  accessory: String? = null,
  accountColor: String? = null,
  portrait: Boolean = false,
  paused: Boolean = false,
  interactive: Boolean = false,
  reactionKey: Long? = null,
  workingKey: Long? = null,
  idleKey: Long? = null,
  entranceKey: Long? = null,
  workingCycles: Long = 1,
  halo: AvatarHalo? = null,
) = AgentAvatar(
  preset, size?.dp ?: 64.dp, label, modifier, color, bodyColor, accessory, accountColor, portrait, paused, interactive,
  reactionKey, workingKey, idleKey, entranceKey, workingCycles, halo,
)

@Composable
fun AgentAvatar(
  preset: String,
  size: Dp,
  label: String? = null,
  modifier: Modifier = Modifier,
  color: String? = null,
  bodyColor: String? = null,
  accessory: String? = null,
  accountColor: String? = null,
  portrait: Boolean = false,
  paused: Boolean = false,
  interactive: Boolean = false,
  reactionKey: Long? = null,
  workingKey: Long? = null,
  idleKey: Long? = null,
  entranceKey: Long? = null,
  workingCycles: Long = 1,
  halo: AvatarHalo? = null,
) {
  val context = LocalContext.current
  val still = remember(preset) { AgentAvatarFiles.still(context, preset) }
  val named = if (label == null) Modifier else Modifier.semantics { contentDescription = label }
  if (still == null) {
    androidx.compose.foundation.layout.Box(modifier.size(size).then(named))
    return
  }
  val own = AvatarAccessories.indexOf(AgentAvatarPresets.accessory[preset] ?: "none")
  val worn = accessory?.let { AvatarAccessories.indexOf(it) }?.takeIf { it >= 0 } ?: own
  val body = remember(still, color, bodyColor, accountColor) { avatarBodyPaint(still, color, bodyColor, accountColor) }
  val frozen = still.stills[worn] ?: still.stills[own] ?: BavFrame(IntArray(0))
  val animatable = !portrait && !paused && worn == own && ValueAnimator.areAnimatorsEnabled()

  // Visible, and the app in the foreground: nothing is drawn otherwise.
  var visible by remember { mutableStateOf(true) }
  val resumed = rememberResumed()
  val token = remember { Any() }
  val wants = animatable && visible && resumed
  androidx.compose.runtime.DisposableEffect(wants) {
    if (wants) AvatarBudget.ask(token)
    onDispose { AvatarBudget.release(token) }
  }
  val running = wants && token in AvatarBudget.allowed
  var loops by remember(preset) { mutableStateOf(AgentAvatarFiles.peekLoops(preset)) }
  if (animatable && loops == null) {
    LaunchedEffect(preset) { loops = withContext(Dispatchers.IO) { AgentAvatarFiles.loops(context, preset) } }
  }

  // What is on screen is a stored frame and the file whose slots and shapes it names.
  val stillInks = remember(still, body) { avatarInks(still, body) }
  val loopInks = remember(loops, body) { loops?.let { avatarInks(it, body) } }
  var shown by remember(preset) { mutableStateOf(AvatarShot(false, frozen), androidx.compose.runtime.neverEqualPolicy()) }
  var fade by remember { mutableFloatStateOf(1f) }
  val playback = remember(preset) { AvatarPlayback() }
  // The keys play when they change, not when the avatar first appears.
  val keys = remember { longArrayOf(reactionKey ?: Long.MIN_VALUE, workingKey ?: Long.MIN_VALUE, idleKey ?: Long.MIN_VALUE, entranceKey ?: Long.MIN_VALUE) }
  val cycles = rememberUpdatedState(workingCycles.toInt())

  val clips = loops?.clips
  if (running && clips != null) {
    LaunchedEffect(preset, reactionKey, workingKey, idleKey, entranceKey, loops) {
      val now = System.nanoTime()
      if (reactionKey != null && reactionKey != keys[0]) playback.play(ClipReaction, now)
      if (workingKey != null && workingKey != keys[1]) playback.play(ClipWork, now, cycles.value)
      if (idleKey != null && idleKey != keys[2]) playback.play(ClipIdle, now)
      if (entranceKey != null && entranceKey != keys[3]) playback.enter(now)
      keys[0] = reactionKey ?: Long.MIN_VALUE
      keys[1] = workingKey ?: Long.MIN_VALUE
      keys[2] = idleKey ?: Long.MIN_VALUE
      keys[3] = entranceKey ?: Long.MIN_VALUE
    }
    LaunchedEffect(preset, loops) {
      var last: BavFrame? = null
      while (isActive) {
        val now = System.nanoTime()
        playback.sample(clips, now)?.let {
          // A held frame is not a new one: nothing is redrawn for it.
          if (it !== last) {
            last = it
            shown = AvatarShot(true, it)
          }
        }
        val f = playback.entrance(now)
        if (f != fade) fade = f
        delay(max(1L, playback.untilNextFrame(clips, now) / 1_000_000L))
      }
    }
  }
  // Asked to hold still (a portrait, paused, animations off, another accessory): the preset's rest pose.
  if (!animatable) LaunchedEffect(frozen) { shown = AvatarShot(false, frozen); fade = 1f }

  val tap = if (interactive && clips != null) {
    Modifier.pointerInput(preset, loops) {
      awaitEachGesture {
        awaitFirstDown(requireUnconsumed = false, pass = PointerEventPass.Main)
        if (waitForUpOrCancellation() != null) playback.play(ClipReaction, System.nanoTime())
      }
    }
  } else Modifier

  Canvas(
    modifier
      .size(size)
      .then(named)
      .onVisibilityChanged(minFractionVisible = 0.01f) { visible = it }
      .then(tap),
  ) {
    val shot = shown
    val played = loops
    if (shot.loop && played != null && loopInks != null) {
      drawAvatarFrame(shot.frame, loopInks, played, fade, halo)
    } else {
      drawAvatarFrame(shot.frame, stillInks, still, fade, halo)
    }
  }
}

/** A frame on screen: its stored entries, and whether they name the loops file's slots (else the still's). */
internal class AvatarShot(val loop: Boolean, val frame: BavFrame)

/**
 * How many avatars move at once. Each animated frame is a fill of a few clipped outlines, cheap on a phone's GPU, but a screen of
 * a hundred characters is not: past [Cap] the others keep their rest pose until one of these is out of view or still.
 * First asked, first served, so what was moving keeps moving.
 */
internal object AvatarBudget {
  const val Cap = 24
  private val asked = LinkedHashSet<Any>()
  /** The avatars that may move: the first [Cap] that asked. Read it in composition and it recomposes when it changes. */
  var allowed by mutableStateOf<Set<Any>>(emptySet())
    private set

  private fun settle() {
    allowed = asked.take(Cap).toSet()
  }

  fun ask(token: Any) { if (asked.add(token)) settle() }
  fun release(token: Any) { if (asked.remove(token)) settle() }
}

/** Whether the app is in the foreground (its lifecycle at least STARTED). */
@Composable
internal fun rememberResumed(): Boolean {
  val owner = LocalLifecycleOwner.current
  var started by remember { mutableStateOf(owner.lifecycle.currentState.isAtLeast(Lifecycle.State.STARTED)) }
  androidx.compose.runtime.DisposableEffect(owner) {
    val observer = androidx.lifecycle.LifecycleEventObserver { _, _ ->
      started = owner.lifecycle.currentState.isAtLeast(Lifecycle.State.STARTED)
    }
    owner.lifecycle.addObserver(observer)
    onDispose { owner.lifecycle.removeObserver(observer) }
  }
  return started
}

// `AgentAvatar({ preset: "blue_beret", color: "violet", accessory: "none" })`: Bloom's agent avatar, drawn from the
// frames Bloom's own renderer produces for its presets (`AvatarBav.kt`, baked by `runtime/web/scripts/avatars/bake.ts`):
// the character in its paint (a named `color` or a `bodyColor`, eyes inked to read on it) and accessory, alive as
// React Native's is, with the same clips: it idles (a gesture, a blink), a change of `reactionKey` plays its reaction,
// of `workingKey` its work at the computer, of `entranceKey` it fades in. A character built from its parts, or in a mood, is
// drawn live by the engine (`AvatarLive.kt`) with the same clips and the same drawing. `.portrait()` is the still; the system's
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
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.BlendMode
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.graphicsLayer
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
import kotlinx.coroutines.withContext
import kotlin.math.max
import kotlin.math.min
import kotlin.math.pow

/** The crop every character is drawn through (Bloom's `VECTOR_AVATAR_VIEWBOX`): x, y and the side. */
internal const val AvatarCropX = 52f
internal const val AvatarCropY = 70f
internal const val AvatarCropSide = 216f

/**
 * A gap cut round a character's silhouette, [width] wide: painted in [color], or (without one) cut out of what is behind (which needs the
 * group the character is drawn in to be one layer: [AvatarGroup] is).
 */
class AvatarHalo(val width: Dp, val color: Color? = null) {
  private var gap = -1f
  private var stroke: Stroke? = null

  /** The round stroke of the gap `gap` canvas units wide, kept: drawing a frame allocates nothing. */
  internal fun stroke(gap: Float): Stroke {
    val kept = stroke
    if (kept != null && this.gap == gap) return kept
    return Stroke(gap * 2f, join = StrokeJoin.Round).also { stroke = it; this.gap = gap }
  }
}

private val Hex6 = Regex("#[0-9a-fA-F]{6}")
private val Hex3 = Regex("#[0-9a-fA-F]{3}")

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
      Hex6.matches(t) -> t.substring(1).toInt(16)
      Hex3.matches(t) -> t.substring(1).map { "$it$it" }.joinToString("").toInt(16)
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
internal class AvatarInk(val fill: Color, val stroke: Color?, val strokeWidth: Float) {
  /** The stroke's style, made once (a frame is drawn with no allocation). */
  val style: Stroke? = if (stroke != null && strokeWidth > 0f) Stroke(strokeWidth, cap = StrokeCap.Butt, join = StrokeJoin.Miter) else null
}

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
          drawPath(outline, Color.Black, alpha, halo.stroke(gap), blendMode = BlendMode.Clear)
        } else {
          drawPath(outline, halo.color, alpha, Fill)
          drawPath(outline, halo.color, alpha, halo.stroke(gap))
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
  if (ink.style != null) drawPath(path, ink.stroke!!, opacity, ink.style)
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
// `ClipDecline` (3), a sad mood's head shake: `AvatarLive.kt`.

/** The clock of one avatar: which clip is playing and where, advanced by [sample]. */
internal class AvatarPlayback {
  private var clip = ClipIdle
  private var start = 0L
  private var cycles = 1
  private var entranceStart = Long.MIN_VALUE

  /** When the frame [sample] returned gives way to another (nanoseconds, [System.nanoTime]'s clock). */
  var nextChange = 0L
    private set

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

  /**
   * The stored frame the clock is on, after it has run on to [now]: a clip that ends hands over to idle (or loops work). Allocates
   * nothing, and sets [nextChange] to the moment another frame is due.
   */
  fun sample(clips: Array<BavClip?>, now: Long): BavFrame? {
    var current = clips[clip] ?: clips[ClipIdle] ?: return null
    if (clips[clip] == null) clip = ClipIdle
    var elapsed = (now - start) / 1e9f
    if (clip != ClipIdle) {
      while (elapsed >= current.duration) {
        cycles--
        if (clip == ClipWork && cycles > 0) {
          start += (current.duration * 1e9f).toLong()
          current = clips[ClipWork] ?: break
        } else if (clip == ClipDecline) {
          // The shake was laid over the idle clip: the idle carries on where it is.
          clip = ClipIdle
          cycles = 1
          current = clips[ClipIdle] ?: return null
        } else {
          clip = ClipIdle
          start = now
          cycles = 1
          current = clips[ClipIdle] ?: return null
        }
        elapsed = (now - start) / 1e9f
        if (clip == ClipIdle) break
      }
    }
    val seconds = if (clip == ClipIdle) elapsed % current.duration else min(elapsed, current.duration)
    val slot = max(0, min(current.count - 1, (seconds / current.duration * current.count).toInt()))
    val cycleStart = now - (seconds * 1e9f).toLong()
    nextChange = max(now + 1_000_000L, cycleStart + (current.change(slot) * (current.duration / current.count) * 1e9f).toLong())
    return current.frame(slot)
  }

  companion object {
    const val ENTRANCE_NANOS = 250_000_000L
  }
}

/**
 * One moving avatar, as the clock sees it: its clips, its playback, and the two numbers its draw reads. [tick] runs when a frame of
 * its own is due and writes only what changed, so a character that holds a pose redraws nothing and is not woken for it.
 */
internal class AvatarRunner(
  private val clips: Array<BavClip?>,
  private val shown: androidx.compose.runtime.MutableState<BavFrame>,
  private val fade: androidx.compose.runtime.MutableFloatState,
) {
  val playback = AvatarPlayback()
  private var last: BavFrame? = null

  /** When this avatar next needs the clock ([System.nanoTime]'s clock). */
  var due = 0L
    private set

  fun tick(now: Long) {
    val frame = playback.sample(clips, now)
    if (frame != null && frame !== last) {
      last = frame
      shown.value = frame
    }
    val entrance = playback.entrance(now)
    if (entrance != fade.floatValue) fade.floatValue = entrance
    // Fading in is a frame at a time; otherwise the next change of pose is the next wake.
    due = if (entrance < 1f) now + FadeStepNanos else playback.nextChange
  }

  fun play(clip: Int, repeats: Int = 1) {
    playback.play(clip, System.nanoTime(), repeats)
    due = 0L
    AvatarClock.wake()
  }

  fun enter() {
    playback.enter(System.nanoTime())
    due = 0L
    AvatarClock.wake()
  }

  private companion object {
    const val FadeStepNanos = 16_000_000L
  }
}

/**
 * The one clock of every moving avatar. A single main-thread timer, set to the earliest moment any registered avatar needs a frame, and
 * not set at all while none is registered (the avatars out of view, the app in the background, or the system's animations off take no part):
 * a screen of avatars costs one wake for each change of pose of any of them, and nothing between.
 */
internal object AvatarClock {
  private val handler = android.os.Handler(android.os.Looper.getMainLooper())
  private val runners = ArrayList<AvatarRunner>()
  private val wakeUp = Runnable { run() }

  fun add(runner: AvatarRunner) {
    runners.add(runner)
    runner.tick(System.nanoTime())
    schedule()
  }

  fun remove(runner: AvatarRunner) {
    runners.remove(runner)
    if (runners.isEmpty()) handler.removeCallbacks(wakeUp) else schedule()
  }

  fun wake() = schedule()

  private fun run() {
    val now = System.nanoTime()
    for (i in runners.indices) {
      val runner = runners[i]
      if (runner.due <= now) runner.tick(now)
    }
    schedule()
  }

  private fun schedule() {
    handler.removeCallbacks(wakeUp)
    if (runners.isEmpty()) return
    var at = Long.MAX_VALUE
    for (i in runners.indices) at = min(at, runners[i].due)
    val delay = max(0L, (at - System.nanoTime() + 999_999L) / 1_000_000L)
    handler.postDelayed(wakeUp, delay)
  }
}

/** `.mood(…)`: the character's settled mood (the spec's `agentMood`). */
enum class AvatarMood { neutral, sad }

/**
 * `AgentAvatar`: [preset]'s character, [size] a side (Bloom's 64 when none), named [label]. [color] and [bodyColor] paint
 * it, [accessory] wears another's. A character built from parts ([shape], [eyes], [eyewear], [eyeSpacing], or no preset) and a
 * character in a [mood] are drawn live by the engine (`AvatarLive.kt`), as the DOM draws them (`drawsLive`); an exact preset draws
 * its baked frames. A preset the app does not pack, and a part the catalogue does not have, draw nothing (the box is still there).
 *
 * It moves unless [portrait] or [paused] (a still), the system's animations are off, [accessory] is not the preset's own, or it
 * is out of view or the app out of the foreground. A change of [reactionKey] plays its reaction, of [workingKey] its work at
 * the computer ([workingCycles] times), of [idleKey] brings it back to rest, of [entranceKey] fades it in; [interactive] makes
 * a tap on it play the reaction (the tap goes on to whatever is under it). A sad character shakes its head once, then stays dejected.
 */
@Composable @androidx.compose.ui.UiComposable
fun AgentAvatar(
  preset: String? = null,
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
  shape: String? = null,
  eyes: String? = null,
  eyewear: String? = null,
  eyeSpacing: Double? = null,
  mood: AvatarMood? = null,
) = AgentAvatar(
  preset, size?.dp ?: 64.dp, label, modifier, color, bodyColor, accessory, accountColor, portrait, paused, interactive,
  reactionKey, workingKey, idleKey, entranceKey, workingCycles, halo, shape, eyes, eyewear, eyeSpacing, mood,
)

@Composable @androidx.compose.ui.UiComposable
fun AgentAvatar(
  preset: String? = null,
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
  shape: String? = null,
  eyes: String? = null,
  eyewear: String? = null,
  eyeSpacing: Double? = null,
  mood: AvatarMood? = null,
) {
  val named = if (label == null) Modifier else Modifier.semantics { contentDescription = label }
  val context = LocalContext.current.applicationContext
  val keys = AvatarKeys(reactionKey, workingKey, idleKey, entranceKey, workingCycles)
  if (drawsLive(preset, shape, eyes, eyewear, eyeSpacing, mood)) {
    fun part(value: String?) = value?.takeIf { it.isNotEmpty() }
    val look = AvatarLook(part(preset), part(shape), part(eyes), part(eyewear), part(accessory), eyeSpacing)
    val key = LiveAvatars.key(look, mood)
    // The still is made once per look and mood on the engine's thread; the first avatar of a look waits for it, the rest find it kept.
    var still by remember(key) { mutableStateOf(LiveAvatars.peekStill(key)) }
    if (still == null && !LiveAvatars.isMissing(key)) {
      LaunchedEffect(key) { still = withContext(AvatarEngine.dispatcher) { LiveAvatars.loadStill(context, look, mood) } }
    }
    val file = still
    val frozen = file?.stills?.get(0)
    if (file == null || frozen == null) {
      androidx.compose.foundation.layout.Box(modifier.size(size).then(named))
      return
    }
    val animatable = !portrait && !paused && ValueAnimator.areAnimatorsEnabled()
    var loops by remember(key) { mutableStateOf(LiveAvatars.peekLoops(key)) }
    if (animatable && loops == null) {
      LaunchedEffect(key) { loops = withContext(AvatarEngine.dispatcher) { LiveAvatars.loadLoops(context, look, mood) } }
    }
    val body = remember(file, color, bodyColor, accountColor) { avatarBodyPaint(file, color, bodyColor, accountColor) }
    AvatarFrames(key, file, frozen, loops?.file, body, animatable, interactive, keys, size, modifier.then(named), halo)
    return
  }
  if (preset == null) {
    androidx.compose.foundation.layout.Box(modifier.size(size).then(named))
    return
  }
  // A preset's still is read and made once, off the main thread; the first avatar of a preset waits a frame for it, the rest find it kept.
  var still by remember(preset) { mutableStateOf(AgentAvatarFiles.peekStill(preset)) }
  if (still == null && !AgentAvatarFiles.isMissing(preset)) {
    LaunchedEffect(preset) { still = withContext(Dispatchers.IO) { AgentAvatarFiles.loadStill(context, preset) } }
  }
  val file = still
  if (file == null) {
    androidx.compose.foundation.layout.Box(modifier.size(size).then(named))
    return
  }
  val own = AvatarAccessories.indexOf(AgentAvatarPresets.accessory[preset] ?: "none")
  val worn = accessory?.let { AvatarAccessories.indexOf(it) }?.takeIf { it >= 0 } ?: own
  val body = remember(file, color, bodyColor, accountColor) { avatarBodyPaint(file, color, bodyColor, accountColor) }
  val frozen = file.stills[worn] ?: file.stills[own] ?: BavFrame(IntArray(0)).also { it.file = file }
  // An accessory other than the preset's own is its still: the preset's clips are authored for its own.
  val animatable = !portrait && !paused && worn == own && ValueAnimator.areAnimatorsEnabled()
  var loops by remember(preset) { mutableStateOf(AgentAvatarFiles.peekLoops(preset)) }
  if (animatable && loops == null) {
    LaunchedEffect(preset) { loops = withContext(Dispatchers.IO) { AgentAvatarFiles.loadLoops(context, preset) } }
  }
  AvatarFrames(preset, file, frozen, loops, body, animatable, interactive, keys, size, modifier.then(named), halo)
}

/** What plays when a key changes: the reaction, the work ([workingCycles] times), the rest, the entrance. */
internal class AvatarKeys(val reaction: Long?, val working: Long?, val idle: Long?, val entrance: Long?, val workingCycles: Long)

/** The slots' inks for a file and a body paint, made again only when the file has more slots (a live character's grow). */
private class AvatarInkSet(private val file: BavFile, private val body: Int) {
  private var inks: Array<AvatarInk> = avatarInks(file, body)

  fun get(): Array<AvatarInk> {
    if (inks.size != file.slots.size) inks = avatarInks(file, body)
    return inks
  }
}

/**
 * A character's frames, alive: [still]'s [frozen] frame at rest, [loops]' clips playing (with a head shake first when they have one),
 * on the one clock ([AvatarClock]) while it is [animatable], in view and the app in the foreground. A preset's and a live character's
 * alike ([key] names which).
 */
@Composable @androidx.compose.ui.UiComposable
private fun AvatarFrames(
  key: String,
  still: BavFile,
  frozen: BavFrame,
  loops: BavFile?,
  body: Int,
  animatable: Boolean,
  interactive: Boolean,
  keys: AvatarKeys,
  size: Dp,
  modifier: Modifier,
  halo: AvatarHalo?,
) {
  // In view, and the app in the foreground: nothing moves otherwise (an avatar that is not registered is not woken, ever).
  var visible by remember { mutableStateOf(true) }
  val resumed = rememberResumed()
  val stillInks = remember(still, body) { AvatarInkSet(still, body) }
  val loopInks = remember(loops, body) { loops?.let { AvatarInkSet(it, body) } }
  val shown = remember(key) { mutableStateOf(frozen) }
  val fade = remember { androidx.compose.runtime.mutableFloatStateOf(1f) }
  val played = if (animatable) loops else null
  val runner = remember(played) {
    played?.let { file ->
      AvatarRunner(file.clips, shown, fade).also { runner ->
        // A sad character starts by shaking its head (the kit's `initialVectorMood`).
        if (file.clips[ClipDecline] != null) runner.playback.play(ClipDecline, System.nanoTime())
      }
    }
  }
  val running = animatable && visible && resumed && runner != null
  if (runner != null) {
    androidx.compose.runtime.DisposableEffect(runner, running) {
      if (running) AvatarClock.add(runner)
      onDispose { if (running) AvatarClock.remove(runner) }
    }
    // The keys play when they change, not when the avatar first appears.
    val last = remember { longArrayOf(keys.reaction ?: Long.MIN_VALUE, keys.working ?: Long.MIN_VALUE, keys.idle ?: Long.MIN_VALUE, keys.entrance ?: Long.MIN_VALUE) }
    LaunchedEffect(runner, keys.reaction, keys.working, keys.idle, keys.entrance) {
      if (running) {
        if (keys.reaction != null && keys.reaction != last[0]) runner.play(ClipReaction)
        if (keys.working != null && keys.working != last[1]) runner.play(ClipWork, keys.workingCycles.toInt())
        if (keys.idle != null && keys.idle != last[2]) runner.play(ClipIdle)
        if (keys.entrance != null && keys.entrance != last[3]) runner.enter()
      }
      last[0] = keys.reaction ?: Long.MIN_VALUE
      last[1] = keys.working ?: Long.MIN_VALUE
      last[2] = keys.idle ?: Long.MIN_VALUE
      last[3] = keys.entrance ?: Long.MIN_VALUE
    }
  }
  // Asked to hold still (a portrait, paused, animations off, another accessory): the rest pose.
  if (!animatable) LaunchedEffect(frozen) { shown.value = frozen; fade.floatValue = 1f }

  val tap = if (interactive && runner != null) {
    Modifier.pointerInput(runner) {
      awaitEachGesture {
        awaitFirstDown(requireUnconsumed = false, pass = PointerEventPass.Main)
        if (waitForUpOrCancellation() != null && running) runner.play(ClipReaction)
      }
    }
  } else Modifier

  Canvas(
    modifier
      .size(size)
      // Its own layer: a new frame of this avatar re-records this avatar's display list, not the scrolling content it sits in. Not a
      // texture of its own (measured: no cheaper, and a GPU buffer for each avatar), and a halo cut out of what is behind (a group's
      // gap) reaches the group's layer through it.
      .graphicsLayer()
      .onVisibilityChanged(minFractionVisible = 0.01f) { visible = it }
      .then(tap),
  ) {
    // The only thing read here is the state the clock writes: a new frame redraws this avatar and nothing else.
    val frame = shown.value
    if (frame.file === still) drawAvatarFrame(frame, stillInks.get(), still, fade.floatValue, halo)
    else loopInks?.let { drawAvatarFrame(frame, it.get(), frame.file, fade.floatValue, halo) }
  }
}

/** Whether the app is in the foreground (its lifecycle at least STARTED): one observer for each lifecycle, whatever draws. */
@Composable @androidx.compose.ui.UiComposable
internal fun rememberResumed(): Boolean {
  val owner = LocalLifecycleOwner.current
  return Foreground.of(owner).value
}

private object Foreground {
  private val states = java.util.WeakHashMap<androidx.lifecycle.LifecycleOwner, androidx.compose.runtime.MutableState<Boolean>>()

  fun of(owner: androidx.lifecycle.LifecycleOwner): androidx.compose.runtime.MutableState<Boolean> = synchronized(states) {
    states.getOrPut(owner) {
      val state = mutableStateOf(owner.lifecycle.currentState.isAtLeast(Lifecycle.State.STARTED))
      owner.lifecycle.addObserver(
        androidx.lifecycle.LifecycleEventObserver { _, _ -> state.value = owner.lifecycle.currentState.isAtLeast(Lifecycle.State.STARTED) },
      )
      state
    }
  }
}

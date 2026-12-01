// Bloom's toasts for the kotlin-compose backend (ADR 0003): `toast(…)` (the checker's
// `CallRes::Toast`) and the stack that draws them, as Bloom's React Native toaster does on a phone
// (src/toast): the notification card at its compact scale, the newest in front at the bottom edge,
// up to three stacked behind it, each dismissed after its duration or with a swipe to the left.
package so.oxy.bloom.ui

import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.tween
import androidx.compose.foundation.border
import androidx.compose.foundation.gestures.detectHorizontalDragGestures
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.navigationBars
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.layout.windowInsetsPadding
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicText
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableStateListOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.layout.onSizeChanged
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.unit.TextUnit
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch

/** A toast on the stack: what it says, its kind, and how long it stays (`null`: until dismissed). */
class ToastEntry internal constructor(
  val id: Any,
  val title: String,
  val type: String?,
  val description: String?,
  val durationMs: Long?,
)

/** The toasts on screen, newest last (`toast-store.ts`). Every [BloomToaster] draws this one stack. */
object BloomToasts {
  val entries = mutableStateListOf<ToastEntry>()
  private var next = 0L

  internal fun add(entry: (Any) -> ToastEntry, id: Any?): Any {
    val key: Any = id ?: synchronized(this) { ++next }
    val made = entry(key)
    val at = entries.indexOfFirst { it.id == key }
    if (at >= 0) entries[at] = made else entries.add(made)
    return key
  }

  /** Dismisses the toast `id`, or every toast. */
  fun dismiss(id: Any? = null) {
    if (id == null) entries.clear() else entries.removeAll { it.id == id }
  }
}

/**
 * `toast("Saved")`, `toast("Couldn't save", type: "error", description: "Try again")`: shows a toast
 * and returns its id. `type` is `success`, `error`, `warning`, `info` or `loading` (a spinner, kept
 * until dismissed or replaced); `duration` is in milliseconds (3000 by default); a toast with the
 * `id` of one on screen replaces it.
 */
fun toast(
  message: Any?,
  type: String? = null,
  description: String? = null,
  duration: Number? = null,
  id: Any? = null,
): Any = BloomToasts.add({ key ->
  val ms = when {
    duration != null -> duration.toLong()
    type == "loading" -> null
    else -> TOAST_DURATION_MS
  }
  ToastEntry(key, message?.toString() ?: "", type, description, ms)
}, id)

/** `toastDefaults.duration`. */
private const val TOAST_DURATION_MS = 3000L
/** `visibleToasts`, `gap`'s stacked offset (`stackGap`), `TOAST_MAX_ROW_WIDTH`, `MIN_STACK_SCALE_X`. */
private const val VISIBLE_TOASTS = 3
private val STACK_GAP = 8.dp
private val MAX_ROW_WIDTH = (400 + 16 * 2).dp
private const val MIN_STACK_SCALE_X = 0.8f

/**
 * The toast stack, drawn over the content beside it (the app's root): bottom-right, which on a phone
 * is the bottom edge, `max(inset + 8, 16)` above it, the row up to 432 wide with 16 at each side.
 */
@Composable
fun BloomToaster(modifier: Modifier = Modifier) {
  val entries = BloomToasts.entries
  BoxWithConstraints(
    modifier.fillMaxSize().windowInsetsPadding(WindowInsets.navigationBars).padding(bottom = 8.dp),
    contentAlignment = Alignment.BottomEnd,
  ) {
    val rowWidth = minOf(maxWidth, MAX_ROW_WIDTH)
    val shown = entries.takeLast(VISIBLE_TOASTS)
    // The front toast's height: a collapsed stack shows the rows behind at that height, their
    // tops `stackGap` apart (`calculateToastVisibleHeight`), their content hidden.
    val front = remember { androidx.compose.runtime.mutableIntStateOf(0) }
    for ((index, entry) in shown.withIndex()) {
      val behind = shown.size - 1 - index
      key(entry.id) {
        ToastRow(entry, behind, rowWidth.value, front)
      }
    }
  }
}

@Composable
private fun ToastRow(entry: ToastEntry, behind: Int, rowWidth: Float, front: androidx.compose.runtime.MutableIntState) {
  val scope = rememberCoroutineScope()
  val density = LocalDensity.current
  // Enter: from 50 below, fading in, over 300 ms (`ENTERING_ANIMATION_DURATION`).
  val y = remember { Animatable(50f) }
  val alpha = remember { Animatable(0f) }
  val x = remember { Animatable(0f) }
  LaunchedEffect(Unit) {
    launch { y.animateTo(0f, tween(300)) }
    alpha.animateTo(1f, tween(300))
  }
  // Every toast runs its own timer, in front or behind (the engine pauses it only for hover, the
  // app in the background and an expanded stack); a replacement (`id`) starts it again.
  LaunchedEffect(entry) {
    val ms = entry.durationMs ?: return@LaunchedEffect
    delay(ms)
    launch { y.animateTo(50f, tween(200)) }
    alpha.animateTo(0f, tween(200))
    BloomToasts.dismiss(entry.id)
  }
  val stackScale = if (behind == 0) 1f else maxOf(MIN_STACK_SCALE_X, 1f - (STACK_GAP.value * behind * 2) / rowWidth)
  val lift = with(density) { (STACK_GAP * behind).toPx() }
  Box(
    Modifier
      .widthIn(max = MAX_ROW_WIDTH)
      .fillMaxWidth()
      .graphicsLayer {
        translationY = y.value * density.density - lift
        translationX = x.value
        scaleX = stackScale
        this.alpha = alpha.value
      }
      .then(
        if (behind == 0) {
          Modifier.onSizeChanged { front.intValue = it.height }
        } else if (front.intValue > 0) {
          Modifier.height(with(density) { front.intValue.toDp() })
        } else {
          Modifier
        },
      )
      .pointerInput(entry.id) {
        // Swipe to the left (`swipeToDismissDirection`): past a third of the row, it goes.
        detectHorizontalDragGestures(
          onDragEnd = {
            scope.launch {
              if (x.value < -size.width / 3f) {
                x.animateTo(-size.width.toFloat() * 1.2f, tween(200))
                BloomToasts.dismiss(entry.id)
              } else {
                x.animateTo(0f, tween(200))
              }
            }
          },
        ) { _, drag -> scope.launch { x.snapTo(minOf(0f, x.value + drag)) } }
      },
  ) {
    ToastCard(entry, contentVisible = behind == 0)
  }
}

/**
 * The card (`ToastContent`): the notification card at the toast's compact scale, radius 16 with a
 * 1 px outline, 12 above and below, 16 at the sides; a 28 status disc with the 20 glyph; the title
 * in `body-medium`, the description in `body-regular`.
 */
@Composable
private fun ToastCard(entry: ToastEntry, contentVisible: Boolean) {
  val p = BloomTheme.palette
  val shape = RoundedCornerShape(16.dp)
  // `resolveNotificationPaint`'s status discs (`resolveAccentColors(…, 'subtle')`).
  val (disc, accent) = when (entry.type) {
    "success" -> p.successSubtle to p.successText
    "error" -> p.errorSubtle to p.errorText
    "warning" -> p.warningSubtle to p.warningText
    "info" -> p.infoSubtle to p.infoText
    else -> p.muted to p.mutedForeground
  }
  val glyph = when (entry.type) {
    "success" -> Icons.checkboxCircleFill
    "error" -> Icons.errorWarningFill
    "warning" -> Icons.alertFill
    "info" -> Icons.informationFill
    else -> null
  }
  val sans = BloomFonts.sans()
  fun style(ramp: TextStyle, color: Color) =
    textStyleOf(ramp, TextUnit.Unspecified).copy(color = color, fontFamily = sans)
  Row(
    Modifier
      .padding(horizontal = 16.dp)
      .fillMaxWidth()
      .then(if (contentVisible) Modifier else Modifier.fillMaxHeight())
      .bloomElevation(shape, if (LocalDark.current) TOAST_SHADOW_DARK else TOAST_SHADOW_LIGHT)
      .bloomMaterial(shape, p.card)
      .border(1.dp, p.input, shape)
      .padding(start = 16.dp, end = 16.dp, top = 12.dp, bottom = 12.dp)
      .semantics { liveRegion = LiveRegionMode.Polite },
    horizontalArrangement = Arrangement.spacedBy(12.dp),
    verticalAlignment = if (entry.description == null) Alignment.CenterVertically else Alignment.Top,
  ) {
    if (!contentVisible) return@Row
    if (entry.type == "loading" || glyph != null) {
      Box(Modifier.size(28.dp).clip(CircleShape).bloomMaterial(CircleShape, disc, sheen = false, rim = false), contentAlignment = Alignment.Center) {
        if (entry.type == "loading") BloomSpinner(20.dp, accent) else Icon(glyph!!, IconSize.md, accent)
      }
    }
    Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(4.dp)) {
      BasicText(entry.title, style = style(Font.bodyMedium, p.foreground))
      if (entry.description != null) BasicText(entry.description, style = style(Font.bodyRegular, p.mutedForeground))
    }
  }
}

/** `NOTIFICATION_SHADOW`: two soft layers under the card. */
private val TOAST_SHADOW_LIGHT = listOf(
  ElevationLayer(0f, 1f, 1f, Color.Black.copy(alpha = 0.04f)),
  ElevationLayer(0f, 4f, 4f, Color.Black.copy(alpha = 0.02f)),
)
private val TOAST_SHADOW_DARK = listOf(
  ElevationLayer(0f, 1f, 1f, Color.Black.copy(alpha = 0.14f)),
  ElevationLayer(0f, 4f, 4f, Color.Black.copy(alpha = 0.10f)),
)

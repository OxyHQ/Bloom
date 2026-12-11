// `Collapsible(open) { … }` on Android, as the DOM's `collapsible.ts` draws it (the kit's `Collapsible`): its content, shown while `open` is
// true. What opens it is the screen's: it draws no trigger. It opens by its height, from nothing to what it holds, while its content fades in
// over the same timing (300 ms ease-in-out, or `revealMotion`'s); with the system's animations off it opens and shuts at once. Shut, it takes
// no room and nothing in it is reached by a screen reader or a press; open and at rest it stops clipping. `revealsOnAppear`: drawn open, it
// opens from nothing. `keepsMounted = false`: its content leaves the composition once it has shut (it stays, its state with it, by default).
package so.oxy.bloom.ui

import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.CubicBezierEasing
import androidx.compose.animation.core.tween
import androidx.compose.foundation.layout.Column
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.remember
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clipToBounds
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.layout.layout
import androidx.compose.ui.semantics.clearAndSetSemantics
import kotlin.math.roundToInt
import so.oxy.bloom.std.Animation

/** The kit's reveal: 300 ms over CSS's ease-in-out. */
private val CollapsibleEasing = CubicBezierEasing(0.42f, 0f, 0.58f, 1f)
private const val COLLAPSIBLE_MS = 300

@Composable
fun Collapsible(
  open: Boolean,
  revealMotion: Animation? = null,
  revealsOnAppear: Boolean = false,
  keepsMounted: Boolean = true,
  modifier: Modifier = Modifier,
  content: @Composable () -> Unit,
) {
  val progress = remember { Animatable(if (open && !revealsOnAppear) 1f else 0f) }
  val scale = animationsScale()
  LaunchedEffect(open) {
    val to = if (open) 1f else 0f
    if (progress.value == to) return@LaunchedEffect
    val ms = ((revealMotion?.duration?.toInt() ?: COLLAPSIBLE_MS) * scale).roundToInt()
    if (ms <= 0) progress.snapTo(to)
    else {
      val curve = revealMotion?.curve
      val easing = if (curve != null && curve.size == 4) {
        CubicBezierEasing(curve[0].toFloat(), curve[1].toFloat(), curve[2].toFloat(), curve[3].toFloat())
      } else CollapsibleEasing
      progress.animateTo(to, tween(ms, easing = easing))
    }
  }
  val p = progress.value
  if (p == 0f && !open && !keepsMounted) return
  val atRest = p == 1f && open
  var frame = modifier
  if (!atRest) frame = frame.clipToBounds()
  frame = frame.layout { measurable, constraints ->
    val placeable = measurable.measure(constraints.copy(minHeight = 0))
    val height = (placeable.height * progress.value).roundToInt()
    layout(placeable.width, height) { placeable.place(0, 0) }
  }
  if (!open) frame = frame.clearAndSetSemantics {}
  Column(frame.graphicsLayer { alpha = progress.value }) {
    content()
  }
}

/** The system's animator duration scale (0 when animations are off), read once per composition. */
@Composable
private fun animationsScale(): Float {
  val context = androidx.compose.ui.platform.LocalContext.current
  return remember(context) {
    runCatching {
      android.provider.Settings.Global.getFloat(context.contentResolver, android.provider.Settings.Global.ANIMATOR_DURATION_SCALE, 1f)
    }.getOrDefault(1f)
  }
}

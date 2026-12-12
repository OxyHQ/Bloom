// `Lottie(source)` (the DOM's `lottie.ts`): a Lottie animation, Oxy's stickers, drawn by Airbnb's lottie-compose. It plays only while it
// is on screen (`onVisibilityChanged`), its route is in front and the app is in the foreground; anything else holds it where it is, and a
// held animation draws no frame. Under the system's animations off (`animator_duration_scale` 0) it is still: its fallback alone (nothing is
// loaded), else the animation's first frame. A source is fetched and parsed once: lottie's composition cache keeps it by its URL (or by the
// JSON's text), for every Lottie of it.

package so.oxy.bloom.ui

import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.runtime.Composable
import androidx.compose.runtime.SideEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.layout.onVisibilityChanged
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.semantics.clearAndSetSemantics
import com.airbnb.lottie.compose.LottieAnimation
import com.airbnb.lottie.compose.LottieCompositionSpec
import com.airbnb.lottie.compose.LottieConstants
import com.airbnb.lottie.compose.animateLottieCompositionAsState
import com.airbnb.lottie.compose.rememberLottieComposition

/**
 * The animation at [source] (a URL, or the animation's JSON itself: text starting with `{`), filling its box (square unless its frame
 * says), kept whole in it. It plays once ([loop]: again and again) at [speed]; [paused] and `autoplay = false` hold it. [fallback] is drawn
 * until the animation is ready, where it cannot be loaded, and with animations off. [decorative] hides it from assistive technology.
 */
@Composable @androidx.compose.ui.UiComposable
fun Lottie(
  source: String,
  loop: Boolean = false,
  speed: Double = 1.0,
  autoplay: Boolean = true,
  paused: Boolean = false,
  fallback: (@Composable () -> Unit)? = null,
  decorative: Boolean = false,
  modifier: Modifier = Modifier,
) {
  val still = LocalContext.current.let {
    android.provider.Settings.Global.getFloat(it.contentResolver, android.provider.Settings.Global.ANIMATOR_DURATION_SCALE, 1f) == 0f
  }
  var visible by remember { mutableStateOf(false) }
  val inFront = LocalRouteInFront.current
  val foreground = rememberResumed()
  val trimmed = source.trim()
  // Nothing is loaded before it is first on screen, nor for a still that has a fallback of its own.
  var wanted by remember(trimmed) { mutableStateOf(false) }
  val wants = visible && trimmed.isNotEmpty() && !(still && fallback != null)
  if (wants && !wanted) SideEffect { wanted = true }
  val spec = when {
    !wanted -> null
    trimmed.startsWith("{") -> LottieCompositionSpec.JsonString(trimmed)
    else -> LottieCompositionSpec.Url(trimmed)
  }
  val composition = if (spec != null) rememberLottieComposition(spec).value else null
  val playing = visible && inFront && foreground && autoplay && !paused && !still
  val progress by animateLottieCompositionAsState(
    composition,
    isPlaying = playing,
    restartOnPlay = false,
    iterations = if (loop) LottieConstants.IterateForever else 1,
    speed = speed.toFloat().takeIf { it.isFinite() && it > 0f } ?: 1f,
  )
  Box(
    modifier
      .aspectRatio(1f)
      .then(if (decorative) Modifier.clearAndSetSemantics {} else Modifier)
      .onVisibilityChanged(minFractionVisible = 0.01f) { visible = it },
    contentAlignment = Alignment.Center,
  ) {
    if (composition != null) {
      LottieAnimation(
        composition = composition,
        progress = { if (still) 0f else progress },
        contentScale = ContentScale.Fit,
        modifier = Modifier.fillMaxSize(),
      )
    } else if (fallback != null) {
      Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) { fallback() }
    }
  }
}

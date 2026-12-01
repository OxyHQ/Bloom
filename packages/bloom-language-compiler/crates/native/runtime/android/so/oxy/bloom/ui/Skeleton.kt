// `Skeleton(shape)` and `SkeletonGroup { }`: Bloom's `Skeleton` shapes and `Skeleton.Region`
// (`src/skeleton/Skeleton.tsx`), drawn as React Native draws them on Android.
package so.oxy.bloom.ui

import android.content.ContentResolver
import android.content.Context
import android.database.ContentObserver
import android.os.Handler
import android.os.Looper
import android.provider.Settings
import androidx.compose.animation.core.CubicBezierEasing
import androidx.compose.animation.core.Easing
import androidx.compose.animation.core.RepeatMode
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.rememberInfiniteTransition
import androidx.compose.animation.core.tween
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.State
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.graphics.Shape
import androidx.compose.ui.graphics.drawOutline
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.TextUnit
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.isSpecified
import kotlin.math.round

/** `Skeleton(.text)`'s shape: a line of text, a circle, a pill or a box (the spec's `SkeletonShape`). */
enum class SkeletonShape { text, circle, pill, box }

// The shimmer, as `Skeleton.tsx`'s `useShimmer` plays it: the opacity from 1 to 0.4 and back,
// 750 ms each way (`SHIMMER_DURATION` / 2), on `Animated.timing`'s default easing.
private const val SHIMMER_HALF_MS = 750
private const val SHIMMER_MIN_OPACITY = 0.4f
private const val SHIMMER_MAX_OPACITY = 1f

/** React Native's `Easing.ease`: `bezier(0.42, 0, 1, 1)`. */
private val RnEase = CubicBezierEasing(0.42f, 0f, 1f, 1f)

/** `Animated.timing`'s default easing, `Easing.inOut(Easing.ease)`: the ease forward, then mirrored. */
private val RnEaseInOut = Easing { t -> if (t < 0.5f) RnEase.transform(t * 2f) / 2f else 1f - RnEase.transform((1f - t) * 2f) / 2f }

/** The opacity a `SkeletonGroup` drives its shapes with: one animation for the whole region. */
private val LocalSkeletonShimmer = staticCompositionLocalOf<State<Float>?> { null }

/**
 * Whether the viewer asked Android for reduced motion, as React Native's `AccessibilityInfo`
 * reads it (`isReduceMotionEnabled`): the global transition animation scale at 0. It follows the
 * setting live, through one observer for the process, as Bloom's `usePrefersReducedMotion` does.
 */
private object ReducedMotion {
  private val state = mutableStateOf(false)
  private var observing = false

  private fun read(resolver: ContentResolver): Boolean {
    val raw = Settings.Global.getString(resolver, Settings.Global.TRANSITION_ANIMATION_SCALE) ?: return false
    // Some locales write the decimal separator as a comma.
    return raw.replace(',', '.').toFloatOrNull() == 0f
  }

  fun observe(context: Context): State<Boolean> {
    if (!observing) {
      observing = true
      val resolver = context.applicationContext.contentResolver
      state.value = read(resolver)
      val observer = object : ContentObserver(Handler(Looper.getMainLooper())) {
        override fun onChange(selfChange: Boolean) {
          state.value = read(resolver)
        }
      }
      resolver.registerContentObserver(
        Settings.Global.getUriFor(Settings.Global.TRANSITION_ANIMATION_SCALE),
        false,
        observer,
      )
    }
    return state
  }
}

/** The shimmer's opacity: the group's, else a loop of its own, held at 1 under reduced motion. */
@Composable
private fun skeletonShimmer(): State<Float> {
  LocalSkeletonShimmer.current?.let { return it }
  return ownShimmer()
}

@Composable
private fun ownShimmer(): State<Float> {
  val reduced = ReducedMotion.observe(LocalContext.current).value
  if (reduced) return remember { mutableStateOf(SHIMMER_MAX_OPACITY) }
  return rememberInfiniteTransition(label = "skeleton").animateFloat(
    initialValue = SHIMMER_MAX_OPACITY,
    targetValue = SHIMMER_MIN_OPACITY,
    animationSpec = infiniteRepeatable(tween(SHIMMER_HALF_MS, easing = RnEaseInOut), RepeatMode.Reverse),
    label = "skeleton opacity",
  )
}

/** A length the emitter passes: a token (`Dp`, `Length.full`) or points computed as it renders. */
private fun skeletonLength(value: Any?): Dp? = when (value) {
  is Dp -> value
  is Double -> value.dp
  is Long -> value.toInt().dp
  is Int -> value.dp
  is Float -> value.dp
  else -> null
}

/** Bloom's "Loading" (`COMMON_MESSAGES.loading`), in each language Bloom translates it to. */
private val LoadingWord = mapOf(
  "ar" to "جارٍ التحميل",
  "bn" to "লোড হচ্ছে",
  "ca" to "S'està carregant",
  "de" to "Wird geladen",
  "es" to "Cargando",
  "fr" to "Chargement",
  "hi" to "लोड हो रहा है",
  "id" to "Memuat",
  "it" to "Caricamento",
  "ja" to "読み込み中",
  "pt" to "Carregando",
  "ru" to "Загрузка",
  "tr" to "Yükleniyor",
  "zh" to "正在加载",
)

/**
 * A text line's height, as the TypeScript runtime's `resolveFont` gives `Skeleton.Text` its
 * `lineHeight`: a set leading (in points, or a multiple of the font's size, Bloom's 13 without
 * one, rounded to two places as NativeWind writes it), else a ramp font's line, else 14.
 */
private fun skeletonLineHeight(font: TextStyle?, leading: TextUnit): Float {
  if (leading.isSpecified) {
    if (leading.isSp) return leading.value
    val size = font?.fontSize?.takeIf { it.isSp }?.value ?: 13f
    return round(size * leading.value * 100f) / 100f
  }
  val line = font?.lineHeight
  if (line != null && line.isSp && line.value > 0f) return line.value
  return 14f
}

/** Draws the skeleton's fill in [shape] at the shimmer's opacity, read as it draws (no recomposition). */
private fun Modifier.skeletonFill(shape: Shape, fill: androidx.compose.ui.graphics.Color, opacity: State<Float>): Modifier =
  drawBehind { drawOutline(shape.createOutline(size, layoutDirection, this), fill, alpha = opacity.value) }

/**
 * `Skeleton(shape)` (Bloom's `Skeleton.Text`, `.Circle`, `.Pill` and `.Box`): the theme's muted
 * fill, shimmering. Its frame is its size, as the TypeScript runtime's `drawSkeleton` reads it: a
 * text line is as wide as it is given up to its frame's [width] and as tall as its [font] and
 * [leading] make a line (a bar of 70% of it, 15% above and below); a circle's and a pill's size
 * is its frame's [height], else its [width] (a pill 1.618 times as wide); a box takes its frame
 * and its [corner] (8 without one). It is hidden from assistive technology.
 */
@Composable
fun Skeleton(
  shape: SkeletonShape,
  width: Any? = null,
  height: Any? = null,
  corner: Any? = null,
  font: TextStyle? = null,
  leading: TextUnit = TextUnit.Unspecified,
  testID: String? = null,
  modifier: Modifier = Modifier,
) {
  val fill = BloomTheme.palette.muted
  val opacity = skeletonShimmer()
  var m = modifier.clearAndSetSemantics {}
  if (testID != null) m = m.testTag(testID)
  when (shape) {
    SkeletonShape.text -> {
      val line = skeletonLineHeight(font, leading)
      val max = skeletonLength(width)?.takeIf { it != Dp.Infinity && it != Dp.Unspecified }
      // `textOuter` (`flex: 1`, its frame's width the most) fills what it is given; the bar is
      // its content, between the line's padding.
      if (max != null) m = m.bloomFrame(maxWidth = max)
      m = m.fillMaxWidth()
        .bloomPadding(Edge.vertical, (line * 0.15f).toDouble())
        .bloomFrame(height = (line * 0.7f).toDouble())
        .skeletonFill(RoundedCornerShape(8.dp), fill, opacity)
    }
    SkeletonShape.circle, SkeletonShape.pill -> {
      val size = skeletonLength(height ?: width)?.takeIf { it != Dp.Infinity && it != Dp.Unspecified } ?: 0.dp
      val pill = shape == SkeletonShape.pill
      val w = if (pill) size * 1.618f else size
      m = m.bloomFrame(width = w, height = size)
        .skeletonFill(if (pill) RoundedCornerShape(50) else CircleShape, fill, opacity)
    }
    SkeletonShape.box -> {
      val radius = skeletonLength(corner) ?: 8.dp
      m = m.bloomFrame(width = width, height = height).skeletonFill(RoundedCornerShape(radius), fill, opacity)
    }
  }
  Box(m)
}

/**
 * `SkeletonGroup { … }` (Bloom's `Skeleton.Region`): its shapes shimmer as one, on one animation,
 * and it is announced once, as busy loading: [label], else Bloom's "Loading" in the app's
 * language. What it holds is hidden from assistive technology. A group inside another is the
 * outer one's: no announcement of its own. Its children are laid out as a `VStack`'s.
 */
@Composable
fun SkeletonGroup(
  label: String? = null,
  testID: String? = null,
  modifier: Modifier = Modifier,
  content: @Composable ColumnScope.() -> Unit,
) {
  val inherited = LocalSkeletonShimmer.current
  var m = modifier
  if (inherited == null) {
    val language = Environment.localeIdentifier.substringBefore('-').substringBefore('_').lowercase()
    val announced = label ?: LoadingWord[language] ?: "Loading"
    m = m.clearAndSetSemantics { contentDescription = announced }
  }
  if (testID != null) m = m.testTag(testID)
  val shimmer = inherited ?: ownShimmer()
  CompositionLocalProvider(LocalSkeletonShimmer provides shimmer) {
    FlexColumn(0.dp, Alignment.Start, m, content = content)
  }
}

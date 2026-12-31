package so.oxy.bloom.ui

import android.animation.ValueAnimator
import android.os.Build
import android.view.View
import android.view.ViewGroup
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.toArgb
import androidx.compose.ui.platform.LocalView
import androidx.compose.ui.platform.ComposeView
import androidx.compose.ui.platform.ViewCompositionStrategy
import androidx.compose.ui.viewinterop.AndroidView
import so.oxy.bloom.glassmenu.presentation.GlassMatchedSheetView

/** The scope of @Namespace. A disposed source cannot be used by a later presentation. */
class BloomGlassNamespace {
  internal val sources = mutableStateMapOf<String, View>()
}
enum class GlassTransition { matchedGeometry, materialize }

/** Keep the original Compose content and its environment inside a physically measurable endpoint. */
@Composable @androidx.compose.ui.UiComposable
internal fun GlassEndpoint(modifier: Modifier, attach: (View) -> Unit, detach: (View) -> Unit, content: @Composable () -> Unit) {
  val parent = rememberCompositionContext()
  val current = rememberUpdatedState(content)
  AndroidView(
    modifier = modifier,
    factory = { context ->
      ComposeView(context).apply {
        setParentCompositionContext(parent)
        setViewCompositionStrategy(ViewCompositionStrategy.DisposeOnDetachedFromWindow)
        setContent { current.value() }
      }.also(attach)
    },
    onRelease = detach,
    update = { it.setParentCompositionContext(parent) },
  )
}

@Composable @androidx.compose.ui.UiComposable
fun BloomGlassSource(id: String, namespace: BloomGlassNamespace, modifier: Modifier = Modifier, content: @Composable () -> Unit) {
  key(namespace, id) {
    GlassEndpoint(modifier, { namespace.sources[id] = it }, { if (namespace.sources[id] === it) namespace.sources.remove(id) }, content)
  }
}

internal fun supportsGlassPresentation() =
  Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU && ValueAnimator.areAnimatorsEnabled()

/** The same native view and spring own standalone and embedded sheet presentations. */
@Composable @androidx.compose.ui.UiComposable
internal fun GlassSheetOverlay(
  source: View, destination: View, open: Boolean, cornerRadius: Float, onProgress: (Float) -> Unit,
  onSettled: (Boolean) -> Unit, onUnavailable: () -> Unit,
  onCoordinator: (GlassMatchedSheetView?) -> Unit,
) {
  if (Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU) return
  val isDark = LocalDark.current
  val color = android.graphics.Color.valueOf(Colors.background.toArgb())
  val root = LocalView.current.rootView as ViewGroup
  val coordinator = remember(root) { GlassMatchedSheetView(root.context) }
  // This endpoint coordinator never takes a pointer or joins the accessibility traversal.
  // Its painter samples the two real controls into a short-lived layer above the dialog.
  DisposableEffect(root, coordinator) {
    coordinator.importantForAccessibility = View.IMPORTANT_FOR_ACCESSIBILITY_NO
    val resize = View.OnLayoutChangeListener { _, _, _, _, _, _, _, _, _ ->
      coordinator.layout(0, 0, root.width, root.height)
    }
    root.overlay.add(coordinator)
    onCoordinator(coordinator)
    root.addOnLayoutChangeListener(resize)
    coordinator.layout(0, 0, root.width, root.height)
    onDispose {
      onCoordinator(null)
      root.removeOnLayoutChangeListener(resize)
      root.overlay.remove(coordinator)
    }
  }
  SideEffect {
    coordinator.setEndpoints(source, destination)
    coordinator.expanded = open
    coordinator.dark = isDark
    coordinator.radius = cornerRadius
    coordinator.originTint = color
    coordinator.sheetTint = color
    coordinator.onProgress = onProgress
    coordinator.onSettled = onSettled
    coordinator.onUnavailable = onUnavailable
    coordinator.prepare()
  }
}

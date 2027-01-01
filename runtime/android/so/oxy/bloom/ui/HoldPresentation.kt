package so.oxy.bloom.ui

import android.view.View
import android.view.Window
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.drawWithCache
import androidx.compose.ui.graphics.ClipOp
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.drawscope.clipPath
import androidx.compose.ui.platform.LocalView
import androidx.compose.ui.semantics.*
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Rect
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.layout.LayoutCoordinates
import androidx.compose.ui.layout.onGloballyPositioned
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties

internal fun LayoutCoordinates.screenRect(): Rect {
  val p = localToScreen(Offset.Zero)
  return Rect(p.x, p.y, p.x + size.width, p.y + size.height)
}

internal const val HOLD_WASH = 0.32f

internal class HoldTargets<T : Any> {
  var anchor = Rect.Zero
  val targets = mutableMapOf<T, Rect>()
  var hover by mutableStateOf<T?>(null)
  fun hit(point: Offset): T? = targets.entries.firstOrNull { it.value.contains(point) }?.key
}

/** The window owns its safe area. The presenting thread's stacked title,
 * composer and scroll-backed glass do not belong to a list inside the picker. */
@Composable @androidx.compose.ui.UiComposable
internal fun HoldWindow(
  label: String, onDismiss: () -> Unit, progress: () -> Float,
  highlight: Rect? = null, onBack: () -> Unit = onDismiss,
  content: @Composable (View, Window?) -> Unit,
) {
  val presenter = LocalView.current
  Dialog(
    onDismissRequest = onBack,
    properties = DialogProperties(usePlatformDefaultWidth = false, decorFitsSystemWindows = false),
  ) {
    CompositionLocalProvider(
      LocalChromeInsets provides ChromeInsets(),
      LocalChromeStack provides null,
      LocalScreenEdge provides null,
      LocalScreenBackdrop provides null,
      LocalContentBackdrop provides null,
      LocalScreenToolbarRequest provides null,
    ) {
      val window = presentationWindow(lightBars = !LocalDark.current)
      LaunchedEffect(window) {
        window?.setDimAmount(0f)
        window?.setWindowAnimations(0)
      }
      // A lifted preview blurs its source. A held control stays sharp
      // through the opening in the wash.
      if (window != null && highlight == null) BloomWindowBlur(window, presenter) { progress() * 0.1f }
      Box(Modifier.fillMaxSize().semantics { paneTitle = label; dismiss { onDismiss(); true } }) {
        Box(
          Modifier.fillMaxSize().highlightSource(highlight).bloomBackdrop { progress() * HOLD_WASH }
            .clickable(interactionSource = null, indication = null, onClick = onDismiss)
            .clearAndSetSemantics {},
        )
        content(presenter, window)
      }
    }
  }
}

@Composable @androidx.compose.ui.UiComposable
private fun Modifier.highlightSource(anchor: Rect?): Modifier {
  if (anchor == null) return this
  var origin by remember { mutableStateOf(Offset.Zero) }
  return onGloballyPositioned { origin = it.localToScreen(Offset.Zero) }
    .drawWithCache {
      val hole = Path().apply { addOval(Rect(anchor.center - origin, minOf(anchor.width, anchor.height) / 2f)) }
      onDrawWithContent { clipPath(hole, ClipOp.Difference) { this@onDrawWithContent.drawContent() } }
    }
}

@Composable @androidx.compose.ui.UiComposable
internal fun HoldPlate(
  view: View, radius: Dp, progress: () -> Float, modifier: Modifier, content: @Composable () -> Unit,
) {
  var origin by remember { mutableStateOf<Offset?>(null) }
  Box(
    modifier.graphicsLayer {
      alpha = progress()
      scaleX = 0.84f + 0.16f * alpha
      scaleY = scaleX
    }.onGloballyPositioned { origin = it.localToScreen(Offset.Zero) }
      .clip(RoundedCornerShape(radius))
      .bloomSheetGlass(view, radius, true, { progress() * HOLD_WASH }) { origin },
  ) { content() }
}

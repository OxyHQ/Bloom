package so.oxy.bloom.ui

import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.spring
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.setValue
import androidx.compose.runtime.withFrameNanos
import androidx.compose.foundation.focusGroup
import androidx.compose.ui.Modifier
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.input.InputMode
import androidx.compose.ui.platform.LocalInputModeManager
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.TransformOrigin
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.layout.onGloballyPositioned
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalView
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.dismiss
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.DpOffset
import androidx.compose.ui.unit.IntOffset
import androidx.compose.ui.unit.IntRect
import androidx.compose.ui.unit.IntSize
import androidx.compose.ui.unit.LayoutDirection
import androidx.compose.ui.unit.dp
import androidx.compose.ui.window.Popup
import androidx.compose.ui.window.PopupPositionProvider
import androidx.compose.ui.window.PopupProperties

/** An anchored menu's geometry (the web's glass menu, measured on the design's captures at 390 dp). */
internal object AnchoredMenuGeometry {
  /** The panel's width: the design's menus are 320 dp wide, less the screen's own margins. */
  val width = 320.dp
  val margin = 16.dp
  /** The gap between the control and the panel. */
  val gap = 8.dp
  val corner = 24.dp
  val padding = 8.dp
  /** More rows than this are a list to choose from, not a menu: a sheet presents them. */
  const val LONG = 12
}

/**
 * A menu presented where its control is: a glass panel under the control (above it when there is no room below),
 * grown out of the control's corner on a spring and drawn on the same glass as the sheets, closed by a press outside,
 * by Back and by choosing a row. It is a popup of the window, so the page keeps its place and its state; the rows
 * are the menu's own ([LocalMenuDismiss] closes it from a row).
 *
 * Place it inside the control's layout: the popup is positioned against that box.
 */
@Composable @androidx.compose.ui.UiComposable
internal fun AnchoredMenu(
  open: Boolean,
  onOpenChange: (Boolean) -> Unit,
  label: String? = null,
  prominent: Boolean = false,
  content: @Composable () -> Unit,
) {
  var mounted by remember { mutableStateOf(open) }
  if (open && !mounted) mounted = true
  if (!mounted) return
  val presenter = LocalView.current
  val latest by rememberUpdatedState(open)
  val progress = remember { Animatable(0f) }
  LaunchedEffect(open) {
    if (open) {
      progress.animateTo(1f, spring(dampingRatio = 0.78f, stiffness = 520f))
    } else {
      progress.animateTo(0f, spring(dampingRatio = 1f, stiffness = 700f))
      mounted = false
    }
  }
  val density = LocalDensity.current
  val screen = LocalConfiguration.current.screenWidthDp.dp
  val width = minOf(AnchoredMenuGeometry.width, screen - AnchoredMenuGeometry.margin * 2)
  // Where the panel went and which corner of it the control is at: the panel grows from there.
  var origin by remember { mutableStateOf(TransformOrigin(0f, 0f)) }
  val positioner = remember(density) { MenuPositioner(density.density) { origin = it } }
  Popup(
    popupPositionProvider = positioner,
    onDismissRequest = { if (latest) onOpenChange(false) },
    properties = PopupProperties(focusable = true, dismissOnBackPress = true, dismissOnClickOutside = true),
  ) {
    // It takes the focus: on a TV its window hides the system bars as the app's does.
    presentationPopup()
    var glassOrigin by remember { mutableStateOf<Offset?>(null) }
    val corner = if (prominent) ProminentMenuLook.panelRadius.dp else AnchoredMenuGeometry.corner
    val shape = androidx.compose.foundation.shape.RoundedCornerShape(corner)
    Box(
      Modifier
        .width(width)
        .graphicsLayer {
          val p = progress.value
          val scale = 0.35f + 0.65f * p
          scaleX = scale
          scaleY = scale
          alpha = p.coerceIn(0f, 1f)
          transformOrigin = origin
        }
        .onGloballyPositioned { glassOrigin = it.localToScreen(Offset.Zero) }
        .clip(shape)
        .bloomSheetGlass(presenter, corner, true) { glassOrigin }
        .semantics {
          if (label != null) contentDescription = label
          dismiss { onOpenChange(false); true }
        },
    ) {
      // Opened from the D-pad or a keyboard (a TV's remote), the focus goes to its first row: Back closes it, the arrows move through it.
      val rows = remember { FocusRequester() }
      val keys = LocalInputModeManager.current.inputMode == InputMode.Keyboard
      LaunchedEffect(open, keys) {
        if (!open || !keys) return@LaunchedEffect
        withFrameNanos {}
        runCatching { rows.requestFocus() }
      }
      Box(
        Modifier
          .heightIn(max = (LocalConfiguration.current.screenHeightDp * 0.6f).dp)
          .verticalScroll(rememberScrollState())
          .padding(AnchoredMenuGeometry.padding)
          .focusRequester(rows)
          .focusGroup(),
      ) {
        CompositionLocalProvider(LocalSheetContent provides true, content = content)
      }
    }
  }
}

/** Under the control, aligned to its start, or above it when the window has no room below; clamped to the margins. */
private class MenuPositioner(
  private val density: Float,
  private val placed: (TransformOrigin) -> Unit,
) : PopupPositionProvider {
  override fun calculatePosition(
    anchorBounds: IntRect,
    windowSize: IntSize,
    layoutDirection: LayoutDirection,
    popupContentSize: IntSize,
  ): IntOffset {
    val margin = (AnchoredMenuGeometry.margin.value * density).toInt()
    val gap = (AnchoredMenuGeometry.gap.value * density).toInt()
    val rtl = layoutDirection == LayoutDirection.Rtl
    val wanted = if (rtl) anchorBounds.right - popupContentSize.width else anchorBounds.left
    val x = wanted.coerceIn(margin, (windowSize.width - popupContentSize.width - margin).coerceAtLeast(margin))
    val below = anchorBounds.bottom + gap
    val fits = below + popupContentSize.height <= windowSize.height - margin
    val y = if (fits) below else (anchorBounds.top - gap - popupContentSize.height).coerceAtLeast(margin)
    val ox = ((anchorBounds.left + anchorBounds.width / 2f) - x) / popupContentSize.width.coerceAtLeast(1)
    placed(TransformOrigin(ox.coerceIn(0f, 1f), if (fits) 0f else 1f))
    return IntOffset(x, y)
  }
}

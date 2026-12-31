// Where a `Dialog` presents on Android (`.presentAt(.bottom, { md: .right })`, the kit's `placement`, `dialog/placement.ts`): the web's
// `dialog-placement.ts` on a phone and a tablet. A side sheet on an edge of the window, a centred card from `md` (a phone presents the
// centre from the bottom, as the kit's native Dialog does), or Bloom's bottom sheet; resolved when the dialog opens and kept until it has
// gone.
package so.oxy.bloom.ui

import android.graphics.drawable.ColorDrawable
import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.CubicBezierEasing
import androidx.compose.animation.core.tween
import androidx.compose.foundation.clickable
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.systemBars
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.layout.windowInsetsPadding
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
import androidx.compose.ui.AbsoluteAlignment
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.layout.onGloballyPositioned
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalView
import androidx.compose.ui.platform.LocalWindowInfo
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.dismiss
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.min
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties

/** A placement the language names (`dialogPlacement`): `start` and `end` follow the writing direction, `left` and `right` do not. */
enum class DialogPlacement { center, left, right, start, end, bottom }

/** `.presentAt(base, { sm, md, lg, xl })`: the placement from each breakpoint up (the theme's 640, 768, 1024, 1280), [base] below them. */
class DialogPlacements(
  val base: DialogPlacement,
  val sm: DialogPlacement? = null,
  val md: DialogPlacement? = null,
  val lg: DialogPlacement? = null,
  val xl: DialogPlacement? = null,
) {
  /** The placement for a window [width] wide: the widest breakpoint it reaches that names one, else [base]; a side as a physical edge. */
  fun resolve(width: Dp, rtl: Boolean): DialogPlacement {
    val chosen = when {
      xl != null && width >= 1280.dp -> xl
      lg != null && width >= 1024.dp -> lg
      md != null && width >= 768.dp -> md
      sm != null && width >= 640.dp -> sm
      else -> base
    }
    return when (chosen) {
      DialogPlacement.start -> if (rtl) DialogPlacement.right else DialogPlacement.left
      DialogPlacement.end -> if (rtl) DialogPlacement.left else DialogPlacement.right
      else -> chosen
    }
  }
}

/** The side sheet's and the centred card's geometry and motion (`placement.ts`, `CenteredCard`), as the web's `dialog.css` draws them. */
internal object DialogPanelGeometry {
  /** `DEFAULT_SIDE_WIDTH`, and `SIDE_SHEET_MIN_GUTTER` kept from the other edge. */
  val sideWidth = 460.dp
  val sideGutter = 24.dp

  /** `SURFACE_SHAPES.dialog`: 28 round (a side sheet's corners away from its edge). */
  val corner = 28.dp

  /** `DEFAULT_CENTER_MAX_WIDTH`, 20 from the window's sides. */
  val cardMaxWidth = 480.dp
  val cardGutter = 20.dp

  /** `DEFAULT_MAX_HEIGHT_RATIO`. */
  const val MAX_HEIGHT_RATIO = 0.9f

  /** The `md` breakpoint, from which a window presents the centre as a card (`presentsAsDesktop`). */
  val desktop = 768.dp

  /** `ANIMATION_DURATION` on `EASE_OUT` (`cubic-bezier(0.33, 1, 0.68, 1)`). */
  const val DURATION = 280
  val easeOut = CubicBezierEasing(0.33f, 1f, 0.68f, 1f)

  /** The card grows from 0.96 as it comes (`bl-dialog-zoom`). */
  const val CARD_FROM = 0.96f
}

/** The placement an opening resolved, kept while it is up and while it leaves. */
private class HeldPlacement {
  var open = false
  var placement: DialogPlacement? = null
}

/**
 * The placement [placements] resolves to for this opening of a dialog that is [open] (a dialog that names none is the centre): read from the
 * window when it opens and held until it opens again, so a window crossing a breakpoint never swaps the surface under the person.
 */
@Composable @androidx.compose.ui.UiComposable
internal fun rememberDialogPlacement(placements: DialogPlacements?, open: Boolean): DialogPlacement {
  val width = with(LocalDensity.current) { LocalWindowInfo.current.containerSize.width.toDp() }
  val rtl = androidx.compose.ui.platform.LocalLayoutDirection.current == androidx.compose.ui.unit.LayoutDirection.Rtl
  val held = remember { HeldPlacement() }
  val resolve = { (placements ?: DialogPlacements(DialogPlacement.center)).resolve(width, rtl) }
  if (open && !held.open) held.placement = resolve()
  held.open = open
  return held.placement ?: resolve()
}

/** Whether a window [width] wide presents [placement] as a card or a side sheet ([PlacedDialogPanel]) rather than from the bottom. */
internal fun presentsAsPanel(placement: DialogPlacement, width: Dp): Boolean = when (placement) {
  DialogPlacement.left, DialogPlacement.right -> true
  DialogPlacement.center -> width >= DialogPanelGeometry.desktop
  else -> false
}

/**
 * A dialog as a side sheet (`left`, `right`) or a centred card (`center`), in its own window over the app: the app behind blurred under the
 * scrim ([bloomBackdrop]), the panel Bloom's one glass. The side sheet is the window's height on its edge, [DialogPanelGeometry.sideWidth]
 * wide (or [width]) and never closer than the gutter to the other edge, round on the corners away from its edge; it comes in from the edge and
 * goes back over 280 ms. The card is centred, 20 from the sides, [width] wide at most (`.frame(width:)`, the DOM's `--bl-dialog-width`), never
 * more than [maxWidth], and [maxHeightRatio] of the window high, all corners round; it
 * grows from 0.96 and fades. A press beside it ([dismissOnBackdrop]) and Back close it ([onClose]); the owner then sets [open] false and it
 * leaves before it unmounts.
 */
@Composable @androidx.compose.ui.UiComposable
internal fun PlacedDialogPanel(
  open: Boolean,
  onClose: () -> Unit,
  placement: DialogPlacement,
  label: String?,
  dismissOnBackdrop: Boolean,
  padding: Dp,
  maxWidth: Dp?,
  maxHeightRatio: Float?,
  scrollable: Boolean,
  width: Dp? = null,
  /** Run once it has gone, its 280 ms out finished (`.onDismissed`); never when it is reopened first or leaves the composition while up. */
  onDismissed: (() -> Unit)? = null,
  content: @Composable () -> Unit,
) {
  var mounted by remember { mutableStateOf(open) }
  if (open && !mounted) mounted = true
  if (!mounted) return
  val presenter = LocalView.current
  val close by rememberUpdatedState { if (open) onClose() }
  val dismissed by rememberUpdatedState(onDismissed)
  val toolbarBack = remember { mutableStateOf<(() -> Unit)?>(null) }
  Dialog(
    onDismissRequest = { toolbarBack.value?.invoke() ?: close() },
    properties = DialogProperties(
      dismissOnBackPress = dismissOnBackdrop,
      dismissOnClickOutside = false,
      usePlatformDefaultWidth = false,
      decorFitsSystemWindows = false,
    ),
  ) {
    // Edge to edge (`PresentationWindow`): the backdrop covers the whole screen, the bars drawn over it.
    val window = presentationWindow(lightBars = !LocalDark.current)
    LaunchedEffect(window) {
      window?.setBackgroundDrawable(ColorDrawable(android.graphics.Color.TRANSPARENT))
      window?.setDimAmount(0f)
      window?.setWindowAnimations(0)
    }
    // 0: away (off its edge, or faded); 1: at rest.
    val presence = remember { Animatable(0f) }
    LaunchedEffect(open) {
      presence.animateTo(if (open) 1f else 0f, tween(DialogPanelGeometry.DURATION, easing = DialogPanelGeometry.easeOut))
      if (!open) {
        mounted = false
        dismissed?.invoke()
      }
    }
    if (window != null) BloomWindowBlur(window, presenter) { presence.value }
    val density = LocalDensity.current
    val size = LocalWindowInfo.current.containerSize
    val windowWidth = with(density) { size.width.toDp() }
    val windowHeight = with(density) { size.height.toDp() }
    val side = placement == DialogPlacement.left || placement == DialogPlacement.right
    val ceiling = if (side) windowHeight else windowHeight * (maxHeightRatio ?: DialogPanelGeometry.MAX_HEIGHT_RATIO)
    val screens = remember { androidx.compose.runtime.mutableIntStateOf(0) }
    val scrollBody = (scrollable || side) && screens.intValue == 0
    val edge = when (placement) {
      DialogPlacement.left -> PanelEdge.left
      DialogPlacement.right -> PanelEdge.right
      else -> PanelEdge.none
    }
    val sideWidth = min(width ?: DialogPanelGeometry.sideWidth, windowWidth - DialogPanelGeometry.sideGutter).coerceAtLeast(0.dp)
    Box(Modifier.fillMaxSize().bloomBackdrop { presence.value }) {
      Box(
        Modifier
          .fillMaxSize()
          .clickable(interactionSource = null, indication = null) { if (dismissOnBackdrop) close() },
      )
      var glassOrigin by remember { mutableStateOf<Offset?>(null) }
      val shape = panelShape(DialogPanelGeometry.corner, edge)
      val position = if (side) {
        Modifier
          .align(if (placement == DialogPlacement.left) AbsoluteAlignment.CenterLeft else AbsoluteAlignment.CenterRight)
          .fillMaxHeight()
          .width(sideWidth)
          .graphicsLayer {
            val away = (1f - presence.value) * sideWidth.toPx()
            translationX = if (placement == DialogPlacement.left) -away else away
          }
      } else {
        Modifier
          .align(Alignment.Center)
          .windowInsetsPadding(WindowInsets.systemBars)
          .padding(horizontal = DialogPanelGeometry.cardGutter)
          .widthIn(max = (maxWidth ?: DialogPanelGeometry.cardMaxWidth).let { most -> if (width != null) min(width, most) else most })
          .fillMaxWidth()
          .heightIn(max = ceiling)
          .graphicsLayer {
            val scale = DialogPanelGeometry.CARD_FROM + (1f - DialogPanelGeometry.CARD_FROM) * presence.value
            scaleX = scale
            scaleY = scale
            alpha = presence.value
          }
      }
      Column(
        position
          .onGloballyPositioned { glassOrigin = it.localToScreen(Offset.Zero) }
          // The panel takes its own presses: a press on it never reaches the backdrop.
          .pointerInput(Unit) { detectTapGestures { } }
          .clip(shape)
          .bloomPanelGlass(presenter, DialogPanelGeometry.corner, edge, { presence.value }) { glassOrigin }
          .then(if (side) Modifier else Modifier.animateDialogSize())
          .semantics {
            if (label != null) contentDescription = label
            dismiss { close(); true }
          },
      ) {
        Column(
          Modifier
            .fillMaxWidth()
            .then(if (side) Modifier.windowInsetsPadding(WindowInsets.systemBars) else Modifier)
            .then(if (scrollBody) Modifier.verticalScroll(rememberScrollState()) else Modifier)
            .padding(PaddingValues(padding)),
        ) {
          CompositionLocalProvider(LocalBacking provides overlayPanelBacking()) {
            SheetScreenScope(
              open, { close() }, toolbarBack, screens, scrollBody, ceiling,
              fitsContent = !side, fullScreen = false, content = content,
            )
          }
        }
      }
    }
  }
}

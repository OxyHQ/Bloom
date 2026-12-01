// Bloom's sheet on the Kotlin runtime: the shell a menu, a picker or a popover presents through on
// a phone (React Native's `dialog/SheetShell` over `bottom-sheet/BottomSheetBase`, detached), with
// React Native's geometry and motion as measured on the Pixel 8a.
package so.oxy.bloom.ui

import android.graphics.drawable.ColorDrawable
import android.view.ViewGroup
import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.FastOutSlowInEasing
import androidx.compose.animation.core.Spring
import androidx.compose.animation.core.spring
import androidx.compose.animation.core.tween
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.gestures.detectVerticalDragGestures
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.ime
import androidx.compose.foundation.layout.navigationBars
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBars
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.input.nestedscroll.NestedScrollConnection
import androidx.compose.ui.input.nestedscroll.NestedScrollSource
import androidx.compose.ui.input.nestedscroll.nestedScroll
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.input.pointer.util.VelocityTracker
import androidx.compose.ui.layout.onSizeChanged
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalView
import androidx.compose.ui.platform.LocalWindowInfo
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.Velocity
import androidx.compose.ui.unit.dp
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import androidx.compose.ui.window.DialogWindowProvider
import androidx.core.view.WindowCompat
import kotlinx.coroutines.launch

/** The detached sheet's geometry and motion (`BottomSheetBase`, `SheetShell`, `layout/edge`). */
internal object SheetGeometry {
  /** `DETACHED_SHEET_SIDE_GAP`, and `EDGE_GAP` above the navigation bar. */
  val sideGap = 16.dp
  val edgeGap = 16.dp

  /** `SURFACE_SHAPES.panel`: the card's corner. */
  val corner = 20.dp

  /** The style's `maxWidth` (SheetShell). */
  val maxWidth = 500.dp

  /** SheetShell's body padding, every side. */
  val bodyPadding = 20.dp

  /** SheetShell's handle: 35 by 5, 8 from the top, the foreground at half. */
  val handleWidth = 35.dp
  val handleHeight = 5.dp
  val handleTop = 8.dp

  /** `backdropOpacity` a SheetShell passes (over the blur's own wash). */
  const val DIM = 0.7f

  /** The backdrop's fade (`MOTION_RECIPES.present` / `dismiss`, 250 ms). */
  const val FADE_MS = 250

  /** A detached sheet follows a pull above its rest at 0.3 of it. */
  const val OVERDRAG = 0.3f

  /**
   * `SHEET_SPRING` (mass 0.8, stiffness 300, damping 25) and the leave spring (stiffness 250), as
   * Compose's unit-mass springs: stiffness k/m, damping ratio c / (2√(k·m)).
   */
  fun <T> enter() = spring<T>(dampingRatio = 0.807f, stiffness = 375f)
  fun <T> leave() = spring<T>(dampingRatio = 0.884f, stiffness = 312.5f)
}

/**
 * A detached sheet in its own window over the app, as Bloom's SheetShell presents a menu on a
 * phone: the app behind blurred and dimmed ([bloomBackdrop]), the card floating 16dp in from the
 * sides and above the navigation bar, rising on the sheet's spring; the handle, a press on the
 * backdrop, Back and a pull down close it. [open] presents it; [onOpenChange] hears it asked to
 * close (the owner sets [open] to false, and the sheet leaves before it unmounts). [gap] is
 * between the body's children. [header] is drawn above the body, outside its padding (SheetShell's
 * `header`, as a select's sheet titles its options); [onClosed] is called once the sheet has left
 * (SheetShell's queued close callbacks, which run when the sheet settles closed).
 */
@Composable
fun BloomSheet(
  open: Boolean,
  onOpenChange: (Boolean) -> Unit,
  label: String? = null,
  gap: Dp = 0.dp,
  header: (@Composable () -> Unit)? = null,
  onClosed: (() -> Unit)? = null,
  content: @Composable () -> Unit,
) {
  SheetWindow(
    open = open,
    onOpenChange = onOpenChange,
    onClosed = onClosed,
    label = label,
    // BottomSheet's own default: a body taller than the card scrolls in it (a long option list).
    scrollable = true,
    handle = SheetHandleKind.shell,
  ) {
    Column(Modifier.fillMaxWidth()) {
      header?.invoke()
      Column(
        Modifier.fillMaxWidth().padding(SheetGeometry.bodyPadding),
        verticalArrangement = Arrangement.spacedBy(gap),
      ) { content() }
    }
  }
}

/** The pill at a sheet's top: SheetShell's pressable one, BottomSheet's own (drawn only), or none. */
internal enum class SheetHandleKind { shell, sheet, none }

/**
 * Bloom's `BottomSheet` (`BottomSheetBase`) in its own window: the shell [BloomSheet] and Bloom's
 * Dialog on a phone present through it. [detached] floats the card 16dp in from the sides and
 * above the navigation bar with all its corners round; otherwise it hangs from the bottom edge,
 * its top corners round, the navigation bar's height under its body ([content] draws it, as
 * Bloom's dialog does). [dim] is the backdrop's dim over its blur, [corner] the card's corner,
 * [maxWidth] its widest, [maxHeightRatio] its tallest as a part of the window (and never past the
 * window's top gap). [dismissible] false keeps it open against the backdrop, a pull and Back
 * (Bloom's `dismissOnBackdrop={false}`). [scrollable] scrolls the body inside the card once it
 * reaches its tallest; a pull down at the top of that scroll still pulls the sheet. [onClosed] is
 * called once the sheet has left.
 */
@Composable
internal fun SheetWindow(
  open: Boolean,
  onOpenChange: (Boolean) -> Unit,
  onClosed: (() -> Unit)? = null,
  label: String? = null,
  detached: Boolean = true,
  dim: Float = SheetGeometry.DIM,
  corner: Dp = SheetGeometry.corner,
  maxWidth: Dp = SheetGeometry.maxWidth,
  maxHeightRatio: Float = 1f,
  dismissible: Boolean = true,
  scrollable: Boolean = false,
  handle: SheetHandleKind = SheetHandleKind.none,
  content: @Composable () -> Unit,
) {
  // A close the sheet made itself (the backdrop, Back, a pull) leaves even when the owner keeps
  // `open` (a plain flag no one clears), as React Native's sheet dismisses itself; it presents
  // again once `open` has been false.
  var dismissed by remember { mutableStateOf(false) }
  LaunchedEffect(open) { if (!open) dismissed = false }
  val showing = open && !dismissed
  var mounted by remember { mutableStateOf(showing) }
  if (showing && !mounted) mounted = true
  if (!mounted) return
  val close by rememberUpdatedState {
    dismissed = true
    onOpenChange(false)
  }
  val closed by rememberUpdatedState(onClosed)
  val dismiss by rememberUpdatedState { if (dismissible) close() }
  Dialog(
    onDismissRequest = { dismiss() },
    properties = DialogProperties(usePlatformDefaultWidth = false, decorFitsSystemWindows = false),
  ) {
    val view = LocalView.current
    val window = (view.parent as? DialogWindowProvider)?.window
    val dark = LocalDark.current
    DisposableEffect(window) {
      if (window != null) {
        window.setLayout(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT)
        window.setBackgroundDrawable(ColorDrawable(android.graphics.Color.TRANSPARENT))
        window.setDimAmount(0f)
        window.setWindowAnimations(0)
        // The window reaches under the status and navigation bars, as React Native's modal does:
        // the backdrop's blur and dim cover the whole screen, and the bars are drawn over it.
        window.addFlags(
          android.view.WindowManager.LayoutParams.FLAG_LAYOUT_NO_LIMITS or
            android.view.WindowManager.LayoutParams.FLAG_DRAWS_SYSTEM_BAR_BACKGROUNDS,
        )
        if (android.os.Build.VERSION.SDK_INT >= android.os.Build.VERSION_CODES.R) {
          window.attributes = window.attributes.apply {
            layoutInDisplayCutoutMode = android.view.WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_ALWAYS
          }
        }
        WindowCompat.setDecorFitsSystemWindows(window, false)
        @Suppress("DEPRECATION")
        window.statusBarColor = android.graphics.Color.TRANSPARENT
        @Suppress("DEPRECATION")
        window.navigationBarColor = android.graphics.Color.TRANSPARENT
        if (android.os.Build.VERSION.SDK_INT >= android.os.Build.VERSION_CODES.Q) window.isNavigationBarContrastEnforced = false
        WindowCompat.getInsetsController(window, view).apply {
          isAppearanceLightStatusBars = !dark
          isAppearanceLightNavigationBars = !dark
        }
      }
      onDispose { }
    }
    val fade = remember { Animatable(0f) }
    // 1: out of sight below; 0: at rest.
    val out = remember { Animatable(1f) }
    var drag by remember { mutableFloatStateOf(0f) }
    var height by remember { mutableFloatStateOf(0f) }
    val scope = rememberCoroutineScope()
    LaunchedEffect(showing) {
      if (showing) {
        launch { fade.animateTo(1f, tween(SheetGeometry.FADE_MS, easing = FastOutSlowInEasing)) }
        out.animateTo(0f, SheetGeometry.enter())
      } else {
        launch { fade.animateTo(0f, tween(SheetGeometry.FADE_MS, easing = FastOutSlowInEasing)) }
        out.animateTo(1f, SheetGeometry.leave())
        fade.snapTo(0f)
        closed?.invoke()
        mounted = false
      }
    }
    if (window != null) BloomWindowBlur(window) { fade.value * (1f - (drag / (height + 1f)).coerceIn(0f, 1f)) }
    val density = LocalDensity.current
    // Detached: above the navigation bar, or above the keyboard while it is up (`EDGE_GAP` over
    // either). Flush: on the bottom edge, or on the keyboard.
    val ime = with(density) { WindowInsets.ime.getBottom(this).toDp() }
    val bottomGap = if (detached) {
      with(density) {
        maxOf(
          WindowInsets.navigationBars.getBottom(this).toDp() + SheetGeometry.edgeGap,
          ime + SheetGeometry.edgeGap,
          SheetGeometry.edgeGap,
        )
      }
    } else {
      ime
    }
    val screenHeight = LocalWindowInfo.current.containerSize.height.toFloat()
    // A detached sheet holds off the top edge as it does the bottom one; a flush one clears the status bar.
    val statusTop = with(density) { WindowInsets.statusBars.getTop(this).toDp() }
    val topGap = if (detached) maxOf(statusTop + SheetGeometry.edgeGap, SheetGeometry.edgeGap) else statusTop
    val tallest = with(density) { (screenHeight * maxHeightRatio.coerceIn(0f, 1f)).toDp() }
    val bottomGapPx = with(density) { bottomGap.toPx() }
    // Down 1:1; up, above its rest, at the overdrag (a detached sheet only, as React Native's).
    fun pullBy(amount: Float) {
      val next = drag + amount
      drag = if (next < 0f) (if (detached) drag + amount * SheetGeometry.OVERDRAG else 0f) else next
    }
    // React Native's `shouldClosePan`: a fling down, or a pull past 140dp (a quarter of the screen
    // on a tall one) that is not flung back up, closes it (when it may be dismissed); otherwise
    // the card springs back.
    fun settle(velocity: Float) {
      val dp = density.density
      val reach = maxOf(140f * dp, screenHeight * 0.25f)
      if (dismissible && (velocity > 900f * dp || (drag > reach && velocity > -300f * dp))) {
        // Leave from where the finger let go: the card and the backdrop take the drag's place
        // first, then the drag is let go, in one frame, so neither flashes back.
        val from = drag
        scope.launch {
          fade.snapTo(fade.value * (1f - (from / (height + 1f)).coerceIn(0f, 1f)))
          out.snapTo((from / (height + bottomGapPx)).coerceIn(0f, 1f))
          drag = 0f
          close()
        }
      } else if (drag != 0f) {
        val from = drag
        scope.launch {
          val back = Animatable(from)
          back.animateTo(0f, SheetGeometry.enter()) { drag = value }
        }
      }
    }
    // A scrolling body hands the sheet what it cannot scroll: a pull down at its top moves the
    // sheet, a push up past its end gives a detached card its overdrag (as the card's own drag
    // does), a pull the other way takes the sheet's back first, and the release settles it.
    val pullNow by rememberUpdatedState(::pullBy)
    val settleNow by rememberUpdatedState(::settle)
    val pull = remember {
      object : NestedScrollConnection {
        override fun onPreScroll(available: Offset, source: NestedScrollSource): Offset {
          if (source != NestedScrollSource.UserInput) return Offset.Zero
          // A pull the other way gives the sheet's own pull back before the body scrolls.
          val taken = when {
            drag > 0f && available.y < 0f -> maxOf(available.y, -drag)
            drag < 0f && available.y > 0f -> minOf(available.y, -drag)
            else -> return Offset.Zero
          }
          drag += taken
          return Offset(0f, taken)
        }

        override fun onPostScroll(consumed: Offset, available: Offset, source: NestedScrollSource): Offset {
          // Down past the body's top moves the sheet; up past its end, the detached card's overdrag.
          if (source != NestedScrollSource.UserInput || available.y == 0f || (available.y < 0f && !detached)) return Offset.Zero
          pullNow(available.y)
          return Offset(0f, available.y)
        }

        override suspend fun onPreFling(available: Velocity): Velocity {
          if (drag == 0f) return Velocity.Zero
          settleNow(available.y)
          return available
        }
      }
    }
    Box(
      Modifier
        .fillMaxSize()
        .bloomBackdrop(dim) { fade.value * (1f - (drag / (height + 1f)).coerceIn(0f, 1f)) }
        .clickable(interactionSource = remember { MutableInteractionSource() }, indication = null) { dismiss() },
    ) {
      val shape = if (detached) RoundedCornerShape(corner) else RoundedCornerShape(topStart = corner, topEnd = corner)
      val side = if (detached) SheetGeometry.sideGap else 0.dp
      Box(
        Modifier
          .align(Alignment.BottomCenter)
          .padding(start = side, end = side, bottom = bottomGap, top = topGap)
          .widthIn(max = maxWidth)
          .fillMaxWidth()
          .heightIn(max = tallest)
          .onSizeChanged { height = it.height.toFloat() }
          .graphicsLayer { translationY = out.value * (height + bottomGapPx) + drag }
          .pointerInput(Unit) {
            val tracker = VelocityTracker()
            detectVerticalDragGestures(
              onDragStart = { tracker.resetTracking() },
              onVerticalDrag = { change, amount ->
                tracker.addPosition(change.uptimeMillis, change.position)
                pullNow(amount)
                change.consume()
              },
              onDragEnd = { settleNow(tracker.calculateVelocity().y) },
              onDragCancel = { drag = 0f },
            )
          }
          // The card takes its own presses: a press on it never reaches the backdrop.
          .then(if (scrollable) Modifier.nestedScroll(pull) else Modifier)
          .clickable(interactionSource = remember { MutableInteractionSource() }, indication = null) { }
          .bloomMaterial(shape, Colors.background)
          .semantics { if (label != null) contentDescription = label },
      ) {
        if (scrollable) {
          Box(Modifier.verticalScroll(rememberScrollState())) { content() }
        } else {
          content()
        }
        when (handle) {
          SheetHandleKind.shell -> SheetHandle(onPress = { dismiss() })
          SheetHandleKind.sheet -> SheetPill()
          SheetHandleKind.none -> Unit
        }
      }
    }
  }
}

/**
 * SheetShell's handle: a 35 by 5 pill 8dp from the card's top, the foreground at half; pressed
 * (with its hit slop: 40dp beside it, 10dp above and below), it closes the sheet.
 */
@Composable
private fun SheetHandle(onPress: () -> Unit) {
  val fg = Colors.foreground
  Box(Modifier.fillMaxWidth().height(SheetGeometry.handleTop + SheetGeometry.handleHeight + 10.dp)) {
    Box(
      Modifier
        .align(Alignment.TopCenter)
        .size(width = SheetGeometry.handleWidth + 80.dp, height = SheetGeometry.handleTop + SheetGeometry.handleHeight + 10.dp)
        .clickable(interactionSource = remember { MutableInteractionSource() }, indication = null) { onPress() },
    )
    Box(
      Modifier
        .align(Alignment.TopCenter)
        .padding(top = SheetGeometry.handleTop)
        .size(SheetGeometry.handleWidth, SheetGeometry.handleHeight)
        .background(fg.copy(alpha = 0.5f), RoundedCornerShape(3.dp)),
    )
  }
}

/** BottomSheet's own handle: a 36 by 5 pill 10dp from the card's top, `#444` dark, `#C7C7CC` light; drawn only. */
@Composable
private fun SheetPill() {
  val color = if (LocalDark.current) Color(0xFF444444) else Color(0xFFC7C7CC)
  Box(Modifier.fillMaxWidth().padding(top = 10.dp), contentAlignment = Alignment.TopCenter) {
    Box(Modifier.size(width = 36.dp, height = 5.dp).background(color, RoundedCornerShape(3.dp)))
  }
}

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
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.fillMaxHeight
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
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.Composable
import androidx.compose.runtime.compositionLocalOf
import androidx.compose.foundation.layout.displayCutout
import androidx.compose.foundation.layout.union
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.setValue
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.layout.onGloballyPositioned
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.layout.onSizeChanged
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalView
import androidx.compose.ui.platform.LocalWindowInfo
import androidx.compose.ui.semantics.dismiss
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.Density
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import androidx.compose.ui.window.DialogWindowProvider
import androidx.core.view.WindowCompat
import android.os.Build
import so.oxy.bloom.glassmenu.presentation.GlassMatchedSheetView
import so.oxy.bloom.std.Binding
import kotlinx.coroutines.Job
import kotlinx.coroutines.launch

/** The detached sheet's geometry and motion (`BottomSheetBase`, `SheetShell`, `layout/edge`). */
internal object SheetGeometry {
  /** `DETACHED_SHEET_SIDE_GAP`, and `EDGE_GAP` above the navigation bar. */
  val sideGap = 16.dp
  val edgeGap = 16.dp

  /** `SURFACE_SHAPES.panel`: the card's corner. */
  val corner = 20.dp

  /** The style's `maxWidth` (SheetShell). */
  val maxWidth = 800.dp
  val pickerWidth = 500.dp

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

/** The language's sheetMaterial values. Flat uses the theme's backing fill. */
enum class SheetMaterial { surface, flat }

// A child dialog lives in its own window, so an exiting parent must withdraw it immediately.
private val LocalSheetPresented = compositionLocalOf { true }

/**
 * What closes the sheet a view is in: the sheet gives it to its content, and a top toolbar drawn there (a screen's, [ScreenChrome]) ends with
 * its close, as a pushed screen's toolbar starts with its Back. The screen declares its title and actions the same way in every host.
 */
internal val LocalSheetDismiss = staticCompositionLocalOf<(() -> Unit)?> { null }

/** Set by a screen's chrome drawn in a sheet: the sheet is then that screen's host and pads nothing of its own but the handle's row. */
internal val LocalSheetHostsScreen = staticCompositionLocalOf<androidx.compose.runtime.MutableState<Boolean>?> { null }

/**
 * A detached sheet in its own window over the app, as Bloom's SheetShell presents a menu on a
 * phone: the app behind blurred and dimmed ([bloomBackdrop]), the card floating 16dp in from the
 * sides and above the navigation bar, rising on the sheet's spring; the handle, a press on the
 * backdrop, Back and a pull down close it. [open] presents it; [onOpenChange] hears it asked to
 * close (the owner sets [open] to false, and the sheet leaves before it unmounts). [gap] is
 * between the body's children.
 */
@Composable
fun BloomSheet(
  open: Boolean,
  onOpenChange: (Boolean) -> Unit,
  label: String? = null,
  gap: Dp = 0.dp,
  material: SheetMaterial = SheetMaterial.surface,
  detached: Boolean = true,
  showDragIndicator: Boolean = true,
  /** `.presentationCornerRadius(34)`: the card's corner (its top ones when it is attached). */
  cornerRadius: Dp = SheetGeometry.corner,
  /** `.bleed()`: the content runs to the window's edges: no body padding, no width limit, down under the navigation bar (a camera's panel, a map). */
  bleed: Boolean = false,
  /** `.sizing(.fill)`: the card is as tall as its room (a conversation's screen, its composer at the card's foot), not as its content. */
  fill: Boolean = false,
  /**
   * `.sizing(.fullScreen)`: the sheet is the window, edge to edge (SwiftUI's full-screen cover): no gap, corner or handle, under the
   * system bars, its content padding the safe area itself (`safeAreaInsets` reads them). A downward drag still closes it.
   */
  fullScreen: Boolean = false,
  bodyPadding: PaddingValues = PaddingValues(SheetGeometry.bodyPadding),
  maxWidth: Dp = SheetGeometry.maxWidth,
  // `.presentationBackground(.card)`: the sheet's own fill, in place of its material.
  background: Color? = null,
  sourceID: String? = null,
  namespace: BloomGlassNamespace? = null,
  transition: GlassTransition = GlassTransition.matchedGeometry,
  /** A press on the backdrop closes it (a dialog's `.dismissOnBackdrop(false)` keeps it for Back, the handle and a pull). */
  dismissOnBackdrop: Boolean = true,
  /** The body scrolls when it is taller than the card's ceiling (a dialog's `.scrollable()`). */
  scrollable: Boolean = false,
  /** The card's ceiling, a share of the window's height (a dialog's `.maxHeightRatio(0.9)`). */
  maxHeightRatio: Float? = null,
  content: @Composable () -> Unit,
) {
  if (!LocalSheetPresented.current) return
  var mounted by remember { mutableStateOf(open) }
  if (open && !mounted) mounted = true
  if (!mounted) return
  val presenter = LocalView.current
  val close by rememberUpdatedState { if (open) onOpenChange(false) }
  Dialog(
    onDismissRequest = { close() },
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
    // Resolve the pair once per presentation. A newly mounted source must never hijack an open dialog.
    val source = remember(sourceID, namespace, transition) {
      if (sourceID != null && transition == GlassTransition.matchedGeometry && supportsGlassPresentation())
        namespace?.sources?.get(sourceID)?.takeIf { it.isAttachedToWindow }
      else null
    }
    var failed by remember(source) { mutableStateOf(false) }
    var destination by remember { mutableStateOf<android.view.View?>(null) }
    var coordinator by remember { mutableStateOf<GlassMatchedSheetView?>(null) }
    val matched = source != null && !failed
    val fade = remember { Animatable(0f) }
    // 1: out of sight below; 0: at rest.
    val out = remember { Animatable(1f) }
    var drag by remember { mutableFloatStateOf(0f) }
    var height by remember { mutableFloatStateOf(0f) }
    val scope = rememberCoroutineScope()
    val latestOpen by rememberUpdatedState(open)
    var returnJob by remember { mutableStateOf<Job?>(null) }
    val returnToRest = {
      returnJob?.cancel()
      val from = drag
      if (from != 0f) returnJob = scope.launch {
        Animatable(from).animateTo(0f, SheetGeometry.enter()) { drag = value }
      }
    }
    val requestClose = {
      close()
      scope.launch {
        androidx.compose.runtime.withFrameNanos { }
        if (latestOpen) {
          if (Build.VERSION.SDK_INT >= 33) coordinator?.cancelBackProgress()
          returnToRest()
        }
      }
      Unit
    }
    LaunchedEffect(open, matched) {
      if (matched) return@LaunchedEffect
      if (open) {
        launch { fade.animateTo(1f, tween(SheetGeometry.FADE_MS, easing = FastOutSlowInEasing)) }
        out.animateTo(0f, SheetGeometry.enter())
      } else {
        if (drag > 0f && height > 0f) {
          out.snapTo((out.value + drag / height).coerceIn(0f, 1f))
          fade.snapTo((fade.value * (1f - drag / height)).coerceIn(0f, 1f))
          drag = 0f
        }
        launch { fade.animateTo(0f, tween(SheetGeometry.FADE_MS, easing = FastOutSlowInEasing)) }
        out.animateTo(1f, SheetGeometry.leave())
        fade.snapTo(0f)
        mounted = false
      }
    }
    // Matched, the backdrop still fades on its own over the whole window (every overlay's, `FADE_MS`), never with the card's morph:
    // only the card unfolds from its control.
    LaunchedEffect(open, matched) {
      if (!matched) return@LaunchedEffect
      fade.animateTo(if (open) 1f else 0f, tween(SheetGeometry.FADE_MS, easing = FastOutSlowInEasing))
    }
    val backdropProgress = { fade.value * (1f - (drag / (height + 1f)).coerceIn(0f, 1f)) }
    if (window != null) BloomWindowBlur(window, backdropProgress)
    val density = LocalDensity.current
    // Above the navigation bar, or above the keyboard while it is up (`EDGE_GAP` over either). The insets are read where they are used,
    // in layout and draw blocks and never while composing: the keyboard moves them every frame as it rises, and the sheet's content
    // must not recompose for that.
    val ime = WindowInsets.ime
    val navigationBars = WindowInsets.navigationBars
    val edgeGapPx = with(density) { SheetGeometry.edgeGap.roundToPx() }
    val bottomGapPx: Density.() -> Int = {
      val keyboard = ime.getBottom(this)
      if (detached && !fullScreen) maxOf(navigationBars.getBottom(this), keyboard) + edgeGapPx else keyboard
    }
    val navigationPaddingPx: Density.() -> Int = {
      val keyboard = ime.getBottom(this)
      val navigation = navigationBars.getBottom(this)
      if (!detached && !bleed && !fullScreen && keyboard < navigation) navigation - keyboard else 0
    }
    val sideGap = if (detached && !fullScreen) SheetGeometry.sideGap else 0.dp
    val size = LocalWindowInfo.current.containerSize
    val screenHeight = size.height.toFloat()
    val wide = with(density) { size.width.toDp() >= 800.dp }
    val maxHeight = when {
      fullScreen -> Dp.Infinity
      maxHeightRatio != null -> with(density) { size.height.toDp() * maxHeightRatio }
      wide -> with(density) { size.height.toDp() * 0.85f }
      else -> Dp.Infinity
    }
    val topGap = if (fullScreen) 0.dp else with(density) { maxOf(WindowInsets.statusBars.getTop(this).toDp() + SheetGeometry.edgeGap, SheetGeometry.edgeGap) }
    SheetPredictiveBack(window, open,
      begin = {
        returnJob?.cancel()
        if (Build.VERSION.SDK_INT >= 33) coordinator?.beginBackProgress()
      },
      progress = { value ->
        val engine = coordinator
        if (Build.VERSION.SDK_INT >= 33 && engine != null) engine.updateBackProgress(value)
        else drag = minOf(height * 0.35f, 96f * density.density) * value
      },
      cancel = {
        if (Build.VERSION.SDK_INT >= 33) coordinator?.cancelBackProgress()
        returnToRest()
      },
      commit = {
        if (Build.VERSION.SDK_INT >= 33) coordinator?.commitBackProgress()
        requestClose()
      },
    )
    val moveSheet: (Float) -> Unit = { dy ->
      returnJob?.cancel()
      val next = drag + dy
      drag = if (next >= 0f) next else drag.coerceAtMost(0f) + minOf(dy, 0f) * SheetGeometry.OVERDRAG
    }
    val finishDrag: (Float) -> Unit = { velocity ->
      val reach = minOf(140f * density.density, height * 0.45f)
      if (drag > 0f && (velocity > 900f * density.density || (drag >= reach && velocity > -300f * density.density))) {
        requestClose()
      } else returnToRest()
    }
    Box(
      Modifier
        .fillMaxSize()
        .bloomBackdrop(SheetGeometry.DIM, backdropProgress),
    ) {
      if (dismissOnBackdrop) Box(Modifier.fillMaxSize().pointerInput(Unit) { detectTapGestures { close() } })
      val shape = if (fullScreen) androidx.compose.ui.graphics.RectangleShape else sheetShape(cornerRadius, detached)
      // Screen-space glass samples the card's resting layout. A compositor-only slide can
      // otherwise leave its cached render node clipped to the screen's last few pixels.
      var glassOrigin by remember { mutableStateOf<Offset?>(null) }
      val position = Modifier
        .align(Alignment.BottomCenter)
        .padding(start = sideGap, end = sideGap, top = topGap)
        .footPadding(bottomGapPx)
        .widthIn(max = if (bleed || fullScreen) Dp.Infinity else maxWidth)
        .heightIn(max = maxHeight)
        .then(if (fill || fullScreen) Modifier.fillMaxHeight() else Modifier)
        .fillMaxWidth()
        .onSizeChanged { height = it.height.toFloat() }
        .onGloballyPositioned { glassOrigin = it.localToScreen(Offset.Zero) }
        .graphicsLayer {
          translationY = (if (matched) 0f else out.value * (height + bottomGapPx().toFloat())) + drag
          val scale = 1f - 0.05f * (translationY / screenHeight.coerceAtLeast(1f)).coerceIn(0f, 1f)
          scaleX = scale
          scaleY = scale
        }
      val card: @Composable (Modifier) -> Unit = { modifier ->
        Box(
          modifier.sheetDragging({ drag }, moveSheet, finishDrag, returnToRest)
          // The card takes its own presses: a press on it never reaches the backdrop.
          .pointerInput(Unit) { detectTapGestures { } }
          .clip(shape)
          .then(
            if (background != null) Modifier.background(background, shape)
            else if (material == SheetMaterial.surface && !fullScreen) Modifier.bloomSheetGlass(presenter, cornerRadius, detached) { glassOrigin }
            else Modifier.background(Colors.background, shape)
          )
          .semantics {
            if (label != null) contentDescription = label
            dismiss { close(); true }
          },
        ) {
          // A screen in the sheet (a view that declares its top or bottom toolbar) is drawn as anywhere else and the sheet is its host: its
          // toolbar is the sheet's chrome under the handle, its content fills the card, and the sheet adds no padding of its own. The screen
          // is the sheet's, not the one under the sheet: what the stack and the screen below set for their chrome does not reach it.
          val hostsScreen = remember { mutableStateOf(false) }
          val padding = when {
            bleed || fullScreen -> PaddingValues(0.dp)
            hostsScreen.value -> PaddingValues(top = if (showDragIndicator) SheetGeometry.handleTop + SheetGeometry.handleHeight + 10.dp else 0.dp)
            else -> bodyPadding
          }
          Column(
            Modifier.fillMaxWidth().then(if (fill || fullScreen) Modifier.fillMaxHeight() else Modifier)
              .then(if (scrollable) Modifier.verticalScroll(rememberScrollState()) else Modifier)
              .footPadding(navigationPaddingPx).padding(padding),
            verticalArrangement = Arrangement.spacedBy(gap),
          ) {
            CompositionLocalProvider(
              LocalSheetContent provides true,
              LocalSheetPresented provides open,
              LocalSheetDismiss provides { close() },
              LocalSheetHostsScreen provides hostsScreen,
              LocalScreenEdge provides null,
              LocalChromeInsets provides ChromeInsets(),
              LocalPushedScreen provides false,
              LocalBackHidden provides false,
              LocalInnerTopToolbar provides null,
              LocalScreenUnderlay provides null,
              LocalScreenScroll provides null,
              LocalScreenBackdrop provides null,
              LocalBarReplaced provides null,
              LocalOwnScreen provides null,
              // The sheet sits below the status bar and above the navigation bar and the keyboard: a toolbar in it owes them nothing. A
              // full-screen sheet is under them, and its content keeps clear of them itself.
              LocalAppConsumedInsets provides (
                if (fullScreen) WindowInsets(0, 0, 0, 0)
                else WindowInsets.statusBars.union(WindowInsets.displayCutout).union(WindowInsets.navigationBars)
              ),
              content = content,
            )
          }
          if (showDragIndicator && !fullScreen) SheetHandle(onPress = { close() })
        }
      }
      if (source == null) {
        card(position)
      } else {
        // Retain the same living content, including text inputs, even if native capture falls back.
        GlassEndpoint(position, { destination = it; it.alpha = if (failed) 1f else 0f },
          { if (destination === it) destination = null }) { card(Modifier.fillMaxWidth()) }
        val target = destination
        if (target != null && !failed) {
          GlassSheetOverlay(source, target, open, onProgress = {},
            onSettled = { expanded -> if (!expanded) mounted = false },
            onUnavailable = { target.alpha = 1f; failed = true },
            onCoordinator = { coordinator = it })
        }
      }
    }
  }
}

/**
 * `Dialog(content).presented($open)`: Bloom's dialog, which a phone presents from the bottom as [BloomSheet] (the DOM's from
 * the bottom below `md`): it is up while [presented] holds, and asked to close it writes false. [title] heads its body (the
 * DOM's dialog title, 22 on 30, semibold, 16 above the content), and names it when it has no [label]. [padding] is its body's,
 * [maxWidth] its card's width at most; [scrollable], [maxHeightRatio] and [dismissOnBackdrop] are the sheet's.
 */
@Composable
fun BloomDialog(
  presented: Binding<Boolean>,
  label: String? = null,
  title: String? = null,
  dismissOnBackdrop: Boolean = true,
  scrollable: Boolean = false,
  padding: Dp = SheetGeometry.bodyPadding,
  maxWidth: Dp = SheetGeometry.maxWidth,
  maxHeightRatio: Float? = null,
  content: @Composable () -> Unit,
) {
  BloomSheet(
    open = presented.value,
    onOpenChange = { presented.set(it) },
    label = label ?: title,
    bodyPadding = PaddingValues(padding),
    maxWidth = maxWidth,
    dismissOnBackdrop = dismissOnBackdrop,
    scrollable = scrollable,
    maxHeightRatio = maxHeightRatio,
  ) {
    if (title != null) {
      Text(title, font = fontOfSize(22.0), leading = leadingOf(30.0), weight = Weight.semibold, modifier = Modifier.padding(bottom = 16.dp))
    }
    content()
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

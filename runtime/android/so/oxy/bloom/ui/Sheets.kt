// Bloom's sheet on the Kotlin runtime: the shell a menu, a picker or a popover presents through on
// a phone (React Native's `dialog/SheetShell` over `bottom-sheet/BottomSheetBase`, detached), with
// React Native's geometry and motion as measured on the Pixel 8a.
package so.oxy.bloom.ui

import android.graphics.drawable.ColorDrawable
import androidx.compose.animation.animateContentSize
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
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.setValue
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.draw.drawWithContent
import androidx.compose.ui.composed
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

  /**
   * The grabber: a 36 by 5 pill, the foreground at half, in the middle of a 16 strip: the card's first row, above what scrolls, so nothing
   * passes under the grabber. A screen's top toolbar in the sheet takes it as the first row of its own band ([SheetGrabberSlot]), so the grabber,
   * the toolbar's row and what sticks under it are one chrome with one fill and one edge. The DOM's `--bl-stack-grabber` is the same.
   */
  val grabberWidth = 36.dp
  val grabberHeight = 5.dp
  val grabberStrip = 16.dp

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
 * A height a sheet rests at (`.presentationDetents([.medium, .large, .fraction(0.3), .height(240)])`, SwiftUI's `PresentationDetent`, the
 * standard library's struct of a `kind` and a `value`): half the window, the whole room, a share of the window or a height. Each is at most
 * [Large].
 */
sealed class SheetDetent {
  abstract val kind: String
  abstract val value: Double

  data object Medium : SheetDetent() {
    override val kind get() = "medium"
    override val value get() = 0.5
  }

  data object Large : SheetDetent() {
    override val kind get() = "large"
    override val value get() = 1.0
  }

  data class Fraction(val share: Float) : SheetDetent() {
    override val kind get() = "fraction"
    override val value get() = share.toDouble()
  }

  data class Height(val height: Dp) : SheetDetent() {
    override val kind get() = "height"
    override val value get() = height.value.toDouble()
  }

  /** Its height in pixels, in a window [window] tall whose sheet has [room] (both pixels). */
  internal fun px(window: Float, room: Float, density: Density): Float = when (this) {
    Medium -> window * 0.5f
    Large -> room
    is Fraction -> window * share
    is Height -> with(density) { height.toPx() }
  }.coerceIn(0f, room)

  companion object {
    /** The standard library's `PresentationDetent(kind:value:)` as one. */
    fun of(kind: String, value: Double): SheetDetent = when (kind) {
      "medium" -> Medium
      "fraction" -> Fraction(value.toFloat())
      "height" -> Height(Dp(value.toFloat()))
      else -> Large
    }
  }
}

/** A binding of the standard library's `PresentationDetent` (`selection: $detent`) as one of [SheetDetent]: what the emitted sheet passes. */
fun <T> sheetDetentBinding(binding: Binding<T>, kind: (T) -> String, value: (T) -> Double, make: (String, Double) -> T): Binding<SheetDetent> =
  Binding({ binding.value.let { SheetDetent.of(kind(it), value(it)) } }, { binding.set(make(it.kind, it.value)) })

/** The language's sheetMaterial values. Flat uses the theme's backing fill. */
enum class SheetMaterial { surface, flat }

// A child dialog lives in its own window, so an exiting parent must withdraw it immediately.
private val LocalSheetPresented = compositionLocalOf { true }

/**
 * Whether the sheet a view is drawn in has finished opening (its card at rest after its enter): null outside a sheet. A field's
 * `.focusWhenPresented()` waits for it ([AutoFocusOnce]), so the keyboard rises once the card is up, as the DOM's and SwiftUI's sheets do.
 */
internal val LocalSheetSettled = compositionLocalOf<androidx.compose.runtime.State<Boolean>?> { null }

/**
 * What closes the sheet a view is in: the sheet gives it to its content, and a top toolbar drawn there (a screen's, [ScreenChrome]) ends with
 * its close, as a pushed screen's toolbar starts with its Back. The screen declares its title and actions the same way in every host.
 */
internal val LocalSheetDismiss = staticCompositionLocalOf<(() -> Unit)?> { null }

// The sheet window handles Back before the activity. When its current screen has a back
// action, the system gesture takes that same step. The close button, drag and scrim still dismiss.
private val LocalSheetBack = staticCompositionLocalOf<androidx.compose.runtime.MutableState<(() -> Unit)?>?> { null }

@Composable @androidx.compose.ui.UiComposable
internal fun SheetToolbarBack(action: (() -> Unit)?) {
  val host = LocalSheetBack.current ?: return
  if (action == null || !LocalBackInFront.current) return
  val latest by rememberUpdatedState(action)
  DisposableEffect(host) {
    val callback: () -> Unit = { latest() }
    host.value = callback
    onDispose { if (host.value === callback) host.value = null }
  }
}

/** A content-sized sheet offers its ceiling to the screen without making it the minimum height.
 * A short page wraps its content. Longer pages continue to scroll inside that same bound. */
internal val LocalSheetFitsContent = staticCompositionLocalOf { false }

@Composable @androidx.compose.ui.UiComposable
internal fun Modifier.screenViewport(): Modifier {
  val viewport = if (LocalSheetFitsContent.current) fillMaxWidth() else fillMaxSize()
  // A scrollable card gives its body unbounded height. A nested screen still
  // needs a finite proposal on the first measure, before its claim recomposes
  // the host. Once it owns scrolling the parent's normal constraints suffice.
  val ceiling = LocalScrollingCardHeight.current
  return if (ceiling != null) viewport.heightIn(max = ceiling) else viewport
}

private val LocalScrollingCardHeight = staticCompositionLocalOf<Dp?> { null }

/** A screen owns its scroll and padding until the last pane leaves the sheet. */
internal val LocalSheetScreens = staticCompositionLocalOf<androidx.compose.runtime.MutableIntState?> { null }

/** Sheets and placed dialogs host the same screen. The enclosing route's
 * navigation, safe insets and scroll effects must not leak into either. */
@Composable @androidx.compose.ui.UiComposable
internal fun SheetScreenScope(
  open: Boolean,
  dismiss: () -> Unit,
  toolbarBack: androidx.compose.runtime.MutableState<(() -> Unit)?>,
  screens: androidx.compose.runtime.MutableIntState,
  scrollBody: Boolean,
  maxHeight: Dp,
  fitsContent: Boolean,
  fullScreen: Boolean,
  handleOnly: Boolean = false,
  content: @Composable () -> Unit,
) {
  CompositionLocalProvider(
    LocalSheetContent provides true,
    LocalSheetPresented provides open,
    LocalSheetDismiss provides (if (handleOnly) null else dismiss),
    LocalSheetBack provides toolbarBack,
    LocalSheetScreens provides screens,
    LocalScrollingCardHeight provides (if (scrollBody) maxHeight else null),
    LocalSheetFitsContent provides fitsContent,
    LocalScreenEdge provides null,
    LocalChromeInsets provides ChromeInsets(),
    LocalPushedScreen provides false,
    LocalRootToolbarLeading provides null,
    LocalRootToolbarTrailing provides null,
    LocalBackHidden provides false,
    LocalInnerTopToolbar provides null,
    LocalScreenUnderlay provides null,
    LocalChromeStack provides null,
    LocalScreenBackdrop provides null,
    // A screen in the sheet does not speak for the app's toolbar under it.
    LocalScreenToolbarRequest provides null,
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

/**
 * A sheet's grabber, for a screen's top toolbar in it to take (ADR 0020: the grabber is the first member of that screen's top chrome stack). Taken,
 * the toolbar draws it as the first row of its band, in flow, and its edge and fill run from the grabber's top to the chrome's foot; the sheet's
 * own strip is then 0 high and draws nothing (read where it is laid out and drawn, so the first frame has one grabber, in the toolbar).
 */
internal class SheetGrabberSlot {
  /** Taken by the screen's chrome in the sheet, told as it composes (a SideEffect: before the frame is laid out). */
  var taken by mutableStateOf(false)
  var onPress: () -> Unit = {}
  val strip: Dp get() = SheetGeometry.grabberStrip
}

/** The grabber of the sheet a screen is drawn in, while the sheet draws one; none inside that screen (a screen within it does not take it again). */
internal val LocalSheetGrabber = staticCompositionLocalOf<SheetGrabberSlot?> { null }

/** The sheet's grabber a top toolbar draws as its band's first row ([SheetGrabberSlot]); none outside a sheet's screen. */
internal val LocalToolbarGrabber = staticCompositionLocalOf<SheetGrabberSlot?> { null }

/** The grabber's pill, in the middle of the [strip] at the top of what it is drawn on ([SheetGrabber]). */
internal fun Modifier.sheetGrabberMark(strip: Dp): Modifier = if (strip <= 0.dp) this else composed {
  val fg = Colors.foreground.copy(alpha = 0.5f)
  drawBehind {
    val w = SheetGeometry.grabberWidth.toPx()
    val h = SheetGeometry.grabberHeight.toPx()
    drawRoundRect(fg, topLeft = Offset((size.width - w) / 2f, (strip.toPx() - h) / 2f), size = androidx.compose.ui.geometry.Size(w, h),
      cornerRadius = androidx.compose.ui.geometry.CornerRadius(h / 2f))
  }
}

/**
 * A detached sheet in its own window over the app, as Bloom's SheetShell presents a menu on a
 * phone: the app behind blurred under the scrim ([bloomBackdrop]), the card floating 16dp in from the
 * sides and above the navigation bar, rising on the sheet's spring; the handle, a press on the
 * backdrop, Back and a pull down close it. [open] presents it; [onOpenChange] hears it asked to
 * close (the owner sets [open] to false, and the sheet leaves before it unmounts). [gap] is
 * between the body's children.
 */
@Composable @androidx.compose.ui.UiComposable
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
  /** `.keyboardAvoiding(false)`: the keyboard rises over the sheet, which keeps its height (a story editor's card stays put). */
  keyboardAvoiding: Boolean = true,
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
  /**
   * `.presentationDetents(…)`: the heights the sheet rests at. The card is as tall as the tallest and rests lower by a translation, a drag
   * moves it between them (a flick to the next one its way, a slow release to the nearest), down past the smallest closes it, and its
   * content scrolls only at the tallest (below it the content's scroll moves the sheet first). Empty: as tall as its content or its room.
   */
  detents: List<SheetDetent> = emptyList(),
  /** `.presentationDetents(…, selection: $detent)`: the detent it rests at, both ways (it opens at it, else at the smallest). */
  detentSelection: Binding<SheetDetent>? = null,
  /**
   * `.onDismissed { … }`: run once the sheet has gone, its leave motion finished, however it was closed (Back, the backdrop, a pull, the
   * handle, the owner setting [open] false). Reopened before it has gone, or taken out of the composition while up, it never ran.
   */
  onDismissed: (() -> Unit)? = null,
  /** A related presentation owns a bounded screen and the detail it can fit below it. */
  related: Boolean = false,
  /** Present on the right when both columns fit, otherwise keep the normal sheet. */
  beside: Boolean = false,
  /** A chosen backdrop replaces the standard blur and scrim. The dismiss target stays modal even when clear. */
  backdrop: Color? = null,
  opener: (@Composable () -> Unit)? = null,
  /** A visible grabber owns dismissal instead of adding a second control to the toolbar. */
  handleOnly: Boolean = false,
  content: @Composable () -> Unit,
) {
  if (opener != null) {
    val presented = open && LocalSheetPresented.current
    val close = { if (presented) onOpenChange(false) }
    RelatedSheetFrame(related && !fullScreen, beside && !fullScreen, presented, close, onDismissed, opener, detail = {
      CompositionLocalProvider(
        LocalSheetDismiss provides close,
        LocalSheetPresented provides presented,
        LocalSheetGrabber provides null,
        LocalScreenEdge provides null,
        LocalChromeInsets provides ChromeInsets(),
        LocalPushedScreen provides false,
        LocalRootToolbarLeading provides null,
        LocalRootToolbarTrailing provides null,
        LocalInnerTopToolbar provides null,
        LocalChromeStack provides null,
        LocalScreenToolbarRequest provides null,
        LocalOwnScreen provides null,
      ) { content() }
    }) {
      // The compact presentation keeps all the original detents, gestures and dismissal policy.
      BloomSheet(
        open, onOpenChange, label, gap, material, detached, showDragIndicator, cornerRadius, bleed,
        keyboardAvoiding, fill, fullScreen, bodyPadding, maxWidth, background, sourceID, namespace,
        transition, dismissOnBackdrop, scrollable, maxHeightRatio, detents, detentSelection, onDismissed,
        backdrop = backdrop, handleOnly = handleOnly,
        content = content,
      )
    }
    return
  }
  if (!LocalSheetPresented.current) return
  var mounted by remember { mutableStateOf(open) }
  if (open && !mounted) mounted = true
  if (!mounted) return
  val presenter = LocalView.current
  val close by rememberUpdatedState { if (open) onOpenChange(false) }
  val dismissed by rememberUpdatedState(onDismissed)
  val gone = {
    mounted = false
    dismissed?.invoke()
    Unit
  }
  // A full-screen sheet (the stories viewer) hides the app's toolbar while it is open and gives it back as it closes: its window is the
  // whole screen, and a transparent one (`.presentationBackground(.transparent)`) shows the app's window through it, toolbar and all.
  HidesBottomToolbar(fullScreen && open)
  val toolbarBack = remember { mutableStateOf<(() -> Unit)?>(null) }
  Dialog(
    onDismissRequest = { toolbarBack.value?.invoke() ?: close() },
    properties = DialogProperties(usePlatformDefaultWidth = false, decorFitsSystemWindows = false),
  ) {
    // Edge to edge (`PresentationWindow`), as React Native's modal: the backdrop's blur and dim cover the whole screen, and the bars
    // are drawn over it.
    val dark = LocalDark.current
    val window = presentationWindow(lightBars = !dark)
    val sheetBars = remember(window, fullScreen) {
      if (fullScreen && window != null) WindowSystemBars(window) else null
    }
    androidx.compose.runtime.SideEffect { sheetBars?.scheme(dark) }
    DisposableEffect(window) {
      if (window != null) {
        window.setBackgroundDrawable(ColorDrawable(android.graphics.Color.TRANSPARENT))
        window.setDimAmount(0f)
        window.setWindowAnimations(0)
      }
      onDispose { }
    }
    // Whether it unfolds from a source is settled once per presentation, when it opens: the card is composed in one place for as long
    // as it is up (a newly mounted source never hijacks an open dialog, and one gone never drops the card's content). The source it
    // folds back into follows `sourceID` (a story viewer's person in front), keeping the last one found while the id names none; the
    // overlay hands it over without unfolding again (`GlassMatchedSheetView.setEndpoints`).
    val named = remember(sourceID, namespace, transition) {
      if (sourceID != null && transition == GlassTransition.matchedGeometry && supportsGlassPresentation())
        namespace?.sources?.get(sourceID)?.takeIf { it.isAttachedToWindow }
      else null
    }
    val opened = remember { named }
    val folding = remember { arrayOf(opened) }
    val source = if (opened == null) null else (named ?: folding[0]).also { folding[0] = it }
    var failed by remember { mutableStateOf(false) }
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
    // With detents, a sheet returns to the detent it rests at (set below, once its rests are known).
    var restoreDetent: (() -> Unit)? = null
    val returnToRest = {
      returnJob?.cancel()
      val restore = restoreDetent
      val from = drag
      if (restore != null) restore()
      else if (from != 0f) returnJob = scope.launch {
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
        gone()
      }
    }
    // Matched, the backdrop still fades on its own over the whole window (every overlay's, `FADE_MS`), never with the card's morph:
    // only the card unfolds from its control.
    LaunchedEffect(open, matched) {
      if (!matched) return@LaunchedEffect
      fade.animateTo(if (open) 1f else 0f, tween(SheetGeometry.FADE_MS, easing = FastOutSlowInEasing))
    }
    // At rest once its enter is done: the card's travel, or, unfolding from its control, the fade the morph runs with.
    val matchedNow by rememberUpdatedState(matched)
    val settled = remember {
      androidx.compose.runtime.derivedStateOf {
        latestOpen && if (matchedNow) fade.value >= 1f && !fade.isRunning else out.value <= 0f && !out.isRunning
      }
    }
    val backdropProgress = { fade.value * (1f - (drag / (height + 1f)).coerceIn(0f, 1f)) }
    if (window != null && backdrop == null) BloomWindowBlur(window, presenter, backdropProgress)
    val density = LocalDensity.current
    // Above the navigation bar, or above the keyboard while it is up (`EDGE_GAP` over either). The insets are read where they are used,
    // in layout and draw blocks and never while composing: the keyboard moves them every frame as it rises, and the sheet's content
    // must not recompose for that.
    val ime = WindowInsets.ime
    val navigationBars = WindowInsets.navigationBars
    val edgeGapPx = with(density) { SheetGeometry.edgeGap.roundToPx() }
    val bottomGapPx: Density.() -> Int = {
      val keyboard = if (keyboardAvoiding) ime.getBottom(this) else 0
      if (detached && !fullScreen) maxOf(navigationBars.getBottom(this), keyboard) + edgeGapPx else keyboard
    }
    val navigationPaddingPx: Density.() -> Int = {
      val keyboard = if (keyboardAvoiding) ime.getBottom(this) else 0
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
    // `.presentationDetents(…)`: each rest's height in pixels, ascending (two of one height are one rest), in the room the sheet has
    // between its top gap and its foot. The card is as tall as the tallest and rests lower by `restY` (animated between rests, read where
    // it draws); its foot pads what is below the window (`hiddenPx`, read where it lays out), written when a rest is chosen and never
    // during a drag. The keyboard lifts the card's foot ([footPadding]) and shortens it: the rests are measured against what it has.
    val detentMode = detents.isNotEmpty() && !fullScreen
    val context = androidx.compose.ui.platform.LocalContext.current
    val still = remember(context) {
      android.provider.Settings.Global.getFloat(context.contentResolver, android.provider.Settings.Global.ANIMATOR_DURATION_SCALE, 1f) == 0f
    }
    val windowPx = size.height.toFloat()
    val roomPx = windowPx - with(density) { topGap.toPx() } - (if (detached) navigationBars.getBottom(density) + edgeGapPx else 0).toFloat()
    val rests = remember(detents, windowPx, roomPx, density) {
      detents.map { it.px(windowPx, roomPx, density) to it }
        .filter { it.first > 0f }
        .distinctBy { kotlin.math.round(it.first) }
        .sortedBy { it.first }
        .ifEmpty { listOf(roomPx to SheetDetent.Large) }
    }
    val trackPx = rests.last().first
    val cardPx = if (detentMode && height > 0f) height else trackPx
    val restOf = { i: Int -> (cardPx - rests[i.coerceIn(0, rests.lastIndex)].first).coerceAtLeast(0f) }
    val initialDetent = remember {
      detentSelection?.value?.let { wanted -> rests.indexOfFirst { it.second == wanted } }?.takeIf { it >= 0 } ?: 0
    }
    var detentIndex by remember { mutableIntStateOf(initialDetent) }
    val restY = remember { Animatable(if (detentMode) trackPx - rests[initialDetent].first else 0f) }
    var hiddenPx by remember { mutableIntStateOf(kotlin.math.round(restY.value).toInt()) }
    val settleDetent: (Int, Boolean) -> Unit = { i, write ->
      returnJob?.cancel()
      val index = i.coerceIn(0, rests.lastIndex)
      detentIndex = index
      val target = restOf(index)
      hiddenPx = kotlin.math.round(target).toInt()
      val from = restY.value + drag
      drag = 0f
      returnJob = scope.launch {
        restY.snapTo(from)
        if (still) restY.snapTo(target) else restY.animateTo(target, SheetGeometry.enter())
      }
      val detent = rests[index].second
      if (write && detentSelection != null && detentSelection.value != detent) detentSelection.set(detent)
    }
    if (detentMode) restoreDetent = { settleDetent(detentIndex, false) }
    // The owner writing the selection moves the sheet to it; the window or the keyboard changing the card's height keeps it at its rest.
    val wantedDetent = if (detentMode) detentSelection?.value else null
    LaunchedEffect(detentMode, rests, cardPx, wantedDetent) {
      if (!detentMode) return@LaunchedEffect
      val wanted = wantedDetent?.let { w -> rests.indexOfFirst { it.second == w } }?.takeIf { it >= 0 }
      if (wanted != null && wanted != detentIndex) settleDetent(wanted, false)
      else if (drag == 0f && !restY.isRunning) {
        val target = restOf(detentIndex)
        restY.snapTo(target)
        hiddenPx = kotlin.math.round(target).toInt()
      }
    }
    PresentationBack(window, open && toolbarBack.value == null,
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
      drag = when {
        // With detents the sheet moves up to its tallest rest, then follows a pull past it at a share.
        detentMode -> if (restY.value + next >= 0f || dy > 0f) next else drag + dy * SheetGeometry.OVERDRAG
        next >= 0f -> next
        else -> drag.coerceAtMost(0f) + minOf(dy, 0f) * SheetGeometry.OVERDRAG
      }
    }
    val finishDrag: (Float) -> Unit = { velocity ->
      if (detentMode) {
        // A flick goes on to the next rest its way (down past the smallest closes the sheet); a slow release settles on the nearest, or
        // closes the sheet below half the smallest.
        val shown = cardPx - (restY.value + drag)
        val heights = rests.map { minOf(it.first, cardPx) }
        val target = when {
          kotlin.math.abs(velocity) > 500f * density.density ->
            if (velocity > 0f) heights.indexOfLast { it < shown - 1f }.takeIf { it >= 0 }
            else heights.indexOfFirst { it > shown + 1f }.let { if (it < 0) heights.lastIndex else it }
          shown >= heights.first() / 2f -> heights.indices.minBy { kotlin.math.abs(heights[it] - shown) }
          else -> null
        }
        if (target == null) requestClose() else settleDetent(target, true)
      } else {
        val reach = minOf(140f * density.density, height * 0.45f)
        if (drag > 0f && (velocity > 900f * density.density || (drag >= reach && velocity > -300f * density.density))) {
          requestClose()
        } else returnToRest()
      }
    }
    Box(
      Modifier
        .fillMaxSize()
        .then(when {
          backdrop == null -> Modifier.bloomBackdrop(backdropProgress)
          backdrop.alpha == 0f -> Modifier
          else -> Modifier.drawBehind { drawRect(backdrop, alpha = backdropProgress()) }
        }),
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
        .then(
          when {
            detentMode -> Modifier.height(with(density) { trackPx.toDp() })
            fill || fullScreen -> Modifier.heightIn(max = maxHeight).fillMaxHeight()
            else -> Modifier.heightIn(max = maxHeight)
          }
        )
        .fillMaxWidth()
        .onSizeChanged { height = it.height.toFloat() }
        .onGloballyPositioned { glassOrigin = it.localToScreen(Offset.Zero) }
        .graphicsLayer {
          translationY = (if (matched) 0f else out.value * (height + bottomGapPx().toFloat())) + (if (detentMode) restY.value else 0f) + drag
          val scale = 1f - 0.05f * (translationY / screenHeight.coerceAtLeast(1f)).coerceIn(0f, 1f)
          scaleX = scale
          scaleY = scale
        }
      val card: @Composable (Modifier) -> Unit = { modifier ->
        Box(
          // With detents the sheet is displaced from its tallest rest: the content's scroll moves it up first, and only a gesture that
          // moved it settles it.
          modifier.sheetDragging(if (detentMode) ({ restY.value + drag }) else ({ drag }), moveSheet, finishDrag, returnToRest,
            engaged = if (detentMode) ({ drag != 0f }) else ({ true }))
          // The card takes its own presses: a press on it never reaches the backdrop.
          .pointerInput(Unit) { detectTapGestures { } }
          .clip(shape)
          .then(
            if (background != null) Modifier.background(background, shape)
            else if (material == SheetMaterial.surface && !fullScreen) Modifier.bloomSheetGlass(presenter, cornerRadius, detached, backdropProgress) { glassOrigin }
            else Modifier.background(Colors.background, shape)
          )
          .then(if (fill || fullScreen || detentMode) Modifier else Modifier.animateDialogSize())
          .semantics {
            if (label != null) contentDescription = label
            dismiss { close(); true }
          },
        ) {
          // A screen in the sheet (a view that declares its top or bottom toolbar) is drawn as anywhere else and the sheet is its host: its
          // toolbar is the sheet's chrome under the handle, its content fills the card, and the sheet adds no padding of its own. The screen
          // is the sheet's, not the one under the sheet: what the stack and the screen below set for their chrome does not reach it.
          val screens = remember { mutableIntStateOf(0) }
          val hostsScreen = screens.intValue > 0
          val scrollBody = scrollable && !hostsScreen
          // The grabber is the sheet's toolbar, the card's first row above what scrolls (nothing passes under it, it shows the card's own surface); a
          // screen's top toolbar is the row right under it, its edge from its own top.
          val grabber = if (showDragIndicator && !fullScreen) SheetGeometry.grabberStrip else 0.dp
          // A screen's top toolbar in the sheet takes the grabber into its own band ([SheetGrabberSlot]).
          val grabberSlot = remember { SheetGrabberSlot() }
          grabberSlot.onPress = { close() }
          val padding = when {
            bleed || fullScreen || hostsScreen -> PaddingValues(0.dp)
            else -> bodyPadding
          }
          // What the card's content stands on, as one colour (its glass, its own background or the page's): the backing a glass in the
          // content samples under what the content draws. The content is recorded for that glass, which the card's host draws over it.
          val cardBacking = background
            ?: if (material == SheetMaterial.surface && !fullScreen) overlayPanelBacking() else Colors.background
          val cardView = androidx.compose.ui.platform.LocalView.current
          val cardSource = if (android.os.Build.VERSION.SDK_INT >= 33) {
            val layer = androidx.compose.ui.graphics.rememberGraphicsLayer()
            remember(layer, cardBacking, cardView) { ScreenBackdrop(layer, cardBacking, cardView) }
          } else null
          Column(
            Modifier.recordScreenBackdrop(cardSource).fillMaxWidth().then(if (fill || fullScreen || detentMode) Modifier.fillMaxHeight() else Modifier)
          ) {
          if (grabber > 0.dp && !grabberSlot.taken) SheetGrabber(onPress = { close() }, slot = grabberSlot)
          CompositionLocalProvider(LocalContentBackdrop provides cardSource) {
            ScrollGlassViewport(
              Modifier.fillMaxWidth().then(if (fill || fullScreen || detentMode) Modifier.weight(1f) else Modifier.weight(1f, fill = false))
                .then(if (detentMode) Modifier.footPadding { hiddenPx } else Modifier),
              enabled = scrollBody,
            ) { viewport, events ->
              Column(
                viewport.then(if (scrollBody) Modifier.verticalScroll(rememberScrollState(), events) else Modifier)
                  .footPadding(navigationPaddingPx).padding(padding),
                verticalArrangement = Arrangement.spacedBy(gap),
              ) {
                CompositionLocalProvider(
                  LocalBacking provides cardBacking,
                  LocalSystemBars provides sheetBars,
                  LocalSheetSettled provides settled,
                  LocalSheetGrabber provides (if (grabber > 0.dp) grabberSlot else null),
                ) {
                  SheetScreenScope(
                    open, { close() }, toolbarBack, screens, scrollBody,
                    minOf(maxHeight, with(density) { size.height.toDp() }),
                    fitsContent = !fill && !fullScreen && !detentMode,
                    fullScreen = fullScreen, handleOnly = handleOnly && grabber > 0.dp && !detentMode,
                    content = content,
                  )
                }
              }
            }
          }
          }
          ContentGlassHost(cardSource, Modifier.matchParentSize())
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
          GlassSheetOverlay(source, target, open, cornerRadius.value, onProgress = {},
            onSettled = { expanded -> if (!expanded) gone() },
            onUnavailable = { target.alpha = 1f; failed = true },
            onCoordinator = { coordinator = it })
        }
      }
    }
  }
}

/**
 * `Dialog(content).presented($open)`: Bloom's dialog, where [placement] (`.presentAt(.bottom, { md: .right })`) says, resolved when it opens:
 * the centre a card from `md` ([PlacedDialogPanel], the DOM's dialog) and a detached [BloomSheet] on a phone, a side a side sheet, the bottom
 * Bloom's bottom sheet flush with the window's foot (28 round on top). It is up while [presented] holds, and asked to close it writes false.
 * [illustration] is the art above the title, centred, 16 above it (the DOM's `bl-dialog-art`).
 * [title] heads its body (the DOM's dialog title, 22 on 30, semibold, 16 above the content), and names it when it has no [label]. [padding]
 * is its body's, [maxWidth] its card's width at most; [scrollable], [maxHeightRatio] and [dismissOnBackdrop] are the sheet's. [buttons]
 * (`.buttons([…])`) stand under the content, one above the other at its full width, 8 apart (the DOM's `bl-dialog-actions-row`). A button
 * closes the dialog and its action runs once the dialog has gone, after [onDismissed], in the order they were pressed ([DialogActions], the
 * DOM's `afterExit`); one with `shouldCloseOnPress: false` runs at once and leaves it up.
 */
@Composable @androidx.compose.ui.UiComposable
fun BloomDialog(
  presented: Binding<Boolean>,
  label: String? = null,
  title: String? = null,
  /** `.message(text)`: the muted line under the title, before the content (none, or empty: no line). */
  message: String? = null,
  illustration: (@Composable () -> Unit)? = null,
  dismissOnBackdrop: Boolean = true,
  scrollable: Boolean = false,
  padding: Dp = SheetGeometry.bodyPadding,
  maxWidth: Dp? = null,
  maxHeightRatio: Float? = null,
  buttons: List<DialogButton> = emptyList(),
  /** `.frame(width:)`: its card's width (never more than [maxWidth]), a side sheet's width (the DOM's `--bl-dialog-width`). */
  width: Dp? = null,
  placement: DialogPlacements? = null,
  /** `.testID("save-search")`, `.id(key)`: the dialog's body is found by that tag (the DOM's `data-testid`, `data-bl-id`). */
  testID: String? = null,
  /** `.onDismissed { … }`: run once the dialog has gone, its exit finished, however it was closed ([BloomSheet]'s, [PlacedDialogPanel]'s). */
  onDismissed: (() -> Unit)? = null,
  /** `.detached()`: presented from the bottom, it floats above the window's safe area, every corner round and the gutters beside it
   * (the DOM's `bl-sheet-detached`); the other placements are as they were. */
  detached: Boolean = false,
  content: @Composable () -> Unit,
) {
  val open = presented.value
  val chosen = rememberDialogPlacement(placement, open)
  val width = with(LocalDensity.current) { LocalWindowInfo.current.containerSize.width.toDp() }
  // The closing buttons' actions run once it has gone, after `.onDismissed` ([DialogActions]).
  val actions = remember { DialogActions() }
  val gone: () -> Unit = { actions.gone(onDismissed) }
  val body: @Composable () -> Unit = {
    val drawn = @Composable {
      DialogBody(illustration, title, message, buttons, content) { button -> actions.press(button.shouldCloseOnPress, button.onPress) { presented.set(false) } }
    }
    // Tagged, the body is one column at the panel's width, as the panel's own column lays it out.
    if (testID == null) drawn() else androidx.compose.foundation.layout.Column(Modifier.fillMaxWidth().bloomTestID(testID)) { drawn() }
  }
  if (presentsAsPanel(chosen, width)) {
    PlacedDialogPanel(
      open = open,
      onClose = { presented.set(false) },
      placement = chosen,
      label = label ?: title,
      dismissOnBackdrop = dismissOnBackdrop,
      padding = padding,
      maxWidth = maxWidth,
      maxHeightRatio = maxHeightRatio,
      scrollable = scrollable,
      width = width,
      onDismissed = gone,
      content = body,
    )
    return
  }
  val bottom = chosen == DialogPlacement.bottom
  BloomSheet(
    open = open,
    onOpenChange = { presented.set(it) },
    label = label ?: title,
    bodyPadding = PaddingValues(padding),
    maxWidth = (maxWidth ?: SheetGeometry.maxWidth).let { most -> if (width != null) minOf(width, most) else most },
    dismissOnBackdrop = dismissOnBackdrop,
    scrollable = scrollable,
    maxHeightRatio = maxHeightRatio ?: if (bottom) DialogPanelGeometry.MAX_HEIGHT_RATIO else null,
    // The bottom placement is the window's sheet (`DialogBottomSheet`, not detached: `dialogSheet`'s 28 on its top corners) unless it is
    // `.detached()`; the centre on a phone floats as a detached card.
    detached = !bottom || detached,
    cornerRadius = if (bottom) DialogPanelGeometry.corner else SheetGeometry.corner,
    onDismissed = gone,
    content = body,
  )
}

/** Animate measured content changes inside the glass. Compose honours the system animation scale,
 * including zero, and retargets from the current size while the content is still loading. */
internal fun Modifier.animateDialogSize(): Modifier =
  animateContentSize(animationSpec = tween(SheetGeometry.FADE_MS, easing = FastOutSlowInEasing))

/** A dialog's body: its art over its title, the title over the content, its buttons under it. */
@Composable @androidx.compose.ui.UiComposable
private fun DialogBody(
  illustration: (@Composable () -> Unit)?,
  title: String?,
  message: String?,
  buttons: List<DialogButton>,
  content: @Composable () -> Unit,
  onAction: (DialogButton) -> Unit,
) {
  if (illustration != null) {
    Box(Modifier.fillMaxWidth().padding(bottom = 16.dp), contentAlignment = Alignment.Center) { illustration() }
  }
  // The title is 16 above the content, 4 above a message; the message (16 on 22, the muted ink) is 16 above the content (`dialog.css`'s
  // `bl-dialog-title-over-message` and `bl-dialog-message`, SwiftUI's `BloomDialog`).
  val said = message?.takeIf { it.isNotEmpty() }
  if (title != null) {
    Text(title, font = fontOfSize(22.0), leading = leadingOf(30.0), weight = Weight.semibold, modifier = Modifier.padding(bottom = if (said != null) 4.dp else 16.dp))
  }
  if (said != null) {
    Text(said, font = fontOfSize(16.0), leading = leadingOf(22.0), foreground = Colors.muted, modifier = Modifier.padding(bottom = 16.dp))
  }
  content()
  if (buttons.isNotEmpty()) {
    Column(Modifier.fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(8.dp)) {
      for (button in buttons) {
        val (style, tone) = when (button.color) {
          "secondary" -> ButtonStyle.glass to Tone.neutral
          "cancel" -> ButtonStyle.subtle to Tone.neutral
          "destructive" -> ButtonStyle.solid to Tone.danger
          else -> ButtonStyle.solid to Tone.accent
        }
        Button(
          button.label,
          onPress = press@{
            if (button.disabled || button.loading) return@press
            onAction(button)
          },
          size = ButtonSize.lg,
          style = style,
          tint = tone,
          loading = button.loading,
          modifier = Modifier.fillMaxWidth().bloomDisabled(button.disabled),
        )
      }
    }
  }
}

/**
 * A dialog's button (`.buttons([{ label, color, onPress, disabled, loading, shouldCloseOnPress }])`, Bloom's DialogAction):
 * [color] is `default` (solid, accent), `secondary` (the toolbar's glass, neutral), `cancel` (subtle, neutral) or `destructive` (solid, danger).
 */
class DialogButton(
  val label: String,
  val color: String = "default",
  val onPress: (() -> Unit)? = null,
  val disabled: Boolean = false,
  val loading: Boolean = false,
  val shouldCloseOnPress: Boolean = true,
)

/**
 * The grabber's strip: the card's first row above what scrolls, or the first row of the band of a screen's top toolbar in the sheet ([TopToolbar],
 * [SheetGrabberSlot]). Pressed, it closes the sheet. [slot]: the sheet's own strip, 0 high and drawing nothing from the frame a screen's toolbar
 * takes the grabber (read as it is laid out and drawn; it leaves the composition the frame after).
 */
@Composable @androidx.compose.ui.UiComposable
internal fun SheetGrabber(onPress: () -> Unit, slot: SheetGrabberSlot? = null) {
  Box(
    Modifier
      .fillMaxWidth()
      .heightFrom { if (slot?.taken == true) 0 else SheetGeometry.grabberStrip.roundToPx() }
      // The sheet's own strip draws nothing once a screen's toolbar has the grabber.
      .then(if (slot == null) Modifier else Modifier.drawWithContent { if (!slot.taken) drawContent() })
      .sheetGrabberMark(SheetGeometry.grabberStrip)
      .clickable(interactionSource = remember { MutableInteractionSource() }, indication = null, onClickLabel = so.oxy.bloom.std.BloomWords.close) { onPress() },
  )
}

// `.fullScreenCover($open, Gallery(items))` on Android: the kit's `ZoomableMediaGallery` (`src/zoomable-media-gallery/
// ZoomableMediaGalleryBase.tsx`, its `constants.ts`), as the DOM's `gallery.ts` draws it. One page per picture in a pager,
// the picture fitted to the viewport with room for controls. A tap toggles the details in an adaptive viewer and closes an ordinary one.
// A vertical drag past 0.15 of the viewport's height
// closes it (the backdrop fading over 0.3, the picture shrinking towards half over 0.5), two fingers zoom it between 1 and 3
// and one pans it while zoomed. Under it the "2 / 5" pill and the dots (or the strip), above them the alt text, and in the top
// row Close at its start and Share at its end. The adaptive backdrop blurs the presenting window under the shared dark scrim.
// A device without blur, the page style and the dark media canvas keep a solid backdrop. Only the photo takes flight.
//
// The picture grows out of the one that was pressed and shrinks back into it (the kit's measured flight, `measureThumb` and
// `hiddenThumbIndex`, on its native springs): the pictures of the view the cover is chained on are recorded ([GallerySources],
// `Image.kt`), the page's own (its `previewUri`, else its `uri`) is measured once as the flight starts, and the viewer, its
// picture laid out where it lands, is moved and scaled onto it and clipped to it as the thumbnail crops it, at the gallery's
// corner ([galleryFlightFrame], `GalleryFlight.kt`), the thumbnail hidden while the viewer stands in for it. Every close (a
// tap, a drag, Back) flies to where the current page's thumbnail is then, or shrinks and fades at the centre with none on
// screen; the predictive Back gesture shrinks the picture as it is drawn, and lets it go home or back. With the system's
// animations off it only fades.
// Written into an app only when it compiles the standard library's `Gallery` (`GalleryMedia`).
package so.oxy.bloom.ui

import android.graphics.drawable.ColorDrawable
import androidx.activity.compose.PredictiveBackHandler
import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.spring
import androidx.compose.animation.core.tween
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.gestures.Orientation
import androidx.compose.foundation.gestures.awaitEachGesture
import androidx.compose.foundation.gestures.awaitFirstDown
import androidx.compose.foundation.gestures.calculatePan
import androidx.compose.foundation.gestures.calculateZoom
import androidx.compose.foundation.gestures.draggable
import androidx.compose.foundation.gestures.rememberDraggableState
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.focusGroup
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.WindowInsetsSides
import androidx.compose.foundation.layout.displayCutout
import androidx.compose.foundation.layout.navigationBars
import androidx.compose.foundation.layout.only
import androidx.compose.foundation.layout.statusBars
import androidx.compose.foundation.layout.union
import androidx.compose.foundation.layout.windowInsetsPadding
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.pager.HorizontalPager
import androidx.compose.foundation.pager.PagerState
import androidx.compose.foundation.pager.rememberPagerState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicText
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.runtime.snapshotFlow
import androidx.compose.runtime.withFrameNanos
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.RoundRect
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.ImageBitmap
import androidx.compose.ui.graphics.Outline
import androidx.compose.ui.graphics.Shape
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.input.InputMode
import androidx.compose.ui.input.pointer.PointerEventPass
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.layout.Layout
import androidx.compose.ui.layout.layout
import androidx.compose.ui.layout.layoutId
import androidx.compose.ui.layout.onGloballyPositioned
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalLayoutDirection
import androidx.compose.ui.platform.LocalInputModeManager
import androidx.compose.ui.platform.LocalView
import androidx.compose.ui.semantics.CustomAccessibilityAction
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.hideFromAccessibility
import androidx.compose.ui.semantics.role
import androidx.compose.ui.semantics.customActions
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.Constraints
import androidx.compose.ui.unit.Density
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.LayoutDirection
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.launch
import kotlinx.coroutines.withTimeoutOrNull
import so.oxy.bloom.std.Binding
import so.oxy.bloom.std.GalleryMedia
import kotlin.math.abs
import kotlin.math.roundToInt
import kotlin.math.sqrt

// `constants.ts`.
private const val FIT_FRACTION = 0.9f
private const val ADAPTIVE_FIT_FRACTION = 0.96f
private const val CAPTION_LINES = 4
private const val CAPTION_LINE_SP = 18
private val CAPTION_INSET = 8.dp
private val PHOTO_GAP = 8.dp
private const val MAX_DRAG_FRACTION = 0.3f
private const val SCALE_DRAG_FRACTION = 0.5f
private const val MIN_DRAG_SCALE = 0.5f
private const val DISMISS_FRACTION = 0.15f
private const val MAX_ZOOM_SCALE = 3f
private const val ZOOM_SNAP_THRESHOLD = 1.1f
private const val ZOOM_PAN_DAMPING = 0.8f
private const val ZOOM_PAN_MAX_BASE = 100f
/** `OPACITY_DURATION`: the fade where there is no thumbnail to fly to, and the whole flight with the animations off. */
private const val OPACITY_MS = 200
/** `DEFAULT_ASPECT_RATIO`. */
private const val DEFAULT_RATIO = 4.0 / 3.0
/** The chrome over the dim: the media's ink on its scrim whatever the theme (`MediaTokens`, `spec.glass.media`), the caption's too. */
private val SCRIM = MediaTokens.scrim
private val CAPTION_SCRIM = MediaTokens.scrim
/** How long the flight waits for the thumbnail's picture at the viewer's size before it leaves without it (`onPicture`). */
private const val PREVIEW_WAIT_MS = 250L
/** How far the predictive Back gesture shrinks the picture before it is let go. */
private const val BACK_SCALE = 0.8f

// Reanimated's springs as Compose's (stiffness / mass, damping / 2√(stiffness·mass)).
/** `OPEN_SPRING`: `{ damping: 18, stiffness: 400, mass: 0.4 }`. */
private val OPEN_SPRING = spring<Float>(dampingRatio = 18f / (2f * sqrt(400f * 0.4f)), stiffness = 400f / 0.4f)
/** `CLOSE_SPRING`: `{ damping: 22, stiffness: 450, mass: 0.35 }`. */
private val CLOSE_SPRING = spring<Float>(dampingRatio = 22f / (2f * sqrt(450f * 0.35f)), stiffness = 450f / 0.35f)
/** `SNAP_BACK_SPRING`: `{ damping: 20, stiffness: 400, mass: 0.4 }`. */
private val SNAP_BACK_SPRING = spring<Float>(dampingRatio = 20f / (2f * sqrt(400f * 0.4f)), stiffness = 400f / 0.4f)

/** A corner token as dp: a rung of `Radius` its value, a number itself; 12 by default (`full` is a circle, [isCircle]). */
private fun cornerDp(corner: String): Float = corner.toFloatOrNull() ?: when (corner) {
  "none" -> 0f
  "2xs" -> 2f
  "xs" -> 4f
  "sm" -> 8f
  "lg" -> 16f
  "xl" -> 20f
  "2xl" -> 24f
  "3xl" -> 28f
  else -> 12f
}

private fun isCircle(corner: String) = corner == "full" || corner == "infinite"

/** A corner token as a shape: `full` a circle at every size. */
private fun cornerShape(corner: String) = if (isCircle(corner)) CircleShape else RoundedCornerShape(cornerDp(corner).dp)

/** The picture's ratio, width over height (`itemRatio`). */
private fun ratioOf(item: GalleryMedia): Float =
  (item.aspectRatio ?: DEFAULT_RATIO).toFloat().takeIf { it > 0f && it.isFinite() } ?: DEFAULT_RATIO.toFloat()

/** Fit once, in the unit of the caller. Drawing, preview decoding and the flight share the same bounds. */
private fun fitted(ratio: Float, width: Float, height: Float, fraction: Float): Size {
  val w = minOf(width, height * ratio) * fraction
  return Size(w, w / ratio)
}

/** The part of the viewer a flight from a thumbnail shows: the frame's rounded clip, in the viewer's px. */
private class FlightClip(private val frame: GalleryFlightFrame) : Shape {
  override fun createOutline(size: Size, layoutDirection: LayoutDirection, density: Density): Outline =
    Outline.Rounded(
      RoundRect(
        left = frame.clipLeft,
        top = frame.clipTop,
        right = size.width - frame.clipLeft,
        bottom = size.height - frame.clipTop,
        cornerRadius = CornerRadius(frame.clipRadius),
      ),
    )
}

/**
 * One opening of the viewer: the kit's `flight` (0 the thumbnail, 1 the picture where the drag has it), the thumbnail it flies
 * from and to ([source], in the viewer's px), the backdrop's own fade ([fade], every overlay's), the drag and Back's shrink, and
 * the close.
 */
private class GalleryFlight(
  val items: List<GalleryMedia>,
  val sources: GallerySources?,
  val corner: String,
  val motion: Boolean,
  val fitFraction: Float,
  private val scope: CoroutineScope,
  private val closed: () -> Unit,
) {
  val flight = Animatable(0f)
  /** The backdrop's fade, a sheet's (`SheetGeometry.FADE_MS`): over the whole screen, apart from the flight. */
  val fade = Animatable(0f)
  /** The picture's own opacity: 1 out of a thumbnail, faded in and out at the centre without one. */
  val mediaAlpha = Animatable(0f)
  var source by mutableStateOf<GalleryFlightSource?>(null)
  var fallbackScale by mutableFloatStateOf(1f)
  var dragY by mutableFloatStateOf(0f)
  /** Back's shrink while the gesture is drawn, 1 at rest. */
  var backScale by mutableFloatStateOf(1f)
  private var closing = false
  var controlsReady by mutableStateOf(false)
    private set
  var titleReady by mutableStateOf(false)
    private set
  var detailsReady by mutableStateOf(false)
    private set
  var initialImage by mutableStateOf<Pair<Int, ImageBitmap>?>(null)
  var settled by mutableStateOf(false)
  /** The viewer on the screen, in px: where the dialog's window put it, and its size. */
  var origin = Offset.Zero
  var viewer by mutableStateOf(Size.Zero)
  var topClearance by mutableIntStateOf(0)
  var bottomClearance by mutableIntStateOf(0)
  var safeBottom by mutableIntStateOf(0)
  var page = 0
  var cornerPx = 0f

  /** The fitted picture of [index] in px. */
  fun box(index: Int): Size = if (viewer == Size.Zero) Size.Zero else fitted(ratioOf(items[index]), viewer.width, viewer.height, fitFraction)

  /** The thumbnail of [index] on the screen now, in the viewer's px, and its record; none when it is drawn nowhere. */
  fun thumbnail(index: Int): Pair<GallerySourceNode, GalleryFlightSource>? {
    if (!motion) return null
    val item = items.getOrNull(index) ?: return null
    val screen = Size(origin.x + viewer.width, origin.y + viewer.height)
    val found = sources?.find(item.previewUri?.let { resolveImageSource(it) }, screen)
      ?: sources?.find(resolveImageSource(item.uri), screen)
      ?: return null
    val (node, box) = found
    return node to box.copy(x = box.x - origin.x, y = box.y - origin.y)
  }

  fun dragScale(height: Float): Float =
    (1f - abs(dragY) / (height * SCALE_DRAG_FRACTION)).coerceAtLeast(MIN_DRAG_SCALE) * backScale

  /** The backdrop's opacity: its fade, dimmed by the drag (over 0.3 of the screen) and by Back's shrink. */
  fun backdrop(): Float {
    val drag = (1f - abs(dragY) / (viewer.height.coerceAtLeast(1f) * MAX_DRAG_FRACTION)).coerceIn(0f, 1f)
    return fade.value * drag * (2f * backScale - 1f).coerceIn(0f, 1f)
  }

  /** The flight, pinch and drag share one transform on the picture. Even a panned
   * photo returns to the exact thumbnail without a reset or a second crop. */
  fun frame(active: Boolean, size: Size, details: Float, zoom: Float, pan: Offset): GalleryFlightFrame {
    val landing = galleryLanding(
      viewer.height, size.height, topClearance.toFloat(), bottomClearance.toFloat(), details, safeBottom.toFloat(),
    )
    if (!active || viewer == Size.Zero) return landing
    val scale = dragScale(viewer.height) * zoom * landing.scale
    val x = pan.x * scale
    val y = dragY + landing.y * dragScale(viewer.height) + pan.y * scale
    if (flight.value == 1f) return GalleryFlightFrame(x, y, scale)
    val local = source?.let {
      it.copy(x = it.x - (viewer.width - size.width) / 2f, y = it.y - (viewer.height - size.height) / 2f)
    }
    return galleryFlightFrame(
      size.width, size.height, size.width, size.height, local, cornerPx, isCircle(corner), flight.value,
      dragX = x, dragY = y, dragScale = scale, fallbackScale = fallbackScale,
    )
  }

  /** The open: out of the page's thumbnail (once the viewer has been laid out and the preview decoded), or faded in. */
  suspend fun open(sameWindow: Boolean, preview: suspend (Int, Size) -> ImageBitmap?) {
    if (closing) return
    val thumb = thumbnail(page)
    if (thumb != null) {
      val decoded = thumb.first.image ?: preview(page, box(page))
      initialImage = decoded?.let { page to it }
      // Back may have won while a preview was decoding.
      if (closing) return
      val start = thumbnail(page) ?: thumb
      source = start.second
      mediaAlpha.snapTo(1f)
      // One window can swap both layers in the same frame. A dialog's
      // separate surface must first draw a frame of its own.
      if (sameWindow && decoded != null) sources?.hidden = start.first
      else scope.launch {
        withFrameNanos {}
        if (!closing) sources?.hidden = start.first
      }
    } else {
      source = null
      fallbackScale = 1f
      scope.launch { mediaAlpha.animateTo(1f, tween(OPACITY_MS)) }
    }
    scope.launch {
      fade.animateTo(1f, tween(SheetGeometry.FADE_MS)) {
        // The buttons fade with the scrim. Prepare the two-line title
        // and the strip in separate passes before either becomes visible.
        val canvas = galleryCanvasAlpha(value)
        if (canvas > 0f) controlsReady = true
        if (canvas >= .25f) titleReady = true
        if (canvas >= .5f) detailsReady = true
      }
    }
    if (motion) flight.animateTo(1f, OPEN_SPRING) else flight.animateTo(1f, tween(OPACITY_MS))
    if (!closing) settled = true
  }

  /** Every close: to the current page's thumbnail where it is now, or shrinking and fading at the centre. */
  fun dismiss() {
    if (closing) return
    closing = true
    settled = false
    // Back can arrive before the first preview. The source is still the
    // only picture on screen, so there is no handoff to animate yet.
    if (mediaAlpha.value == 0f && flight.value == 0f) {
      closed()
      return
    }
    val thumb = thumbnail(page)
    source = thumb?.second
    sources?.hidden = thumb?.first
    if (thumb == null) {
      fallbackScale = if (motion) MIN_DRAG_SCALE else dragScale(viewer.height)
      scope.launch { mediaAlpha.animateTo(0f, tween(OPACITY_MS)) }
    }
    val fadeOut = scope.launch { fade.animateTo(0f, tween(SheetGeometry.FADE_MS)) }
    scope.launch {
      if (motion) flight.animateTo(0f, CLOSE_SPRING) else flight.animateTo(0f, tween(OPACITY_MS))
      // The spring can land before the scrim has finished. Keep the
      // picture there until the filter is out of the way. Repainting the
      // whole source behind a live blur is both invisible and expensive.
      fadeOut.join()
      sources?.hidden = null
      if (thumb != null) withFrameNanos {}
      closed()
    }
  }

  /** The viewer turned to [index]: it stands in for that page's thumbnail. */
  fun turnTo(index: Int) {
    page = index
    if (settled) sources?.hidden = thumbnail(index)?.first
  }
}

/**
 * The media viewer over the screen while [open] holds: [items] from [page] (the first by default), each turn written back to
 * it. A tap, a drag or Back flies it out and then writes [open] false. [sources]: the pictures of the view it is presented
 * from, the thumbnails it flies from and to.
 */
@Composable @androidx.compose.ui.UiComposable
fun GalleryCover(
  open: Binding<Boolean>,
  items: @Composable () -> List<GalleryMedia>,
  page: Binding<Long>? = null,
  corner: String = "12",
  thumbnails: Boolean = false,
  // null means the caller omitted .style. An explicit .overlay passes false.
  opaque: Boolean? = null,
  sources: GallerySources? = null,
  closeLabel: String? = null,
  shareLabel: String? = null,
  previousLabel: String? = null,
  nextLabel: String? = null,
  adaptive: Boolean = opaque == null && adaptiveGalleries.current,
) {
  if (!open.get()) return
  val pictures = items()
  if (pictures.isEmpty()) return
  val scope = rememberCoroutineScope()
  // The pictures as they were when it opened (the kit's `open(items, index)`).
  val state = remember {
    val motion = android.animation.ValueAnimator.areAnimatorsEnabled()
    val fit = if (adaptive) ADAPTIVE_FIT_FRACTION else FIT_FRACTION
    GalleryFlight(pictures, sources, corner, motion, fit, scope) { open.set(false) }.also {
      it.page = (page?.get() ?: 0L).toInt().coerceIn(0, pictures.lastIndex)
    }
  }
  DisposableEffect(state) { onDispose { state.sources?.hidden = null } }
  // A translucent viewer keeps the presenting toolbar in the scene.
  // Keep the presenting screen still while it can be seen through the flight.
  if (!adaptive && state.settled) HidesBottomToolbar(up = true)
  val pageStyle = !adaptive && opaque == true
  val dark = !pageStyle || LocalDark.current
  val presenter = LocalView.current
  val viewer: @Composable @androidx.compose.ui.UiComposable (Boolean) -> Unit = { blurred ->
    GalleryWindow(state) {
      // Keep the presenting theme and toolbar position. The cover owns its
      // actions, scroll edge, dismissal and the scene sampled by its glass.
      val canvas = when {
        adaptive -> OverlayBackdrop.wash
        pageStyle -> Colors.background
        else -> MediaTokens.canvas
      }
      CompositionLocalProvider(
        LocalGallerySources provides null,
        LocalSheetContent provides false,
        LocalSheetDismiss provides null,
        LocalToolbarGrabber provides null,
        LocalRootToolbarLeading provides null,
        LocalRootToolbarTrailing provides null,
        // Own the same toolbar and reading edge as a screen. The parent
        // keeps its stack, pinned rows and scroll progress during the flight.
        LocalChromeStack provides if (adaptive) remember { ChromeStack() } else null,
        LocalTopToolbarPlacement provides ChromePlacement.overlay,
        LocalSoftEdge provides null,
        LocalTopToolbarTitleHeight provides null,
        LocalTopToolbarAccessoryHeight provides null,
        LocalButtonGroup provides false,
        LocalBottomToolbarSearchControls provides false,
        LocalOverlayLens provides null,
        LocalContentBackdrop provides null,
        LocalScreenBackdrop provides rememberScreenBackdrop(canvas),
        LocalDark provides dark,
        LocalPalette provides (if (pageStyle) BloomTheme.palette else BloomTheme.defaultPalette(true)),
      ) {
        SurfaceContent(canvas) {
          GalleryViewer(
            state, page, cornerShape(corner), thumbnails, pageStyle || adaptive, adaptive, LocalView.current === presenter,
            if (blurred) OverlayBackdrop.fill else Colors.surfaceFill, closeLabel, shareLabel, previousLabel, nextLabel,
          )
        }
      }
    }
  }
  if (PresentInWindow(
      dark = dark,
      blur = if (adaptive) ({ galleryCanvasAlpha(state.backdrop()) }) else null,
      dismiss = { state.dismiss() },
      content = viewer,
    )) {
    // Claim Back with the presentation, even before its first measure.
    GalleryBackHandler(state)
    return
  }
  // A viewer presented from another window, e.g. a sheet, must stay above it.
  Dialog(
    onDismissRequest = { state.dismiss() },
    properties = DialogProperties(usePlatformDefaultWidth = false, decorFitsSystemWindows = false),
  ) {
    val window = presentationWindow(lightBars = !dark)
    val blurred = adaptive && window != null && BloomWindowBlur(window, presenter) { galleryCanvasAlpha(state.backdrop()) }
    DisposableEffect(window) {
      if (window != null) {
        window.setBackgroundDrawable(ColorDrawable(android.graphics.Color.TRANSPARENT))
        window.setDimAmount(0f)
        window.setWindowAnimations(0)
      }
      onDispose {}
    }
    GalleryBackHandler(state)
    viewer(blurred)
  }
}

@Composable @androidx.compose.ui.UiComposable
private fun GalleryBackHandler(state: GalleryFlight) {
  val scope = rememberCoroutineScope()
  // The predictive Back gesture shrinks the picture as it is drawn; let go it goes home, called off it grows back.
  PredictiveBackHandler { events ->
    try {
      events.collect { event -> state.backScale = 1f - (1f - BACK_SCALE) * event.progress }
      state.dismiss()
    } catch (cancel: CancellationException) {
      val from = state.backScale
      scope.launch { Animatable(0f).animateTo(1f, SNAP_BACK_SPRING) { state.backScale = from + (1f - from) * value } }
      throw cancel
    }
  }
}

/** Measure the presentation before constructing a pager. Until it is
 * ready, intercept a second tap that might otherwise reach the page. */
@Composable @androidx.compose.ui.UiComposable
private fun GalleryWindow(
  state: GalleryFlight,
  content: @Composable @androidx.compose.ui.UiComposable () -> Unit,
) {
  Box(
    Modifier.fillMaxSize().onGloballyPositioned {
      state.origin = it.localToScreen(Offset.Zero)
      state.viewer = Size(it.size.width.toFloat(), it.size.height.toFloat())
    },
  ) {
    if (state.viewer != Size.Zero) content()
    else Box(Modifier.fillMaxSize().pointerInput(state) {
      awaitPointerEventScope { while (true) awaitPointerEvent().changes.forEach { it.consume() } }
    })
  }
}

private enum class GalleryLayer { Backdrop, Photos, Header, Footer }

/**
 * The pager keeps the window's coordinates. Measure the controls once and
 * give their bounds to the drawing layer. A portrait in a wide window can
 * keep its full height when the caption fits beside it.
 */
@Composable @androidx.compose.ui.UiComposable
private fun GalleryStage(
  state: GalleryFlight,
  reserve: Boolean,
  side: Int,
  safe: WindowInsets,
  rowHeight: Int,
  indicator: Dp?,
  showFooter: () -> Boolean,
  content: @Composable @androidx.compose.ui.UiComposable () -> Unit,
) {
  Layout(content, Modifier.fillMaxSize()) { children, constraints ->
    val backdrop = children.first { it.layoutId == GalleryLayer.Backdrop }.measure(constraints)
    val width = constraints.fillWidth(backdrop.width)
    val height = constraints.fillHeight(backdrop.height)
    val loose = Constraints(maxWidth = width, maxHeight = height)
    val header = children.firstOrNull { it.layoutId == GalleryLayer.Header }?.measure(loose)
    val beside = side > 0
    val footer = children.firstOrNull { it.layoutId == GalleryLayer.Footer }
      ?.measure(if (beside) loose.copy(maxWidth = side) else loose)
    val gap = PHOTO_GAP.roundToPx()
    val bottom = safe.getBottom(this)
    // Keep the spring's destination fixed before the controls are mounted.
    val top = header?.height ?: (safe.getTop(this) + rowHeight)
    val foot = footer?.height ?: when (indicator) {
      null -> 0
      else -> bottom + ChromeMetrics.topToolbarStart.roundToPx() + indicator.roundToPx()
    }
    val inset = reserve && !beside && height - top - maxOf(foot, bottom) >= 104.dp.roundToPx()
    state.topClearance = if (inset) top + gap else 0
    state.safeBottom = if (inset) bottom + gap else 0
    state.bottomClearance = if (inset) maxOf(foot, bottom) + gap else 0
    val photos = children.first { it.layoutId == GalleryLayer.Photos }.measure(Constraints.fixed(width, height))
    layout(width, height) {
      backdrop.place(0, 0)
      photos.place(0, 0)
      if (showFooter()) footer?.placeRelative(if (beside) width - side else 0, height - foot)
      header?.placeRelative(0, 0)
    }
  }
}

/** Gestures stay attached throughout the flight. Gate input on the way
 * in instead of reconfiguring the scroller on the first frame of dismissal. */
@Composable @androidx.compose.ui.UiComposable
private fun GalleryPhotos(
  state: GalleryFlight,
  pager: PagerState,
  zoom: Float,
  picture: @Composable @androidx.compose.ui.UiComposable (Int) -> Unit,
) {
  val scene = LocalScreenBackdrop.current
  val browsing = zoom <= 1f
  val photos = Modifier.layoutId(GalleryLayer.Photos).fillMaxSize().recordScreenBackdrop(scene)
    .graphicsLayer { alpha = state.mediaAlpha.value }
    .pointerInput(state) {
      awaitEachGesture {
        do {
          val event = awaitPointerEvent(PointerEventPass.Initial)
          if (!state.settled) event.changes.forEach { it.consume() }
        } while (event.changes.any { it.pressed })
      }
    }
    .draggable(
      orientation = Orientation.Vertical,
      enabled = browsing,
      state = rememberDraggableState { delta -> state.dragY += delta },
      onDragStopped = {
        // The viewer's height as it was laid out (`state.viewer`), read when the finger lifts.
        if (abs(state.dragY) > state.viewer.height * DISMISS_FRACTION) state.dismiss()
        else {
          val from = state.dragY
          Animatable(1f).animateTo(0f, SNAP_BACK_SPRING) { state.dragY = from * value }
        }
      },
    )
  // A single image needs neither a lazy layout nor a horizontal gesture detector.
  if (state.items.size == 1) {
    Box(photos) { picture(0) }
  } else {
    HorizontalPager(state = pager, userScrollEnabled = browsing, modifier = photos) { picture(it) }
  }
}

/** Keep the main stage and both actions out of the composition that adds
 * labels or a strip of thumbnails. Neither participates in the first zoom. */
@Composable @androidx.compose.ui.UiComposable
private fun GalleryDetails(
  state: GalleryFlight,
  caption: Boolean,
  safe: WindowInsets,
  rowHeight: Int,
  content: @Composable @androidx.compose.ui.UiComposable () -> Unit,
) {
  // Only a single wrapping caption has an unknown height. Measure it
  // from the start if even its longest form could move the photograph.
  if (!state.detailsReady) {
    if (!caption) return
    val margin = (state.viewer.height - state.box(0).height) / 2f
    val limit = with(LocalDensity.current) {
      val lines = CAPTION_LINE_SP.sp.toPx() * CAPTION_LINES
      val foot = safe.getBottom(this) + lines + CAPTION_INSET.roundToPx() * 2 + ChromeMetrics.topToolbarStart.roundToPx()
      maxOf(foot, safe.getTop(this) + rowHeight.toFloat()) + PHOTO_GAP.roundToPx()
    }
    if (margin >= limit) return
  }
  content()
}

@Composable @androidx.compose.ui.UiComposable
private fun GalleryViewer(
  state: GalleryFlight,
  page: Binding<Long>?,
  pictureShape: Shape,
  thumbnails: Boolean,
  themed: Boolean,
  adaptive: Boolean,
  sameWindow: Boolean,
  backdropFill: Color,
  closeLabel: String?,
  shareLabel: String?,
  previousLabel: String?,
  nextLabel: String?,
) {
  val items = state.items
  val pager = rememberPagerState(initialPage = state.page) { items.size }
  val scope = rememberCoroutineScope()
  val context = LocalContext.current
  val density = LocalDensity.current
  var zoom by remember { mutableFloatStateOf(1f) }
  var pan by remember { mutableStateOf(Offset.Zero) }
  val ink = if (themed) Colors.foreground else MediaTokens.ink
  var hideDetails by remember(state) { mutableStateOf(false) }
  val dismiss: () -> Unit = { state.dismiss() }
  state.cornerPx = with(density) { cornerDp(state.corner).dp.toPx() }
  LaunchedEffect(pager.currentPage) {
    zoom = 1f
    pan = Offset.Zero
    state.turnTo(pager.currentPage)
    if (page != null && page.get() != pager.currentPage.toLong()) page.set(pager.currentPage.toLong())
  }
  // The open starts once the viewer has been laid out (its place on the screen known), with the page's thumbnail decoded at
  // the size the viewer draws it, so the picture that leaves the thumbnail is a picture from its first frame.
  LaunchedEffect(Unit) {
    state.open(sameWindow) { index, box ->
      val item = items[index]
      val preview = item.previewUri ?: item.uri
      withTimeoutOrNull(PREVIEW_WAIT_MS) {
        ImagePipeline.load(context, resolveImageSource(preview), box.width.roundToInt(), box.height.roundToInt())
      }
    }
  }
  val safe = WindowInsets.statusBars.union(WindowInsets.displayCutout).union(WindowInsets.navigationBars)
  val details = animateFloatAsState(if (hideDetails) 0f else 1f, tween(OPACITY_MS), label = "Gallery details")
  // A phone held sideways can leave two large gutters around a portrait.
  // Use one policy for both rows, including the cutout on either side.
  val direction = LocalLayoutDirection.current
  val safeSide = maxOf(safe.getLeft(density, direction), safe.getRight(density, direction))
  val side = if (!adaptive) 0 else gallerySideWidth(
    state.viewer.width, state.viewer.height, ratioOf(items[pager.currentPage]),
    safeSide + with(density) { 208.dp.roundToPx() },
  )
  val titleLimit = if (side == 0) Modifier else with(ChromeMetrics) {
    val room = with(density) { (side - safeSide).toDp() }
    Modifier.widthIn(max = room - topToolbarStart - control - topToolbarGap * 2 - titleInset)
  }
  // Read motion only in placement and drawing. Neither the photo nor the
  // toolbar is remeasured as the content behind the dialog fades away.
  val detailsAlpha = { galleryDetailsAlpha(state.backdrop()) * details.value }
  val toolbarDetails = adaptive && items.size > 1
  val tileSize = if (thumbnails) 52.dp else 7.dp
  // TopToolbar rounds its padding and button height independently.
  val rowHeight = with(density) {
    ChromeMetrics.topToolbarInset(LocalPushedScreen.current).roundToPx() + ChromeMetrics.control.roundToPx()
  }
  val indicator = if (toolbarDetails) tileSize else null
  GalleryStage(state, adaptive, side, safe, rowHeight, indicator, showFooter = { detailsAlpha() > 0f }) {
    val tap = remember { MutableInteractionSource() }
    Box(
      Modifier.layoutId(GalleryLayer.Backdrop).fillMaxSize()
        .bloomBackdrop(backdropFill) { galleryCanvasAlpha(state.backdrop()) }
        .clickable(interactionSource = tap, indication = null) { dismiss() },
    )
    GalleryPhotos(state, pager, zoom) { index ->
      val item = items[index]
      Box(
        Modifier.fillMaxSize().clickable(interactionSource = remember { MutableInteractionSource() }, indication = null) {
          if (zoom <= 1f && state.settled) {
            if (adaptive) hideDetails = !hideDetails else dismiss()
          }
        },
        contentAlignment = Alignment.Center,
      ) {
        val active = index == pager.currentPage
        Box(
          Modifier.layout { measurable, bounds ->
            val fit = fitted(ratioOf(item), bounds.maxWidth.toFloat(), bounds.maxHeight.toFloat(), state.fitFraction)
            val photo = measurable.measure(Constraints.fixed(fit.width.roundToInt(), fit.height.roundToInt()))
            layout(photo.width, photo.height) { photo.place(0, 0) }
          }
            .graphicsLayer {
              val frame = state.frame(active, size, details.value, zoom, pan)
              translationX = frame.x
              translationY = frame.y
              scaleX = frame.scale
              scaleY = frame.scale
              clip = true
              shape = if (frame.clipped) FlightClip(frame) else pictureShape
            }
            .then(
              if (!active) Modifier else Modifier.pointerInput(Unit) {
                awaitEachGesture {
                  awaitFirstDown(requireUnconsumed = false)
                  do {
                    val event = awaitPointerEvent()
                    val fingers = event.changes.count { it.pressed }
                    if (fingers >= 2) {
                      zoom = (zoom * event.calculateZoom()).coerceIn(1f, MAX_ZOOM_SCALE)
                      event.changes.forEach { it.consume() }
                    } else if (fingers == 1 && zoom > 1f) {
                      val limit = ZOOM_PAN_MAX_BASE * zoom
                      val next = pan + event.calculatePan() * ZOOM_PAN_DAMPING
                      pan = Offset(next.x.coerceIn(-limit, limit), next.y.coerceIn(-limit, limit))
                      event.changes.forEach { it.consume() }
                    }
                  } while (event.changes.any { it.pressed })
                  if (zoom < ZOOM_SNAP_THRESHOLD) {
                    zoom = 1f
                    pan = Offset.Zero
                  }
                }
              },
            ),
        ) {
          val preview = item.previewUri?.takeIf { it.isNotBlank() && it != item.uri }
          val image = state.initialImage?.takeIf { it.first == index }?.second
          if (preview != null) BloomImage(
            resolveImageSource(preview), ContentFit.contain, Modifier.fillMaxSize(), preview = image,
          )
          val label = item.alt?.takeIf { it.isNotBlank() }
          BloomImage(
            resolveImageSource(item.uri), ContentFit.contain,
            Modifier.fillMaxSize().semantics {
              if (label != null) contentDescription = label
              role = Role.Image
            },
            placeholder = preview == null,
            preview = if (preview == null) image else null,
          )
        }
      }
    }
    val current = pager.currentPage
    val alt = items[current].alt?.trim().orEmpty()
    val position = "${current + 1} / ${items.size}"
    // Multiple photos use the toolbar's two-line title and leave the foot for
    // navigation. A single photo keeps its full, wrapping description below.
    val pageActions = Modifier.semantics(mergeDescendants = true) {
      if (hideDetails) hideFromAccessibility()
      customActions = buildList {
        if (previousLabel != null && current > 0) add(CustomAccessibilityAction(previousLabel) {
          scope.launch { pager.animateScrollToPage(current - 1) }
          true
        })
        if (nextLabel != null && current < items.lastIndex) add(CustomAccessibilityAction(nextLabel) {
          scope.launch { pager.animateScrollToPage(current + 1) }
          true
        })
      }
    }
    if (alt.isNotEmpty() || items.size > 1) GalleryDetails(state, adaptive && items.size == 1 && side == 0, safe, rowHeight) {
      Column(
        Modifier.layoutId(GalleryLayer.Footer).fillMaxWidth()
          .windowInsetsPadding(safe.only(WindowInsetsSides.Bottom + WindowInsetsSides.Horizontal))
          .padding(bottom = if (adaptive) ChromeMetrics.topToolbarStart else 48.dp)
          .graphicsLayer { alpha = detailsAlpha() },
        verticalArrangement = Arrangement.spacedBy(10.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
      ) {
        if (!toolbarDetails && alt.isNotEmpty()) {
          BasicText(
            alt,
            style = TextStyle(color = ink, fontSize = 13.sp, lineHeight = CAPTION_LINE_SP.sp),
            maxLines = CAPTION_LINES,
            modifier = Modifier.padding(horizontal = 24.dp).widthIn(max = 600.dp)
              .then(if (themed) Modifier.bloomGlass(corner = 20.dp) else Modifier.background(CAPTION_SCRIM, RoundedCornerShape(12.dp)))
              .padding(horizontal = 14.dp, vertical = CAPTION_INSET),
          )
        }
        if (items.size > 1) {
          if (!toolbarDetails) {
            BasicText(
              position,
              style = TextStyle(color = ink, fontSize = 13.sp, fontWeight = FontWeight.SemiBold),
              modifier = (if (themed) Modifier.bloomGlass() else Modifier.background(SCRIM, CircleShape))
                .padding(horizontal = 12.dp, vertical = 4.dp)
                .then(pageActions),
            )
          }
          if (thumbnails) {
            val inset = 16.dp
            val strip = rememberLazyListState(initialFirstVisibleItemIndex = pager.currentPage)
            // Observe just the page and viewport. Scrolling the strip itself
            // must not recompose its controls on every layout pass.
            LaunchedEffect(strip, pager, density) {
              val occupied = with(density) { tileSize.roundToPx() + inset.roundToPx() * 2 }
              snapshotFlow { pager.currentPage to strip.layoutInfo.viewportSize.width }.collect { (index, width) ->
                if (width > 0) strip.scrollToItem(index, -((width - occupied) / 2).coerceAtLeast(0))
              }
            }
            LazyRow(
              state = strip,
              contentPadding = PaddingValues(horizontal = inset),
              horizontalArrangement = Arrangement.spacedBy(8.dp, Alignment.CenterHorizontally),
            ) {
              items(items.size) { i ->
                val item = items[i]
                val on = i == pager.currentPage
                Box(
                  Modifier.size(tileSize).clip(RoundedCornerShape(8.dp))
                    .border(2.dp, if (on) ink else ink.copy(alpha = 0.25f), RoundedCornerShape(8.dp))
                    .semantics {
                      contentDescription = item.alt?.takeIf { it.isNotBlank() } ?: "${i + 1} / ${items.size}"
                      selected = on
                    }
                    .clickable { scope.launch { pager.animateScrollToPage(i) } },
                ) {
                  BloomImage(resolveImageSource(item.previewUri ?: item.uri), ContentFit.cover, Modifier.fillMaxSize())
                }
              }
            }
          } else {
            Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
              repeat(items.size) { i ->
                Box(
                  Modifier.size(tileSize).clip(CircleShape)
                    .background(if (i == pager.currentPage) ink else ink.copy(alpha = 0.4f)),
                )
              }
            }
          }
        }
      }
    }
    if (!state.controlsReady) return@GalleryStage
    val keys = LocalInputModeManager.current.inputMode == InputMode.Keyboard
    val focus = if (keys) {
      val controls = remember { FocusRequester() }
      LaunchedEffect(controls) { controls.requestFocus() }
      Modifier.focusRequester(controls).focusGroup()
    } else Modifier
    Box(
      Modifier.layoutId(GalleryLayer.Header).fillMaxWidth().then(focus)
        .graphicsLayer { alpha = state.backdrop() }
        .windowInsetsPadding(safe.only(WindowInsetsSides.Top + WindowInsetsSides.Horizontal)),
    ) {
      TopToolbar(
        titleAlign = if (side > 0) TextAlignment.start else TextAlignment.center,
        titleView = if (!toolbarDetails) null else {
          {
            if (state.titleReady) Box(titleLimit.graphicsLayer { alpha = detailsAlpha() }.then(pageActions)) {
              ToolbarIdentity(
                title = alt.ifEmpty { position },
                visual = null,
                layout = TitleLayout.inline,
                appearance = TitleAppearance.plain,
                centred = true,
                subtitle = if (alt.isEmpty()) null else ({ position }),
              )
            }
          }
        },
        backHidden = true,
        scrollEdge = if (adaptive) ScrollEdge.always else ScrollEdge.none,
        leading = {
          TopToolbarIconButton(Icons.close, closeLabel ?: so.oxy.bloom.std.BloomWords.closeMediaViewer, dismiss)
        },
        toolbar = {
          TopToolbarIconButton(Icons.share, shareLabel ?: so.oxy.bloom.std.BloomWords.share) {
            if (!state.settled) return@TopToolbarIconButton
            val item = items[pager.currentPage]
            shareUrl(ShareUrlInput(url = item.shareUrl ?: item.uri), context)
          }
        },
      )
    }
  }
}

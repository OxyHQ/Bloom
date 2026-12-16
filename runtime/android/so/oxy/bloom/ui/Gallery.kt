// `.fullScreenCover($open, Gallery(items))` on Android: the kit's `ZoomableMediaGallery` (`src/zoomable-media-gallery/
// ZoomableMediaGalleryBase.tsx`, its `constants.ts`), as the DOM's `gallery.ts` draws it. One page per picture in a pager,
// the picture fitted to 0.9 of the screen at its corner; a tap closes it, a vertical drag past 0.15 of the screen's height
// closes it (the backdrop fading over 0.3, the picture shrinking towards half over 0.5), two fingers zoom it between 1 and 3
// and one pans it while zoomed. Under it the "2 / 5" pill and the dots (or the strip), above them the alt text, and in the top
// row Close at its start and Share at its end. The backdrop is opaque, the media's canvas (the theme's background in the `page`
// style), so nothing of the page shows through; over the whole screen from the first frame on its own fade, never part of the flight.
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
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.pager.HorizontalPager
import androidx.compose.foundation.pager.rememberPagerState
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicText
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.runtime.withFrameNanos
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.RoundRect
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Outline
import androidx.compose.ui.graphics.Shape
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.layout.onGloballyPositioned
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.Density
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

/** The picture fitted to 0.9 of a [width] by [height] viewer at [ratio] (`fitForRatio`), in the same unit. */
private fun fitted(ratio: Float, width: Float, height: Float): Size {
  var w = width * FIT_FRACTION
  var h = w / ratio
  if (h > height * FIT_FRACTION) {
    h = height * FIT_FRACTION
    w = h * ratio
  }
  return Size(w, h)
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
  var closing by mutableStateOf(false)
  var settled by mutableStateOf(false)
  /** The viewer on the screen, in px: where the dialog's window put it, and its size. */
  var origin = Offset.Zero
  var viewer by mutableStateOf(Size.Zero)
  var page = 0
  var cornerPx = 0f

  /** The fitted picture of [index] in px. */
  fun box(index: Int): Size = if (viewer == Size.Zero) Size.Zero else fitted(ratioOf(items[index]), viewer.width, viewer.height)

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

  fun frame(): GalleryFlightFrame {
    val b = box(page)
    return galleryFlightFrame(
      viewer.width, viewer.height, b.width, b.height, source, cornerPx, isCircle(corner), flight.value,
      dragY = dragY, dragScale = dragScale(viewer.height), fallbackScale = fallbackScale,
    )
  }

  /** The open: out of the page's thumbnail (once the viewer has been laid out and the preview decoded), or faded in. */
  suspend fun open(preview: suspend (Int, Size) -> Unit) {
    val thumb = thumbnail(page)
    if (thumb != null) {
      preview(page, box(page))
      source = thumbnail(page)?.second ?: thumb.second
      sources?.hidden = thumb.first
      mediaAlpha.snapTo(1f)
    } else {
      source = null
      fallbackScale = 1f
      scope.launch { mediaAlpha.animateTo(1f, tween(OPACITY_MS)) }
    }
    scope.launch { fade.animateTo(1f, tween(SheetGeometry.FADE_MS)) }
    if (motion) flight.animateTo(1f, OPEN_SPRING) else flight.animateTo(1f, tween(OPACITY_MS))
    if (!closing) settled = true
  }

  /** Every close: to the current page's thumbnail where it is now, or shrinking and fading at the centre. */
  fun dismiss() {
    if (closing) return
    closing = true
    settled = false
    val thumb = thumbnail(page)
    source = thumb?.second
    sources?.hidden = thumb?.first
    if (thumb == null) {
      fallbackScale = if (motion) MIN_DRAG_SCALE else dragScale(viewer.height)
      scope.launch { mediaAlpha.animateTo(0f, tween(OPACITY_MS)) }
    }
    scope.launch { fade.animateTo(0f, tween(SheetGeometry.FADE_MS)) }
    scope.launch {
      try {
        if (motion) flight.animateTo(0f, CLOSE_SPRING) else flight.animateTo(0f, tween(OPACITY_MS))
      } finally {
        // The thumbnail comes back on the frame its picture goes.
        sources?.hidden = null
        closed()
      }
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
  items: List<GalleryMedia>,
  page: Binding<Long>? = null,
  corner: String = "12",
  thumbnails: Boolean = false,
  opaque: Boolean = false,
  sources: GallerySources? = null,
) {
  if (!open.get() || items.isEmpty()) return
  val context = LocalContext.current
  val scope = rememberCoroutineScope()
  // The pictures as they were when it opened (the kit's `open(items, index)`).
  val state = remember {
    val motion = android.provider.Settings.Global.getFloat(
      context.contentResolver, android.provider.Settings.Global.ANIMATOR_DURATION_SCALE, 1f,
    ) != 0f
    GalleryFlight(items, sources, corner, motion, scope) { open.set(false) }.also {
      it.page = (page?.get() ?: 0L).toInt().coerceIn(0, items.size - 1)
    }
  }
  DisposableEffect(state) { onDispose { state.sources?.hidden = null } }
  // The viewer is full screen over a transparent window: the app's toolbar steps aside while it is up (the toolbar contract §10).
  HidesBottomToolbar(up = true)
  Dialog(
    onDismissRequest = { state.dismiss() },
    properties = DialogProperties(usePlatformDefaultWidth = false, decorFitsSystemWindows = false),
  ) {
    // Edge to edge: the backdrop goes on under the status bar, the cutout and the navigation bar, light glyphs over it (an opaque
    // viewer's backdrop is the page's, so its glyphs are the page's).
    val window = presentationWindow(lightBars = opaque && !LocalDark.current)
    DisposableEffect(window) {
      if (window != null) {
        window.setBackgroundDrawable(ColorDrawable(android.graphics.Color.TRANSPARENT))
        window.setDimAmount(0f)
        window.setWindowAnimations(0)
      }
      onDispose {}
    }
    // The viewer's own pictures are none of the page's.
    CompositionLocalProvider(LocalGallerySources provides null) {
      GalleryViewer(state, page, cornerShape(corner), thumbnails, opaque)
    }
  }
}

@Composable @androidx.compose.ui.UiComposable
private fun GalleryViewer(
  state: GalleryFlight,
  page: Binding<Long>?,
  pictureShape: Shape,
  thumbnails: Boolean,
  opaque: Boolean,
) {
  val items = state.items
  val pager = rememberPagerState(initialPage = state.page) { items.size }
  val scope = rememberCoroutineScope()
  val context = LocalContext.current
  val density = LocalDensity.current
  var zoom by remember { mutableFloatStateOf(1f) }
  var pan by remember { mutableStateOf(Offset.Zero) }
  val ink = if (opaque) Colors.foreground else MediaTokens.ink
  val scrim = if (opaque) Colors.mutedFill else SCRIM
  val closing = state.closing
  val dismiss: () -> Unit = { state.dismiss() }
  state.cornerPx = with(density) { cornerDp(state.corner).dp.toPx() }
  LaunchedEffect(pager.currentPage) {
    zoom = 1f
    pan = Offset.Zero
    state.turnTo(pager.currentPage)
    page?.set(pager.currentPage.toLong())
  }
  // The open starts once the viewer has been laid out (its place on the screen known), with the page's thumbnail decoded at
  // the size the viewer draws it, so the picture that leaves the thumbnail is a picture from its first frame.
  LaunchedEffect(Unit) {
    var frames = 0
    do {
      withFrameNanos {}
    } while (state.viewer == Size.Zero && ++frames < 4)
    state.open { index, box ->
      val item = items[index]
      val preview = item.previewUri?.takeIf { it != item.uri } ?: return@open
      withTimeoutOrNull(PREVIEW_WAIT_MS) {
        ImagePipeline.load(context, resolveImageSource(preview), box.width.roundToInt(), box.height.roundToInt())
      }
    }
  }
  // The predictive Back gesture shrinks the picture as it is drawn; let go it goes home, called off it grows back.
  PredictiveBackHandler(enabled = !closing) { events ->
    try {
      events.collect { event -> state.backScale = 1f - (1f - BACK_SCALE) * event.progress }
      state.dismiss()
    } catch (cancel: CancellationException) {
      val from = state.backScale
      scope.launch { Animatable(0f).animateTo(1f, SNAP_BACK_SPRING) { state.backScale = from + (1f - from) * value } }
      throw cancel
    }
  }
  Box(
    Modifier.fillMaxSize().onGloballyPositioned {
      state.origin = it.localToScreen(Offset.Zero)
      state.viewer = Size(it.size.width.toFloat(), it.size.height.toFloat())
    },
  ) {
    val tap = remember { MutableInteractionSource() }
    // The backdrop: opaque, the media's canvas (the DOM's `--media-canvas`), or the theme's background in the `page` style, over the
    // whole screen from the first frame, following its own fade; a press on it closes the viewer.
    Box(
      Modifier.fillMaxSize()
        .graphicsLayer { alpha = state.backdrop() }
        .background(if (opaque) Colors.background else MediaTokens.canvas)
        .clickable(interactionSource = tap, indication = null) { dismiss() },
    )
    HorizontalPager(
      state = pager,
      userScrollEnabled = zoom <= 1f && !closing && state.settled,
      modifier = Modifier.fillMaxSize()
        .graphicsLayer {
          // The flight: the pager, its page's picture in its middle, moved and scaled onto the thumbnail and clipped to it.
          val frame = state.frame()
          alpha = state.mediaAlpha.value
          translationX = frame.x
          translationY = frame.y
          scaleX = frame.scale
          scaleY = frame.scale
          clip = frame.clipped
          if (frame.clipped) shape = FlightClip(frame)
        }
        .draggable(
          orientation = Orientation.Vertical,
          enabled = zoom <= 1f && !closing && state.settled,
          state = rememberDraggableState { delta -> state.dragY += delta },
          onDragStopped = {
            // The viewer's height as it was laid out (`state.viewer`), read when the finger lifts.
            if (abs(state.dragY) > state.viewer.height * DISMISS_FRACTION) dismiss()
            else {
              val from = state.dragY
              Animatable(1f).animateTo(0f, SNAP_BACK_SPRING) { state.dragY = from * value }
            }
          },
        ),
    ) { index ->
      val item = items[index]
      Box(
        Modifier.fillMaxSize().clickable(interactionSource = remember { MutableInteractionSource() }, indication = null) {
          if (zoom <= 1f && state.settled) dismiss()
        },
        contentAlignment = Alignment.Center,
      ) {
        BoxWithConstraints(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
          val fit = fitted(ratioOf(item), maxWidth.value, maxHeight.value)
          val width = fit.width.dp
          val tall = fit.height.dp
          val active = index == pager.currentPage
          Box(
            Modifier.size(width, tall)
              .graphicsLayer {
                if (active) {
                  scaleX = zoom
                  scaleY = zoom
                  translationX = pan.x * zoom
                  translationY = pan.y * zoom
                }
              }
              .clip(pictureShape)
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
            item.previewUri?.takeIf { it != item.uri }?.let { BloomImage(resolveImageSource(it), ContentFit.contain, Modifier.fillMaxSize()) }
            Image(item.uri, alt = item.alt, contentFit = ContentFit.contain, modifier = Modifier.fillMaxSize())
          }
        }
      }
    }
    // The chrome fades with the backdrop, read as it is drawn (the flight never recomposes the viewer).
    val chrome = { state.backdrop() }
    if (!closing) {
      val alt = items[pager.currentPage].alt?.trim().orEmpty()
      if (alt.isNotEmpty()) {
        // The alt text over the indicator: 110 above the safe area with one, 48 without.
        Box(
          Modifier.align(Alignment.BottomCenter).fillMaxWidth().navigationBarsPadding()
            .padding(start = 24.dp, end = 24.dp, bottom = if (items.size > 1) 110.dp else 48.dp)
            .graphicsLayer { alpha = chrome() },
          contentAlignment = Alignment.Center,
        ) {
          BasicText(
            alt,
            style = TextStyle(color = ink, fontSize = 13.sp, lineHeight = 18.sp),
            maxLines = 4,
            modifier = Modifier.widthIn(max = 600.dp).clip(RoundedCornerShape(12.dp))
              .background(if (opaque) Colors.mutedFill else CAPTION_SCRIM)
              .padding(horizontal = 14.dp, vertical = 8.dp),
          )
        }
      }
      if (items.size > 1) {
        // The counter pill over the dots or the strip, 48 above the safe area, 10 apart.
        Column(
          Modifier.align(Alignment.BottomCenter).navigationBarsPadding().padding(bottom = 48.dp)
            .graphicsLayer { alpha = chrome() },
          verticalArrangement = Arrangement.spacedBy(10.dp),
          horizontalAlignment = Alignment.CenterHorizontally,
        ) {
          BasicText(
            "${pager.currentPage + 1} / ${items.size}",
            style = TextStyle(color = ink, fontSize = 13.sp, fontWeight = FontWeight.SemiBold),
            modifier = Modifier.clip(CircleShape).background(scrim).padding(horizontal = 12.dp, vertical = 4.dp),
          )
          if (thumbnails) {
            Row(
              Modifier.horizontalScroll(rememberScrollState()).padding(horizontal = 16.dp),
              horizontalArrangement = Arrangement.spacedBy(8.dp),
            ) {
              items.forEachIndexed { i, item ->
                val on = i == pager.currentPage
                Box(
                  Modifier.size(52.dp).clip(RoundedCornerShape(8.dp))
                    .border(2.dp, if (on) ink else ink.copy(alpha = 0.25f), RoundedCornerShape(8.dp))
                    .clickable { scope.launch { pager.animateScrollToPage(i) } },
                ) {
                  BloomImage(item.previewUri ?: item.uri, ContentFit.cover, Modifier.fillMaxSize())
                }
              }
            }
          } else {
            Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
              repeat(items.size) { i ->
                Box(
                  Modifier.size(7.dp).clip(CircleShape)
                    .background(if (i == pager.currentPage) ink else ink.copy(alpha = 0.4f)),
                )
              }
            }
          }
        }
      }
      // The top row, 16 in from the top corners of the safe area, Bloom's Buttons (glass, a circle, its glyph alone) as the web's: Close at its
      // start, always (the viewer is closed by a press on what says so, not only by a tap, a drag or Back), and Share at its end: the
      // picture's link (a post's, a profile's) through the system's chooser.
      Row(
        Modifier.align(Alignment.TopCenter).fillMaxWidth().statusBarsPadding().padding(top = 16.dp, start = 16.dp, end = 16.dp),
        horizontalArrangement = Arrangement.SpaceBetween,
      ) {
        Button(
          content = { Icon(Icons.close) },
          onPress = dismiss,
          style = ButtonStyle.glass,
          tint = Tone.neutral,
          label = so.oxy.bloom.std.BloomWords.closeMediaViewer,
          iconOnly = true,
          shape = ButtonShape.circle,
        )
        Button(
          content = { Icon(Icons.upload2) },
          onPress = {
            val item = items[pager.currentPage]
            shareUrl(ShareUrlInput(url = item.shareUrl ?: item.uri), context)
          },
          style = ButtonStyle.glass,
          tint = Tone.neutral,
          label = so.oxy.bloom.std.BloomWords.share,
          iconOnly = true,
          shape = ButtonShape.circle,
        )
      }
    }
  }
}

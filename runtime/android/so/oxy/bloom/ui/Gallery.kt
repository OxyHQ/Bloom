// `.fullScreenCover($open, Gallery(items))` on Android: the kit's `ZoomableMediaGallery` (`src/zoomable-media-gallery/
// ZoomableMediaGalleryBase.tsx`, its `constants.ts`), as the DOM's `gallery.ts` draws it. One page per picture in a pager,
// the picture fitted to 0.9 of the screen at its corner; a tap closes it, a vertical drag past 0.15 of the screen's height
// closes it (the backdrop fading over 0.3, the picture shrinking towards half over 0.5), two fingers zoom it between 1 and 3
// and one pans it while zoomed. Under it the "2 / 5" pill and the dots (or the strip), above them the alt text, and Share in
// the top corner. Android draws no blur in the app's window, so the backdrop is the kit's nearly opaque dim (0.92).
// Written into an app only when it compiles the standard library's `Gallery` (`GalleryMedia`).
package so.oxy.bloom.ui

import android.graphics.drawable.ColorDrawable
import android.view.ViewGroup
import androidx.compose.animation.core.Animatable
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
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalView
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import androidx.compose.ui.window.DialogWindowProvider
import androidx.core.view.WindowCompat
import kotlinx.coroutines.launch
import so.oxy.bloom.std.Binding
import so.oxy.bloom.std.GalleryMedia
import kotlin.math.abs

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
private const val OPEN_MS = 300
private const val CLOSE_MS = 280
/** `DEFAULT_ASPECT_RATIO`. */
private const val DEFAULT_RATIO = 4.0 / 3.0
/** The backdrop with no blur under it (`UNBLURRED_DIM_OPACITY`). */
private const val DIM = 0.92f
/** The chrome over the dim: the scrim's white whatever the theme (`SCRIM_CHROME`), the caption's a little darker. */
private val SCRIM = Color(0f, 0f, 0f, 0.55f)
private val CAPTION_SCRIM = Color(0f, 0f, 0f, 0.6f)

/** A corner token as dp: `full` a circle at every size, a rung of `Radius` its value, a number itself; 12 by default. */
private fun cornerShape(corner: String) = when (corner) {
  "full", "infinite" -> CircleShape
  else -> RoundedCornerShape((corner.toFloatOrNull() ?: when (corner) {
    "none" -> 0f
    "2xs" -> 2f
    "xs" -> 4f
    "sm" -> 8f
    "lg" -> 16f
    "xl" -> 20f
    "2xl" -> 24f
    "3xl" -> 28f
    else -> 12f
  }).dp)
}

/**
 * The media viewer over the screen while [open] holds: [items] from [page] (the first by default), each turn written back to
 * it. A tap, a drag or Back flies it out and then writes [open] false.
 */
@Composable
fun GalleryCover(
  open: Binding<Boolean>,
  items: List<GalleryMedia>,
  page: Binding<Long>? = null,
  corner: String = "12",
  thumbnails: Boolean = false,
  opaque: Boolean = false,
) {
  if (!open.get() || items.isEmpty()) return
  // The pictures as they were when it opened (the kit's `open(items, index)`).
  val shown = remember { items }
  val start = remember { (page?.get() ?: 0L).toInt().coerceIn(0, shown.size - 1) }
  val flight = remember { Animatable(0f) }
  val scope = rememberCoroutineScope()
  var closing by remember { mutableStateOf(false) }
  val dismiss: () -> Unit = {
    if (!closing) {
      closing = true
      scope.launch {
        flight.animateTo(0f, tween(CLOSE_MS))
        open.set(false)
      }
    }
  }
  LaunchedEffect(Unit) { flight.animateTo(1f, tween(OPEN_MS)) }
  Dialog(
    onDismissRequest = dismiss,
    properties = DialogProperties(usePlatformDefaultWidth = false, decorFitsSystemWindows = false),
  ) {
    val window = (LocalView.current.parent as? DialogWindowProvider)?.window
    DisposableEffect(window) {
      if (window != null) {
        window.setLayout(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT)
        window.setBackgroundDrawable(ColorDrawable(android.graphics.Color.TRANSPARENT))
        window.setDimAmount(0f)
        window.setWindowAnimations(0)
        WindowCompat.setDecorFitsSystemWindows(window, false)
      }
      onDispose {}
    }
    GalleryViewer(shown, start, page, cornerShape(corner), thumbnails, opaque, flight.value, closing, dismiss)
  }
}

@Composable
private fun GalleryViewer(
  items: List<GalleryMedia>,
  start: Int,
  page: Binding<Long>?,
  shape: androidx.compose.ui.graphics.Shape,
  thumbnails: Boolean,
  opaque: Boolean,
  flight: Float,
  closing: Boolean,
  dismiss: () -> Unit,
) {
  val pager = rememberPagerState(initialPage = start) { items.size }
  val scope = rememberCoroutineScope()
  val context = LocalContext.current
  var zoom by remember { mutableFloatStateOf(1f) }
  var pan by remember { mutableStateOf(Offset.Zero) }
  var dragY by remember { mutableFloatStateOf(0f) }
  val ink = if (opaque) Colors.foreground else Color.White
  val scrim = if (opaque) Colors.mutedFill else SCRIM
  LaunchedEffect(pager.currentPage) {
    zoom = 1f
    pan = Offset.Zero
    page?.set(pager.currentPage.toLong())
  }
  BoxWithConstraints(Modifier.fillMaxSize()) {
    val height = with(LocalDensity.current) { maxHeight.toPx() }
    val dim = (1f - abs(dragY) / (height * MAX_DRAG_FRACTION)).coerceIn(0f, 1f)
    val chrome = flight * dim
    val dragScale = (1f - abs(dragY) / (height * SCALE_DRAG_FRACTION)).coerceAtLeast(MIN_DRAG_SCALE)
    val tap = remember { MutableInteractionSource() }
    Box(
      Modifier.fillMaxSize()
        .graphicsLayer { alpha = chrome }
        .background(if (opaque) Colors.background else Color.Black.copy(alpha = DIM))
        .clickable(interactionSource = tap, indication = null) { dismiss() },
    )
    HorizontalPager(
      state = pager,
      userScrollEnabled = zoom <= 1f && !closing,
      modifier = Modifier.fillMaxSize()
        .graphicsLayer {
          // Opening and closing at the centre (no thumbnail to fly from): the pager fades, scaling from half on the way out.
          val scale = if (closing) MIN_DRAG_SCALE + (dragScale - MIN_DRAG_SCALE) * flight else dragScale
          alpha = flight
          scaleX = scale
          scaleY = scale
          translationY = dragY * flight
        }
        .draggable(
          orientation = Orientation.Vertical,
          enabled = zoom <= 1f && !closing,
          state = rememberDraggableState { delta -> dragY += delta },
          onDragStopped = {
            if (abs(dragY) > height * DISMISS_FRACTION) dismiss()
            else {
              val from = dragY
              val back = Animatable(1f)
              back.animateTo(0f, tween(250)) { dragY = from * value }
            }
          },
        ),
    ) { index ->
      val item = items[index]
      Box(
        Modifier.fillMaxSize().clickable(interactionSource = remember { MutableInteractionSource() }, indication = null) {
          if (zoom <= 1f) dismiss()
        },
        contentAlignment = Alignment.Center,
      ) {
        BoxWithConstraints(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
          val ratio = (item.aspectRatio ?: DEFAULT_RATIO).toFloat().takeIf { it > 0f } ?: DEFAULT_RATIO.toFloat()
          var width = maxWidth * FIT_FRACTION
          var tall = width / ratio
          if (tall > maxHeight * FIT_FRACTION) {
            tall = maxHeight * FIT_FRACTION
            width = tall * ratio
          }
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
              .clip(shape)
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
            item.previewUri?.takeIf { it != item.uri }?.let { BloomImage(it, ContentFit.contain, Modifier.fillMaxSize()) }
            Image(item.uri, alt = item.alt, contentFit = ContentFit.contain, modifier = Modifier.fillMaxSize())
          }
        }
      }
    }
    if (!closing) {
      val alt = items[pager.currentPage].alt?.trim().orEmpty()
      if (alt.isNotEmpty()) {
        // The alt text over the indicator: 110 above the safe area with one, 48 without.
        Box(
          Modifier.align(Alignment.BottomCenter).fillMaxWidth().navigationBarsPadding()
            .padding(start = 24.dp, end = 24.dp, bottom = if (items.size > 1) 110.dp else 48.dp)
            .graphicsLayer { alpha = chrome },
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
            .graphicsLayer { alpha = chrome },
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
      // Share: the picture's link (a post's, a profile's) through the system's chooser; 16 in from the top corner.
      Box(
        Modifier.align(Alignment.TopEnd).statusBarsPadding().padding(top = 16.dp, end = 16.dp)
          .size(40.dp).clip(CircleShape).background(scrim)
          .clickable {
            val item = items[pager.currentPage]
            shareUrl(ShareUrlInput(url = item.shareUrl ?: item.uri), context)
          },
        contentAlignment = Alignment.Center,
      ) {
        Icon(Icons.upload2, IconSize.md, ink)
      }
    }
  }
}

// BloomUI's universal modifiers for Compose: `.padding`, `.frame`, `.background`, `.corner`…
// as `Modifier` extensions. Bloom's chain wraps outward and Compose's runs inward, so the
// emitter writes them in reverse order.
package so.oxy.bloom.ui

import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.exclude
import androidx.compose.foundation.layout.safeDrawing
import androidx.compose.ui.layout.boundsInWindow
import androidx.compose.ui.layout.layout
import androidx.compose.ui.layout.onPlaced
import androidx.compose.ui.layout.onGloballyPositioned
import androidx.compose.ui.layout.findRootCoordinates
import androidx.compose.ui.layout.positionInParent
import androidx.compose.runtime.remember
import kotlinx.coroutines.launch
import so.oxy.bloom.glassmenu.render.GlassTokens
import androidx.compose.ui.composed
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalLayoutDirection
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.combinedClickable
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.foundation.layout.WindowInsetsSides
import androidx.compose.foundation.layout.only
import androidx.compose.foundation.layout.windowInsetsPadding
import androidx.compose.ui.zIndex
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.runtime.getValue
import androidx.compose.foundation.interaction.collectIsPressedAsState
import androidx.compose.foundation.interaction.collectIsHoveredAsState
import androidx.compose.foundation.hoverable
import androidx.compose.ui.focus.onFocusChanged
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.ui.Modifier
import androidx.compose.ui.Alignment
import androidx.compose.foundation.layout.wrapContentWidth
import androidx.compose.foundation.layout.wrapContentHeight
import androidx.compose.ui.semantics.CustomAccessibilityAction
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.customActions
import androidx.compose.ui.semantics.disabled
import androidx.compose.ui.semantics.hideFromAccessibility
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.isTraversalGroup
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.role
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.semantics.toggleableState
import androidx.compose.ui.state.ToggleableState
import androidx.compose.ui.draw.rotate
import androidx.compose.ui.semantics.testTag
import androidx.compose.ui.semantics.testTagsAsResourceId
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.graphics.GraphicsLayerScope
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.clipToBounds
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.draw.drawWithContent
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.drawOutline
import androidx.compose.ui.graphics.Shape
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.drawscope.translate
import androidx.compose.ui.graphics.addOutline
import androidx.compose.ui.graphics.PathEffect
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.unit.LayoutDirection
import androidx.compose.foundation.shape.AbsoluteRoundedCornerShape
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.unit.Constraints
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.constrainHeight
import androidx.compose.ui.unit.dp

// On React Native's pixel grid (`Grid.kt`): each side where Yoga would round the content's edge.
fun Modifier.bloomPadding(edge: Edge, value: Dp): Modifier = when (edge) {
  Edge.all -> gridPadding(value, value, value, value)
  Edge.horizontal -> gridPadding(value, 0.dp, value, 0.dp)
  Edge.vertical -> gridPadding(0.dp, value, 0.dp, value)
  Edge.top -> gridPadding(0.dp, value, 0.dp, 0.dp)
  Edge.bottom -> gridPadding(0.dp, 0.dp, 0.dp, value)
  Edge.leading -> gridPadding(value, 0.dp, 0.dp, 0.dp)
  Edge.trailing -> gridPadding(0.dp, 0.dp, value, 0.dp)
}

fun Modifier.bloomPadding(value: Dp): Modifier = gridPadding(value, value, value, value)

/** Points the view computes as it renders (`.padding(.top, inset)`). */
fun Modifier.bloomPadding(edge: Edge, value: Double): Modifier = bloomPadding(edge, value.dp)

fun Modifier.bloomPadding(value: Double): Modifier = bloomPadding(value.dp)

/**
 * `.margin(.leading, .xs)`: room outside the view, before its border and background (React
 * Native's `margin`). Compose draws a modifier chain outside in, so it is this point's padding.
 */
fun Modifier.bloomMargin(edge: Edge, value: Dp): Modifier = bloomPadding(edge, value)

fun Modifier.bloomMargin(value: Dp): Modifier = bloomPadding(value)

fun Modifier.bloomMargin(edge: Edge, value: Double): Modifier = bloomPadding(edge, value.dp)

fun Modifier.bloomMargin(value: Double): Modifier = bloomPadding(value.dp)

/** A length: a token (`Dp`, `Length.full`) or points computed as the view renders. */
internal fun length(value: Any?): Dp? = when (value) {
  null -> null
  is Dp -> value
  // A share of the window's height (`.window(0.75)`), at the window's height now.
  is LengthWindow -> value.dp
  is Double -> value.dp
  is Long -> value.toInt().dp
  is Int -> value.dp
  is Float -> value.dp
  else -> null
}

/**
 * `.frame(width:height:minWidth:maxWidth:minHeight:maxHeight:)`: each a token or points; a height (and its bounds) may be a
 * share of the window's ([LengthWindow], `.window(0.75)`).
 * `Length.full` fills the parent; `Length.auto` is the content's own; a width's or a height's
 * `LengthFraction` is that fraction of the parent; as a bound (`minWidth`, `maxWidth`, `minHeight`, `maxHeight`) it is that fraction of
 * what the parent offers (its incoming constraint), and the view still hugs its content up to it: a bubble's `.frame(maxWidth: "4/5")`.
 */
fun Modifier.bloomFrame(
  width: Any? = null,
  height: Any? = null,
  minWidth: Any? = null,
  maxWidth: Any? = null,
  minHeight: Any? = null,
  maxHeight: Any? = null,
): Modifier {
  var m = this
  val w = length(width)
  val h = length(height)
  // `Length.full` fills, a `LengthFraction` fills that much of the parent; the rest are points on
  // React Native's pixel grid (`Grid.kt`).
  if (w == Dp.Infinity) m = m.fillMaxWidth()
  if (h == Dp.Infinity) m = m.fillMaxHeight()
  (width as? LengthFraction)?.let { m = m.fillMaxWidth(it.fraction) }
  (height as? LengthFraction)?.let { m = m.fillMaxHeight(it.fraction) }
  // `fit`: measured with no least length of its parent's, at its start (CSS's `fit-content`).
  if (width === LengthFit) m = m.wrapContentWidth(Alignment.Start)
  if (height === LengthFit) m = m.wrapContentHeight(Alignment.Top)
  fun side(d: Dp?) = if (d == null || d == Dp.Infinity) Dp.Unspecified else d
  val gw = side(w)
  val gh = side(h)
  val minW = length(minWidth) ?: Dp.Unspecified
  val maxW = length(maxWidth) ?: Dp.Unspecified
  val minH = length(minHeight) ?: Dp.Unspecified
  val maxH = length(maxHeight) ?: Dp.Unspecified
  val fractions = floatArrayOf(
    (minWidth as? LengthFraction)?.fraction ?: Float.NaN,
    (maxWidth as? LengthFraction)?.fraction ?: Float.NaN,
    (minHeight as? LengthFraction)?.fraction ?: Float.NaN,
    (maxHeight as? LengthFraction)?.fraction ?: Float.NaN,
  )
  if (listOf(gw, gh, minW, maxW, minH, maxH).any { it != Dp.Unspecified } || fractions.any { !it.isNaN() }) {
    m = m.gridFrame(gw, gh, minW, maxW, minH, maxH, fractions[0], fractions[1], fractions[2], fractions[3])
  }
  return m
}

/** A length of `.offset` in points, as `bloomMotion` draws an offset it transitions (0 for none). */
fun motionLength(value: Any?): Float = length(value)?.value ?: 0f

/** `.offset(x:y:)`: drawn shifted, its siblings keep their places. */
fun Modifier.bloomOffset(x: Any? = null, y: Any? = null): Modifier =
  offset(x = length(x) ?: 0.dp, y = length(y) ?: 0.dp)

/** A border's edge: every side, or one. */
enum class BorderEdge { all, top, bottom, leading, trailing, left, right }

/**
 * `.borderStyle()`: a border's line. Dashes and dots are as React Native's Android drawable draws
 * them: dashes three widths long with three-width gaps, dots one width with one-width gaps.
 */
enum class BorderStyle {
  solid, dashed, dotted;

  internal fun pathEffect(stroke: Float): PathEffect? = when (this) {
    solid -> null
    dashed -> PathEffect.dashPathEffect(floatArrayOf(stroke * 3, stroke * 3))
    dotted -> PathEffect.dashPathEffect(floatArrayOf(stroke, stroke))
  }
}

/** The corners `.corner(_, side)` rounds: every one, a side's two, or one. */
enum class CornerSide {
  all, top, bottom, leading, trailing, topLeading, topTrailing, bottomLeading, bottomTrailing,
  left, right, topLeft, topRight, bottomLeft, bottomRight,
}

/** The corners a side rounds, on the screen: top-left, top-right, bottom-right, bottom-left. */
private fun CornerSide.rounds(rtl: Boolean): BooleanArray {
  val start = if (rtl) 1 else 0
  val end = 1 - start
  val r = BooleanArray(4)
  fun top(i: Int) { r[i] = true }
  fun bottom(i: Int) { r[3 - i] = true }
  when (this) {
    CornerSide.all -> r.fill(true)
    CornerSide.top -> { top(0); top(1) }
    CornerSide.bottom -> { bottom(0); bottom(1) }
    CornerSide.leading -> { top(start); bottom(start) }
    CornerSide.trailing -> { top(end); bottom(end) }
    CornerSide.topLeading -> top(start)
    CornerSide.topTrailing -> top(end)
    CornerSide.bottomLeading -> bottom(start)
    CornerSide.bottomTrailing -> bottom(end)
    CornerSide.left -> { top(0); bottom(0) }
    CornerSide.right -> { top(1); bottom(1) }
    CornerSide.topLeft -> top(0)
    CornerSide.topRight -> top(1)
    CornerSide.bottomLeft -> bottom(0)
    CornerSide.bottomRight -> bottom(1)
  }
  return r
}

/**
 * A box's four corners as its `.corner` calls set them, corner by corner, a later side over an earlier one
 * (`.corner(.xl).corner(.xs, .topTrailing)`: a chat's bubble in a run, round outside and tight where it meets its neighbours). The
 * emitter makes a view's several `.corner`s one of these (`merge_corners`); `left` and `right` are its start and end.
 */
data class CornerRadii(val topStart: Dp, val topEnd: Dp, val bottomEnd: Dp, val bottomStart: Dp) {
  constructor(all: Dp) : this(all, all, all, all)

  /** These corners with `side`'s set to `radius`. */
  fun with(radius: Dp, side: CornerSide): CornerRadii = when (side) {
    CornerSide.all -> CornerRadii(radius)
    CornerSide.top -> copy(topStart = radius, topEnd = radius)
    CornerSide.bottom -> copy(bottomStart = radius, bottomEnd = radius)
    CornerSide.leading, CornerSide.left -> copy(topStart = radius, bottomStart = radius)
    CornerSide.trailing, CornerSide.right -> copy(topEnd = radius, bottomEnd = radius)
    CornerSide.topLeading, CornerSide.topLeft -> copy(topStart = radius)
    CornerSide.topTrailing, CornerSide.topRight -> copy(topEnd = radius)
    CornerSide.bottomLeading, CornerSide.bottomLeft -> copy(bottomStart = radius)
    CornerSide.bottomTrailing, CornerSide.bottomRight -> copy(bottomEnd = radius)
  }

  /** The box's shape. */
  val shape: Shape get() = RoundedCornerShape(topStart, topEnd, bottomEnd, bottomStart)
}

/** The shape of a box rounded `radius` at `side`'s corners. */
fun cornerShape(radius: Dp, side: CornerSide = CornerSide.all): Shape = when (side) {
  CornerSide.all -> RoundedCornerShape(radius)
  CornerSide.top -> RoundedCornerShape(topStart = radius, topEnd = radius)
  CornerSide.bottom -> RoundedCornerShape(bottomStart = radius, bottomEnd = radius)
  CornerSide.leading -> RoundedCornerShape(topStart = radius, bottomStart = radius)
  CornerSide.trailing -> RoundedCornerShape(topEnd = radius, bottomEnd = radius)
  CornerSide.topLeading -> RoundedCornerShape(topStart = radius)
  CornerSide.topTrailing -> RoundedCornerShape(topEnd = radius)
  CornerSide.bottomLeading -> RoundedCornerShape(bottomStart = radius)
  CornerSide.bottomTrailing -> RoundedCornerShape(bottomEnd = radius)
  CornerSide.left -> AbsoluteRoundedCornerShape(topLeft = radius, bottomLeft = radius)
  CornerSide.right -> AbsoluteRoundedCornerShape(topRight = radius, bottomRight = radius)
  CornerSide.topLeft -> AbsoluteRoundedCornerShape(topLeft = radius)
  CornerSide.topRight -> AbsoluteRoundedCornerShape(topRight = radius)
  CornerSide.bottomLeft -> AbsoluteRoundedCornerShape(bottomLeft = radius)
  CornerSide.bottomRight -> AbsoluteRoundedCornerShape(bottomRight = radius)
}

/**
 * `.ring(.primary, .thick, .xs)`: a ring around the box that takes no room, `offset` off its edge (the DOM's outline offset), in its
 * corner's shape grown by the offset (`corner` and `cornerSide`, which the emitter passes when the view has a `.corner`), drawn behind
 * it: the DOM's outline, and what `.when(.focused) { v in v.ring(…) }` draws.
 */
fun Modifier.bloomRing(
  color: Color,
  width: Dp = 2.dp,
  corner: Dp = 0.dp,
  cornerSide: CornerSide = CornerSide.all,
  offset: Dp = 0.dp,
): Modifier = drawBehind {
  val w = if (width == Dp.Hairline) 0.5.dp.toPx() else width.toPx()
  val out = w / 2 + offset.toPx()
  val outline = cornerShape(corner + out.toDp(), cornerSide).createOutline(Size(size.width + 2 * out, size.height + 2 * out), layoutDirection, this)
  translate(-out, -out) { drawOutline(outline, color, style = Stroke(w)) }
}

/** `.ring(…)` on a view whose corners are set corner by corner ([CornerRadii]): around its shape, `offset` off its edge. */
fun Modifier.bloomRing(color: Color, width: Dp = 2.dp, corner: CornerRadii, offset: Dp = 0.dp): Modifier = drawBehind {
  val w = if (width == Dp.Hairline) 0.5.dp.toPx() else width.toPx()
  val out = w / 2 + offset.toPx()
  val grow = out.toDp()
  val grown = CornerRadii(corner.topStart + grow, corner.topEnd + grow, corner.bottomEnd + grow, corner.bottomStart + grow)
  val outline = grown.shape.createOutline(Size(size.width + 2 * out, size.height + 2 * out), layoutDirection, this)
  translate(-out, -out) { drawOutline(outline, color, style = Stroke(w)) }
}

/** `.border(…)` around a view whose corners are set corner by corner ([CornerRadii]): every side, in its shape. */
fun Modifier.bloomBorder(
  color: Color,
  width: Dp = Dp.Hairline,
  edge: BorderEdge = BorderEdge.all,
  corner: CornerRadii,
  style: BorderStyle = BorderStyle.solid,
  room: Boolean = true,
): Modifier {
  val drawn = if (edge == BorderEdge.all && style == BorderStyle.solid) border(width, color, corner.shape)
    else borderPaint(color, width, edge, corner.topStart, CornerSide.all, style)
  return if (room) drawn.borderRoom(edge, width) else drawn
}

/**
 * `.border(color, width, edge)`: on every side, rounded as the view's `.corner` (`corner` and
 * `cornerSide`, which the emitter passes when the view has one), or a line along one side, drawn
 * behind the content. A line along one side stops short of a rounded corner at its ends, and a
 * side's line (left or right) draws that corner's quarter arc, so two edges' borders meet in one
 * curve, as React Native draws `borderLeftWidth` and `borderBottomWidth` under a
 * `borderBottomLeftRadius`. The line's width is also room inside it ([room]), as Yoga lays out a
 * border.
 */
fun Modifier.bloomBorder(
  color: Color,
  width: Dp = Dp.Hairline,
  edge: BorderEdge = BorderEdge.all,
  corner: Dp = 0.dp,
  cornerSide: CornerSide = CornerSide.all,
  style: BorderStyle = BorderStyle.solid,
  // The border's width is room in the view's layout, as React Native's `borderBottomWidth` adds to
  // the view's height. The emitter passes `false` for a border around a fixed frame
  // (`.frame(height: h).border(…, .bottom)`), which is the whole box there, border included.
  room: Boolean = true,
): Modifier {
  val drawn = borderPaint(color, width, edge, corner, cornerSide, style)
  return if (room) drawn.borderRoom(edge, width) else drawn
}

/**
 * The room a border takes inside its line, on its side (or every side), on React Native's pixel
 * grid as a padding is: Yoga lays a border out as it does a padding, so a row with a 1 dp rule
 * under it is 2.625 px taller on the 8a and a bordered list's rows do not drift. A hairline is one
 * pixel, as `StyleSheet.hairlineWidth` is.
 */
private fun Modifier.borderRoom(edge: BorderEdge, width: Dp): Modifier = composed {
  val w = if (width == Dp.Hairline) (1f / LocalDensity.current.density).dp else width
  val rtl = LocalLayoutDirection.current == LayoutDirection.Rtl
  val none = 0.dp
  when (edge) {
    BorderEdge.all -> gridPadding(w, w, w, w)
    BorderEdge.top -> gridPadding(none, w, none, none)
    BorderEdge.bottom -> gridPadding(none, none, none, w)
    BorderEdge.leading -> gridPadding(w, none, none, none)
    BorderEdge.trailing -> gridPadding(none, none, w, none)
    BorderEdge.left -> if (rtl) gridPadding(none, none, w, none) else gridPadding(w, none, none, none)
    BorderEdge.right -> if (rtl) gridPadding(w, none, none, none) else gridPadding(none, none, w, none)
  }
}

/** The border's line (or outline), drawn over the view's content, taking no room. */
private fun Modifier.borderPaint(
  color: Color,
  width: Dp,
  edge: BorderEdge,
  corner: Dp,
  cornerSide: CornerSide,
  style: BorderStyle,
): Modifier {
  if (edge == BorderEdge.all && style == BorderStyle.solid) return border(width, color, cornerShape(corner, cornerSide))
  if (edge == BorderEdge.all) {
    // A dashed or dotted outline, over what the view draws, on the stroke's centre line inside the
    // box, its corners rounded as the solid one's shape is.
    return drawWithContent {
      drawContent()
      val stroke = if (width == Dp.Hairline) 1f else width.toPx()
      val half = stroke / 2
      val shape = cornerShape(corner, cornerSide)
      val inner = Size(size.width - stroke, size.height - stroke)
      val outline = shape.createOutline(inner, layoutDirection, this)
      val path = Path().apply { addOutline(outline) }
      translate(half, half) {
        drawPath(path, color, style = Stroke(stroke, pathEffect = style.pathEffect(stroke)))
      }
    }
  }
  // Over what the view draws, as the whole border (`border`) is: a background chained after it
  // (`.background(…).border(…, .bottom)`, a row's rule under its fill) would cover a line drawn
  // behind.
  return drawWithContent {
    drawContent()
    val stroke = if (width == Dp.Hairline) 1f else width.toPx()
    val half = stroke / 2
    val effect = style.pathEffect(stroke)
    val rtl = layoutDirection == LayoutDirection.Rtl
    val w = size.width
    val h = size.height
    // The corners rounded (top-left, top-right, bottom-right, bottom-left), each at most half the
    // box's shorter side, as a shape's radius is.
    val rounded = cornerSide.rounds(rtl)
    val r = if (corner > 0.dp) minOf(corner.toPx(), w / 2, h / 2) else 0f
    fun at(i: Int) = if (rounded[i]) r else 0f
    // The quarter arc at corner i, on the stroke's centre line, inside the box.
    fun arc(i: Int) {
      val rad = at(i)
      if (rad <= half) return
      val d = 2 * (rad - half)
      val (x, y) = when (i) {
        0 -> half to half
        1 -> (w - half - d) to half
        2 -> (w - half - d) to (h - half - d)
        else -> half to (h - half - d)
      }
      val start = floatArrayOf(180f, 270f, 0f, 90f)[i]
      drawArc(color, start, 90f, false, Offset(x, y), Size(d, d), style = Stroke(stroke, pathEffect = effect))
    }
    val physical = when (edge) {
      BorderEdge.leading -> if (rtl) BorderEdge.right else BorderEdge.left
      BorderEdge.trailing -> if (rtl) BorderEdge.left else BorderEdge.right
      else -> edge
    }
    when (physical) {
      BorderEdge.top -> drawLine(color, Offset(at(0), half), Offset(w - at(1), half), stroke, pathEffect = effect)
      BorderEdge.bottom -> drawLine(color, Offset(at(3), h - half), Offset(w - at(2), h - half), stroke, pathEffect = effect)
      BorderEdge.left -> {
        drawLine(color, Offset(half, at(0)), Offset(half, h - at(3)), stroke, pathEffect = effect)
        arc(0); arc(3)
      }
      BorderEdge.right -> {
        drawLine(color, Offset(w - half, at(1)), Offset(w - half, h - at(2)), stroke, pathEffect = effect)
        arc(1); arc(2)
      }
      else -> Unit
    }
  }
}

/**
 * `.background(c)`; on a rounded view whose corner is written before it, drawn in the corner's
 * shape (`corner`, `cornerSide`), as React Native rounds a view's background whatever the order.
 */
fun Modifier.bloomBackground(color: Color, corner: Dp = 0.dp, cornerSide: CornerSide = CornerSide.all): Modifier =
  if (corner == 0.dp) background(color) else background(color, cornerShape(corner, cornerSide))

/** `.background(c)` on a view whose corners are set corner by corner ([CornerRadii]): drawn in its shape. */
fun Modifier.bloomBackground(color: Color, corner: CornerRadii): Modifier = background(color, corner.shape)

@androidx.compose.runtime.Composable
fun bloomAnimatedColor(color: Color, enabled: Boolean): Color =
  if (!enabled) color else androidx.compose.animation.animateColorAsState(
    color, animationSpec = androidx.compose.animation.core.tween(220), label = "Bloom surface colour",
  ).value

/** `.corner(radius, side)`: the box clipped to its rounded corners, every one or `side`'s. */
fun Modifier.bloomCorner(radius: Dp, side: CornerSide = CornerSide.all): Modifier = clip(cornerShape(radius, side))

/** A view's several `.corner`s as one shape, corner by corner ([CornerRadii]). */
fun Modifier.bloomCorner(corners: CornerRadii): Modifier = clip(corners.shape)

/**
 * `.clipped()`: the view draws its content inside its bounds (React Native's `overflow: "hidden"`).
 * A `.corner(…)` on the view already clips to its rounded shape, so with one the picture is the
 * same. `.clipped(false)` clips nothing.
 */
fun Modifier.bloomClipped(clipped: Boolean = true): Modifier = if (clipped) clipToBounds() else this

fun Modifier.bloomOpacity(value: Double): Modifier = alpha(value.toFloat())

enum class LiveRegion { none, polite, assertive }

fun Modifier.bloomLiveRegion(value: LiveRegion): Modifier =
  if (value == LiveRegion.none) this else semantics {
    liveRegion = if (value == LiveRegion.polite) LiveRegionMode.Polite else LiveRegionMode.Assertive
  }

/** A fixed turn changes drawing only; the view keeps its original layout bounds. */
fun Modifier.bloomRotation(value: Rotation): Modifier = rotate(value.degrees)
fun Modifier.bloomRotation(value: String): Modifier =
  bloomRotation(Rotation.valueOf(if (value.firstOrNull()?.isDigit() == true) "_$value" else value))

/**
 * `.rotation(.quarter)`, `.rotationEffect(.degrees(angle), anchor: .top)`: the view turned in its
 * draw layer by `degrees` (clockwise, as SwiftUI and CSS turn), about `anchor`; its layout is the
 * unturned one's, as SwiftUI's `rotationEffect` and React Native's `rotate` transform keep it.
 */
fun Modifier.bloomRotation(degrees: Double, anchor: Anchor = Anchor.center): Modifier =
  graphicsLayer {
    rotationZ = degrees.toFloat()
    transformOrigin = anchor.origin
  }

/**
 * `.rotation3DEffect(.degrees(48), axis: (x: 0, y: 1, z: 0), anchor: .leading, perspective: 850)` as the emitter gives it: the
 * turn in degrees about each axis (one of them, the axis written; a positive turn about y takes the trailing edge away from the
 * eye, as CSS's `rotateY` and SwiftUI's `rotation3DEffect` do), the eye's distance from the view in points ([perspective], CSS's
 * `perspective()`; none is a flat turn) and the point it turns about.
 */
class Turn3D(
  val x: Double = 0.0,
  val y: Double = 0.0,
  val z: Double = 0.0,
  val perspective: Double? = null,
  val anchor: Anchor = Anchor.center,
)

/**
 * A layer turned in depth: [x], [y] and [z] degrees about its axes, about [turn]'s anchor, seen from [turn]'s perspective. The
 * platform places the camera in inches and draws in pixels at 72 an inch, so an eye `perspective` points away is a camera
 * distance of `perspective × density / 72`; with no perspective the camera is far enough that the turn is flat (CSS's
 * `rotate3d` with no `perspective()`).
 */
fun turnInDepth(layer: GraphicsLayerScope, x: Float, y: Float, z: Float, turn: Turn3D) {
  layer.rotationX = x
  layer.rotationY = y
  layer.rotationZ = z
  val perspective = turn.perspective
  layer.cameraDistance =
    if (perspective != null && perspective > 0.0) (perspective * layer.density / 72.0).toFloat() else FLAT_CAMERA
  layer.transformOrigin = turn.anchor.origin
}

/** A camera this many inches away draws a turn in depth flat to the pixel on any screen. */
private const val FLAT_CAMERA = 1_000_000f

/**
 * `.rotation3DEffect(…)`: the view turned in depth in its draw layer ([turnInDepth]), its layout the unturned one's, as
 * SwiftUI's `rotation3DEffect` and the DOM's `rotate3d` keep it. Under an `.animation` the turn is `bloomMotion`'s instead.
 */
fun Modifier.bloomRotation3D(turn: Turn3D): Modifier =
  graphicsLayer { turnInDepth(this, turn.x.toFloat(), turn.y.toFloat(), turn.z.toFloat(), turn) }

/**
 * `.aspectRatio(r)`: the view's width over its height. A ratio that is not above 0 or not finite
 * (an unknown size read as 0) sets none, as React Native ignores it; Compose's `aspectRatio`
 * throws on it, which took the screen down mid-composition. The emitter puts it inside the view's `bloomFrame`s whichever
 * the source writes last, so the frame sizes the box and the ratio gives the side it leaves open, as the DOM and SwiftUI draw it.
 */
fun Modifier.bloomAspectRatio(ratio: Double): Modifier =
  if (ratio > 0.0 && ratio.isFinite()) aspectRatio(ratio.toFloat()) else this

/**
 * `.onPress { }`: a tap, with no ripple (Bloom's press feedback is the node's own). With
 * `.onLongPress { }` on the same view, one gesture of both (Compose's `combinedClickable`): a hold
 * runs the long press and not the tap, with ONE vibration: Bloom's own ([rememberLongPressTick], which
 * `.haptics(false)` silences), never Compose's as well. With `.onDoubleTap { }`, a second tap runs it and not the tap;
 * `onDoubleTapAt` (`.onDoubleTap { point in … }`) is given where that tap went down, in dp from the view's top leading corner.
 * `.onPress(cond ? none : { … })` gives an optional press: `null` with no long press or double tap
 * is no press at all, as React Native's host without an `onPress`.
 * `onClickLabel` is the view's `.hint(…)`: what a screen reader says the tap does ("Double-tap to
 * …"), Android's nearest to React Native's `accessibilityHint`.
 * With `states = true` (`.interactionStates(true)`: a surface whose role takes one, a custom row, a sidebar row) the press lights the
 * view with Bloom's state layer ([BloomStateLayer], `docs/interaction-states.mdx`): the wash under a mouse, the pressed wash while a
 * finger is down, in `stateShape` (the view's corner, which the compiler passes). A view with only `.onPress` (a picture, a logo, a
 * count, a story's ring), a link, a tab (`.role(.tab)`) and a `.pressFade(…)` (the fade is its feedback) draw none, as React Native's
 * `Pressable` drew nothing of its own. A press on a control inside the view is the control's (Compose's nested press), and the view
 * does not light.
 */
@OptIn(androidx.compose.foundation.ExperimentalFoundationApi::class)
fun Modifier.bloomOnPress(
  action: (() -> Unit)?,
  onLongPress: (() -> Unit)? = null,
  onDoubleTap: (() -> Unit)? = null,
  pressFade: Float? = null,
  onClickLabel: String? = null,
  onDoubleTapAt: ((Pair<Double, Double>) -> Unit)? = null,
  states: Boolean = false,
  stateShape: Shape = androidx.compose.ui.graphics.RectangleShape,
  link: String? = null,
  announceLink: Boolean = true,
): Modifier = if (action == null && link == null && onLongPress == null && onDoubleTap == null && onDoubleTapAt == null) this else composed {
  // A written but absent optional press leaves the link working. One recognizer owns the tap and
  // the hold, so a child button, a long press or a custom handler never also follows the link.
  val tap: (() -> Unit)? = action ?: link?.let { href ->
    if (isExternalPath(href)) {
      val uri = androidx.compose.ui.platform.LocalUriHandler.current
      ({ runCatching { uri.openUri(href) }; Unit })
    } else {
      { navigationAddress(href) }
    }
  }
  val tick = rememberLongPressTick()
  // `.pressFade(…)` is TouchableOpacity: the fade is its whole feedback, no layer.
  val layer = if (states && pressFade == null) {
    val wash = Colors.foreground
    remember(wash, stateShape) { BloomStateLayer(wash, pressed = true, shape = stateShape) }
  } else null
  // `.pressFade(…)`: React Native's TouchableOpacity, the view at that opacity while pressed (in
  // 150 ms, back in 250 ms).
  val source = if (pressFade != null) remember { androidx.compose.foundation.interaction.MutableInteractionSource() } else null
  val faded = if (pressFade != null && source != null) {
    val pressed by source.collectIsPressedAsState()
    val alpha by androidx.compose.animation.core.animateFloatAsState(
      if (pressed) pressFade else 1f,
      androidx.compose.animation.core.tween(if (pressed) 150 else 250, easing = androidx.compose.animation.core.FastOutSlowInEasing),
      label = "pressFade",
    )
    Modifier.graphicsLayer { this.alpha = alpha }
  } else Modifier
  // Where the last press went down (px), read before the click does and consuming nothing: the point `onDoubleTapAt` is given.
  val lastDown = remember { floatArrayOf(0f, 0f) }
  val density = LocalDensity.current.density
  val doubleTap: (() -> Unit)? = onDoubleTapAt?.let { at ->
    { at(Pair((lastDown[0] / density).toDouble(), (lastDown[1] / density).toDouble())) }
  } ?: onDoubleTap
  val downs = if (onDoubleTapAt == null) Modifier else Modifier.pointerInput(Unit) {
    awaitPointerEventScope {
      while (true) {
        val event = awaitPointerEvent(androidx.compose.ui.input.pointer.PointerEventPass.Initial)
        event.changes.firstOrNull { it.pressed && !it.previousPressed }?.let {
          lastDown[0] = it.position.x
          lastDown[1] = it.position.y
        }
      }
    }
  }
  val pressed = if (onLongPress == null && doubleTap == null) {
    then(faded).clickable(interactionSource = source, indication = layer, onClickLabel = onClickLabel) {
      tap?.invoke()
    }
  } else {
    // `.onDoubleTap`: a tap then waits out the double-tap window before it runs.
    then(faded).then(downs).combinedClickable(
      interactionSource = source,
      indication = layer,
      onClickLabel = onClickLabel,
      // Compose's own long-press haptic is off: the hold vibrates once, Bloom's (`.haptics(false)` turns it off; Compose's ignored it).
      hapticFeedbackEnabled = false,
      onLongClick = onLongPress?.let { hold ->
        {
          // React Native's Pressable gives a long press Android's own haptic (the material's).
          tick()
          hold()
        }
      },
      onDoubleClick = doubleTap,
    ) {
      tap?.invoke()
    }
  }
  if (announceLink) pressed.bloomLinkRole(link) else pressed
}

/**
 * Bloom's interaction states on Android (`docs/interaction-states.mdx`), the web's `--wash` and `--wash-pressed`: a layer of the text
 * colour in scope over the view, in its shape, at [GlassTokens.WashAlpha] while a mouse is over it and [GlassTokens.WashPressedAlpha]
 * while it is pressed (none when [pressed] is false: the view's press fades instead), eased on [StateMotion]. One layer, never a ripple
 * or a shadow; the keyboard's focus is [bloomFocusLook]'s ring.
 */
internal class BloomStateLayer(val ink: Color, val pressed: Boolean, val shape: Shape) :
  androidx.compose.foundation.IndicationNodeFactory {
  override fun create(interactionSource: androidx.compose.foundation.interaction.InteractionSource):
    androidx.compose.ui.node.DelegatableNode = StateLayerNode(interactionSource, this)

  override fun equals(other: Any?) = other is BloomStateLayer && other.ink == ink && other.pressed == pressed && other.shape == shape

  override fun hashCode() = (ink.hashCode() * 31 + pressed.hashCode()) * 31 + shape.hashCode()
}

private class StateLayerNode(
  private val source: androidx.compose.foundation.interaction.InteractionSource,
  private val layer: BloomStateLayer,
) : Modifier.Node(), androidx.compose.ui.node.DrawModifierNode {
  private val hover = androidx.compose.animation.core.Animatable(0f)
  private val press = androidx.compose.animation.core.Animatable(0f)

  override fun onAttach() {
    coroutineScope.launch {
      var hovers = 0
      var presses = 0
      source.interactions.collect { interaction ->
        when (interaction) {
          is androidx.compose.foundation.interaction.HoverInteraction.Enter -> hovers++
          is androidx.compose.foundation.interaction.HoverInteraction.Exit -> hovers = maxOf(0, hovers - 1)
          is androidx.compose.foundation.interaction.PressInteraction.Press -> presses++
          is androidx.compose.foundation.interaction.PressInteraction.Release,
          is androidx.compose.foundation.interaction.PressInteraction.Cancel -> presses = maxOf(0, presses - 1)
        }
        val pressedNow = layer.pressed && presses > 0
        launch { hover.animateTo(if (hovers > 0) 1f else 0f, StateMotion.fade) }
        launch { press.animateTo(if (pressedNow) 1f else 0f, StateMotion.press) }
      }
    }
  }

  override fun androidx.compose.ui.graphics.drawscope.ContentDrawScope.draw() {
    drawContent()
    // One layer, the stronger of the two: a press over a hover is the pressed wash, not both.
    val alpha = maxOf(hover.value * GlassTokens.WashAlpha, press.value * GlassTokens.WashPressedAlpha)
    if (alpha <= 0f) return
    drawOutline(layer.shape.createOutline(size, layoutDirection, this), layer.ink.copy(alpha = layer.ink.alpha * alpha))
  }
}

/**
 * `.accessibilityAction("Refresh") { … }`, every one of a chain in its order: actions TalkBack offers by their names (its
 * actions menu) beside the view's press. One list, because a second `customActions` on the same node would replace the
 * first; a `null` or empty name offers none.
 */
fun Modifier.bloomAccessibilityActions(vararg actions: Pair<String?, () -> Unit>): Modifier {
  val named = actions.filter { !it.first.isNullOrEmpty() }
  return if (named.isEmpty()) this
  else semantics { customActions = named.map { (name, run) -> CustomAccessibilityAction(name!!) { run(); true } } }
}

/** `.role(…)`: what a screen reader calls the view (React Native's `accessibilityRole`). */
enum class AccessibilityRole {
  button, link, header, image, text, none, checkbox, radio, tab, radiogroup, tablist, list, alert,
  progressbar, imagebutton, summary, option, listbox, region, navigation,
}

/**
 * `.accessibilityState(selected: on)`, `.accessibilityState(checked: on)`: the view's state for assistive technology, as the
 * DOM's ARIA states (`aria-selected`, `aria-checked` with `mixed` a checked that is neither, `aria-disabled`). An absent value
 * says nothing. `expanded` and `busy` are no state of Compose's semantics (TalkBack reads an expanded view from its expand or
 * collapse action, which is the view's press), so they say nothing here.
 */
fun Modifier.bloomAccessibilityState(
  selected: Boolean? = null,
  checked: Any? = null,
  expanded: Boolean? = null,
  busy: Boolean? = null,
  disabled: Boolean? = null,
  current: Boolean? = null,
): Modifier =
  if (selected == null && current == null && checked == null && disabled != true) this
  else semantics {
    // Compose uses the selected trait for the current destination as well.
    if (selected != null || current != null) this.selected = selected == true || current == true
    when (checked) {
      true -> toggleableState = ToggleableState.On
      false -> toggleableState = ToggleableState.Off
      "mixed" -> toggleableState = ToggleableState.Indeterminate
      "true" -> toggleableState = ToggleableState.On
      "false" -> toggleableState = ToggleableState.Off
    }
    if (disabled == true) disabled()
  }

/**
 * React Native's `LayoutChangeEvent`, as `.onLayout` hands it over: the view's frame in its parent, in points. Its own `x`, `y`,
 * `width` and `height` are the frame's too (`.onLayout { size in w = size.width }`, as the standard library's docs write it).
 */
class LayoutChangeEvent(val nativeEvent: LayoutNativeEvent) {
  val x: Double get() = nativeEvent.layout.x
  val y: Double get() = nativeEvent.layout.y
  val width: Double get() = nativeEvent.layout.width
  val height: Double get() = nativeEvent.layout.height
}
class LayoutNativeEvent(val layout: LayoutFrame)
data class LayoutFrame(val x: Double, val y: Double, val width: Double, val height: Double)

/**
 * `.onLayout { event in … }`: the view's frame after each layout that changes it (`event.nativeEvent.layout`: `x` and `y` in its
 * parent, `width` and `height`), as the DOM's `ResizeObserver` hands it over (`geometry.ts`) and React Native's `onLayout`.
 */
fun Modifier.bloomOnLayout(handler: (LayoutChangeEvent) -> Unit): Modifier = composed {
  val density = LocalDensity.current.density
  val call by androidx.compose.runtime.rememberUpdatedState(handler)
  val last = remember { arrayOfNulls<LayoutFrame>(1) }
  onPlaced { coordinates ->
    val at = coordinates.positionInParent()
    val frame = LayoutFrame(
      (at.x / density).toDouble(),
      (at.y / density).toDouble(),
      (coordinates.size.width / density).toDouble(),
      (coordinates.size.height / density).toDouble(),
    )
    if (frame != last[0]) {
      last[0] = frame
      call(LayoutChangeEvent(LayoutNativeEvent(frame)))
    }
  }
}

/**
 * `.onVisible { visible in … }`, `.onVisible(0.6) { … }`: told `true` once at least [threshold] of the view (half by default) is on screen,
 * inside the window and every scroller and clip around it (its bounds in the window, clipped by its ancestors), and `false` once less of
 * it is or it leaves the composition while it was (a lazy list's row scrolled away): what an impression is counted from, as the DOM's
 * `IntersectionObserver` (`geometry.ts`). Read each time the view moves in the window; told nothing until it changes.
 */
fun Modifier.bloomOnVisible(threshold: Double = 0.5, action: (Boolean) -> Unit): Modifier = composed {
  val call by androidx.compose.runtime.rememberUpdatedState(action)
  val visible = remember { booleanArrayOf(false) }
  val tell = remember {
    { now: Boolean ->
      if (now != visible[0]) {
        visible[0] = now
        call(now)
      }
    }
  }
  androidx.compose.runtime.DisposableEffect(Unit) { onDispose { tell(false) } }
  onGloballyPositioned { coordinates ->
    val area = coordinates.size.width.toFloat() * coordinates.size.height
    if (area <= 0f || !coordinates.isAttached) {
      tell(false)
    } else {
      val shown = coordinates.boundsInWindow()
      val window = coordinates.findRootCoordinates().size
      val w = (minOf(shown.right, window.width.toFloat()) - maxOf(shown.left, 0f)).coerceAtLeast(0f)
      val h = (minOf(shown.bottom, window.height.toFloat()) - maxOf(shown.top, 0f)).coerceAtLeast(0f)
      tell(w * h / area >= threshold.coerceIn(0.0, 1.0) - 1e-3)
    }
  }
}

/**
 * `.scale(.swell)`, `.scale(factor)`, `.scale(1.2).anchor(.bottomTrailing)`: the view drawn that many times its size about its anchor
 * (its centre by default), its layout the unscaled one's, as the DOM's CSS `scale` with its `transform-origin` and SwiftUI's
 * `scaleEffect(_:anchor:)`.
 */
fun Modifier.bloomScale(value: Double, anchor: Anchor = Anchor.center): Modifier = graphicsLayer {
  scaleX = value.toFloat()
  scaleY = value.toFloat()
  transformOrigin = anchor.origin
}

/**
 * `.allowsHitTesting(false)`: the view takes no touch and what is behind it does (SwiftUI's, the DOM's `pointer-events: none`): it adds
 * no pointer input, so Compose's hit test goes past it to the views under it and its parent's gestures see the touch as it is. It
 * used to consume every touch on its way down, which blocked what was behind (a story's drawing over the canvas left no sticker to
 * move) and its parent's drags. A child with presses of its own still takes them: Compose cannot keep a touch from a child without
 * consuming it for everyone. `true` and `.children` are Compose's default.
 */
@Suppress("UNUSED_PARAMETER")
fun Modifier.bloomAllowsHitTesting(value: Any? = true): Modifier = this

/** Keep decorative content visible while omitting it from the accessibility tree. */
fun Modifier.bloomAccessibilityHidden(hidden: Boolean): Modifier =
  if (hidden) clearAndSetSemantics { hideFromAccessibility() } else this

/**
 * `.hidden()` (and a `.when(.lg) { v in v.hidden() }` variant): the view takes no room, draws nothing and is not in the
 * accessibility tree, as CSS's `display: none`. It is still composed (its state and effects live), as the web's is
 * still built.
 */
fun Modifier.bloomHidden(hidden: Boolean): Modifier =
  if (!hidden) this
  else this.clearAndSetSemantics {}.layout { measurable, constraints ->
    measurable.measure(constraints)
    layout(0, 0) {}
  }

/** The view's role, as Compose's semantics name it; a role Compose has no name for adds nothing. */
fun Modifier.bloomRole(role: AccessibilityRole): Modifier = semantics {
  when (role) {
    AccessibilityRole.button, AccessibilityRole.link, AccessibilityRole.imagebutton, AccessibilityRole.summary ->
      this.role = androidx.compose.ui.semantics.Role.Button
    AccessibilityRole.image -> this.role = androidx.compose.ui.semantics.Role.Image
    AccessibilityRole.checkbox -> this.role = androidx.compose.ui.semantics.Role.Checkbox
    AccessibilityRole.radio, AccessibilityRole.option -> this.role = androidx.compose.ui.semantics.Role.RadioButton
    AccessibilityRole.tab -> this.role = androidx.compose.ui.semantics.Role.Tab
    AccessibilityRole.listbox -> this.role = androidx.compose.ui.semantics.Role.DropdownList
    AccessibilityRole.header -> heading()
    AccessibilityRole.navigation -> isTraversalGroup = true
    else -> {}
  }
}

/** `.link(href)`: app paths use the live stack and external addresses the platform opener. */
fun Modifier.bloomLink(href: String?, announce: Boolean = true): Modifier =
  bloomOnPress(null, link = href, announceLink = announce)

/** `.link(href)` on a stack with its own `.onPress`: announced as a link while `href` is one. */
fun Modifier.bloomLinkRole(href: String?): Modifier =
  if (href == null) this else bloomRole(AccessibilityRole.link)

/**
 * `.label(…)`: what a screen reader says for the view, React Native's `accessibilityLabel` (its
 * content description, in place of the text inside; `null` is none). `group`: a pressed view or one with a role is
 * one element, its children's texts merged into it, as React Native's accessible view reads.
 */
fun Modifier.bloomLabel(label: String?, group: Boolean = false): Modifier =
  if (label == null) this else semantics(mergeDescendants = group) { contentDescription = label }

/**
 * `.testID(…)`: the view's id for UI tests, React Native's `testID` (Android's resource id, as
 * React Native sets `viewIdResourceName`: a test finds it by `By.res(id)`).
 */
@OptIn(androidx.compose.ui.ExperimentalComposeUiApi::class)
fun Modifier.bloomTestID(id: String?): Modifier = if (id == null) this else semantics {
  testTagsAsResourceId = true
  testTag = id
}

/**
 * `.liveRegion(.polite)`: a screen reader announces the view's changes, React Native's
 * `accessibilityLiveRegion` (`.assertive` interrupts; `.none` emits nothing).
 */
fun Modifier.bloomLiveRegion(assertive: Boolean = false): Modifier = semantics {
  liveRegion = if (assertive) LiveRegionMode.Assertive else LiveRegionMode.Polite
}

/**
 * A node's own press with its `.onLongPress { }` (a `Button`'s, a list row's, a `FAB`'s): Compose's `clickable`, or with a hold its
 * `combinedClickable`, the hold with the platform's haptic, as [bloomOnPress] gives any other view. Neither: no press at all.
 */
@OptIn(androidx.compose.foundation.ExperimentalFoundationApi::class)
fun Modifier.bloomNodePress(
  onPress: (() -> Unit)?,
  onLongPress: (() -> Unit)?,
  enabled: Boolean = true,
  interactionSource: androidx.compose.foundation.interaction.MutableInteractionSource? = null,
  role: androidx.compose.ui.semantics.Role? = null,
): Modifier = if (onPress == null && onLongPress == null) this else composed {
  val tick = rememberLongPressTick()
  if (onLongPress == null) {
    clickable(enabled = enabled, interactionSource = interactionSource, indication = null, role = role) { onPress?.invoke() }
  } else {
    combinedClickable(
      enabled = enabled,
      interactionSource = interactionSource,
      indication = null,
      role = role,
      // One vibration, Bloom's (`tick`, which `.haptics(false)` silences): Compose's own long-press haptic is off.
      hapticFeedbackEnabled = false,
      onLongClick = {
        tick()
        onLongPress()
      },
    ) { onPress?.invoke() }
  }
}

/** `.onLongPress { }` on a view with no `.onPress`: the hold alone; a tap passes through. */
fun Modifier.bloomOnLongPress(action: () -> Unit): Modifier = composed {
  val tick = rememberLongPressTick()
  val run by androidx.compose.runtime.rememberUpdatedState(action)
  pointerInput(Unit) {
    detectTapGestures(onLongPress = {
      tick()
      run()
    })
  }
}

/**
 * `.onTap { point in … }`: a single tap on the view, given where it went down (dp, from the view's top left corner): a live screenshot
 * whose taps are clicks at the same point, a map. Compose's `detectTapGestures(onTap)`, which a child that takes the tap (a button)
 * keeps for itself; the view is no button (an action is `.onPress`).
 */
fun Modifier.bloomOnTap(action: (Pair<Double, Double>) -> Unit): Modifier = composed {
  val run by androidx.compose.runtime.rememberUpdatedState(action)
  pointerInput(Unit) {
    detectTapGestures(onTap = { at -> run(Pair((at.x / density).toDouble(), (at.y / density).toDouble())) })
  }
}

/** `.onDoubleTap { }` on a view with no `.onPress`: the double tap alone; a single tap passes through. */
fun Modifier.bloomOnDoubleTap(action: () -> Unit): Modifier = composed {
  val run by androidx.compose.runtime.rememberUpdatedState(action)
  pointerInput(Unit) { detectTapGestures(onDoubleTap = { run() }) }
}

/**
 * `.onDoubleTap { point in … }` on a view with no `.onPress`: the double tap alone, given where its second tap went down (dp, from the
 * view's top leading corner: a heart drawn where a reel was liked); a single tap passes through.
 */
fun Modifier.bloomOnDoubleTapAt(action: (Pair<Double, Double>) -> Unit): Modifier = composed {
  val run by androidx.compose.runtime.rememberUpdatedState(action)
  pointerInput(Unit) {
    detectTapGestures(onDoubleTap = { at -> run(Pair((at.x / density).toDouble(), (at.y / density).toDouble())) })
  }
}

/** `.zIndex(n)`: the view's place in its siblings' drawing order (higher over lower). */
fun Modifier.bloomZIndex(value: Long): Modifier = zIndex(value.toFloat())
fun Modifier.bloomZIndex(value: Double): Modifier = zIndex(value.toFloat())

/**
 * `.safeAreaPadding(.bottom)`: the view's [edge] (`all`, `top`, `bottom`, `horizontal`, `vertical`, `left`, `right`) keeps clear of the
 * system bars and the display's cutout, as the web's `env(safe-area-inset-*)` does: a camera's controls above the gesture bar.
 */
fun Modifier.bloomSafeAreaPadding(edge: String): Modifier = composed {
  val sides = when (edge) {
    "top" -> WindowInsetsSides.Top
    "bottom" -> WindowInsetsSides.Bottom
    "horizontal" -> WindowInsetsSides.Horizontal
    "vertical" -> WindowInsetsSides.Vertical
    "left" -> WindowInsetsSides.Left
    "right" -> WindowInsetsSides.Right
    else -> WindowInsetsSides.Vertical + WindowInsetsSides.Horizontal
  }
  Modifier.windowInsetsPadding(bloomSafeDrawing.only(sides))
}

/**
 * `.safeAreaPadding(.bottom, .content)`: the content's safe area, SwiftUI's: the device's and the room the screen's chrome
 * keeps over the content ([LocalChromeInsets]: the top toolbar's band at the top; at the foot the app's tab bar, the bottom toolbar and the
 * content's clearance), whichever is larger. A view over full-bleed media (a reel's author, caption and actions) stays clear of the bars the
 * media runs under. The foot is read when the view is laid out (the bottom toolbar's height is known then), never while composing.
 */
fun Modifier.bloomSafeAreaPadding(edge: String, source: String): Modifier = if (source != "content") bloomSafeAreaPadding(edge) else composed {
  val chrome = LocalChromeInsets.current
  val safe = bloomSafeDrawing
  val top = edge == "top" || edge == "vertical" || edge == "all"
  val bottom = edge == "bottom" || edge == "vertical" || edge == "all"
  val across = when (edge) {
    "horizontal", "all" -> WindowInsetsSides.Horizontal
    "left" -> WindowInsetsSides.Left
    "right" -> WindowInsetsSides.Right
    else -> null
  }
  (if (across != null) Modifier.windowInsetsPadding(safe.only(across)) else Modifier).layout { measurable, constraints ->
    val t = if (top) maxOf(safe.getTop(this), chrome.top.roundToPx() + chrome.topReservePx()) else 0
    val b = if (bottom) maxOf(safe.getBottom(this), chrome.footPx(this)) else 0
    val room = t + b
    val placeable = measurable.measure(
      constraints.copy(
        minHeight = (constraints.minHeight - room).coerceAtLeast(0),
        maxHeight = if (constraints.hasBoundedHeight) (constraints.maxHeight - room).coerceAtLeast(0) else constraints.maxHeight,
      ),
    )
    layout(placeable.width, constraints.constrainHeight(placeable.height + t + b)) { placeable.placeRelative(0, t) }
  }
}

/** Bloom's inherited `.disabled()`: a subtree's controls stop taking input. */
val LocalDisabled = androidx.compose.runtime.compositionLocalOf { false }

/** Window insets already consumed by a row outside the application content. The environment
 * reads raw platform insets, while layout modifiers track consumption through the layout tree. */
internal val LocalAppConsumedInsets = androidx.compose.runtime.compositionLocalOf { WindowInsets(0, 0, 0, 0) }

/** The built-in environment values (`@Environment(\.disabled)`). */
object Environment {
  val disabled: Boolean
    @androidx.compose.runtime.Composable get() = LocalDisabled.current

  /**
   * `@Environment(\.scrollToTop)`: the screen's page back at its very top, animated, its header and tabs above the first row included: the
   * one request the tab pressed again makes before its reselect ([TabScrollTargets.toTop]). Nothing at the top, nor outside a tab's page;
   * it says whether the page was away from its top.
   */
  val scrollToTop: () -> Boolean
    @androidx.compose.runtime.Composable get() {
      val page = LocalTabScroll.current
      val scope = androidx.compose.runtime.rememberCoroutineScope()
      return remember(page, scope) {
        {
          // Whether the page was away from its top, known now; the scroll there runs on.
          val away = page != null && page.top && !page.atTop()
          if (away) scope.launch { page!!.toTop() }
          away
        }
      }
    }

  /**
   * `@Environment(\.scrollTo)`: the sibling of [scrollToTop]: the list of the screen the view is in that holds the row `id` taken to that row
   * ([TabScrollTargets.toRow]), animated (at once with the system's animations off), drawn yet or not. It says whether a list holds that row now;
   * `false`: none does (outside a stack's screen, or its rows have not arrived), nothing moves and nothing is kept for later.
   */
  val scrollTo: (String) -> Boolean
    @androidx.compose.runtime.Composable get() {
      val page = LocalTabScroll.current
      val scope = androidx.compose.runtime.rememberCoroutineScope()
      return remember(page, scope) {
        { id ->
          // Whether a list holds the row, known now; the scroll there runs on.
          val list = page?.holding(id)
          if (list != null) scope.launch { list.toRow(id) }
          list != null
        }
      }
    }

  /**
   * `@Environment(\.accessibilityReduceMotion)`: the person turned the system's animations off (Settings, Accessibility, Remove
   * animations: the animator duration scale at 0), as the runtime's own motion reads it. Read again as the view is drawn.
   */
  val accessibilityReduceMotion: Boolean
    @androidx.compose.runtime.Composable get() = !android.animation.ValueAnimator.areAnimatorsEnabled()

  /**
   * `@Environment(\.colorScheme)`: the scheme the view is drawn in, the nearest `ColorScope` that names one (the app's root takes
   * `Appearance`'s choice there), else the system's (`isSystemInDarkTheme`, the configuration's night mode), as the palette reads it.
   * Read again as the view is drawn.
   */
  val colorScheme: ColorScopeMode
    @androidx.compose.runtime.Composable get() {
      val dark = if (LocalPalette.current == null) androidx.compose.foundation.isSystemInDarkTheme() else LocalDark.current
      return if (dark) ColorScopeMode.dark else ColorScopeMode.light
    }

  /**
   * `@Environment(\.locale)`'s identifier (BCP 47): the app's preferred locale, else the device's
   * (the Localization runtime's, snapshot state). The configuration is read too, so a change of
   * the device's locale draws the view again.
   */
  val localeIdentifier: String
    @androidx.compose.runtime.Composable get() {
      androidx.compose.ui.platform.LocalConfiguration.current
      return so.oxy.bloom.std.useLocaleIdentifier()
    }

  /**
   * The window's width in dp (the configuration's), what a `.when(.lg) { … }` variant compares to its breakpoint (the
   * web's min-width media query at the same rung). Read in composition, so a rotation or a resize draws it again.
   */
  val windowWidthDp: Int
    @androidx.compose.runtime.Composable get() = androidx.compose.ui.platform.LocalConfiguration.current.screenWidthDp

  /**
   * `@Environment(\.contentInsets)`: the room a full-bleed view keeps clear, in points: the
   * window's safe area plus the resting chrome the screen draws over its content (its top toolbar's band,
   * the stack's bottom bar with its gap, [LocalChromeInsets]). Outside a screen, the safe area.
   * The keyboard is not in it.
   */
  val contentInsets: SafeAreaPoints
    @androidx.compose.runtime.Composable get() {
      val safe = safeArea
      val chrome = LocalChromeInsets.current
      return SafeAreaPoints(
        top = safe.top + (chrome.top - chrome.status).value.toDouble(),
        leading = safe.leading,
        // The bar's footprint already holds the navigation bar's inset.
        bottom = maxOf(safe.bottom, with(androidx.compose.ui.platform.LocalDensity.current) { chrome.footPx(this).toDp().value.toDouble() }),
        trailing = safe.trailing,
      )
    }

  /**
   * `@Environment(\.safeAreaInsets)`: the window's safe area (`WindowInsets.safeDrawing`: bars,
   * cutout, keyboard) in points (dp), leading and trailing by the layout direction.
   *
   * It is read when the getter runs, while the view composes, and the keyboard is in it: a view that reads it recomposes on every frame
   * of the keyboard's rise (what it asks for: its own values move with the keyboard). A view that only needs the room the chrome keeps
   * clear, which has no keyboard in it and changes with the screen, reads `contentInsets`; one that places something by the keyboard
   * reads [safeAreaReader] where it places it (a layout or draw block), and nothing recomposes.
   */
  val safeArea: SafeAreaPoints
    @androidx.compose.runtime.Composable get() {
      val density = androidx.compose.ui.platform.LocalDensity.current
      val direction = androidx.compose.ui.platform.LocalLayoutDirection.current
      val insets = bloomSafeDrawing.exclude(LocalAppConsumedInsets.current)
      val left = insets.getLeft(density, direction) / density.density.toDouble()
      val right = insets.getRight(density, direction) / density.density.toDouble()
      val rtl = direction == androidx.compose.ui.unit.LayoutDirection.Rtl
      return SafeAreaPoints(
        top = insets.getTop(density) / density.density.toDouble(),
        leading = if (rtl) right else left,
        bottom = insets.getBottom(density) / density.density.toDouble(),
        trailing = if (rtl) left else right,
      )
    }

  /**
   * The same safe area as [safeArea], read lazily: the insets are read each time a property is asked for, so asked for in a layout or draw
   * block (`Modifier.layout { … reader.bottom … }`, `graphicsLayer { … }`) the reader tracks the keyboard frame by frame without the view
   * recomposing. Asked for while composing it is [safeArea]: the same values, the same recompositions.
   */
  val safeAreaReader: SafeAreaReader
    @androidx.compose.runtime.Composable get() = SafeAreaReader(
      WindowInsets.safeDrawing.exclude(LocalAppConsumedInsets.current),
      androidx.compose.ui.platform.LocalDensity.current,
      androidx.compose.ui.platform.LocalLayoutDirection.current,
    )

  /**
   * `@Environment(\.pathname)`: the path of the route in front (`/`, `/post/42`); `/` outside a navigator. In a `NavigationStack`, its route in front
   * (another tab of a screen, `@tab`, included), else the host's navigator's, else the page's stack's: a root layout around its
   * `NavigationStack` (a TV's rail) reads where the stack is.
   */
  val pathname: String
    @androidx.compose.runtime.Composable get() =
      LocalStackNavigator.current?.let { pathnameOf(it.frontPath()) }
        ?: LocalNavigator.current.takeUnless { it.isNone }?.pathname
        ?: Navigation.page?.let { pathnameOf(it.frontPath()) }
        ?: "/"

  /** A view in either a joined or separated `ButtonGroup`. */
  val isInButtonGroup: Boolean
    @androidx.compose.runtime.Composable get() = LocalButtonGroup.current || LocalSeparatedButtonGroup.current

  /** The size the enclosing control group or stack supplies. */
  val controlSize: ControlSize
    @androidx.compose.runtime.Composable get() = LocalBloomControlSize.current ?: ControlSize.md

  /** `Redirect(to:)`'s navigator: the one the view is drawn in (a no-op one outside any). */
  val navigator: BloomNavigator
    @androidx.compose.runtime.Composable get() = LocalNavigator.current

  /** `@Environment(\.openURL)`'s opener: whether an app took the link (`false`: none could). */
  val openUri: (String) -> Boolean
    @androidx.compose.runtime.Composable get() {
      val handler = androidx.compose.ui.platform.LocalUriHandler.current
      return { href -> runCatching { handler.openUri(href) }.isSuccess }
    }
}

/** The safe area's insets in points, the std's `EdgeInsets`' fields. */
class SafeAreaPoints(val top: Double, val leading: Double, val bottom: Double, val trailing: Double)

/** [Environment.safeAreaReader]: the safe area's insets in points, each read from the window's insets when it is asked for. */
class SafeAreaReader(
  private val insets: WindowInsets,
  private val density: androidx.compose.ui.unit.Density,
  private val direction: androidx.compose.ui.unit.LayoutDirection,
) {
  private val rtl get() = direction == androidx.compose.ui.unit.LayoutDirection.Rtl
  private val unit get() = density.density.toDouble()
  val top: Double get() = insets.getTop(density) / unit
  val bottom: Double get() = insets.getBottom(density) / unit
  val leading: Double get() = (if (rtl) insets.getRight(density, direction) else insets.getLeft(density, direction)) / unit
  val trailing: Double get() = (if (rtl) insets.getLeft(density, direction) else insets.getRight(density, direction)) / unit

  /** The values as of now, as [Environment.safeArea] gives them. */
  fun now() = SafeAreaPoints(top, leading, bottom, trailing)
}

/**
 * `@Environment(\.openURL)` (SwiftUI's `OpenURLAction`): called with a URL, and optionally a
 * completion told whether anything could open it. `href` reads the std's `URL` as text.
 */
class BloomOpenURL<U>(private val open: (String) -> Boolean, private val href: (U) -> String) : (U) -> Unit {
  /** `openURL(url)`: as a value it is the `(URL) -> Void` a view's closure parameter takes. */
  override operator fun invoke(url: U) {
    open(href(url))
  }

  /** `openURL(url) { accepted in … }`. */
  operator fun invoke(url: U, completion: (Boolean) -> Unit) {
    completion(open(href(url)))
  }
}

/** The scroll a view is in, in px from its top, read where it is drawn; `null` outside one. */
fun interface ScrollOffset {
  fun px(): Float?
}

/** The nearest enclosing ScrollView or VirtualList's vertical offset, for `.scrollLinked`. */
val LocalScrollOffset = androidx.compose.runtime.staticCompositionLocalOf<ScrollOffset> { ScrollOffset { null } }

/**
 * Keep the starts of the measured rows in the top toolbar's scroll range. A short header or several
 * short rows can leave the viewport before the edge is fully opaque. LazyListState alone forgets
 * their heights. Beyond that range an unknown distance is enough for the toolbar and scroll links.
 */
internal fun listScrollOffset(state: androidx.compose.foundation.lazy.LazyListState, density: androidx.compose.ui.unit.Density): ScrollOffset {
  val range = with(density) { STACK_EDGE_SCROLL.dp.toPx() }
  val starts = arrayListOf(0)
  return ScrollOffset {
    val first = state.firstVisibleItemIndex
    val start = starts.getOrNull(first) ?: return@ScrollOffset Float.MAX_VALUE
    val layout = state.layoutInfo
    var next = start
    var index = first
    for (item in layout.visibleItemsInfo) {
      if (item.index < first) continue // A sticky row held above the visible rows.
      if (item.index != index) break
      next += item.size + layout.mainAxisItemSpacing
      if (next >= range) break
      index++
      if (index == starts.size) starts.add(next) else starts[index] = next
    }
    while (starts.lastIndex > index) starts.removeAt(starts.lastIndex)
    (start + state.firstVisibleItemScrollOffset).toFloat()
  }
}

/** Where a view scales about (`.scrollLinked(anchor:)`, the spec's `anchor`): leading is left. */
enum class Anchor(val origin: androidx.compose.ui.graphics.TransformOrigin) {
  center(androidx.compose.ui.graphics.TransformOrigin(0.5f, 0.5f)),
  top(androidx.compose.ui.graphics.TransformOrigin(0.5f, 0f)),
  bottom(androidx.compose.ui.graphics.TransformOrigin(0.5f, 1f)),
  leading(androidx.compose.ui.graphics.TransformOrigin(0f, 0.5f)),
  trailing(androidx.compose.ui.graphics.TransformOrigin(1f, 0.5f)),
  topLeading(androidx.compose.ui.graphics.TransformOrigin(0f, 0f)),
  topTrailing(androidx.compose.ui.graphics.TransformOrigin(1f, 0f)),
  bottomLeading(androidx.compose.ui.graphics.TransformOrigin(0f, 1f)),
  bottomTrailing(androidx.compose.ui.graphics.TransformOrigin(1f, 1f)),
}

/**
 * `.scrollLinked(over: 0...170, scale: 0.45, y: 16)`: the view drawn scaled, moved and faded as
 * its scroll goes through `over` (points), linearly from the identity at the range's start to these
 * values at its end, clamped outside it (an empty range is a step); the identity outside a
 * scroll. Its own layer, so a scale or opacity the chain also sets multiplies with it. Read in the view's draw
 * layer, so a scroll redraws it without composing or laying out anything (Reanimated's
 * `interpolate(…, CLAMP)` over Bloom's `useScrollOffset` on React Native).
 */
fun Modifier.bloomScrollLinked(
  over: ClosedRange<*>,
  scale: Double? = null,
  x: Double? = null,
  y: Double? = null,
  opacity: Double? = null,
  anchor: Anchor = Anchor.center,
): Modifier = composed {
  val scroll = LocalScrollOffset.current
  val from = (over.start as Number).toFloat()
  val to = (over.endInclusive as Number).toFloat()
  graphicsLayer {
    val px = scroll.px()
    // Progress through the range; an empty range is a step at its bound.
    val t = when {
      px == null -> 0f
      to <= from -> if (px / density >= from) 1f else 0f
      else -> ((px / density - from) / (to - from)).coerceIn(0f, 1f)
    }
    if (scale != null) {
      val s = 1f + (scale.toFloat() - 1f) * t
      scaleX = s
      scaleY = s
    }
    if (x != null) translationX = x.toFloat() * t * density
    if (y != null) translationY = y.toFloat() * t * density
    if (opacity != null) alpha = 1f + (opacity.toFloat() - 1f) * t
    transformOrigin = anchor.origin
  }
}

/**
 * `.cutout(diameter: 90, x: 61, y: 170, over: 0...120, scale: 0.45, dy: 16)`, `.cutout(width: 36, height: 21, corner: 6, …)`: a
 * circle `diameter` across, or a box `width` by `height` rounded `corner` (half its shorter side without one: a capsule), cleared
 * out of the view, its background included, so what is behind the view shows through (a real gap round an avatar or a badge, never
 * one painted in a fill): its centre `x`, `y` points from the view's top leading corner, the view's centre where either is null,
 * and it may reach past the view's edges; with no size, nothing. With `over`, the hole follows a view's
 * `.scrollLinked(over:scale:x:y:)` about its centre (the same progress `bloomScrollLinked` reads: linear, clamped, a step for an
 * empty range), read in the draw, so a scroll redraws the view without composing it. The view draws in its own offscreen layer
 * and the hole is drawn last with `BlendMode.Clear`.
 */
fun Modifier.bloomCutout(
  diameter: Double? = null,
  width: Double? = null,
  height: Double? = null,
  corner: Double? = null,
  x: Double? = null,
  y: Double? = null,
  over: ClosedRange<*>? = null,
  scale: Double? = null,
  dx: Double? = null,
  dy: Double? = null,
): Modifier = composed {
  val scroll = LocalScrollOffset.current
  val rtl = LocalLayoutDirection.current == LayoutDirection.Rtl
  this
    .graphicsLayer(compositingStrategy = androidx.compose.ui.graphics.CompositingStrategy.Offscreen)
    .drawWithContent {
      drawContent()
      val t = if (over == null) {
        0f
      } else {
        val from = (over.start as Number).toFloat()
        val to = (over.endInclusive as Number).toFloat()
        val px = scroll.px()
        when {
          px == null -> 0f
          to <= from -> if (px / density >= from) 1f else 0f
          else -> ((px / density - from) / (to - from)).coerceIn(0f, 1f)
        }
      }
      val grown = 1f + ((scale ?: 1.0).toFloat() - 1f) * t
      val w = ((width ?: diameter) ?: 0.0).toFloat() * density * grown
      val h = ((height ?: diameter) ?: 0.0).toFloat() * density * grown
      val round = if (corner == null) minOf(w, h) / 2f else minOf(corner.toFloat() * density * grown, minOf(w, h) / 2f)
      val lead = if (x == null) size.width / 2f else x.toFloat() * density
      val moveX = (dx ?: 0.0).toFloat() * t * density
      val cx = if (rtl) size.width - lead - moveX else lead + moveX
      val cy = (if (y == null) size.height / 2f else y.toFloat() * density) + (dy ?: 0.0).toFloat() * t * density
      if (w > 0f && h > 0f) {
        drawRoundRect(
          color = Color.Black,
          topLeft = Offset(cx - w / 2f, cy - h / 2f),
          size = Size(w, h),
          cornerRadius = androidx.compose.ui.geometry.CornerRadius(round, round),
          blendMode = androidx.compose.ui.graphics.BlendMode.Clear,
        )
      }
    }
}

/**
 * `.disabled(v)`: the view takes no input and is drawn at Bloom's disabled opacity
 * (`DISABLED_OPACITY`, 0.5); its semantics say disabled.
 */
fun Modifier.bloomDisabled(disabled: Boolean): Modifier =
  if (!disabled) {
    this
  } else {
    this.alpha(0.5f)
      .semantics { this.disabled() }
      .pointerInput(Unit) {
        awaitPointerEventScope {
          while (true) {
            awaitPointerEvent(androidx.compose.ui.input.pointer.PointerEventPass.Initial).changes.forEach { it.consume() }
          }
        }
      }
  }

/** `.padding(n)` of an `Int` the view computes as it renders: points. */
fun Modifier.bloomPadding(value: Long): Modifier = bloomPadding(value.toInt().dp)

/**
 * The width a layout that fills its room lays out at: the parent's bound when it has one, else [content] (what its children need, at
 * least the parent's minimum). A width is unbounded in a row that scrolls and in every intrinsic query (`IntrinsicSize`, a `FlowRow`,
 * a parent that asks its children's widths before it measures them), and `layout()` throws for `Constraints.Infinity`: a group of
 * buttons that laid out at `constraints.maxHeight` closed Mention 2.3.0 on every profile with one. Never pass `constraints.maxWidth`
 * or `constraints.maxHeight` to `layout()` or `Constraints.fixed()` unchecked; `native_layout_bounds.rs` keeps it so.
 */
internal fun Constraints.fillWidth(content: Int = 0): Int = if (hasBoundedWidth) maxWidth else content.coerceAtLeast(minWidth)

/** The height a layout that fills its room lays out at: the bound when there is one, else [content] (see [fillWidth]). */
internal fun Constraints.fillHeight(content: Int = 0): Int = if (hasBoundedHeight) maxHeight else content.coerceAtLeast(minHeight)

/**
 * The view takes at most [fraction] of the width its parent gives it, plus [extra] (never more than the parent's): a bubble's four fifths,
 * a message's half. One layout modifier that reads the incoming constraints in the pass that measures the view. A `BoxWithConstraints`
 * reading `maxWidth` for the same would start a subcomposition for each use, and a chat has one per message.
 */
internal fun Modifier.widthFraction(fraction: Float, extra: Dp = 0.dp): Modifier = layout { measurable, constraints ->
  val cap = if (constraints.hasBoundedWidth) {
    (constraints.maxWidth * fraction + extra.roundToPx()).toInt().coerceIn(0, constraints.maxWidth)
  } else {
    constraints.maxWidth
  }
  val placeable = measurable.measure(constraints.copy(minWidth = minOf(constraints.minWidth, cap), maxWidth = cap))
  layout(placeable.width, placeable.height) { placeable.place(0, 0) }
}

/** What `.when(.hovered)` and `.when(.focused)` read of a view: a pointer over it, a key's focus on it. */
@androidx.compose.runtime.Stable
class BloomViewState internal constructor(
  hovered: androidx.compose.runtime.State<Boolean>,
  focused: androidx.compose.runtime.State<Boolean>,
) {
  val hovered: Boolean by hovered
  val focused: Boolean by focused
}

/**
 * `.when(.hovered) { v in v.background(.popover) }`, `.when(.focused) { v in v.ring(.primary) }`: the view's [chain] reads
 * [BloomViewState], and its variants hold while the state does, each in its place in the chain as a `Bool`'s variant is.
 * The state is followed outside the chain, so a press inside it (its focus target) is the focus it sees.
 */
fun Modifier.bloomViewStates(
  hovered: Boolean = false,
  focused: Boolean = false,
  chain: @androidx.compose.runtime.Composable (BloomViewState) -> Modifier,
): Modifier = composed {
  val source = remember { androidx.compose.foundation.interaction.MutableInteractionSource() }
  val isHovered = source.collectIsHoveredAsState()
  val isFocused = remember { androidx.compose.runtime.mutableStateOf(false) }
  val state = remember { BloomViewState(isHovered, isFocused) }
  (if (hovered) Modifier.hoverable(source) else Modifier)
    .then(if (focused) Modifier.onFocusChanged { isFocused.value = it.isFocused } else Modifier)
    .then(chain(state))
}

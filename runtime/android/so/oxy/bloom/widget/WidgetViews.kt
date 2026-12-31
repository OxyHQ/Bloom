// BloomUI's widget subset over Jetpack Glance (docs/home-screen-widgets.mdx).
//
// A view of an app's `Widgets` module (`widgets/`) is emitted by the same Kotlin backend as every other view: the
// calls below are the ones it writes (`VStack(spacing = Space.sm, modifier = Modifier.bloomPadding(Space.md)) { … }`),
// with Glance's composables and `GlanceModifier` behind them instead of Compose's. The file imports this package in
// place of `so.oxy.bloom.ui`'s nodes, and only the subset `bloom_lang::widgets` allows can reach it.
//
// Glance draws `RemoteViews`: nothing is measured, nothing animates, a stack has no gap and a colour follows the
// wallpaper and the dark scheme by a day/night pair the launcher resolves. So a stack's spacing is a `Spacer` between
// its children (the children count themselves through `LocalWidgetGap`, inside a composition that is drawn afresh
// for each entry, size and tick), and a colour is a role of the widget's palette (`Colors`).
@file:Suppress("unused", "FunctionName")

package so.oxy.bloom.widget

import android.graphics.Bitmap
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.compositionLocalOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.text.TextStyle as ComposeTextStyle
import androidx.compose.ui.text.font.FontWeight as ComposeFontWeight
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.glance.ColorFilter
import androidx.glance.GlanceModifier
import androidx.glance.ImageProvider
import androidx.glance.LocalContext
import androidx.glance.action.clickable
import androidx.glance.appwidget.action.actionStartActivity
import androidx.glance.appwidget.components.FilledButton
import androidx.glance.appwidget.cornerRadius
import androidx.glance.background
import androidx.glance.layout.Alignment
import androidx.glance.layout.Box
import androidx.glance.layout.Column
import androidx.glance.layout.ColumnScope
import androidx.glance.layout.ContentScale
import androidx.glance.layout.Row
import androidx.glance.layout.RowScope
import androidx.glance.layout.Spacer
import androidx.glance.layout.fillMaxHeight
import androidx.glance.layout.fillMaxWidth
import androidx.glance.layout.height
import androidx.glance.layout.padding
import androidx.glance.layout.width
import androidx.glance.semantics.contentDescription
import androidx.glance.semantics.semantics
import androidx.glance.text.FontWeight
import androidx.glance.text.TextAlign
import androidx.glance.unit.ColorProvider
import so.oxy.bloom.ui.Align
import so.oxy.bloom.ui.ContentFit
import so.oxy.bloom.ui.Edge
import so.oxy.bloom.ui.HAlign
import so.oxy.bloom.ui.Justify
import so.oxy.bloom.ui.LengthFraction
import so.oxy.bloom.ui.TextAlignment
import so.oxy.bloom.ui.VAlign

/** A widget's modifier: the emitted `modifier: Modifier = Modifier` is Glance's. */
typealias Modifier = GlanceModifier

// ── The gap between a stack's children ──────────────────────────────────────────────────────────────────────────

/** The stack a node is drawn in, counting its children so each after the first is drawn after the stack's gap. */
class WidgetGap(val horizontal: Boolean, val gap: Dp, val grow: GlanceModifier) {
  var drawn: Boolean = false
}

val LocalWidgetGap = compositionLocalOf<WidgetGap?> { null }

/**
 * Before each node: the gap, unless the node is its stack's first. Decided once per node (`remember`), so a node that
 * draws again on its own (a picture that has arrived) keeps the answer it had.
 */
@Composable
internal fun StackGap() {
  val stack = LocalWidgetGap.current ?: return
  val after = remember(stack) {
    val before = stack.drawn
    stack.drawn = true
    before
  }
  if (after && stack.gap > 0.dp) {
    Spacer(if (stack.horizontal) GlanceModifier.width(stack.gap) else GlanceModifier.height(stack.gap))
  }
}

/** The colour a stack's text and pictures are drawn in unless they name their own (`.foreground` on a stack). */
val LocalWidgetForeground = staticCompositionLocalOf<ColorProvider?> { null }

// ── The scopes: `.grow()` is the stack's weight ─────────────────────────────────────────────────────────────────

/** A separate view has no lexical RowScope or ColumnScope. Its root grows
 * along the axis of the stack that draws it, if any. */
@Composable
fun GlanceModifier.bloomGrow(): GlanceModifier = then(LocalWidgetGap.current?.grow ?: GlanceModifier)

/** A row's children: `.grow()` (`Modifier.weight(1f)`) takes the row's slack. */
class WidgetRowScope(private val row: RowScope) {
  fun GlanceModifier.weight(weight: Float, fill: Boolean = true): GlanceModifier = with(row) { this@weight.defaultWeight() }
}

/** A column's children: `.grow()` takes the column's slack. */
class WidgetColumnScope(private val column: ColumnScope) {
  fun GlanceModifier.weight(weight: Float, fill: Boolean = true): GlanceModifier = with(column) { this@weight.defaultWeight() }
}

// ── The nodes ───────────────────────────────────────────────────────────────────────────────────────────────────

@Composable
fun VStack(
  alignment: HAlign = HAlign.leading,
  spacing: Dp = 0.dp,
  foreground: ColorProvider? = null,
  justify: Justify = Justify.start,
  modifier: GlanceModifier = GlanceModifier,
  fitContent: Boolean = false,
  content: @Composable WidgetColumnScope.() -> Unit,
) {
  StackGap()
  Column(
    modifier = modifier,
    horizontalAlignment = horizontalOf(alignment),
    verticalAlignment = when (justify) {
      Justify.center -> Alignment.Vertical.CenterVertically
      Justify.end -> Alignment.Vertical.Bottom
      else -> Alignment.Vertical.Top
    },
  ) {
    val scope = WidgetColumnScope(this)
    Stacked(WidgetGap(horizontal = false, gap = spacing, grow = GlanceModifier.defaultWeight()), foreground) { scope.content() }
  }
}

@Composable
fun HStack(
  alignment: VAlign = VAlign.center,
  spacing: Dp = 0.dp,
  foreground: ColorProvider? = null,
  justify: Justify = Justify.start,
  modifier: GlanceModifier = GlanceModifier,
  content: @Composable WidgetRowScope.() -> Unit,
) {
  StackGap()
  Row(
    modifier = modifier,
    horizontalAlignment = when (justify) {
      Justify.center -> Alignment.Horizontal.CenterHorizontally
      Justify.end -> Alignment.Horizontal.End
      else -> Alignment.Horizontal.Start
    },
    verticalAlignment = verticalOf(alignment),
  ) {
    val scope = WidgetRowScope(this)
    Stacked(WidgetGap(horizontal = true, gap = spacing, grow = GlanceModifier.defaultWeight()), foreground) { scope.content() }
  }
}

@Composable
fun ZStack(
  alignment: Align = Align.center,
  modifier: GlanceModifier = GlanceModifier,
  foreground: ColorProvider? = null,
  content: @Composable () -> Unit,
) {
  StackGap()
  Box(modifier = modifier, contentAlignment = boxAlignmentOf(alignment)) {
    // Layers have no gap between them.
    Stacked(null, foreground, content)
  }
}

@Composable
private fun Stacked(gap: WidgetGap?, foreground: ColorProvider?, content: @Composable () -> Unit) {
  val ink = foreground ?: LocalWidgetForeground.current
  CompositionLocalProvider(LocalWidgetGap provides gap, LocalWidgetForeground provides ink) { content() }
}

/** The size Bloom draws a text at when it names none (`Font.body`). */
private val BODY = 15.sp

@Composable
fun Text(
  text: String,
  font: ComposeTextStyle? = null,
  weight: ComposeFontWeight? = null,
  foreground: ColorProvider? = null,
  lines: Long? = null,
  textAlign: TextAlignment? = null,
  link: String? = null,
  modifier: GlanceModifier = GlanceModifier,
) {
  StackGap()
  val size = font?.fontSize?.takeIf { it.isSp } ?: BODY
  val heavy = weight ?: font?.fontWeight
  androidx.glance.text.Text(
    text = text,
    modifier = linked(modifier, link),
    style = androidx.glance.text.TextStyle(
      color = foreground ?: LocalWidgetForeground.current ?: Colors.foreground,
      fontSize = size,
      fontWeight = when {
        heavy == null -> FontWeight.Normal
        heavy.weight >= 600 -> FontWeight.Bold
        heavy.weight >= 500 -> FontWeight.Medium
        else -> FontWeight.Normal
      },
      textAlign = when (textAlign) {
        TextAlignment.center -> TextAlign.Center
        TextAlignment.end, TextAlignment.right -> TextAlign.End
        TextAlignment.start, TextAlignment.left -> TextAlign.Start
        else -> null
      },
    ),
    maxLines = lines?.toInt()?.coerceAtLeast(1) ?: Int.MAX_VALUE,
  )
}

/**
 * A picture: a resource the app packs (`Image("brand")`, `App(resources:)`), or an image's https address, read into the
 * widget's cache the first time it is drawn and drawn again from there. A picture that is not there yet keeps its frame.
 */
@Composable
fun Image(
  source: String,
  foreground: ColorProvider? = null,
  contentFit: ContentFit = ContentFit.cover,
  alt: String? = null,
  modifier: GlanceModifier = GlanceModifier,
) {
  StackGap()
  val bitmap: Bitmap? = rememberWidgetBitmap(LocalContext.current, source)
  if (bitmap == null) {
    Box(modifier = modifier) {}
    return
  }
  androidx.glance.Image(
    provider = ImageProvider(bitmap),
    contentDescription = alt,
    modifier = modifier,
    contentScale = when (contentFit) {
      ContentFit.contain, ContentFit.scaleDown, ContentFit.none -> ContentScale.Fit
      ContentFit.fill -> ContentScale.FillBounds
      else -> ContentScale.Crop
    },
    colorFilter = foreground?.let { ColorFilter.tint(it) },
  )
}

/** A button: its title, opening `link` (`Button(title).link(url)`) — the Material button of the widget's palette. */
@Composable
fun Button(
  label: String,
  link: String? = null,
  modifier: GlanceModifier = GlanceModifier,
) {
  StackGap()
  val context = LocalContext.current
  FilledButton(
    text = label,
    onClick = actionStartActivity(openInApp(context, link ?: "")),
    modifier = modifier,
    maxLines = 1,
  )
}

// ── The modifiers ───────────────────────────────────────────────────────────────────────────────────────────────

fun GlanceModifier.bloomPadding(value: Dp): GlanceModifier = padding(value)

fun GlanceModifier.bloomPadding(value: Double): GlanceModifier = padding(value.dp)

fun GlanceModifier.bloomPadding(value: Long): GlanceModifier = padding(value.toInt().dp)

fun GlanceModifier.bloomPadding(edge: Edge, value: Dp): GlanceModifier = when (edge) {
  Edge.all -> padding(value)
  Edge.horizontal -> padding(horizontal = value)
  Edge.vertical -> padding(vertical = value)
  Edge.top -> padding(top = value)
  Edge.bottom -> padding(bottom = value)
  Edge.leading -> padding(start = value)
  Edge.trailing -> padding(end = value)
}

fun GlanceModifier.bloomPadding(edge: Edge, value: Double): GlanceModifier = bloomPadding(edge, value.dp)

/** A length: a `Dp` (`.full` fills the stack, `.auto` is the content's), a number of dp; a fraction is the content's. */
private fun lengthOf(value: Any?): Dp? = when (value) {
  null, is LengthFraction -> null
  is Dp -> value
  is Number -> value.toDouble().dp
  else -> null
}

fun GlanceModifier.bloomFrame(
  width: Any? = null,
  height: Any? = null,
  minWidth: Any? = null,
  maxWidth: Any? = null,
  minHeight: Any? = null,
  maxHeight: Any? = null,
): GlanceModifier {
  var out = this
  val w = lengthOf(width) ?: lengthOf(maxWidth)?.takeIf { it == Dp.Infinity }
  val h = lengthOf(height) ?: lengthOf(maxHeight)?.takeIf { it == Dp.Infinity }
  when {
    w == null || w == Dp.Unspecified -> {}
    w == Dp.Infinity -> out = out.fillMaxWidth()
    else -> out = out.width(w)
  }
  when {
    h == null || h == Dp.Unspecified -> {}
    h == Dp.Infinity -> out = out.fillMaxHeight()
    else -> out = out.height(h)
  }
  return out
}

/** A fill, under the corner it is drawn with (Android 12+ rounds a widget's views; older ones draw them square). */
fun GlanceModifier.bloomBackground(color: ColorProvider, corner: Dp = 0.dp): GlanceModifier {
  val filled = background(color)
  return if (corner > 0.dp) filled.cornerRadius(corner.coerceAtMost(9999.dp)) else filled
}

fun GlanceModifier.bloomCorner(radius: Dp): GlanceModifier = cornerRadius(radius.coerceAtMost(9999.dp))

/** What a screen reader says for the view, in place of what it holds. */
fun GlanceModifier.bloomLabel(label: String?, group: Boolean = false): GlanceModifier =
  if (label == null) this else semantics { contentDescription = label }

/** A tap opens `href` in the app (its route), never a browser or a chooser. */
fun GlanceModifier.bloomLink(href: String?, announce: Boolean = true): GlanceModifier = this.linkedTo(href)

// ── Helpers ─────────────────────────────────────────────────────────────────────────────────────────────────────

@Composable
private fun linked(modifier: GlanceModifier, link: String?): GlanceModifier = modifier.linkedTo(link)

private fun GlanceModifier.linkedTo(href: String?): GlanceModifier {
  if (href.isNullOrEmpty()) return this
  val context = BloomWidgets.context ?: return this
  return clickable(actionStartActivity(openInApp(context, href)))
}

private fun horizontalOf(alignment: HAlign): Alignment.Horizontal = when (alignment) {
  HAlign.center -> Alignment.Horizontal.CenterHorizontally
  HAlign.trailing, HAlign.end -> Alignment.Horizontal.End
  else -> Alignment.Horizontal.Start
}

private fun verticalOf(alignment: VAlign): Alignment.Vertical = when (alignment) {
  VAlign.top, VAlign.start -> Alignment.Vertical.Top
  VAlign.bottom, VAlign.end -> Alignment.Vertical.Bottom
  else -> Alignment.Vertical.CenterVertically
}

private fun boxAlignmentOf(alignment: Align): Alignment = when (alignment) {
  Align.center -> Alignment.Center
  Align.top -> Alignment.TopCenter
  Align.bottom -> Alignment.BottomCenter
  Align.leading -> Alignment.CenterStart
  Align.trailing -> Alignment.CenterEnd
  Align.topLeading -> Alignment.TopStart
  Align.topTrailing -> Alignment.TopEnd
  Align.bottomLeading -> Alignment.BottomStart
  Align.bottomTrailing -> Alignment.BottomEnd
}

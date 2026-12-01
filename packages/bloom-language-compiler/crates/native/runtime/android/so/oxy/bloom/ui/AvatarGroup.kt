package so.oxy.bloom.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.text.BasicText
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.layout.Layout
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.PlatformTextStyle
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import kotlin.math.max
import kotlin.math.roundToInt

/**
 * A member of an [AvatarGroup], as Bloom's `AvatarGroupItem` reads one: its avatar (`uri`, a URL),
 * the names it is called by, and its initials. The emitter builds these from the app's own items
 * (`FeedCardFace(id:, uri:)`), by their fields' names.
 */
class AvatarFace(
  val id: String? = null,
  val uri: String? = null,
  val name: String? = null,
  val displayName: String? = null,
  val username: String? = null,
  val initials: String? = null,
)

/** `AvatarGroup.layout`: the facepile (`stack`) or the adjacent row (`row`). */
enum class AvatarGroupLayout { stack, row }

/** `AvatarGroup.overflow`: the `+N` count, or none past `max`. */
enum class AvatarGroupOverflow { count, truncate }

/** The first non-blank of a person's names, trimmed (`firstNonBlank`). */
private fun firstNonBlank(vararg values: String?): String? =
  values.firstNotNullOfOrNull { v -> v?.trim()?.takeIf { it.isNotEmpty() } }

/**
 * `AvatarGroup(items)`: Bloom's facepile (src/avatar-group, `AvatarGroupBase`), its `stack` and
 * `row` layouts. Each member is a [size] circle; in the stack it has a 1 dp ring in [ringColor]
 * (the page's background by default) inside its size, the face `size - 2` across, each member after
 * the first pulled under the one before it by a third of the size, the first on top. The row puts
 * them [spacing] apart (a third of the size by default), with no ring. Past [max] (5) the rest are
 * one `+N` disc, the secondary text colour with white digits at 36% of the size (at least 10),
 * semibold; `+N` counts [total] when it is given. A member with no picture is Avatar's plain disc,
 * or its name's coloured initial with `.initials()`, or its own initials.
 */
@Composable
fun AvatarGroup(
  items: List<AvatarFace>,
  size: Dp = 32.dp,
  layout: AvatarGroupLayout = AvatarGroupLayout.stack,
  max: Long = 5L,
  total: Long? = null,
  spacing: Dp? = null,
  overflow: AvatarGroupOverflow = AvatarGroupOverflow.count,
  initials: Boolean = false,
  ringColor: Color? = null,
  modifier: Modifier = Modifier,
) {
  val row = layout == AvatarGroupLayout.row
  val ring = if (row) 0.dp else 1.dp
  val ringFill = ringColor ?: Colors.background
  val third = (size.value / 3f).roundToInt().dp
  // Each member after the first moves by this: the stack's overlap with both rings absorbed, or
  // the row's gap.
  val step = if (row) (spacing ?: third) else -(third + ring * 2)
  val shown = items.take(max(0L, max).toInt())
  val count = if (overflow == AvatarGroupOverflow.truncate) 0 else max(0, ((total ?: items.size.toLong()) - shown.size).toInt())
  val inner = size - ring * 2
  val cell = Modifier.size(size).clip(CircleShape).let { if (row) it else it.border(ring, ringFill, CircleShape) }
  Layout(
    content = {
      for (item in shown) {
        Box(cell, contentAlignment = Alignment.Center) {
          Avatar(
            item.uri ?: "",
            inner,
            name = if (initials) firstNonBlank(item.displayName, item.name, item.username) else null,
            initials = item.initials,
          )
        }
      }
      if (count > 0) {
        val digits = max(10f, (size.value * 0.36f).roundToInt().toFloat())
        Box(
          cell.background(Colors.muted).semantics { contentDescription = "+$count" },
          contentAlignment = Alignment.Center,
        ) {
          BasicText(
            "+$count",
            style = TextStyle(
              color = Color.White,
              fontSize = digits.sp,
              fontWeight = FontWeight.SemiBold,
              fontFamily = BloomFonts.sans(),
              platformStyle = PlatformTextStyle(includeFontPadding = false),
            ),
            maxLines = 1,
          )
        }
      }
    },
    modifier = modifier,
  ) { measurables, constraints ->
    val placeables = measurables.map { it.measure(constraints.copy(minWidth = 0, minHeight = 0)) }
    val stepPx = step.roundToPx()
    val n = placeables.size
    val width = if (n == 0) 0 else placeables.sumOf { it.width } + stepPx * (n - 1)
    val height = placeables.maxOfOrNull { it.height } ?: 0
    layout(width.coerceIn(constraints.minWidth, constraints.maxWidth), height.coerceIn(constraints.minHeight, constraints.maxHeight)) {
      var x = 0
      placeables.forEachIndexed { i, p ->
        // The first on top; the count under every face.
        val z = if (row || i >= shown.size) 0f else (shown.size - i).toFloat()
        p.placeRelative(x, (height - p.height) / 2, z)
        x += p.width + stepPx
      }
    }
  }
}

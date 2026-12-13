package so.oxy.bloom.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.wrapContentSize
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.text.BasicText
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.zIndex
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.layout.Layout
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.PlatformTextStyle
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import kotlin.math.max
import kotlin.math.min
import kotlin.math.roundToInt

/**
 * A member of an [AvatarGroup], as Bloom's `AvatarGroupItem` reads one: its avatar (`uri`, a URL),
 * the names it is called by, and its initials; or, with a [preset], a character (a gemie) painted in
 * [color] or [bodyColor] and wearing [accessory], drawn as `AgentAvatar` draws it. The emitter builds
 * these from the app's own items (`FeedCardFace(id:, uri:)`), by their fields' names.
 */
class AvatarFace(
  val id: String? = null,
  val uri: String? = null,
  val name: String? = null,
  val displayName: String? = null,
  val username: String? = null,
  val initials: String? = null,
  val preset: String? = null,
  val color: String? = null,
  val bodyColor: String? = null,
  val accessory: String? = null,
  /** What `User.color` holds (a Bloom colour preset's key or a hex): the gemie's paint; it wins over [color] and [bodyColor]. */
  val accountColor: String? = null,
)

/**
 * `AvatarGroup.layout`: the facepile (`stack`), the adjacent row (`row`), a conversation's identity
 * (`conversation`: one face, two on a diagonal, three in a triangle, four in a square, all inside `size`), or the
 * magnetic bubble cluster (`cluster`: up to twenty near-equal bubbles packed inside `size`).
 */
enum class AvatarGroupLayout { stack, row, conversation, cluster }

/** `AvatarGroup.overflow`: the `+N` count, or none past `max`. */
enum class AvatarGroupOverflow { count, truncate }

/** `AvatarGroup.motion`: whether characters move: `auto` and `always` do (out of view they pause), `never` holds them still. */
enum class AvatarMotion { auto, always, never }

/** The first non-blank of a person's names, trimmed (`firstNonBlank`). */
private fun firstNonBlank(vararg values: String?): String? =
  values.firstNotNullOfOrNull { v -> v?.trim()?.takeIf { it.isNotEmpty() } }

/** One bubble of a conversation's identity, as fractions of the group's side (Bloom's `computeConversationLayout`). */
internal class ConversationBubble(val cx: Float, val cy: Float, val d: Float)

/**
 * `computeConversationLayout`: [count] faces in a [size] box with [ring] between them: one fills it, two sit
 * on the diagonal (62 % of the side), three in a triangle (55 %), four in a square (48 %); the diameter is that
 * share plus both rings, never more than the box.
 */
internal fun conversationLayout(count: Int, size: Float, ring: Float): List<ConversationBubble> {
  if (count <= 0) return emptyList()
  if (count == 1) return listOf(ConversationBubble(0.5f, 0.5f, 1f))
  val positions = when (count) {
    2 -> listOf(0f to 0f, 1f to 1f)
    3 -> listOf(0.5f to 0f, 0f to 1f, 1f to 1f)
    else -> listOf(0f to 0f, 1f to 0f, 0f to 1f, 1f to 1f)
  }
  val ratio = when (count) { 2 -> 0.62f; 3 -> 0.55f; else -> 0.48f }
  // JS's Math.round: halves go up.
  fun round(v: Float) = kotlin.math.floor(v + 0.5f)
  val diameter = min(size, round(size * ratio) + ring * 2f)
  val free = max(0f, size - diameter)
  return positions.map { (x, y) ->
    ConversationBubble((round(free * x) + diameter / 2f) / size, (round(free * y) + diameter / 2f) / size, diameter / size)
  }
}

/** `cluster`'s pack (`computeClusterLayout`): the gap kept between bubbles, in the first bubble's radius. */
private const val CLUSTER_GAP = 0.12

/**
 * `computeClusterLayout`: two equal faces on a diagonal, a triangle, a 2×2 square, then a deterministic pack of near-equal
 * bubbles (the first pinned at the centre, the rest seeded on a golden-angle spiral, pulled in and pushed apart a fixed
 * number of times) fitted to the box. The same count always gives the same bubbles, as the DOM's `clusterLayout`.
 */
internal fun clusterLayout(count: Int): List<ConversationBubble> {
  if (count <= 0) return emptyList()
  if (count == 1) return listOf(ConversationBubble(0.5f, 0.5f, 1f))
  if (count == 2) return listOf(ConversationBubble(0.35f, 0.65f, 0.64f), ConversationBubble(0.65f, 0.35f, 0.64f))
  if (count == 3) {
    return listOf(ConversationBubble(0.5f, 0.69f, 0.54f), ConversationBubble(0.285f, 0.24f, 0.4f), ConversationBubble(0.715f, 0.24f, 0.4f))
  }
  if (count == 4) {
    val spacing = 1.0 + CLUSTER_GAP / 2.0
    val d = 0.5 / (spacing * kotlin.math.sqrt(2.0) / 2.0 + 0.5)
    val half = (d * spacing / 2.0)
    val lo = (0.5 - half).toFloat()
    val hi = (0.5 + half).toFloat()
    return listOf(lo to lo, hi to lo, lo to hi, hi to hi).map { (x, y) -> ConversationBubble(x, y, d.toFloat()) }
  }
  val golden = Math.PI * (3.0 - kotlin.math.sqrt(5.0))
  val radii = DoubleArray(count) { i -> if (i == 0) 1.0 else 0.9 + (0.8 - 0.9) * ((i - 1).toDouble() / (count - 2)) }
  val xs = DoubleArray(count) { i -> if (i == 0) 0.0 else 1.7 * kotlin.math.sqrt(i.toDouble()) * kotlin.math.cos(i * golden) }
  val ys = DoubleArray(count) { i -> if (i == 0) 0.0 else 1.7 * kotlin.math.sqrt(i.toDouble()) * kotlin.math.sin(i * golden) }
  for (pass in 0 until 580) {
    if (pass < 500) for (i in 1 until count) { xs[i] *= 0.95; ys[i] *= 0.95 }
    for (i in 0 until count) for (j in i + 1 until count) {
      var dx = xs[j] - xs[i]
      var dy = ys[j] - ys[i]
      var dist = kotlin.math.hypot(dx, dy)
      val least = radii[i] + radii[j] + CLUSTER_GAP
      if (dist >= least) continue
      if (dist < 1e-6) {
        val a = (i + 1) * golden + j
        dx = kotlin.math.cos(a); dy = kotlin.math.sin(a); dist = 1.0
      }
      val push = least - dist
      val share = if (i == 0) 1.0 else 0.5
      if (i != 0) { xs[i] -= dx / dist * push * share; ys[i] -= dy / dist * push * share }
      xs[j] += dx / dist * push * share
      ys[j] += dy / dist * push * share
    }
  }
  val cx = ((0 until count).minOf { xs[it] - radii[it] } + (0 until count).maxOf { xs[it] + radii[it] }) / 2.0
  val cy = ((0 until count).minOf { ys[it] - radii[it] } + (0 until count).maxOf { ys[it] + radii[it] }) / 2.0
  val reach = (0 until count).maxOf { kotlin.math.hypot(xs[it] - cx, ys[it] - cy) + radii[it] }
  val scale = if (reach > 1e-6) 0.5 / reach else 0.5
  return (0 until count).map { i ->
    ConversationBubble((0.5 + (xs[i] - cx) * scale).toFloat(), (0.5 + (ys[i] - cy) * scale).toFloat(), (2.0 * radii[i] * scale).toFloat())
  }
}

/**
 * `AvatarGroup(items)`: Bloom's facepile (src/avatar-group, `AvatarGroupBase`), its `stack`, `row` and
 * `conversation` layouts. Each member is a [size] circle; in the stack it has a 1 dp ring in [ringColor]
 * (the page's background by default) inside its size, the face `size - 2` across, each member after
 * the first pulled under the one before it by a third of the size, the first on top. The row puts
 * them [spacing] apart (a third of the size by default), with no ring. Past [max] (5) the rest are
 * one `+N` disc, the secondary text colour with white digits at 36% of the size (at least 10),
 * semibold; `+N` counts [total] when it is given. A member with no picture is Avatar's plain disc,
 * or its name's coloured initial with `.initials()`, or its own initials.
 *
 * A member with a `preset` is a character, drawn unclipped as its own silhouette with a gap cut round it
 * (transparent, or painted in [ringColor] when one is given) that follows its pose, so the faces behind show
 * through; [motion] says whether it moves. The conversation layout is Bloom's: one face fills `size`, two sit
 * on a diagonal, three in a triangle, four in a square, with a ring of 2 dp (1.5 under 40) between them; at
 * most four, with no `+N` unless [overflow] is `count`. The cluster packs up to twenty (its `+N` the last bubble) with a ring of
 * 2% of the side.
 */
@Composable @androidx.compose.ui.UiComposable
fun AvatarGroup(
  items: List<AvatarFace>,
  size: Dp = 32.dp,
  layout: AvatarGroupLayout = AvatarGroupLayout.stack,
  max: Long = -1L,
  total: Long? = null,
  spacing: Dp? = null,
  overflow: AvatarGroupOverflow? = null,
  initials: Boolean = false,
  ringColor: Color? = null,
  motion: AvatarMotion = AvatarMotion.auto,
  modifier: Modifier = Modifier,
) {
  // A group is as big as it says, whatever room its parent offers: a header's 80 dp identity in a 44 dp slot hangs below it
  // (top-aligned, as the toolbar hangs a stacked visual) instead of being cut to the slot by the layer its gap is cut in.
  Box(modifier.wrapContentSize(Alignment.TopStart, unbounded = true)) {
    AvatarGroupBody(items, size, layout, max, total, spacing, overflow, initials, ringColor, motion)
  }
}

@Composable @androidx.compose.ui.UiComposable
private fun AvatarGroupBody(
  items: List<AvatarFace>,
  size: Dp,
  layout: AvatarGroupLayout,
  max: Long,
  total: Long?,
  spacing: Dp?,
  overflow: AvatarGroupOverflow?,
  initials: Boolean,
  ringColor: Color?,
  motion: AvatarMotion,
  modifier: Modifier = Modifier,
) {
  val cluster = layout == AvatarGroupLayout.cluster
  val conversation = cluster || layout == AvatarGroupLayout.conversation
  val row = layout == AvatarGroupLayout.row
  val mode = overflow ?: if (conversation && !cluster) AvatarGroupOverflow.truncate else AvatarGroupOverflow.count
  val cap = when {
    cluster -> max(1, (if (max < 0) 20L else max).toInt())
    conversation -> max(1, min(4, (if (max < 0) 4L else max).toInt()))
    else -> (if (max < 0) 5L else max).toInt()
  }
  val realTotal = total ?: items.size.toLong()
  val hasOverflow = mode != AvatarGroupOverflow.truncate && realTotal > cap
  // The conversation keeps the last bubble for the `+N` it shows.
  val faces = if (conversation && hasOverflow) max(0, cap - 1) else max(0, cap)
  val shown = items.take(faces)
  val count = if (mode == AvatarGroupOverflow.truncate) 0L else max(0L, realTotal - shown.size)
  val anyCharacter = shown.any { it.preset != null }
  val ringFill = ringColor ?: Colors.background
  // A character's gap is cut out of what is behind it unless a colour is asked for.
  val cut = Modifier.graphicsLayer { compositingStrategy = androidx.compose.ui.graphics.CompositingStrategy.Offscreen }
  if (conversation) {
    ConversationGroup(shown, count, size, cluster, ringFill, ringColor, initials, anyCharacter, motion, cut.then(modifier))
    return
  }
  // A ring in `.transparent` is none: the faces overlap with no gap between them (the DOM's, over a picture).
  val ring = if (row || ringColor?.alpha == 0f) 0.dp else 1.dp
  val third = (size.value / 3f).roundToInt().dp
  // Each member after the first moves by this: the stack's overlap with both rings absorbed, or
  // the row's gap.
  val step = if (row) (spacing ?: third) else -(third + ring * 2)
  val inner = size - ring * 2
  val cell = Modifier.size(size).let { if (row) it.clip(CircleShape) else it.clip(CircleShape).border(ring, ringFill, CircleShape) }
  Layout(
    content = {
      for (item in shown) {
        if (item.preset != null) {
          Box(Modifier.size(size), contentAlignment = Alignment.Center) {
            AgentAvatar(
              item.preset, inner, firstNonBlank(item.displayName, item.name, item.username),
              color = item.color, bodyColor = item.bodyColor, accessory = item.accessory, accountColor = item.accountColor,
              portrait = motion == AvatarMotion.never,
              halo = if (ring > 0.dp) AvatarHalo(ring, ringColor) else null,
            )
          }
        } else {
          Box(cell, contentAlignment = Alignment.Center) {
            Avatar(
              item.uri ?: "",
              inner,
              name = if (initials) firstNonBlank(item.displayName, item.name, item.username) else null,
              initials = item.initials,
            )
          }
        }
      }
      if (count > 0) OverflowDisc(count, size, cell, plain = anyCharacter, digits = max(10f, (size.value * 0.36f).roundToInt().toFloat()))
    },
    modifier = (if (anyCharacter && ringColor == null && !row) cut else Modifier).then(modifier),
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

/** The `+N` of a group: a disc in the muted colour with white digits, or (beside characters, whose silhouettes are not discs) the bare count. */
@Composable @androidx.compose.ui.UiComposable
private fun OverflowDisc(count: Long, size: Dp, cell: Modifier, plain: Boolean, digits: Float) {
  Box(
    (if (plain) Modifier.size(size) else cell.background(Colors.muted)).clearAndSetSemantics { contentDescription = "+$count" },
    contentAlignment = Alignment.Center,
  ) {
    BasicText(
      "+$count",
      style = TextStyle(
        color = if (plain) Colors.muted else Color.White,
        fontSize = digits.sp,
        fontWeight = if (plain) FontWeight.Bold else FontWeight.SemiBold,
        fontFamily = BloomFonts.sans(),
        platformStyle = PlatformTextStyle(includeFontPadding = false),
      ),
      maxLines = 1,
    )
  }
}

/** The conversation (or [cluster]) layout: the faces in their bubbles inside a `size` square, the first in front. */
@Composable @androidx.compose.ui.UiComposable
private fun ConversationGroup(
  shown: List<AvatarFace>,
  count: Long,
  size: Dp,
  cluster: Boolean,
  ringFill: Color,
  ringColor: Color?,
  initials: Boolean,
  anyCharacter: Boolean,
  motion: AvatarMotion,
  modifier: Modifier,
) {
  val bubbles = shown.size + if (count > 0) 1 else 0
  val ring = when {
    bubbles == 1 -> 0f
    cluster -> max(1f, (size.value * 0.02f).roundToInt().toFloat())
    size.value >= 40f -> 2f
    else -> 1.5f
  }
  val layout = if (cluster) clusterLayout(bubbles) else conversationLayout(bubbles, size.value, ring)
  val rtl = androidx.compose.ui.platform.LocalLayoutDirection.current == androidx.compose.ui.unit.LayoutDirection.Rtl
  Box(modifier.size(size)) {
    @Composable
    fun place(index: Int, content: @Composable (Dp, Dp) -> Unit) {
      val b = layout[index]
      val d = (b.d * size.value).dp
      val x = ((if (rtl) 1f - b.cx else b.cx) * size.value).dp - d / 2
      val y = (b.cy * size.value).dp - d / 2
      Box(Modifier.offset(x, y).size(d).zIndex((bubbles - index).toFloat()), contentAlignment = Alignment.Center) {
        content(d, (d.value - ring * 2f).coerceAtLeast(1f).dp)
      }
    }
    shown.forEachIndexed { i, item ->
      place(i) { d, inner ->
        if (item.preset != null) {
          AgentAvatar(
            item.preset, inner, firstNonBlank(item.displayName, item.name, item.username),
            color = item.color, bodyColor = item.bodyColor, accessory = item.accessory, accountColor = item.accountColor,
            portrait = motion == AvatarMotion.never,
            halo = if (ring > 0f) AvatarHalo(ring.dp, ringColor) else null,
          )
        } else {
          Box(Modifier.size(d).clip(CircleShape).let { if (ring > 0f) it.border(ring.dp, ringFill, CircleShape) else it }, contentAlignment = Alignment.Center) {
            Avatar(
              item.uri ?: "",
              inner,
              name = if (initials) firstNonBlank(item.displayName, item.name, item.username) else null,
              initials = item.initials,
            )
          }
        }
      }
    }
    if (count > 0) place(shown.size) { d, _ ->
      val cell = Modifier.size(d).clip(CircleShape).let { if (ring > 0f) it.border(ring.dp, ringFill, CircleShape) else it }
      OverflowDisc(count, d, cell, plain = anyCharacter, digits = max(10f, (d.value * 0.34f).roundToInt().toFloat()))
    }
  }
}

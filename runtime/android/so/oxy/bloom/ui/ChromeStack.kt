// The top chrome stack (ADR 0020): ONE model of what is at the top of a screen, the same on the web, Android and iOS. Its members are the
// screen's top toolbar (with what is inside its box: its accessory row, its search field, a pull's stretch) and every view that sticks under it
// (a list's pinned row: a feed's tab strip, folded or not), and the views declared as top content between them (`.floatingContentAnchor()`:
// Home's "What's new?" composer). From live inputs (never a snapshot kept from before) it derives one state, and every piece of the chrome
// reads that state and nothing else.
//
// This file is that derivation, pure (no Compose), so the JVM holds it to the shared cases (`runtime/conformance/chrome-stack.cases`, run by
// `compiler/crates/native/scripts/chrome-stack-conformance.sh`). It is the web's `chromeStackState` (`runtime/web/src/chrome-stack-model.ts`)
// line for line. The live stack that feeds it from the screen's lists, rows and toolbar is [ChromeStack] (`ChromeStackLive.kt`).

package so.oxy.bloom.ui

import kotlin.math.floor
import kotlin.math.max

/** How much content goes under the live member before the stack is whole filled, px on the web (on a device the ramp is 12.dp in px). */
internal const val STACK_RAMP = 12f

/** How much the page scrolls before a lone toolbar's edge is whole, px on the web (on a device 72.dp in px). */
internal const val STACK_EDGE_SCROLL = 72f

/** The toolbar's presentation as the stack reads it: `floating` (transparent over the content), `bar` (opaque: `bar`, `navigation`), `content` (the app's own view), `none`. */
internal enum class StackToolbar { floating, bar, content, none }

/** The toolbar's `.scrollEdge`: `auto` arrives with the scroll, `always` is there at rest, `soft` and `none` draw no edge of the toolbar's own. */
internal enum class StackEdge { auto, inset, always, soft, none }

/**
 * A view of the stack under the toolbar: a pinned row (or top content), where it is and whether it draws anything. [flow]: its top in the flow,
 * from the toolbar's foot (px), where it is before it is held, so less than 0 once content has gone up under it; null when it is not laid out
 * (scrolled away, or not built). [shown]: in the page, in the tab in front, in a layer that is drawn. [folded]: folded away by the
 * `Collapsible` it is (Home's strip under the logo's tap).
 */
internal data class StackMember(val flow: Float?, val height: Float, val shown: Boolean, val folded: Boolean = false)

/**
 * What the stack is derived from. [foot]: the toolbar's foot from the screen's top (px: its inset, its row, its accessory and its search, and a
 * pull's stretch). [offset]: how far the screen's live scroller has scrolled from its top (px; a pull past its top counts as 0). [members]: the views
 * pinned under the toolbar, in the order of the page. [content]: the views declared as top content, in the order of the page.
 */
internal data class StackInput(
  val toolbar: StackToolbar,
  val edge: StackEdge,
  val foot: Float,
  val offset: Float,
  val members: List<StackMember>,
  val content: List<StackMember> = emptyList(),
)

/**
 * The stack's state. [live]: the live pinned member's index among the members, -1 when none is shown. [stuck]: 0 at rest to 1 once the ramp
 * of content lies beneath the live member. [fill]: the toolbar's opaque fill. [edge]: the toolbar's own edge (the gradient of the surface).
 * [memberFill]: the live member's own fill (the toolbar's and the member's are the same, so the stack reads as one block). [hairline]: a bar's
 * own hairline at its foot, which gives way to the live member's line as the member is held. [height]: the stack's live height from the
 * screen's top (the toolbar's foot, and the live member's height while it is held at that foot). [line]: where a floating view of the content
 * hangs (an "N new posts" pill), from the toolbar's foot: under the live member wherever it is, under top content while it is on screen.
 */
internal data class StackState(
  val live: Int,
  val stuck: Float,
  val fill: Float,
  val edge: Float,
  val memberFill: Float,
  val hairline: Float,
  val height: Float,
  val line: Float,
)

private fun clamp01(n: Float): Float = if (n <= 0f) 0f else if (n >= 1f) 1f else n

/** To the thousandth, as the web's `Math.round(n * 1000) / 1000` (halves up). */
private fun round3(n: Float): Float = (floor(n.toDouble() * 1000.0 + 0.5) / 1000.0).toFloat() + 0f

/** Whether a member draws anything: shown, not folded, not 0 high. */
internal fun memberDraws(m: StackMember): Boolean = m.shown && !m.folded && m.height > 0f

/**
 * The stack's state for [input]. [ramp] and [edgeScroll] are [STACK_RAMP] and [STACK_EDGE_SCROLL] in the input's unit: the shared cases are in
 * the web's px, a device passes 12.dp and 72.dp in its px.
 */
internal fun chromeStackState(input: StackInput, ramp: Float = STACK_RAMP, edgeScroll: Float = STACK_EDGE_SCROLL): StackState {
  val live = input.members.indexOfFirst(::memberDraws)
  val member = if (live >= 0) input.members[live] else null
  // Content beneath the live member: how far its flow place has gone up past the toolbar's foot. Not laid out (scrolled far away above): all of it.
  val under = if (member == null) 0f else member.flow?.let { -it } ?: ramp
  val stuck = if (member == null) 0f else clamp01(under / ramp)
  val offset = max(0f, input.offset)
  val covered = when (input.edge) {
    StackEdge.always -> 1f
    StackEdge.auto -> clamp01(offset / edgeScroll)
    StackEdge.inset -> 0.65f + 0.35f * clamp01(offset / edgeScroll)
    else -> 0f
  }
  val grouped = if (input.edge == StackEdge.inset && member != null) 0.65f + 0.35f * stuck else stuck
  val draws = (input.toolbar == StackToolbar.floating || input.toolbar == StackToolbar.bar) && input.edge != StackEdge.none
  val fill = if (draws) grouped else 0f
  // The fill already obscures the gradient as it grows. Fading both layers lets the page flash through halfway.
  val edge = if (draws && stuck < 1f) covered else 0f
  val hairline = if (input.toolbar == StackToolbar.bar) 1f - stuck else 0f
  // Held at the foot (or resting on it): the member is part of the stack's height.
  val held = member != null && member.flow != null && member.flow <= 0f
  val scrolledAway = member != null && member.flow == null
  val height = input.foot + if (held || scrolledAway) member?.height ?: 0f else 0f
  // The floating line: under the live member where it is drawn (held at the foot once stuck), never above the foot; under the first top content
  // on screen.
  val drawnTop = if (member == null) null else max(0f, member.flow ?: 0f)
  var line = if (drawnTop == null) 0f else max(0f, drawnTop + member!!.height)
  val top = input.content.firstOrNull { memberDraws(it) && it.flow != null }
  if (top?.flow != null) line = max(line, top.flow + top.height)
  return StackState(
    live = live,
    stuck = round3(stuck),
    fill = round3(fill),
    edge = round3(edge),
    memberFill = round3(if (member != null) grouped else 0f),
    hairline = round3(hairline),
    height = round3(height),
    line = round3(line),
  )
}

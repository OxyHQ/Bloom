// The top chrome stack of a screen, live (ADR 0020): what feeds the one derivation (`chromeStackState`, ChromeStack.kt) on Android. The screen's
// chrome ([ScreenChrome]) keeps one [ChromeStack] and provides it ([LocalChromeStack]); its members join and leave it as they are composed:
//
// - the scrollers that can be the screen's page ([StackSource]: each vertical `VirtualList` and `ScrollView`), each shown or not ([LocalStackShown]:
//   a tab kept behind the one in front is never live, so its list never speaks for the screen);
// - the rows a list pins under the toolbar ([StackPin], a `.stickyIndices` row: a feed's tab strip), folded the moment a `Collapsible` in it shuts
//   ([StackFold]), and the rows declared as top content (`.floatingContentAnchor()`);
// - the top toolbar (its presentation and edge) and a pull's stretch, which is part of the toolbar's foot.
//
// Nothing here is read while composing a frame of the scroll: the toolbar, the pinned row and the floating line read the stack's state in their
// layout and draw blocks, from the lists' own layout, so scrolling recomposes nothing.

package so.oxy.bloom.ui

import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.SideEffect
import androidx.compose.runtime.Stable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableStateListOf
import androidx.compose.runtime.mutableStateMapOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.unit.Density
import androidx.compose.ui.unit.dp
import kotlin.math.roundToInt

/**
 * A scroller that can be the screen's page (a vertical [VirtualList] or [ScrollView]): its offset from its top, whether it is shown in its
 * screen, the rows it pins under the toolbar ([members]) and the rows it declares top content ([content]), each in the order of the page.
 */
internal class StackSource(val offset: ScrollOffset) {
  /** In the screen's tab in front and in a layer that is drawn ([stackShown]); a hidden kept tab's list is never live. */
  var shown: () -> Boolean = { true }
  internal val members = mutableStateListOf<StackPin>()
  internal val content = mutableStateListOf<StackPin>()

  internal fun add(list: MutableList<StackPin>, pin: StackPin) {
    val at = list.indexOfFirst { it.order > pin.order }
    if (at < 0) list.add(pin) else list.add(at, pin)
  }
}

/**
 * A row of the stack under the toolbar: where it is in its scroller's flow, from the toolbar's foot in px ([flow]; null: not laid out), and its
 * height, both read from the scroller's layout where they are used. [order]: its place in the page.
 */
internal class StackPin(val order: Int, private val flow: () -> Int?, private val height: () -> Int) {
  /** The `Collapsible`s it is ([StackFold]): shut, the row is folded at once, before its height has gone. */
  internal val folds = mutableStateListOf<StackFold>()

  fun folded(): Boolean = folds.any { it.shut }

  fun member(shown: Boolean): StackMember = StackMember(flow()?.toFloat(), height().toFloat(), shown, folded())
}

/** A `Collapsible` that is a pinned row ([LocalStackPin]): whether it is shut, told in the frame it shuts. */
internal class StackFold {
  var shut by mutableStateOf(false)
}

/** The screen's top chrome stack: one per screen, provided by its chrome ([LocalChromeStack]). */
@Stable
internal class ChromeStack {
  internal val sources = mutableStateListOf<StackSource>()

  /** The screen's own layer (its [LocalLayerVisible]): while the screen is out of sight (covered, a pop's slide) its views are measured by their tab alone. */
  internal var screenShown: () -> Boolean = { true }

  /** The screen's top toolbar as the stack reads it, told by the toolbar as it composes. */
  internal var toolbar by mutableStateOf(StackToolbar.none)
  internal var edge by mutableStateOf(StackEdge.none)

  /** The toolbar's foot from the screen's top, px, read where it is used (its band, its accessory and stacked title, the stretch). */
  internal var foot: () -> Int = { 0 }

  /**
   * A pull's stretch, px: how much taller the toolbar's band is while a pull its own view draws (`.refreshable`'s `onPull`, [PullToRefresh]) is
   * out. It is part of the toolbar's foot: the band grows by it and the content's first row flows down with it ([ChromeInsets.topReserve]).
   */
  val stretch = androidx.compose.animation.core.Animatable(0f)

  fun stretchPx(): Int = stretch.value.roundToInt().coerceAtLeast(0)

  /** The screen's videos, by their player: each one's top and bottom in the window, in px (`Video`). A toolbar over media reads whether one is under its row. */
  internal val media = mutableStateMapOf<Any, Pair<Float, Float>>()

  /** A `.titleDisplay(.large)` toolbar's large title, which the live scroller draws as its first row ([LargeTitleRow]). */
  internal var largeTitle: (@Composable () -> Unit)? by mutableStateOf(null)

  /** The large title's own line, in px (its text, not its second line): the bar's title fades in over it. */
  internal var largeTitleHeight by mutableFloatStateOf(0f)

  /** The live scroller: the first that is shown. A kept tab behind the one in front never is, whichever list was composed first. */
  internal fun live(): StackSource? = sources.firstOrNull { it.shown() }

  /** Whether [source] is the screen's page (its large title, its end following the keyboard). Read while composing: it changes only as lists come and go and tabs change. */
  internal fun speaks(source: StackSource?): Boolean = source != null && live() === source

  /** The page's scroll from its top, in px (0 at rest or with nothing live). */
  fun offsetPx(): Float = live()?.offset?.px()?.coerceAtLeast(0f) ?: 0f

  /** Whether the live scroller pins a row under the toolbar (read while composing: it changes as rows come and go, not as they scroll). */
  internal fun pins(): Boolean = sources.any { it.members.isNotEmpty() }

  /** The stack's state, from the live scroller. Call it from a layout or a draw block. */
  fun state(density: Density): StackState = stackState(this, live(), density)
}

/** The stack's state for [source] (the live scroller, or a list's own for its floating view) under [stack]'s toolbar, with no stack a toolbar of none. */
internal fun stackState(stack: ChromeStack?, source: StackSource?, density: Density): StackState {
  val shown = source?.shown?.invoke() ?: false
  val input = StackInput(
    toolbar = stack?.toolbar ?: StackToolbar.none,
    edge = stack?.edge ?: StackEdge.none,
    foot = stack?.foot?.invoke()?.toFloat() ?: 0f,
    offset = source?.offset?.px() ?: 0f,
    members = source?.members?.map { it.member(shown) } ?: emptyList(),
    content = source?.content?.map { it.member(shown) } ?: emptyList(),
  )
  // The ramps are the web's px in dp.
  return with(density) { chromeStackState(input, STACK_RAMP.dp.toPx(), STACK_EDGE_SCROLL.dp.toPx()) }
}

/**
 * A pinned row's own fill (its surface), 0 to 1: the live member's follows the stack (transparent at rest, the surface once content lies under
 * it, as the toolbar's fill does); any other pinned row keeps its surface. Call it from a draw block.
 */
internal fun ChromeStack?.pinFill(source: StackSource, pin: StackPin, density: Density): Float {
  if (this == null) return 1f
  val state = stackState(this, source, density)
  return if (state.live >= 0 && source.members.getOrNull(state.live) === pin) state.memberFill else 1f
}

/** The screen's [ChromeStack], provided by its chrome ([ScreenChrome]) to its content and its top toolbar. */
internal val LocalChromeStack = staticCompositionLocalOf<ChromeStack?> { null }

/**
 * Whether a view is shown within its screen: `true` from the screen's chrome, narrowed by [TabContent] to the tab in front. [LocalLayerVisible]
 * also says whether the screen itself is drawn, which is false for the whole screen while a pushed one slides away; this is the screen's part.
 */
internal val LocalStackShown = staticCompositionLocalOf<() -> Boolean> { { true } }

/** A screen's content as its chrome provides it: shown in the screen ([LocalStackShown]). */
internal val StackShownInScreen: () -> Boolean = { true }

/** The row of the stack a view is in (a list's pinned row): a `Collapsible` that is that row folds it ([StackFold]). */
internal val LocalStackPin = staticCompositionLocalOf<StackPin?> { null }

/**
 * Whether the views composed here are shown in [stack]'s screen: in its tab in front, and in a layer that is drawn while the screen itself is (a
 * layer of the screen out of sight, a hidden sidebar's). Read where it is used.
 */
@Composable @androidx.compose.ui.UiComposable
internal fun stackShown(stack: ChromeStack?): () -> Boolean {
  val inScreen = LocalStackShown.current
  val layer = LocalLayerVisible.current
  return remember(stack, inScreen, layer) { { inScreen() && (layer() || stack?.screenShown?.invoke() == false) } }
}

/**
 * A scroller that can be the screen's page joins the screen's stack while it is composed ([StackSource]): the stack's live source is the first
 * that is shown. Without a screen's stack it is a source of its own (a list's floating view still reads its rows through it).
 */
@Composable @androidx.compose.ui.UiComposable
internal fun rememberStackSource(offset: ScrollOffset): StackSource {
  val stack = LocalChromeStack.current
  val source = remember(offset) { StackSource(offset) }
  source.shown = stackShown(stack)
  if (stack != null) {
    DisposableEffect(stack, source) {
      stack.sources.add(source)
      onDispose { stack.sources.remove(source) }
    }
  }
  return source
}

/** A row of [source] joins its pinned rows (`members`) or its top content (`content`) while it is composed. */
@Composable @androidx.compose.ui.UiComposable
internal fun JoinStack(source: StackSource, pin: StackPin, content: Boolean) {
  DisposableEffect(source, pin, content) {
    val list = if (content) source.content else source.members
    source.add(list, pin)
    onDispose { list.remove(pin) }
  }
}

/**
 * A `Collapsible` that is a pinned row (the outermost one in it): the row is folded the moment it shuts, in that frame, not once its height
 * has gone (Home's strip folded by the logo's tap: the toolbar is transparent at once at the top, and shows its edge, never the opaque fill,
 * once scrolled).
 */
@Composable @androidx.compose.ui.UiComposable
internal fun FoldsStackPin(open: Boolean) {
  val pin = LocalStackPin.current ?: return
  val fold = remember(pin) { StackFold() }
  DisposableEffect(pin, fold) {
    pin.folds.add(fold)
    onDispose { pin.folds.remove(fold) }
  }
  SideEffect { fold.shut = !open }
}

/**
 * Where a lazy list's pinned row is in its flow, from the list's padding line (the toolbar's foot), in px: its own offset while it is not held;
 * once the list holds it (its offset is then where it is drawn), the top it would have, from the row that follows it. Null once its place has
 * gone up past what is laid out (every other row laid out comes after it); below what is laid out (or nothing laid out yet), the viewport's end.
 */
internal fun lazyPinFlow(info: androidx.compose.foundation.lazy.LazyListLayoutInfo, index: Int): Int? {
  val items = info.visibleItemsInfo
  val at = items.firstOrNull { it.index == index }
  val next = items.firstOrNull { it.index == index + 1 }
  if (at != null && next != null) return next.offset - at.size
  val first = items.filter { it.index != index }.minOfOrNull { it.index }
  return when {
    first != null && first > index -> null
    at != null -> at.offset
    else -> info.viewportEndOffset
  }
}

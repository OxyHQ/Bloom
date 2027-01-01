package so.oxy.bloom.ui

// The D-pad's focus (`docs/tv.mdx` §2), SwiftUI's names: `.focusable()`, `.focusSection()`, `.defaultFocus()`, the remote's keys
// (`.onMoveCommand`, `.onPlayPauseCommand`, `.onExitCommand`) and the focus look every focusable view wears. A phone driven by touch sees
// none of it: the look and the default focus wait for a key's focus (Compose's keyboard input mode: a TV's D-pad, a keyboard).

import androidx.activity.compose.BackHandler
import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.spring
import androidx.compose.foundation.focusGroup
import androidx.compose.foundation.focusable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.runtime.withFrameNanos
import androidx.compose.ui.ExperimentalComposeUiApi
import androidx.compose.ui.Modifier
import androidx.compose.ui.composed
import androidx.compose.ui.focus.FocusEventModifierNode
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.FocusState
import androidx.compose.ui.focus.focusProperties
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.focus.focusRestorer
import androidx.compose.ui.focus.onFocusChanged
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.drawOutline
import androidx.compose.ui.graphics.drawscope.ContentDrawScope
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.drawscope.scale
import androidx.compose.ui.graphics.drawscope.translate
import androidx.compose.ui.input.InputMode
import androidx.compose.ui.input.key.Key
import androidx.compose.ui.input.key.KeyEventType
import androidx.compose.ui.input.key.key
import androidx.compose.ui.input.key.onKeyEvent
import androidx.compose.ui.input.key.type
import androidx.compose.ui.focus.FocusRequesterModifierNode
import androidx.compose.ui.focus.requestFocus
import androidx.compose.ui.layout.Measurable
import androidx.compose.ui.layout.onPlaced
import androidx.compose.ui.layout.positionInRoot
import androidx.compose.ui.node.requireLayoutCoordinates
import androidx.compose.ui.layout.MeasureResult
import androidx.compose.ui.layout.MeasureScope
import androidx.compose.ui.node.CompositionLocalConsumerModifierNode
import androidx.compose.ui.node.DrawModifierNode
import androidx.compose.ui.node.LayoutModifierNode
import androidx.compose.ui.node.ModifierNodeElement
import androidx.compose.ui.node.TraversableNode
import androidx.compose.ui.node.currentValueOf
import androidx.compose.ui.node.findNearestAncestor
import androidx.compose.ui.platform.LocalInputModeManager
import androidx.compose.ui.unit.Constraints
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.launch

/**
 * `.focusable()`: a stop for the D-pad that is not a press (a card that only shows). `.focusable(false)` takes the view out of the focus
 * order and keeps its press (a pressable whose action another control already offers). A press is a stop already: the compiler writes
 * no `.focusable()` beside one.
 */
fun Modifier.bloomFocusable(enabled: Boolean = true): Modifier =
  if (enabled) focusable() else focusProperties { canFocus = false }

/**
 * `.focusSection()`: a group the D-pad enters as one (a row of cards, a rail, a control bar). Coming back into it returns to the view
 * that had the focus when it left; the first time, to its `.defaultFocus()` view, else to the nearest in the move's direction.
 * `.focusSection(false)` enters at its `.defaultFocus()` view every time (a TV's rail, on the destination in front), else where the
 * move reaches.
 */
@OptIn(ExperimentalComposeUiApi::class)
fun Modifier.bloomFocusSection(remembers: Boolean = true): Modifier = composed {
  val section = remember { FocusSection() }
  // On a TV, a section only partly inside the page's scroll is dimmed ([PartlyShownNode]).
  val page = LocalPageViewport.current
  val entry = if (remembers) {
    Modifier.focusRestorer(section.preferred ?: FocusRequester.Default)
  } else {
    // The entry sent on to the default view, as the restorer sends it to the one left; the request that does so enters the section
    // again, and is let through.
    Modifier.focusProperties {
      onEnter = {
        val start = section.preferred
        if (!section.sending && start != null) {
          section.sending = true
          try {
            if (start.requestFocus()) cancelFocusChange()
          } finally {
            section.sending = false
          }
        }
      }
    }
  }
  this.then(FocusSectionElement(section))
    .then(if (page != null) PartlyShownElement(page) else Modifier)
    .then(entry)
    .focusGroup()
}

/**
 * The part of a page that shows, as a TV reads it to dim the sections cut by its edges: the box of the page's vertical scroll
 * (`ScrollView`, `ScrollArea` along `.vertical`), provided to what it scrolls inside the TV host only ([LocalPageViewport]).
 */
internal class PageViewport {
  var box: androidx.compose.ui.layout.LayoutCoordinates? = null
}

/** The page's scroll a view is drawn in, inside the TV host; none elsewhere (a phone dims nothing). */
internal val LocalPageViewport = androidx.compose.runtime.staticCompositionLocalOf<PageViewport?> { null }

/** A vertical scroll's box as its content's [PageViewport] (before the scroll in its chain: the box that shows, not the content). */
internal fun Modifier.pageViewport(page: PageViewport?): Modifier =
  if (page == null) this else this.onPlaced { page.box = it }

private data class PartlyShownElement(val page: PageViewport) : ModifierNodeElement<PartlyShownNode>() {
  override fun create() = PartlyShownNode(page)
  override fun update(node: PartlyShownNode) {
    node.page = page
  }
}

/**
 * A section (a shelf of a TV's page) cut by the top or the bottom of the page's scroll is drawn at [TvScreen.partlyShown] (a TV
 * app's: the rows that only partly show are dimmed, title and cards alike), back to whole once it shows whole or holds the focus, on
 * the `fade` motion. Only the page's height counts: a row's cards run past its right edge as they always do.
 */
private class PartlyShownNode(var page: PageViewport) :
  Modifier.Node(), LayoutModifierNode, androidx.compose.ui.node.GlobalPositionAwareModifierNode, FocusEventModifierNode {
  private val shown = Animatable(1f)
  private var cut = false
  private var holds = false

  override fun onGloballyPositioned(coordinates: androidx.compose.ui.layout.LayoutCoordinates) {
    val box = page.box?.takeIf { it.isAttached } ?: return
    if (!coordinates.isAttached) return
    val bounds = box.localBoundingBoxOf(coordinates, clipBounds = false)
    val height = box.size.height.toFloat()
    cut = (bounds.top < 0f && bounds.bottom > 0f) || (bounds.top < height && bounds.bottom > height)
    show()
  }

  override fun onFocusEvent(focusState: FocusState) {
    holds = focusState.hasFocus
    show()
  }

  private fun show() {
    if (!isAttached) return
    val target = if (cut && !holds) TvScreen.partlyShown else 1f
    if (shown.targetValue == target) return
    coroutineScope.launch { shown.animateTo(target, TvMotion.fade) }
  }

  override fun MeasureScope.measure(measurable: Measurable, constraints: Constraints): MeasureResult {
    val placeable = measurable.measure(constraints)
    return layout(placeable.width, placeable.height) { placeable.placeWithLayer(0, 0) { alpha = shown.value } }
  }
}

/**
 * A row's cards as Back sees them (`ScrollArea(…).axis(.horizontal)`, `docs/tv.mdx` §2): every view the D-pad can focus drawn in it
 * ([FocusLookNode] joins the row it is drawn in) and the one the focus is on.
 */
internal class RowFocus(private val grid: Boolean = false) {
  val cards = mutableListOf<FocusLookNode>()
  var focused by mutableStateOf<FocusLookNode?>(null)

  /**
   * The row's first card: the one nearest its leading edge, wherever the row has scrolled to. A grid's ([Grid]): the top row's, the
   * nearest its leading edge.
   */
  fun first(rtl: Boolean): FocusLookNode? {
    val attached = cards.filter { it.isAttached }
    if (!grid) return attached.minByOrNull { it.leading(rtl) }
    return attached.minWithOrNull(compareBy<FocusLookNode>({ it.top() }, { it.leading(rtl) }))
  }
}

/** The row a view is drawn in; none outside a row. */
internal val LocalRowFocus = androidx.compose.runtime.staticCompositionLocalOf<RowFocus?> { null }

/**
 * A row's Back while keys drive the app (a TV app's): with the focus on a card past the row's first, Back returns it to the first
 * card and the row to its start; on the first card, Back is the screen's ([BloomTvHost]'s: the focus to the rail). A grid's ([Grid])
 * the same, to its top row's first card, which the focus brings into view. Its own composable, so a move along the row recomposes
 * only it.
 */
@androidx.compose.runtime.Composable @androidx.compose.ui.UiComposable
internal fun RowBack(row: RowFocus, scroll: androidx.compose.foundation.ScrollState?) {
  val keys = LocalInputModeManager.current.inputMode == InputMode.Keyboard
  val rtl = androidx.compose.ui.platform.LocalLayoutDirection.current == androidx.compose.ui.unit.LayoutDirection.Rtl
  val focused = row.focused
  val scope = androidx.compose.runtime.rememberCoroutineScope()
  BackHandler(enabled = keys && LocalBackInFront.current && focused != null && focused !== row.first(rtl)) {
    val first = row.first(rtl) ?: return@BackHandler
    first.requestFocus()
    if (scroll != null) scope.launch { scroll.animateScrollTo(0) }
  }
}

/**
 * `.defaultFocus()`: where the focus starts. In a `.focusSection()` it is where the section's first entry goes; elsewhere (a screen's
 * first stop, a section as a whole) it takes the focus when it is first drawn, once, while keys drive the app. Once is kept with the
 * view's saved state, so a row a list composes again as it scrolls back does not take the focus a second time. `false` takes none.
 *
 * One in a section takes the focus too when it is where every section around it starts (each section's `.defaultFocus()` is the view
 * holding the next one in, out to the outermost) and the focus is not the person's yet: before the keys first move it (the focus a
 * window starts with is the system's pick of the first view drawn, a TV's rail while the page's rows are still read), or while the
 * screen in front of its stack holds none (a screen just pushed, whose rows come after it).
 */
fun Modifier.bloomDefaultFocus(enabled: Boolean = true): Modifier = if (!enabled) this else composed {
  val requester = remember { FocusRequester() }
  val link = remember { DefaultFocusLink(requester) }
  var taken by rememberSaveable { mutableStateOf(false) }
  val keys = LocalInputModeManager.current.inputMode == InputMode.Keyboard
  val screen = LocalScreenFocus.current
  LaunchedEffect(keys, taken) {
    if (!keys || taken) return@LaunchedEffect
    // A frame later the view is laid out (the node attached and found its section): a view in a section is its fallback, and the
    // start while the focus is not the person's yet.
    withFrameNanos {}
    if (link.inSection) {
      if (!link.starts()) return@LaunchedEffect
      val free = !BloomFocusStart.moved || (screen != null && screen.inFront && !screen.holds)
      if (!free) return@LaunchedEffect
    }
    BloomFocusStart.taking = link.inSection
    try {
      if (runCatching { requester.requestFocus() }.getOrDefault(false)) taken = true
    } finally {
      BloomFocusStart.taking = false
    }
  }
  this.focusRequester(requester).then(DefaultFocusElement(link))
}

/** A screen of a stack as the focus sees it: whether it is in front, whether the focus is in it, and how many focusable views joined it. */
internal class ScreenFocusState {
  var inFront = false
  var holds = false
  /** Counts each focusable view drawn in the screen (`join`), in snapshot state: a screen waiting for one to take the focus reads it. */
  var joined by mutableStateOf(0)
    private set

  fun join() {
    joined += 1
  }

  /**
   * Gives the focus back to the view of the screen that had it last (a card, a Button), true once it has it; set by the view as it
   * takes the focus. A screen that a full-screen one covers (a player) stops being placed before the one over it has taken the focus:
   * its view then loses the focus without it leaving, none of the screen's sections' restorers saves where it was, and when the screen
   * comes back the system has already put the focus on the view nearest where it was, in another row.
   */
  var last: (() -> Boolean)? = null
}

/** The screen of a stack a view is drawn in; none outside a stack. */
internal val LocalScreenFocus = androidx.compose.runtime.staticCompositionLocalOf<ScreenFocusState?> { null }

/**
 * A screen of a navigation stack as one focus section (the stack's layers): when it comes back in front (Back took the screen over it
 * away) while keys drive the app, the focus goes back to the view in it that had it, as it left (the view itself, [ScreenFocusState.last]). A screen in front always has the focus:
 * where its `.defaultFocus()` says, else its first view, as soon as it has one. [state] is what its views read of it ([LocalScreenFocus]).
 */
@OptIn(ExperimentalComposeUiApi::class)
internal fun Modifier.screenFocus(inFront: Boolean, state: ScreenFocusState, key: Any? = null): Modifier = composed {
  state.inFront = inFront
  val requester = remember { FocusRequester() }
  val keys = LocalInputModeManager.current.inputMode == InputMode.Keyboard
  val focusManager = androidx.compose.ui.platform.LocalFocusManager.current
  val was = remember { booleanArrayOf(inFront) }
  // [key]: the screen it holds (a stack's base, which a TV's rail replaces in place); another is a screen just brought in front.
  LaunchedEffect(inFront, keys, key) {
    val back = inFront && !was[0]
    was[0] = inFront
    // A covered screen remains composed for predictive Back. Its text field
    // must stop editing when a touch opens a different layer, but a cancelled
    // gesture must not disturb focus or the D-pad's restoration history.
    if (!inFront && !keys && state.holds) focusManager.clearFocus()
    if (!inFront || !keys) return@LaunchedEffect
    // A frame later the screen is placed again (a covered layer is not), so its views can take the focus.
    withFrameNanos {}
    if (back) {
      // The view it left, if it is still drawn ([ScreenFocusState.last]); else the screen's own restorer.
      if (runCatching { state.last?.invoke() == true }.getOrDefault(false)) return@LaunchedEffect
      runCatching { requester.requestFocus() }
      return@LaunchedEffect
    }
    // A screen in front always has the focus: its `.defaultFocus()` takes it when it can (a frame to start), else the screen enters at
    // its first view; with none yet (its views still read: a channel's grid), as soon as a focusable view joins it, laid out.
    withFrameNanos {}
    while (!state.holds) {
      BloomFocusStart.taking = true
      try {
        runCatching { requester.requestFocus() }
      } finally {
        BloomFocusStart.taking = false
      }
      if (state.holds) break
      val joined = state.joined
      androidx.compose.runtime.snapshotFlow { state.joined }.first { it != joined }
      withFrameNanos {}
    }
  }
  this.focusRequester(requester).onFocusChanged { state.holds = it.hasFocus }.focusRestorer().focusGroup()
}


/** `.onMoveCommand`'s value: the D-pad's or the arrow keys' four directions (SwiftUI's `MoveCommandDirection`, the spec's set). */
enum class MoveCommandDirection { up, down, left, right }

/** The direction a key moves, none for any other key. */
internal fun moveCommandDirection(key: Key): MoveCommandDirection? = when (key) {
  Key.DirectionUp -> MoveCommandDirection.up
  Key.DirectionDown -> MoveCommandDirection.down
  Key.DirectionLeft -> MoveCommandDirection.left
  Key.DirectionRight -> MoveCommandDirection.right
  else -> null
}

/** The remote's play/pause button, and a keyboard's play and pause keys (`.onPlayPauseCommand`). */
internal fun isPlayPause(key: Key): Boolean = key == Key.MediaPlayPause || key == Key.MediaPlay || key == Key.MediaPause

/**
 * `.onMoveCommand { direction in … }`: a move of the D-pad (or an arrow key) while the focus is in the view runs [action] with its
 * direction, and is the view's: the focus does not move. A key held repeats.
 */
fun Modifier.bloomOnMoveCommand(action: (MoveCommandDirection) -> Unit): Modifier = onKeyEvent { event ->
  val direction = moveCommandDirection(event.key) ?: return@onKeyEvent false
  if (event.type == KeyEventType.KeyDown) action(direction)
  true
}

/** `.onPlayPauseCommand { … }`: the remote's play/pause while the focus is in the view. */
fun Modifier.bloomOnPlayPauseCommand(action: () -> Unit): Modifier = onKeyEvent { event ->
  if (!isPlayPause(event.key)) return@onKeyEvent false
  if (event.type == KeyEventType.KeyDown) action()
  true
}

/**
 * `.onExitCommand { … }`: the remote's Back (and a keyboard's Escape) while the focus is in the view runs [action] in place of the
 * screen's Back. Back reaches the app as the platform's back, not as a key (predictive back), so it is a back handler enabled while
 * the focus is inside the view and its screen is in front.
 */
fun Modifier.bloomOnExitCommand(action: () -> Unit): Modifier = composed {
  val run by rememberUpdatedState(action)
  var inside by remember { mutableStateOf(false) }
  BackHandler(enabled = inside && LocalBackInFront.current) { run() }
  this.onFocusChanged { inside = it.hasFocus }.onKeyEvent { event ->
    if (event.key != Key.Escape) return@onKeyEvent false
    if (event.type == KeyEventType.KeyDown) run()
    true
  }
}

/**
 * `.onFocusChange { focused in … }`: [action] hears whether the key's focus is in the view, on it or on anything inside it (SwiftUI's),
 * each time that changes: a rail that widens while the D-pad is in it.
 */
fun Modifier.bloomOnFocusChange(action: (Boolean) -> Unit): Modifier = composed {
  val run by rememberUpdatedState(action)
  var inside by remember { mutableStateOf(false) }
  this.onFocusChanged {
    if (it.hasFocus != inside) {
      inside = it.hasFocus
      run(inside)
    }
  }
}

/**
 * `.focused($on)` on a view that is not a field (SwiftUI's `.focused`): the binding is whether the D-pad's or the keyboard's focus is on
 * the view (a press, a `.focusable()`, or the first of them inside it), both ways. The focus arriving or leaving writes it; setting it
 * true moves the focus there, once the view is laid out (false moves nothing: a TV always has a view in focus, and the next one takes
 * it). An app moves the focus with it: Back to a page's first card, the card a person came from. It moves the focus only while keys
 * drive the app: a touch screen shows no focus it did not ask for.
 */
fun Modifier.bloomFocused(binding: so.oxy.bloom.std.Binding<Boolean>): Modifier = composed {
  val requester = remember { FocusRequester() }
  val latest by rememberUpdatedState(binding)
  var has by remember { mutableStateOf(false) }
  val want = binding.get()
  val keys = LocalInputModeManager.current.inputMode == InputMode.Keyboard
  LaunchedEffect(want, keys) {
    if (!keys || !want || has) return@LaunchedEffect
    // A frame later the view is placed (a row drawn with its tiles, a page just pushed), so the request lands.
    withFrameNanos {}
    if (has) return@LaunchedEffect
    BloomFocusStart.taking = true
    try {
      runCatching { requester.requestFocus() }
    } finally {
      BloomFocusStart.taking = false
    }
  }
  this.focusRequester(requester).onFocusChanged {
    if (it.hasFocus == has) return@onFocusChanged
    has = it.hasFocus
    if (latest.get() != has) latest.set(has)
  }
}

/**
 * The focus look (`docs/tv.mdx` §2): while a key's focus is on the press or the `.focusable()` the compiler puts it around, the view
 * grows by [FocusLook.scale] and draws a ring of [FocusLook.ring] in the foreground colour inside its edge, concentric with its corner;
 * it is drawn over its neighbours meanwhile. No shadow, no glow. The chain's outermost modifier, so the view's clip does not cut it.
 */
/** The focus look of a view whose corners are set corner by corner ([CornerRadii]): ringed in its largest. */
fun Modifier.bloomFocusLook(corner: CornerRadii): Modifier =
  bloomFocusLook(maxOf(maxOf(corner.topStart, corner.topEnd), maxOf(corner.bottomEnd, corner.bottomStart)))

fun Modifier.bloomFocusLook(corner: Dp = 0.dp, cornerSide: CornerSide = CornerSide.all): Modifier = composed {
  this.then(FocusLookElement(corner, cornerSide, Colors.foreground))
}

/** A section's state: the `.defaultFocus()` view inside it, its first entry's target. */
internal class FocusSection {
  var preferred: FocusRequester? by mutableStateOf(null)
  /** A section that does not remember is sending its entry on to [preferred] (`bloomFocusSection(false)`). */
  var sending = false
}

/**
 * What a `.defaultFocus()` view knows of where it is: in a section (its fallback), or alone (it takes the focus); and, in one, whether
 * it is where every section around it starts ([starts], read from its node).
 */
internal class DefaultFocusLink(val requester: FocusRequester) {
  var inSection = false
  var starts: () -> Boolean = { false }
}

/**
 * Whether the keys have moved the focus or pressed yet: until then a `.defaultFocus()` in a section may take the focus (the app's
 * start). The generated `MainActivity` hands it every key (`BloomInput.key` does, before any shortcut).
 */
object BloomFocusStart {
  var moved = false
    private set

  /** A `.defaultFocus()` is taking the focus as the app's start (the TV host lets that one in, [BloomTvHost]). */
  internal var taking = false

  private val KEYS = setOf(
    android.view.KeyEvent.KEYCODE_DPAD_UP, android.view.KeyEvent.KEYCODE_DPAD_DOWN, android.view.KeyEvent.KEYCODE_DPAD_LEFT,
    android.view.KeyEvent.KEYCODE_DPAD_RIGHT, android.view.KeyEvent.KEYCODE_DPAD_CENTER, android.view.KeyEvent.KEYCODE_ENTER,
    android.view.KeyEvent.KEYCODE_NUMPAD_ENTER, android.view.KeyEvent.KEYCODE_TAB,
  )

  /** A key going down: one that moves or presses ends the start. */
  fun saw(event: android.view.KeyEvent) {
    if (event.action == android.view.KeyEvent.ACTION_DOWN && event.keyCode in KEYS) moved = true
  }
}

private const val FOCUS_SECTION_KEY = "so.oxy.bloom.FocusSection"
private const val DEFAULT_FOCUS_KEY = "so.oxy.bloom.DefaultFocus"

private data class FocusSectionElement(val section: FocusSection) : ModifierNodeElement<FocusSectionNode>() {
  override fun create() = FocusSectionNode(section)
  override fun update(node: FocusSectionNode) {
    node.section = section
  }
}

private class FocusSectionNode(var section: FocusSection) : Modifier.Node(), TraversableNode {
  override val traverseKey: Any = FOCUS_SECTION_KEY
}

private data class DefaultFocusElement(val link: DefaultFocusLink) : ModifierNodeElement<DefaultFocusNode>() {
  override fun create() = DefaultFocusNode(link)
  override fun update(node: DefaultFocusNode) {
    node.link = link
  }
}

private class DefaultFocusNode(var link: DefaultFocusLink) : Modifier.Node(), TraversableNode {
  override val traverseKey: Any = DEFAULT_FOCUS_KEY
  private var section: FocusSection? = null

  override fun onAttach() {
    val found = (findNearestAncestor(FOCUS_SECTION_KEY) as? FocusSectionNode)?.section
    section = found
    link.inSection = found != null
    link.starts = ::starts
    found?.preferred = link.requester
  }

  override fun onDetach() {
    section?.let { if (it.preferred === link.requester) it.preferred = null }
    section = null
    link.starts = { false }
  }

  /**
   * Whether this view is where the sections around it start, out to the outermost: its section's `.defaultFocus()`, inside a view that is
   * its own section's `.defaultFocus()`, and so on (a TV's first card: its row's, the row its page's, the page its shell's).
   */
  private fun starts(): Boolean {
    if (!isAttached) return false
    var view: DefaultFocusNode = this
    while (true) {
      val around = view.findNearestAncestor(FOCUS_SECTION_KEY) as? FocusSectionNode ?: return true
      if (around.section.preferred !== view.link.requester) return false
      val outer = around.findNearestAncestor(FOCUS_SECTION_KEY) as? FocusSectionNode ?: return true
      val holder = around.findNearestAncestor(DEFAULT_FOCUS_KEY) as? DefaultFocusNode ?: return false
      // The view holding this section must be inside the next section out, not around it.
      if (holder.findNearestAncestor(FOCUS_SECTION_KEY) !== outer) return false
      view = holder
    }
  }
}

private data class FocusLookElement(val corner: Dp, val cornerSide: CornerSide, val ring: Color) :
  ModifierNodeElement<FocusLookNode>() {
  override fun create() = FocusLookNode(corner, cornerSide, ring)
  override fun update(node: FocusLookNode) {
    node.corner = corner
    node.cornerSide = cornerSide
    node.ring = ring
  }
}

internal class FocusLookNode(var corner: Dp, var cornerSide: CornerSide, var ring: Color) :
  Modifier.Node(),
  FocusEventModifierNode,
  FocusRequesterModifierNode,
  LayoutModifierNode,
  DrawModifierNode,
  CompositionLocalConsumerModifierNode {
  /** The row it is a card of ([RowFocus]), none outside a row. */
  private var row: RowFocus? = null

  // A focusable view drawn in a screen: the screen, if it waits for one to take the focus, takes it now. In a row, it is one of its cards.
  override fun onAttach() {
    currentValueOf(LocalScreenFocus)?.join()
    row = currentValueOf(LocalRowFocus)?.also { it.cards.add(this) }
  }

  override fun onDetach() {
    row?.let {
      it.cards.remove(this)
      if (it.focused === this) it.focused = null
    }
    row = null
  }

  /** Where it starts along its row, in the window: its left edge, its right one (negated) right to left, so the least is the first. */
  fun leading(rtl: Boolean): Float {
    val box = requireLayoutCoordinates().takeIf { it.isAttached } ?: return Float.MAX_VALUE
    val x = box.positionInRoot().x
    return if (rtl) -(x + box.size.width) else x
  }

  /** Where it starts down the window: its top edge (a grid's first card is its top row's). */
  fun top(): Float {
    val box = requireLayoutCoordinates().takeIf { it.isAttached } ?: return Float.MAX_VALUE
    return box.positionInRoot().y
  }

  /** 0 at rest, 1 focused: the growth and the ring's opacity, on the `select` spring. */
  private val shown = Animatable(0f)
  private var focused by mutableStateOf(false)

  override fun onFocusEvent(focusState: FocusState) {
    if (!isAttached) return
    // A screensaver draws no focus look: its focus is only where its keys go (`Screensaver.kt`), never a control to show.
    val on = focusState.isFocused && currentValueOf(LocalInputModeManager).inputMode == InputMode.Keyboard &&
      currentValueOf(LocalScreensaver) == null
    if (on == focused) return
    focused = on
    row?.let { if (on) it.focused = this else if (it.focused === this) it.focused = null }
    if (on) currentValueOf(LocalScreenFocus)?.last = { isAttached && requestFocus() }
    coroutineScope.launch {
      shown.animateTo(if (on) 1f else 0f, spring(dampingRatio = FocusLook.dampingRatio, stiffness = FocusLook.stiffness))
    }
  }

  // Drawn over its neighbours while focused (the growth reaches past its box).
  override fun MeasureScope.measure(measurable: Measurable, constraints: Constraints): MeasureResult {
    val placeable = measurable.measure(constraints)
    return layout(placeable.width, placeable.height) { placeable.place(0, 0, zIndex = if (focused) 1f else 0f) }
  }

  override fun ContentDrawScope.draw() {
    val t = shown.value
    if (t <= 0f) {
      drawContent()
      return
    }
    val content = this
    scale(1f + (FocusLook.scale - 1f) * t) {
      content.drawContent()
      val w = FocusLook.ring.toPx()
      val outline = cornerShape(concentric(corner, FocusLook.ring / 2), cornerSide)
        .createOutline(Size(size.width - w, size.height - w), layoutDirection, this)
      translate(w / 2, w / 2) { drawOutline(outline, ring.copy(alpha = ring.alpha * t), style = Stroke(w)) }
    }
  }
}

/**
 * Where a scroll holds the view the D-pad's focus is on while keys drive the app: [FocusLook.pivot] of the scroll's length from its
 * leading edge (Google TV's). A row's focused card stays put while the row moves under it, a page's focused row sits a third from the top;
 * near an end the scroll stops at its edge. Touch scrolls as before.
 */
@OptIn(androidx.compose.foundation.ExperimentalFoundationApi::class)
internal object FocusPivot : androidx.compose.foundation.gestures.BringIntoViewSpec {
  override fun calculateScrollDistance(offset: Float, size: Float, containerSize: Float): Float {
    val target = FocusLook.pivot * containerSize
    // A view longer than what is left after the pivot is shown from its end, a view longer than the scroll from its start.
    val leading = when {
      size > containerSize -> 0f
      containerSize - target < size -> containerSize - size
      else -> target
    }
    return offset - leading
  }
}

/**
 * `.focusScrollAnchor(…)` on a vertical `ScrollView` or `ScrollArea`: where that scroll holds the view the D-pad's focus is on while keys
 * drive the app. [third] is [FocusPivot], every page's; [center] its middle; [bottom] the view's foot `spec.tv.overscan` of the scroll's
 * length above the scroll's foot (clear of a TV's overscan and of the focus look's growth) when the view would go out at the foot, so
 * what is above it (a profile's head) scrolls away as the focus goes down; going up the scroll moves only when the view would go out at
 * the top, and a view in view never moves it (Instagram TV's profile grid, the least scroll).
 */
enum class FocusScrollAnchor { third, center, bottom }

/** [FocusScrollAnchor.center] and [FocusScrollAnchor.bottom] as Compose's spec; a view longer than the scroll shows from its start. */
@OptIn(androidx.compose.foundation.ExperimentalFoundationApi::class)
internal class FocusAnchorSpec(private val anchor: FocusScrollAnchor) : androidx.compose.foundation.gestures.BringIntoViewSpec {
  override fun calculateScrollDistance(offset: Float, size: Float, containerSize: Float): Float =
    focusScrollDistance(anchor, offset, size, containerSize)

  companion object {
    val center = FocusAnchorSpec(FocusScrollAnchor.center)
    val bottom = FocusAnchorSpec(FocusScrollAnchor.bottom)
  }
}

/**
 * How far a scroll moves to hold a view at [anchor]: the view's leading edge [offset] from the scroll's, its length [size], the scroll's
 * [containerSize]. Near either end the scroll stops at its edge (Compose clamps the distance).
 */
internal fun focusScrollDistance(anchor: FocusScrollAnchor, offset: Float, size: Float, containerSize: Float): Float = when {
  anchor == FocusScrollAnchor.third -> FocusPivot.calculateScrollDistance(offset, size, containerSize)
  size > containerSize -> offset
  anchor == FocusScrollAnchor.center -> offset + size / 2f - containerSize / 2f
  else -> {
    // The least scroll, as Instagram TV's profile grid: a view going out at the foot comes up until its foot is the room above the
    // scroll's (the focus going down leaves each row at the bottom and the head scrolls away); one going out at the top comes down until
    // its top is the room below the scroll's (going up, nothing moves while the row is in view); one in view stays. A view longer than
    // what the rooms leave shows from its start.
    val room = TvScreen.overscan * containerSize
    val foot = containerSize - room
    when {
      size > foot - room -> offset - room
      offset + size > foot -> offset + size - foot
      offset < room -> offset - room
      else -> 0f
    }
  }
}

/**
 * [FocusPivot] for a page's own vertical scroll, which knows how far it has scrolled ([scrolled], its state's value): a view the page
 * shows whole at its start (its foot above the overscan's room at the screen's foot) holds the page at its start, so the page's head (an
 * app's mark, a hero's title) stays on screen while the focus is on what the first screen shows: the app starting on a hero's Play, or
 * coming back up to it. Past the first screen it is [FocusPivot]: the focused row a third from the top (Google TV's, Leanback's
 * low-edge alignment).
 */
@OptIn(androidx.compose.foundation.ExperimentalFoundationApi::class)
internal class PageHeadPivot(private val scrolled: () -> Float) : androidx.compose.foundation.gestures.BringIntoViewSpec {
  override fun calculateScrollDistance(offset: Float, size: Float, containerSize: Float): Float =
    pageHeadScrollDistance(offset, size, containerSize, scrolled())
}

/**
 * How far a page's scroll moves for the view the focus is on: back to the page's start ([scrolled] up) when the view, at the page's
 * start, shows whole above the overscan's room at the foot; else [FocusPivot]'s distance. [offset] is the view's leading edge from the
 * scroll's, [scrolled] how far the page has scrolled.
 */
internal fun pageHeadScrollDistance(offset: Float, size: Float, containerSize: Float, scrolled: Float): Float {
  val fromStart = offset + scrolled
  val foot = containerSize - TvScreen.overscan * containerSize
  return if (fromStart >= 0f && fromStart + size <= foot) -scrolled else FocusPivot.calculateScrollDistance(offset, size, containerSize)
}

/**
 * The spec a vertical scroll uses while keys drive the app (the page's spec is then [FocusPivot], [BloomFocusHost]'s): its
 * `.focusScrollAnchor(anchor)`'s, else, given how far it has scrolled ([scrolled]), [PageHeadPivot]; else [outer] unchanged (touch).
 */
@OptIn(androidx.compose.foundation.ExperimentalFoundationApi::class)
internal fun focusAnchorSpec(
  anchor: FocusScrollAnchor?,
  outer: androidx.compose.foundation.gestures.BringIntoViewSpec,
  scrolled: (() -> Float)? = null,
): androidx.compose.foundation.gestures.BringIntoViewSpec =
  when {
    outer !== FocusPivot -> outer
    anchor == FocusScrollAnchor.center -> FocusAnchorSpec.center
    anchor == FocusScrollAnchor.bottom -> FocusAnchorSpec.bottom
    scrolled != null -> PageHeadPivot(scrolled)
    else -> outer
  }

/**
 * How a row (`ScrollArea(…).axis(.horizontal)`) brings the focused card into view while keys drive the app: the platform's least
 * scroll (the card stays where it is until it would leave the row, then shows at its edge), as a TV app's rows move; none while touch
 * drives it. A page's column keeps [FocusPivot].
 */
@OptIn(androidx.compose.foundation.ExperimentalFoundationApi::class)
internal val LocalRowBringIntoView =
  androidx.compose.runtime.staticCompositionLocalOf<androidx.compose.foundation.gestures.BringIntoViewSpec?> { null }

/**
 * The app's root host for the D-pad (the generated `MainActivity` draws it): while keys drive the app, every scroll holds the focused view
 * at [FocusPivot] (a row, [LocalRowBringIntoView]; a vertical scroll with `.focusScrollAnchor`, its anchor, [focusAnchorSpec]). The tree under it is the same either way, so a touch or a key changes no composition but this value.
 */
@OptIn(androidx.compose.foundation.ExperimentalFoundationApi::class)
@androidx.compose.runtime.Composable
fun BloomFocusHost(content: @androidx.compose.runtime.Composable () -> Unit) {
  val keys = LocalInputModeManager.current.inputMode == InputMode.Keyboard
  val touch = androidx.compose.foundation.gestures.LocalBringIntoViewSpec.current
  androidx.compose.runtime.CompositionLocalProvider(
    androidx.compose.foundation.gestures.LocalBringIntoViewSpec provides if (keys) FocusPivot else touch,
    LocalRowBringIntoView provides if (keys) touch else null,
  ) { content() }
}

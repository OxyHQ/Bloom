// The app's one bottom toolbar and its modes on Compose (the toolbar contract §10): the standard library's `BottomToolbarMode` (Navigation.bloom,
// which the runtime answers for, as it does for `Tab`), the channel a screen tells its mode by and the stack reads (`BottomToolbarHost`,
// one request per route), the live inset the toolbar publishes (`LocalBottomToolbarInset`), the full-screen presentations that hide it,
// and the island's field faces (search, the reply composer) that `FloatingBottomBar` (`Chrome.kt`) morphs between. The numbers and the
// rules are `BottomToolbarMotion.kt`'s.
package so.oxy.bloom.ui

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.wrapContentHeight
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.ime
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.text.BasicText
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.text.input.TextFieldLineLimits
import androidx.compose.foundation.text.input.TextFieldState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.MutableState
import androidx.compose.runtime.SideEffect
import androidx.compose.runtime.Stable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateListOf
import androidx.compose.runtime.mutableStateMapOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.setValue
import androidx.compose.runtime.snapshotFlow
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.layout.layout
import androidx.compose.ui.composed
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.focus.onFocusChanged
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.layout.onSizeChanged
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalFocusManager
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.TextRange
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardCapitalization
import androidx.compose.ui.unit.Density
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp

/** The standard library's `BottomToolbarAction`: one of a reply composer's actions at rest (Gallery, GIF), a Bloom icon name, its name and its press. */
class BottomToolbarAction(val icon: String, val label: String, val press: () -> Unit)

/**
 * The standard library's `BottomToolbarMode`: what a screen asks of the app's bottom toolbar (`.bottomToolbar(.reply(…))`). Its builders
 * (`.avatar`, `.action`, `.onSubmit`, `.onExpand`, `.sending`, `.onClose`) return a new mode, as the Bloom struct's do; the statics are top-level
 * (`BottomToolbarMode__reply`), as the standard library's static members are here.
 */
@Stable
class BottomToolbarMode(
  val kind: BottomToolbarKind,
  val prompt: String = "",
  val text: String = "",
  val onText: ((String) -> Unit)? = null,
  /** The reader's picture at the reply's start, at rest. */
  val picture: DestinationAvatar? = null,
  val actions: List<BottomToolbarAction> = emptyList(),
  val submit: ((String) -> Unit)? = null,
  val expand: ((String) -> Unit)? = null,
  /** A send under way. */
  val busy: Boolean = false,
  /** What search's close (×) does in place of Bloom's (`.onClose`): the screen decides what comes next. */
  val close: (() -> Unit)? = null,
  /** Fold the tab row away and keep the accessory in reach when scrolling. */
  val collapseToAccessory: Boolean = false,
) {
  /** The reader's picture at the reply's start. */
  fun avatar(picture: DestinationAvatar?): BottomToolbarMode = copy(picture = picture)

  /** One more action at rest. */
  fun action(icon: String, label: String, press: () -> Unit): BottomToolbarMode = copy(actions = actions + BottomToolbarAction(icon, label, press))

  /** What a submit does: search's, the reply's Send. */
  fun onSubmit(action: (String) -> Unit): BottomToolbarMode = copy(submit = action)

  /** What the reply's Expand (↗) does. */
  fun onExpand(action: (String) -> Unit): BottomToolbarMode = copy(expand = action)

  /** A send under way: Send waits and the field keeps its words. */
  fun sending(busy: Boolean): BottomToolbarMode = copy(busy = busy)

  /** What search's close (×) does in place of Bloom's: the screen decides what comes next (`mode = .tabs`). */
  fun onClose(action: () -> Unit): BottomToolbarMode = copy(close = action)

  private fun copy(
    picture: DestinationAvatar? = this.picture,
    actions: List<BottomToolbarAction> = this.actions,
    submit: ((String) -> Unit)? = this.submit,
    expand: ((String) -> Unit)? = this.expand,
    busy: Boolean = this.busy,
    close: (() -> Unit)? = this.close,
  ) = BottomToolbarMode(kind, prompt, text, onText, picture, actions, submit, expand, busy, close, collapseToAccessory)
}

/** `BottomToolbarMode.tabs`: the tabs on the island, the companion button beside it. */
val BottomToolbarMode__tabs: BottomToolbarMode get() = BottomToolbarMode(BottomToolbarKind.tabs)

/** A mini player or another accessory remains while the tabs fold away. */
val BottomToolbarMode__tabsWithAccessory: BottomToolbarMode
  get() = BottomToolbarMode(BottomToolbarKind.tabs, collapseToAccessory = true)

/** `BottomToolbarMode.hidden`: no toolbar. */
val BottomToolbarMode__hidden: BottomToolbarMode get() = BottomToolbarMode(BottomToolbarKind.hidden)

/** `BottomToolbarMode.docked`: the tabs, never folding while the screen is in front; the page is the room above them (a reel). */
val BottomToolbarMode__docked: BottomToolbarMode get() = BottomToolbarMode(BottomToolbarKind.docked)

/** `BottomToolbarMode.search(prompt, text:, onText:)`: the island as a search field. */
fun BottomToolbarMode__search(prompt: String, text: String, onText: (String) -> Unit): BottomToolbarMode =
  BottomToolbarMode(BottomToolbarKind.search, prompt, text, onText)

/** `BottomToolbarMode.reply(placeholder, text:, onText:)`: the island as a reply composer. */
fun BottomToolbarMode__reply(placeholder: String, text: String, onText: (String) -> Unit): BottomToolbarMode =
  BottomToolbarMode(BottomToolbarKind.reply, placeholder, text, onText)

/**
 * The toolbar's live inset (`LocalBottomToolbarInset`): its height and its foot above the window's bottom edge as drawn, folding, morphing
 * and hiding included, and the accessory's room above it. Read it where the room is used ([px] in a layout or a draw block): the motion
 * moves it each frame, and what reads it there is laid out again in the same frame, with nothing composed again.
 */
@Stable
class BottomToolbarInset internal constructor() {
  /** The room the toolbar rests at for the mode the stack has now, before the toolbar has drawn it (set by the stack as it composes). */
  internal var resting: Density.() -> Int = { 0 }

  /** The room as the toolbar draws it, its motion included (set by the toolbar once it is composed). */
  internal var drawn: (Density.() -> Int)? = null

  /**
   * The inset in px, as of the call. In the frame the stack first lays out its screens the toolbar is not composed yet (it is composed after
   * them, to read the mode they tell): their room is then the one it will rest at.
   */
  fun px(density: Density): Int = (drawn ?: resting).invoke(density)

  /** The inset in dp, read while composing (what reads it composes again as it moves). */
  val dp: Dp
    @Composable get() = with(LocalDensity.current) { px(this).toDp() }
}

/** The app's bottom toolbar's live inset ([BottomToolbarInset]); outside a stack, none. */
val LocalBottomToolbarInset = staticCompositionLocalOf { BottomToolbarInset() }

/** A route can change its colours without asking the app's toolbar for a different mode. */
internal data class ToolbarTheme(
  val palette: BloomPalette,
  val dark: Boolean,
  val surface: androidx.compose.ui.graphics.Color,
  val colors: Map<String, Long>,
)

/**
 * What a route's screen asks of the toolbar (its chromes claim it, [claim]): its mode, and whether it draws a bar of its own in the tabs'
 * place. A route may have several chromes, one inside another (an app's foot bar around each screen, `.bottomToolbar(AppFoot, …)`, and the
 * screen's own `.bottomToolbar(.reply(…))` inside it): their claims are merged, as SwiftUI's preference merges a screen's views, so one
 * chrome composed again never takes what another asked. The mode is the innermost claim's that declares one (the last chrome first
 * composed); a bar of its own is any claim's, and keeps the tabs only when every such bar does. The innermost screen supplies the theme.
 */
@Stable
internal class ScreenToolbarRequest {
  /** One chrome's claim. */
  private class Claim(val mode: BottomToolbarMode?, val ownBar: Boolean, val keepsTabs: Boolean, val theme: ToolbarTheme?)

  /** The claims by their chrome, in the order the chromes first claimed (outer first). */
  private val claims = mutableStateListOf<Pair<Any, Claim>>()

  val mode: BottomToolbarMode?
    get() = claims.lastOrNull { it.second.mode != null }?.second?.mode
  val theme: ToolbarTheme?
    get() = claims.lastOrNull { it.second.theme != null }?.second?.theme
  val ownBar: Boolean
    get() = claims.any { it.second.ownBar }
  val keepsTabs: Boolean
    get() = claims.any { it.second.ownBar } && claims.all { !it.second.ownBar || it.second.keepsTabs }

  /** The search's close was pressed: the route's `.search` gives way to the mode under it until it asks for search again. */
  var searchClosed by mutableStateOf(false)

  fun claim(by: Any, mode: BottomToolbarMode?, ownBar: Boolean, keepsTabs: Boolean, theme: ToolbarTheme? = null) {
    val at = claims.indexOfFirst { it.first === by }
    val held = if (at < 0) null else claims[at].second
    if (held != null && held.mode === mode && held.ownBar == ownBar && held.keepsTabs == keepsTabs && held.theme == theme) return
    val next = by to Claim(mode, ownBar, keepsTabs, theme)
    if (at < 0) claims.add(next) else claims[at] = next
    if (this.mode?.kind != BottomToolbarKind.search && searchClosed) searchClosed = false
  }

  /**
   * Whether another chrome of the route declares `.hidden` (a full-screen route inside an app's foot bar): the bar [by] draws steps aside
   * with the toolbar, so the app keeps no list of such routes.
   */
  fun hiddenByAnother(by: Any): Boolean = claims.any { it.first !== by && it.second.mode?.kind == BottomToolbarKind.hidden }

  fun release(by: Any) {
    val at = claims.indexOfFirst { it.first === by }
    if (at < 0) return
    claims.removeAt(at)
    if (this.mode?.kind != BottomToolbarKind.search) searchClosed = false
  }
}

/** The request of the route the views in scope are drawn in; none where a screen does not speak for the app's toolbar (a sheet's). */
internal val LocalScreenToolbarRequest = staticCompositionLocalOf<ScreenToolbarRequest?> { BottomToolbarHost.App.loose }

/** The route in front as the toolbar reads it: its request's key, and whether it is a sheet. */
internal class ToolbarFront(val key: Any?, val sheet: Boolean)

/**
 * The channel between the screens and the one toolbar (no app glue, the contract's "Who negotiates what"): each route's request, the
 * route in front ([front], set by the stack), the full-screen presentations up, and the toolbar's live [inset]. A `NavigationStack` owns
 * one ([stack]); a stack within a screen of another, with no tabs of its own, speaks through the outer one. [App] is the app's, for a
 * screen and a `BottomBar` drawn outside any stack.
 */
@Stable
class BottomToolbarHost internal constructor(internal val stack: Boolean) {
  private val requests = mutableStateMapOf<Any, ScreenToolbarRequest>()

  /** The request of a screen outside any stack ([App]'s). */
  internal val loose = ScreenToolbarRequest()

  /** How many full-screen presentations are up ([HidesBottomToolbar]). */
  internal var presentations by mutableIntStateOf(0)

  /** How many bars the app draws itself (`BottomBar`) under this host: a stack with no tabs then draws none of its own. */
  internal var appBars by mutableIntStateOf(0)

  internal var front: () -> ToolbarFront = { ToolbarFront(null, sheet = false) }

  /** The toolbar's live inset. */
  val inset = BottomToolbarInset()

  internal fun request(key: Any): ScreenToolbarRequest = requests.getOrPut(key) { ScreenToolbarRequest() }

  internal fun forget(key: Any) {
    requests.remove(key)
  }

  /** The stacks drawn inside this host's views that own a toolbar of their own (a shell's stack inside its footer's chrome). */
  internal val inner = androidx.compose.runtime.mutableStateListOf<BottomToolbarHost>()

  /**
   * Whether a stack drawn inside asks for no toolbar: its screen in front declares `.hidden` (a full-screen route) or a full-screen
   * presentation is up there. A shell's footer around the stack (`AppShell`'s, `scope: "panel"`) steps aside with it.
   */
  internal fun innerAsksNone(): Boolean =
    inner.any { it.presentations > 0 || it.frontRequest()?.mode?.kind == BottomToolbarKind.hidden || it.innerAsksNone() }

  /** The request of the route in front. */
  internal fun frontRequest(): ScreenToolbarRequest? = front().key?.let { requests[it] } ?: if (stack) null else loose

  /**
   * Search's close (×): the screen's own (`.onClose`), which decides what comes next; else the words cleared (`onText("")`) and the
   * route's search set aside, the mode under it again until the screen asks for search again.
   */
  internal fun closeSearch() {
    val request = frontRequest() ?: return
    val declared = request.mode
    val close = declared?.close
    if (close != null) return close()
    declared?.onText?.invoke("")
    request.searchClosed = true
  }

  /** The mode the toolbar takes now ([resolveBottomToolbarKind]): the declared mode itself when it holds, else the kind it gives way to. */
  internal fun mode(embedded: Boolean = false): BottomToolbarMode {
    val at = front()
    val request = at.key?.let { requests[it] } ?: if (stack) null else loose
    val declared = request?.mode
    val kind = resolveBottomToolbarKind(
      // An owned bottom toolbar hides the window's tabs, never its own children.
      declared?.kind, !embedded && request?.ownBar == true, request?.keepsTabs == true, at.sheet, presentations, request?.searchClosed == true,
    )
    return if (declared != null && declared.kind == kind) declared else BottomToolbarMode(kind)
  }

  companion object {
    /** The app's own channel, outside any stack. */
    val App = BottomToolbarHost(stack = false)
  }
}

/** The channel of the toolbar the views in scope belong to. */
val LocalBottomToolbarHost = staticCompositionLocalOf { BottomToolbarHost.App }

/**
 * A full-screen presentation (`.fullScreenCover`, `Gallery`, a `BottomSheet` sized `.fullScreen`, a video in full screen) hides the app's
 * toolbar while [up], through the same motion as `.hidden`, and gives it back as it closes. Called where the presentation is declared
 * (the composition that presents it), never inside its window: the toolbar belongs to the window under it, which a transparent
 * presentation (the stories viewer's) shows through.
 */
@Composable @androidx.compose.ui.UiComposable
internal fun HidesBottomToolbar(up: Boolean) {
  val host = LocalBottomToolbarHost.current
  DisposableEffect(host, up) {
    if (up) host.presentations++
    onDispose { if (up) host.presentations-- }
  }
}

/**
 * `.stepsAsideForFullScreen()`: a shell's own layer over the page (BloomUI's `AppShell` corner) steps aside with the app's bottom toolbar
 * while the screen in front declares `.hidden` (a full-screen route) or a full-screen presentation is up, as a shell's footer does
 * ([BottomToolbarHost.innerAsksNone]): out of sight, of reach, of the accessibility tree and of the layout (it measures nothing).
 */
fun Modifier.bloomStepsAsideForFullScreen(): Modifier = composed {
  val host = LocalBottomToolbarHost.current
  val aside = host.presentations > 0 || host.frontRequest()?.mode?.kind == BottomToolbarKind.hidden || host.innerAsksNone()
  if (!aside) Modifier
  else Modifier
    .clearAndSetSemantics {}
    .layout { _, _ -> layout(0, 0) {} }
}

/**
 * A screen's claim on the toolbar, from its chrome ([ScreenChrome]): its mode, or its own bar in the tabs' place (`keepsTabs`: over
 * them). Written while composing, so the toolbar (composed after the screens at the stack's root) takes it in the same frame. Answers
 * whether the chrome's own bar steps aside: another chrome of the route (a screen inside it) declares `.hidden`, or a stack drawn inside
 * it (a shell's footer around the app's stack) asks for no toolbar ([BottomToolbarHost.innerAsksNone]).
 */
@Composable @androidx.compose.ui.UiComposable
internal fun ClaimBottomToolbar(mode: BottomToolbarMode?, ownBar: Boolean, keepsTabs: Boolean): Boolean {
  val request = LocalScreenToolbarRequest.current ?: return false
  val host = LocalBottomToolbarHost.current
  val owner = remember { Any() }
  val theme = ToolbarTheme(BloomTheme.palette, LocalDark.current, Colors.surfaceFill, LocalThemeColors.current)
  request.claim(owner, mode, ownBar, keepsTabs, theme)
  DisposableEffect(request, owner) { onDispose { request.release(owner) } }
  return ownBar && (request.hiddenByAnother(owner) || host.innerAsksNone())
}

/** The typography of a field's words in the island: 15 on 17, so one line stands in the 48 pill and four make it 92. */
@Composable @androidx.compose.ui.UiComposable
private fun islandWords(color: androidx.compose.ui.graphics.Color) =
  Font.body.copy(fontSize = if (adaptiveTouch) 16.sp else 15.sp, lineHeight = BottomToolbarMetrics.LINE.sp, color = color, fontFamily = BloomFonts.sans())

/** A glyph-only Button of the island (an action, Expand): Bloom's Button, plain and neutral, round. */
@Composable @androidx.compose.ui.UiComposable
private fun IslandGlyph(icon: IconData, label: String, onPress: () -> Unit) {
  Button(
    content = { Icon(icon) },
    onPress = onPress,
    style = ButtonStyle.plain,
    tint = Tone.neutral,
    iconOnly = true,
    shape = ButtonShape.circle,
    label = label,
  )
}

/**
 * The reply composer's face (§10): at rest the reader's avatar (24, 12 in), the placeholder, the actions and Expand; [focused] in place
 * (a tap), the avatar gone and the words from the inner edge; with words the actions give way. The words grow the pill upward to four
 * lines, then scroll; their height is told to [onWordsHeight] (px) for the pill's. Back with no words gives the focus up, and so does
 * the keyboard leaving with none.
 */
@Composable @androidx.compose.ui.UiComposable
internal fun ReplyFace(
  mode: BottomToolbarMode,
  field: TextFieldState,
  focused: MutableState<Boolean>,
  onWordsHeight: (Int) -> Unit,
  modifier: Modifier = Modifier,
) {
  val m = BottomToolbarMetrics
  val palette = fieldPalette()
  val words = field.text
  val parts = replyParts(focused.value, words.isNotEmpty(), mode.picture != null, mode.actions.isNotEmpty(), mode.expand != null, mode.submit != null)
  val focusManager = LocalFocusManager.current
  val requester = remember { FocusRequester() }
  // The keyboard put away (the platform's Back takes it first) with no words: the pill goes back to rest.
  val density = LocalDensity.current
  val ime = WindowInsets.ime
  val latestWords by rememberUpdatedState(words)
  LaunchedEffect(ime, density) {
    var up = false
    snapshotFlow { ime.getBottom(density) > 0 }.collect { now ->
      if (up && !now && focused.value && replyBackDropsFocus(true, latestWords.isNotEmpty())) focusManager.clearFocus()
      up = now
    }
  }
  androidx.activity.compose.BackHandler(enabled = replyBackDropsFocus(focused.value, words.isNotEmpty())) { focusManager.clearFocus() }
  Row(modifier.fillMaxSize(), verticalAlignment = Alignment.Bottom) {
    if (parts.avatar) {
      Box(Modifier.padding(start = m.AVATAR_INSET.dp).size(m.AVATAR.dp, m.PILL.dp), contentAlignment = Alignment.Center) {
        DestinationAvatarGlyph(mode.picture!!, Modifier.size(m.AVATAR.dp))
      }
    }
    Box(
      Modifier
        .weight(1f)
        .heightIn(min = m.PILL.dp)
        .padding(start = if (parts.avatar) 8.dp else 16.dp, end = 4.dp, top = m.TEXT_PAD.dp, bottom = m.TEXT_PAD.dp),
      contentAlignment = Alignment.CenterStart,
    ) {
      if (words.isEmpty()) BasicText(mode.prompt, style = islandWords(palette.placeholder), maxLines = 1)
      BasicTextField(
        state = field,
        readOnly = mode.busy,
        textStyle = islandWords(palette.text),
        lineLimits = TextFieldLineLimits.MultiLine(maxHeightInLines = m.MAX_LINES),
        cursorBrush = SolidColor(palette.ringFocus),
        keyboardOptions = KeyboardOptions(capitalization = KeyboardCapitalization.Sentences),
        // Its own height (one line to four), not the pill's: the pill is sized from it.
        modifier = Modifier
          .fillMaxWidth()
          .wrapContentHeight(unbounded = true)
          .onSizeChanged { onWordsHeight(it.height) }
          .focusRequester(requester)
          .onFocusChanged { if (focused.value != it.isFocused) focused.value = it.isFocused }
          .semantics { contentDescription = mode.prompt },
      )
    }
    if (parts.actions) {
      for (action in mode.actions) {
        Box(Modifier.size(if (adaptiveTouch) ChromeMetrics.touchTarget else 40.dp, m.PILL.dp), contentAlignment = Alignment.Center) {
          IslandGlyph(Icons.named(action.icon).first, action.label, action.press)
        }
      }
    }
    if (parts.expand) {
      val expand = mode.expand!!
      Box(Modifier.padding(end = 4.dp).size(if (adaptiveTouch) ChromeMetrics.touchTarget else 40.dp, m.PILL.dp), contentAlignment = Alignment.Center) {
        IslandGlyph(Icons.named("arrowRightUp").first, so.oxy.bloom.std.BloomWords.expand) { expand(field.text.toString()) }
      }
    }
  }
}

/**
 * The IME owns one buffer across keystrokes, including selection and composing
 * spans. A toolbar may be laid out before its screen publishes the latest edit.
 * Treat delayed echoes as acknowledgements. Only a new value from the screen
 * (clear, restoring a draft, etc.) should replace the buffer.
 */
private class ToolbarEditor(text: String) {
  val field = TextFieldState(text)
  private var published = text
  private var sent = text
  private val pending = ArrayDeque<String>()

  fun changed(text: String, send: ((String) -> Unit)?) {
    if (text == sent || send == null) return
    sent = text
    // Bound the history if a host stops publishing or coalesces many edits.
    if (pending.size == 32) pending.removeFirst()
    pending.addLast(text)
    send(text)
  }

  fun accept(text: String) {
    if (text == published) return
    published = text
    if (text == sent) {
      pending.clear()
      return
    }
    while (pending.isNotEmpty()) {
      if (pending.removeFirst() == text) return
    }
    sent = text
    if (text.contentEquals(field.text)) return
    field.edit {
      val before = toString()
      val start = mapOffset(before, text, selection.start)
      val end = mapOffset(before, text, selection.end)
      replace(0, length, text)
      selection = TextRange(start, end)
    }
  }
}

@Composable @androidx.compose.ui.UiComposable
internal fun rememberToolbarField(mode: BottomToolbarMode): TextFieldState {
  val editor = remember { ToolbarEditor(mode.text) }
  val send by rememberUpdatedState(mode.onText)
  SideEffect { editor.accept(mode.text) }
  LaunchedEffect(editor) {
    snapshotFlow { editor.field.text.toString() }.collect { editor.changed(it, send) }
  }
  return editor.field
}

/**
 * The search face: the search glyph and a field with the mode's prompt, focused as it comes (the mode is a search being typed); the
 * keyboard's search key runs `.onSubmit` with the words. Its close is the companion button ([IslandClose]).
 */
@Composable @androidx.compose.ui.UiComposable
internal fun SearchFace(mode: BottomToolbarMode, focused: MutableState<Boolean>, modifier: Modifier = Modifier) {
  val palette = fieldPalette()
  val requester = remember { FocusRequester() }
  LaunchedEffect(Unit) { runCatching { requester.requestFocus() } }
  val field = rememberToolbarField(mode)
  // BasicTextField owns the full island. Its decoration shares pointer input
  // and the IME session with the text, even over the glyph or the padding.
  BasicTextField(
    state = field,
    lineLimits = TextFieldLineLimits.SingleLine,
    textStyle = islandWords(palette.text),
    cursorBrush = SolidColor(palette.ringFocus),
    keyboardOptions = KeyboardOptions(imeAction = ImeAction.Search, autoCorrectEnabled = false),
    onKeyboardAction = { mode.submit?.invoke(field.text.toString()) },
    modifier = modifier.fillMaxSize().focusRequester(requester)
      .onFocusChanged { if (focused.value != it.isFocused) focused.value = it.isFocused }
      .semantics { contentDescription = mode.prompt },
    decorator = { inner ->
      Row(Modifier.fillMaxSize().padding(horizontal = 16.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
        GlyphOf(Icons.named("search").first, ChromeMetrics.searchIcon, palette.icon)
        Box(Modifier.weight(1f), contentAlignment = Alignment.CenterStart) {
          if (field.text.isEmpty()) BasicText(mode.prompt, style = islandWords(palette.placeholder), maxLines = 1, modifier = Modifier.clearAndSetSemantics {})
          inner()
        }
      }
    },
  )
}

/** The companion button of a field: Bloom's Button, a 48 circle on the toolbar's glass. */
@Composable @androidx.compose.ui.UiComposable
internal fun IslandClose(onPress: () -> Unit) {
  Button(
    content = { Icon(Icons.close) },
    onPress = onPress,
    style = ButtonStyle.glass,
    tint = Tone.neutral,
    iconOnly = true,
    shape = ButtonShape.circle,
    label = so.oxy.bloom.std.BloomWords.close,
    modifier = Modifier.size(BottomToolbarMetrics.COMPANION.dp),
  )
}

/** Send, in the companion slot while the reply has words: a 48 circle in the accent, an up arrow; it waits while [BottomToolbarMode.busy]. */
@Composable @androidx.compose.ui.UiComposable
internal fun IslandSend(mode: BottomToolbarMode, field: TextFieldState) {
  Button(
    content = { Icon(Icons.named("arrowUp").first) },
    onPress = { mode.submit?.invoke(field.text.toString()) },
    style = ButtonStyle.glassProminent,
    tint = Tone.primary,
    loading = mode.busy,
    iconOnly = true,
    shape = ButtonShape.circle,
    label = so.oxy.bloom.std.BloomWords.send,
    modifier = Modifier.size(BottomToolbarMetrics.COMPANION.dp),
  )
}

/**
 * `BottomAccessory.show(id, view)` (BottomAccessory.bloom): the views the app's bottom toolbar keeps above its island on every screen,
 * written from anywhere (a call minimised: CallUI's `CallDock`). [FloatingBottomBar], the stack's toolbar and a `BottomBar` the app
 * draws itself, draws the one shown last in its accessory slot, in place of its own `.accessory`, in every mode but `.hidden`. Shown again
 * under its id, a view is replaced in its place; hidden, the one before it comes back. Main thread.
 */
object ShellAccessories {
  class Entry(val id: String, val view: @Composable () -> Unit)

  private val shown = mutableStateListOf<Entry>()

  /** The one the bar draws: shown last, or none. Read in composition, so a bar follows it. */
  val front: Entry? get() = shown.lastOrNull()

  fun show(id: String, view: @Composable () -> Unit) {
    val at = shown.indexOfFirst { it.id == id }
    if (at < 0) shown.add(Entry(id, view)) else shown[at] = Entry(id, view)
  }

  fun hide(id: String) {
    shown.removeAll { it.id == id }
  }
}

package org.oxy.robolectric

import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.input.key.Key
import androidx.compose.ui.platform.ComposeView
import androidx.compose.ui.test.assertIsFocused
import androidx.compose.ui.test.assertIsNotEnabled
import androidx.compose.ui.test.assertIsNotFocused
import androidx.compose.ui.test.assertTextEquals
import androidx.compose.ui.test.junit4.v2.createEmptyComposeRule
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performImeAction
import androidx.compose.ui.test.performKeyInput
import androidx.compose.ui.test.performTextInput
import androidx.compose.ui.test.performTextInputSelection
import androidx.compose.ui.test.pressKey
import androidx.compose.ui.text.TextRange
import androidx.compose.ui.unit.Density
import androidx.compose.ui.unit.dp
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertSame
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.Robolectric
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.annotation.Config
import so.oxy.bloom.std.Binding
import so.oxy.bloom.std.BloomPlatform
import so.oxy.bloom.std.BloomWords
import so.oxy.bloom.ui.BarFold
import so.oxy.bloom.ui.BarItem
import so.oxy.bloom.ui.BloomThemeProvider
import so.oxy.bloom.ui.BottomBar
import so.oxy.bloom.ui.BottomBarStyle
import so.oxy.bloom.ui.BottomToolbar
import so.oxy.bloom.ui.BottomToolbarHost
import so.oxy.bloom.ui.BottomToolbarInset
import so.oxy.bloom.ui.BottomToolbarKind
import so.oxy.bloom.ui.BottomToolbarMode
import so.oxy.bloom.ui.BottomToolbarMode__docked
import so.oxy.bloom.ui.BottomToolbarMode__hidden
import so.oxy.bloom.ui.BottomToolbarMode__reply
import so.oxy.bloom.ui.BottomToolbarMode__search
import so.oxy.bloom.ui.BottomToolbarMode__tabs
import so.oxy.bloom.ui.Button
import so.oxy.bloom.ui.ChromeMetrics
import so.oxy.bloom.ui.ClaimBottomToolbar
import so.oxy.bloom.ui.Colors
import so.oxy.bloom.ui.FloatingBottomBar
import so.oxy.bloom.ui.HidesBottomToolbar
import so.oxy.bloom.ui.Icons
import so.oxy.bloom.ui.LocalBottomToolbarHost
import so.oxy.bloom.ui.LocalDark
import so.oxy.bloom.ui.LocalPanelBarFold
import so.oxy.bloom.ui.LocalScreenToolbarRequest
import so.oxy.bloom.ui.ScreenToolbarRequest
import so.oxy.bloom.ui.Search
import so.oxy.bloom.ui.Tab
import so.oxy.bloom.ui.TopToolbarPresentation
import so.oxy.bloom.ui.ToolbarFront
import so.oxy.bloom.ui.pageFoot

/**
 * The app's one bottom toolbar on Compose (the toolbar contract §10): it morphs between the modes the screen in front asks for and is never
 * mounted again; the reply composer shows its parts as its state asks; the live inset follows the fold while a reel's page (`.docked`)
 * keeps its room; a full-screen presentation hides it. Animations are off on Robolectric's clock only as far as `waitForIdle` lets them
 * finish: every check is read once the toolbar is idle.
 */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34], qualifiers = "w412dp-h915dp")
class BottomToolbarModesTest {
  @get:Rule val compose = createEmptyComposeRule()

  @Before fun installPlatform() = BloomPlatform.install(RuntimeEnvironment.getApplication())

  private fun show(content: @Composable () -> Unit): ComposeView {
    val activity = Robolectric.buildActivity(MainActivity::class.java).setup().get()
    val view = ComposeView(activity)
    activity.setContentView(view)
    view.setContent { BloomThemeProvider { content() } }
    compose.waitForIdle()
    return view
  }

  private val items = listOf(
    BarItem("Home", Icons.named("home").first, Icons.named("home").second),
    BarItem("Search", Icons.named("search").first, Icons.named("search").second),
  )

  private fun px(inset: BottomToolbarInset): Int = inset.px(Density(RuntimeEnvironment.getApplication()))

  /** Tabs, a reply, a search, hidden and back: the same toolbar throughout (its live inset's reading is the one it composed first). */
  @Test fun theModesMorphOneToolbar() {
    var mode by mutableStateOf(BottomToolbarMode__tabs)
    val inset = BottomToolbarInset()
    show { FloatingBottomBar(items, selected = 0, onSelect = {}, mode = mode, inset = inset) }
    val first = inset.drawn
    assertNotNull("the toolbar publishes no live inset", first)
    for (next in listOf(BottomToolbarMode__reply("Reply", "", {}), BottomToolbarMode__search("Search", "", {}), BottomToolbarMode__hidden, BottomToolbarMode__tabs)) {
      mode = next
      compose.waitForIdle()
      assertSame("the toolbar was mounted again for ${next.kind}", first, inset.drawn)
    }
  }

  @Test fun panelTabsKeepOneHorizontalInsetWithAndWithoutAControlRow() {
    val panel = BarFold(1f)
    val tabs = (1..5).map { Tab("$it", "Tab $it", "home") }
    var wrapped by mutableStateOf(false)
    val view = show {
      CompositionLocalProvider(LocalPanelBarFold provides panel) {
        Box(Modifier.width(320.dp)) {
          if (wrapped) {
            BottomToolbar(presentation = TopToolbarPresentation.floating) {
              BottomBar(tabs, null, BottomBarStyle.glass, Modifier.padding(horizontal = ChromeMetrics.barInset))
            }
          } else {
            BottomBar(tabs, null, BottomBarStyle.glass)
          }
        }
      }
    }
    val expected = (ChromeMetrics.barInset + ChromeMetrics.rowPad).value * view.resources.displayMetrics.density
    for (inRow in listOf(false, true)) {
      wrapped = inRow
      compose.waitForIdle()
      val left = compose.onNodeWithContentDescription("Tab 1").fetchSemanticsNode().boundsInRoot.left
      assertEquals("tab inset with control row = $inRow", expected, left, 1f)
    }
  }

  @Test fun clearUsesTheBindingOrTheOverrideAndKeepsFocus() {
    var query by mutableStateOf("Pier")
    var editable by mutableStateOf(false)
    var custom by mutableStateOf(false)
    var clears = 0
    show {
      val clearAction: (() -> Unit)? = if (custom) ({ clears++; query = "All" }) else null
      Search(Binding({ query }, { query = it }), label = "Places", editable = editable, onClearText = clearAction)
    }
    val clear = compose.onNodeWithContentDescription(BloomWords.clearSearch)
    clear.assertIsNotEnabled()
    editable = true
    clear.performClick()
    compose.onNodeWithContentDescription("Places").assertIsFocused()
    assertEquals("", query)
    clear.assertDoesNotExist()
    custom = true
    query = "Pier"
    clear.performClick()
    compose.waitForIdle()
    assertEquals(1, clears)
    assertEquals("All", query)
  }

  @Test fun aFloatingQueryCanBeClearedAfterDismissingTheKeyboard() {
    var query by mutableStateOf("")
    show {
      // Robolectric is in keyboard mode. A lone field regains default focus
      // immediately on submit, so provide a destination as a real page does.
      Column {
        Button("Filters", onPress = {})
        BottomToolbar(presentation = TopToolbarPresentation.floating) {
          Search(Binding({ query }, { query = it }), label = "Places")
        }
      }
    }
    val field = compose.onNodeWithContentDescription("Places")
    val clear = compose.onNodeWithContentDescription(BloomWords.clearSearch)
    field.performTextInput("Pier")
    clear.assertDoesNotExist()
    field.performImeAction()
    field.assertIsNotFocused()
    assertEquals("Pier", query)
    clear.performClick()
    field.assertIsFocused()
    assertEquals("", query)
    clear.assertDoesNotExist()
  }

  /** The panel can still publish its previous mode while the focused editor receives the next key. */
  @Test fun toolbarSearchKeepsTheCaretUntilThePanelPublishesTheQuery() {
    var published by mutableStateOf("")
    val changes = mutableListOf<String>()
    var submitted = ""
    show {
      val mode = BottomToolbarMode__search("Find photos", published) { changes.add(it) }
        .onSubmit { submitted = it }
      FloatingBottomBar(items, selected = 0, onSelect = {}, mode = mode)
    }
    val field = compose.onNodeWithContentDescription("Find photos")
    for (letter in "puerto") field.performTextInput(letter.toString())
    field.assertTextEquals("puerto").performImeAction()
    assertEquals(listOf("p", "pu", "pue", "puer", "puert", "puerto"), changes)
    assertEquals("puerto", submitted)

    // A selection change does not report another query. The panel catching up must not move the selection.
    field.performTextInputSelection(TextRange(1, 4))
    published = "puerto"
    field.assertTextEquals("puerto").performTextInput("a")
    field.assertTextEquals("pato")
    assertEquals(7, changes.size)
    assertEquals("pato", changes.last())

    // Clear from the screen and type again in the same field.
    published = ""
    field.assertTextEquals("").performTextInput("mar")
    field.assertTextEquals("mar")
    assertEquals("mar", changes.last())
  }

  /** A panel can acknowledge an earlier edit after another keystroke already reached the field. */
  @Test fun searchKeepsNewerEditsWhenThePanelCatchesUpInSteps() {
    var published by mutableStateOf("")
    val changes = mutableListOf<String>()
    show {
      val mode = BottomToolbarMode__search("Find photos", published) { changes.add(it) }
      FloatingBottomBar(items, selected = 0, onSelect = {}, mode = mode)
    }
    val field = compose.onNodeWithContentDescription("Find photos")
    for (letter in "puer") field.performTextInput(letter.toString())
    published = "pue"
    compose.waitForIdle()
    field.performTextInput("to")
    field.assertTextEquals("puerto")
    assertEquals(listOf("p", "pu", "pue", "puer", "puerto"), changes)
    // The next publication can skip ahead. Once settled, an external
    // change to a previously typed value must count as a new query.
    published = "puerto"
    field.assertTextEquals("puerto")
    published = "pu"
    field.assertTextEquals("pu")
  }

  /** Hardware key events can arrive in one batch between two recompositions. */
  @Test fun fastKeysAndBackspaceEditOneSearchBuffer() {
    var query by mutableStateOf("")
    show {
      val mode = BottomToolbarMode__search("Find albums", query) { query = it }
      FloatingBottomBar(items, selected = 0, onSelect = {}, mode = mode)
    }
    val field = compose.onNodeWithContentDescription("Find albums")
    field.assertIsFocused().performKeyInput {
      repeat(4) {
        for (key in listOf(Key.P, Key.U, Key.E, Key.R, Key.T, Key.O)) pressKey(key)
      }
      pressKey(Key.Backspace)
      pressKey(Key.Backspace)
      pressKey(Key.T)
      pressKey(Key.O)
    }
    field.assertTextEquals("puerto".repeat(4))
    assertEquals("puerto".repeat(4), query)
  }

  /** A reply uses the same toolbar contract. Coalescing or acknowledging an
   * earlier edit must preserve both the most recent text and its selection. */
  @Test fun replyKeepsEditsUntilItsScreenAcknowledgesThem() {
    var published by mutableStateOf("")
    var latest = ""
    show {
      val reply = BottomToolbarMode__reply("Reply here", published) { latest = it }
      FloatingBottomBar(items, selected = 0, onSelect = {}, mode = reply)
    }
    val field = compose.onNodeWithContentDescription("Reply here")
    field.performClick().performTextInput("pu")
    field.performTextInput("erto")
    field.performTextInputSelection(TextRange(1, 4))
    published = "pu"
    field.assertTextEquals("puerto").performTextInput("a")
    field.assertTextEquals("pato")
    assertEquals("pato", latest)
    published = "pato"
    field.assertTextEquals("pato")
    published = ""
    field.assertTextEquals("")
    // The screen clearing its own draft does not count as typing.
    assertEquals("pato", latest)
  }

  @Test fun sendReadsTheLiveBufferWhileAReplyIsStillBeingPublished() {
    var submitted = ""
    show {
      val reply = BottomToolbarMode__reply("Reply here", "Good", {}).onSubmit { submitted = it }
      FloatingBottomBar(items, selected = 0, onSelect = {}, mode = reply)
    }
    val field = compose.onNodeWithContentDescription("Reply here")
    field.performClick().performTextInputSelection(TextRange(4))
    field.performTextInput(" morning")
    field.assertTextEquals("Good morning")
    compose.onNodeWithContentDescription(BloomWords.send).performClick()
    assertEquals("Good morning", submitted)
  }

  /** A physical keyboard can deliver both deletions before the next panel update. */
  @Test fun searchHandlesSuccessiveBackspacesAtTheEnd() {
    var query by mutableStateOf("puerto")
    show {
      val mode = BottomToolbarMode__search("Find photos", query) { query = it }
      FloatingBottomBar(items, selected = 0, onSelect = {}, mode = mode)
    }
    val field = compose.onNodeWithContentDescription("Find photos")
    field.assertIsFocused().performKeyInput {
      pressKey(Key.MoveEnd)
      pressKey(Key.Backspace)
      pressKey(Key.Backspace)
    }
    field.assertTextEquals("puer")
    assertEquals("puer", query)
    field.performTextInput("to")
    field.assertTextEquals("puerto")
    assertEquals("puerto", query)
  }

  /** With only the first key delayed, an editor reset to the empty query put the next five before that key ("uertop"). */
  @Test fun searchContinuesAfterADelayedFirstCharacter() {
    var published by mutableStateOf("")
    var latest = ""
    show {
      val mode = BottomToolbarMode__search("Find photos", published) {
        latest = it
        if (published.isNotEmpty()) published = it
      }
      FloatingBottomBar(items, selected = 0, onSelect = {}, mode = mode)
    }
    val field = compose.onNodeWithContentDescription("Find photos")
    field.performTextInput("p")
    compose.waitForIdle()
    published = latest
    field.assertTextEquals("p")
    for (letter in "uerto") field.performTextInput(letter.toString())
    field.assertTextEquals("puerto")
    assertEquals("puerto", published)
  }

  /** At rest the placeholder, the actions and Expand, no Send; with words the actions go and Send comes; empty again, Send goes. */
  @Test fun theReplyShowsItsParts() {
    var words by mutableStateOf("")
    show {
      val reply = BottomToolbarMode__reply("Reply to @nate", words, { words = it })
        .action("image", "Gallery") {}
        .onExpand {}
        .onSubmit { words = "" }
      FloatingBottomBar(items, selected = 0, onSelect = {}, mode = reply)
    }
    compose.onNodeWithText("Reply to @nate").assertExists()
    compose.onNodeWithContentDescription("Gallery").assertExists()
    compose.onNodeWithContentDescription("Expand").assertExists()
    compose.onNodeWithContentDescription("Send").assertDoesNotExist()
    words = "Nice"
    compose.waitForIdle()
    compose.onNodeWithContentDescription("Gallery").assertDoesNotExist()
    compose.onNodeWithContentDescription("Expand").assertExists()
    compose.onNodeWithContentDescription("Send").assertExists()
    words = ""
    compose.waitForIdle()
    compose.onNodeWithContentDescription("Send").assertDoesNotExist()
  }

  /**
   * Folding the tabs moves the live inset (a list's foot follows it); docked (`.docked`, a reel) they never fold while the screen is in
   * front, so the page is the room above the resting bar and a scroll that would fold the tabs never changes it.
   */
  @Test fun dockedTabsNeverFoldAndThePageKeepsTheRoomAboveThem() {
    var folded by mutableStateOf(false)
    var mode by mutableStateOf(BottomToolbarMode__docked)
    val inset = BottomToolbarInset()
    show { FloatingBottomBar(items, selected = 0, onSelect = {}, mode = mode, folded = folded, inset = inset) }
    val density = Density(RuntimeEnvironment.getApplication())
    val rest = px(inset)
    assertTrue("the docked tabs take no room", rest > 0)
    assertEquals(rest, pageFoot(inset, density))
    folded = true
    compose.waitForIdle()
    assertEquals("a reel's page changed size as the page scrolled", rest, pageFoot(inset, density))
    // In `.tabs` the same scroll folds them and the page follows.
    mode = BottomToolbarMode__tabs
    compose.waitForIdle()
    assertTrue("the tabs did not fold (${px(inset)} of $rest)", px(inset) < rest)
    // Docked again: open at once.
    mode = BottomToolbarMode__docked
    compose.waitForIdle()
    assertEquals(rest, px(inset))
  }

  @Test fun theIslandFollowsTheFrontScreensThemeEvenWithoutAMode() {
    val host = BottomToolbarHost(stack = true)
    var front by mutableStateOf(ToolbarFront("home", sheet = false))
    host.front = { front }
    val colors = mutableMapOf<String, androidx.compose.ui.graphics.Color>()
    var dark = false
    var surface = androidx.compose.ui.graphics.Color.Unspecified
    show {
      CompositionLocalProvider(LocalBottomToolbarHost provides host) {
        for (page in listOf("home", "watch")) {
          CompositionLocalProvider(LocalScreenToolbarRequest provides host.request(page)) {
            BloomThemeProvider(dark = page == "watch") {
              colors[page] = Colors.surfaceFill
              ClaimBottomToolbar(null, ownBar = false, keepsTabs = false)
            }
          }
        }
        FloatingBottomBar(items, selected = 0, onSelect = {}, action = {
          dark = LocalDark.current
          surface = Colors.surfaceFill
        })
      }
    }
    for (page in listOf("home", "watch", "home")) {
      front = ToolbarFront(page, sheet = false)
      compose.waitForIdle()
      assertEquals(page == "watch", dark)
      assertEquals(colors[page], surface)
      assertEquals(BottomToolbarKind.tabs, host.mode().kind)
    }
  }

  /** A full-screen presentation hides the toolbar (its inset nothing once it has slid away) and gives it back as it closes. */
  @Test fun aFullScreenPresentationHidesTheToolbar() {
    var presenting by mutableStateOf(false)
    val host = BottomToolbarHost.App
    val inset = BottomToolbarInset()
    show {
      CompositionLocalProvider(LocalBottomToolbarHost provides host) {
        FloatingBottomBar(items, selected = 0, onSelect = {}, mode = host.mode(), inset = inset)
        HidesBottomToolbar(presenting)
      }
    }
    assertTrue("the tabs cover nothing", px(inset) > 0)
    presenting = true
    compose.waitForIdle()
    assertEquals(BottomToolbarKind.hidden, host.mode().kind)
    assertEquals("the toolbar still covers the page under a full-screen presentation", 0, px(inset))
    presenting = false
    compose.waitForIdle()
    assertEquals(BottomToolbarKind.tabs, host.mode().kind)
    assertTrue("the toolbar did not come back as the presentation closed", px(inset) > 0)
  }

  /**
   * The stack's front: a pushed screen that says nothing keeps the tabs (a post's detail, a profile); a full-screen route says `.hidden`;
   * one that asks for a reply gets it; a sheet of the stack in front hides the toolbar.
   */
  @Test fun thePushedScreensModeIsTheToolbars() {
    val host = BottomToolbarHost(stack = true)
    var front by mutableStateOf<ToolbarFront>(ToolbarFront("tab:home", sheet = false))
    host.front = { front }
    host.request("tab:home")
    val post = host.request(1L)
    assertEquals(BottomToolbarKind.tabs, host.mode().kind)
    front = ToolbarFront(1L, sheet = false)
    assertEquals(BottomToolbarKind.tabs, host.mode().kind)
    post.claim(this, BottomToolbarMode__hidden, ownBar = false, keepsTabs = false)
    assertEquals(BottomToolbarKind.hidden, host.mode().kind)
    post.claim(this, BottomToolbarMode__reply("Reply", "", {}), ownBar = false, keepsTabs = false)
    assertEquals(BottomToolbarKind.reply, host.mode().kind)
    post.release(this)
    assertEquals(BottomToolbarKind.tabs, host.mode().kind)
    front = ToolbarFront(2L, sheet = true)
    assertEquals(BottomToolbarKind.hidden, host.mode().kind)
  }

  /**
   * Search's close: without `.onClose` it clears the words and sets the route's search aside (the tabs again until the screen asks for
   * search again); with it, the screen's own runs and Bloom clears and sets aside nothing.
   */
  @Test fun searchsCloseIsTheScreensWhenItSaysOne() {
    val host = BottomToolbarHost(stack = true)
    host.front = { ToolbarFront("tab:home", sheet = false) }
    val page = host.request("tab:home")
    var words = "bloom"
    page.claim(this, BottomToolbarMode__search("Search", words, { words = it }), ownBar = false, keepsTabs = false)
    assertEquals(BottomToolbarKind.search, host.mode().kind)
    host.closeSearch()
    assertEquals("", words)
    assertEquals(BottomToolbarKind.tabs, host.mode().kind)

    var closed = 0
    words = "bloom"
    page.claim(this, BottomToolbarMode__tabs, ownBar = false, keepsTabs = false)
    page.claim(this, BottomToolbarMode__search("Search", words, { words = it }).onClose { closed++ }, ownBar = false, keepsTabs = false)
    assertEquals(BottomToolbarKind.search, host.mode().kind)
    host.closeSearch()
    assertEquals(1, closed)
    assertEquals("bloom", words)
    assertEquals(BottomToolbarKind.search, host.mode().kind)
  }

  /**
   * A route's chromes, one inside another (an app's foot bar around every screen, the screen's own mode inside it): their claims merge, so
   * the outer one claimed again (composed again on a sign-in change) never takes the inner mode away.
   */
  @Test fun aRoutesClaimsMerge() {
    val request = ScreenToolbarRequest()
    val foot = Any()
    val screen = Any()
    request.claim(foot, null, ownBar = true, keepsTabs = true)
    val reply = BottomToolbarMode__reply("Reply", "", {})
    request.claim(screen, reply, ownBar = false, keepsTabs = false)
    assertSame(reply, request.mode)
    assertTrue(request.ownBar && request.keepsTabs)
    // The foot bar composed again: the screen's mode stays.
    request.claim(foot, null, ownBar = true, keepsTabs = false)
    assertSame(reply, request.mode)
    assertTrue(request.ownBar && !request.keepsTabs)
    request.claim(foot, null, ownBar = true, keepsTabs = true)
    // An inner mode wins over an outer one; the inner leaving gives the outer one back.
    request.claim(foot, BottomToolbarMode__tabs, ownBar = true, keepsTabs = true)
    assertSame(reply, request.mode)
    request.release(screen)
    assertEquals(BottomToolbarKind.tabs, request.mode?.kind)
    request.release(foot)
    assertEquals(null, request.mode)
    assertTrue(!request.ownBar)
  }

  /**
   * A bar that holds a full-screen route steps aside: an app's foot bar while the screen inside it declares `.hidden`, and a shell's footer
   * around a stack while that stack's screen in front does (or a full-screen presentation is up there).
   */
  @Test fun aBarAroundAFullScreenRouteStepsAside() {
    val request = ScreenToolbarRequest()
    val foot = Any()
    val screen = Any()
    request.claim(foot, null, ownBar = true, keepsTabs = true)
    request.claim(screen, BottomToolbarMode__tabs, ownBar = false, keepsTabs = false)
    assertTrue(!request.hiddenByAnother(foot))
    request.claim(screen, BottomToolbarMode__hidden, ownBar = false, keepsTabs = false)
    assertTrue(request.hiddenByAnother(foot))
    // The screen's own `.hidden` beside its own bar in one chrome is that chrome's: it never hides its own bar.
    assertTrue(!request.hiddenByAnother(screen))

    val shell = BottomToolbarHost(stack = false)
    val stack = BottomToolbarHost(stack = true)
    stack.front = { ToolbarFront(1L, sheet = false) }
    val compose = stack.request(1L)
    shell.inner.add(stack)
    assertTrue(!shell.innerAsksNone())
    compose.claim(this, BottomToolbarMode__hidden, ownBar = false, keepsTabs = false)
    assertTrue(shell.innerAsksNone())
    compose.release(this)
    stack.presentations++
    assertTrue(shell.innerAsksNone())
  }

  /** The toolbar's own controls say Bloom's words (`bloom.send`, `bloom.close`, `bloom.expand`) from the app's catalogs. */
  @Test fun theToolbarsWordsComeFromTheCatalogs() {
    so.oxy.bloom.std.registerCatalog("en", mapOf("bloom.send" to "Post it", "bloom.expand" to "Open composer"))
    try {
      show {
        val reply = BottomToolbarMode__reply("Reply", "Nice", {}).onExpand {}.onSubmit {}
        FloatingBottomBar(items, selected = 0, onSelect = {}, mode = reply)
      }
      compose.onNodeWithContentDescription("Post it").assertExists()
      compose.onNodeWithContentDescription("Open composer").assertExists()
      compose.onNodeWithContentDescription("Send").assertDoesNotExist()
    } finally {
      so.oxy.bloom.std.registerCatalog("en", emptyMap<String, Any?>())
    }
  }
}

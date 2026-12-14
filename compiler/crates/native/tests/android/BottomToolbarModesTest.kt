package org.oxy.robolectric

import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.platform.ComposeView
import androidx.compose.ui.test.junit4.v2.createEmptyComposeRule
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.unit.Density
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
import so.oxy.bloom.std.BloomPlatform
import so.oxy.bloom.ui.BarItem
import so.oxy.bloom.ui.BloomThemeProvider
import so.oxy.bloom.ui.BottomToolbarHost
import so.oxy.bloom.ui.BottomToolbarInset
import so.oxy.bloom.ui.BottomToolbarKind
import so.oxy.bloom.ui.BottomToolbarMode
import so.oxy.bloom.ui.BottomToolbarMode__hidden
import so.oxy.bloom.ui.BottomToolbarMode__reply
import so.oxy.bloom.ui.BottomToolbarMode__search
import so.oxy.bloom.ui.BottomToolbarMode__tabs
import so.oxy.bloom.ui.FloatingBottomBar
import so.oxy.bloom.ui.HidesBottomToolbar
import so.oxy.bloom.ui.Icons
import so.oxy.bloom.ui.LocalBottomToolbarHost
import so.oxy.bloom.ui.ScreenToolbarRequest
import so.oxy.bloom.ui.ToolbarFront
import so.oxy.bloom.ui.pageFoot

/**
 * The app's one bottom toolbar on Compose (the toolbar contract §10): it morphs between the modes the screen in front asks for and is never
 * mounted again; the reply composer shows its parts as its state asks; the live inset follows the fold while a reel's page (`.overlay`)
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

  /** Folding the tabs moves the live inset (a list's foot follows it); a reel's page (`.overlay`) keeps the resting room whatever the fold. */
  @Test fun overlayKeepsItsRoomAsTheTabsFold() {
    var folded by mutableStateOf(false)
    val inset = BottomToolbarInset()
    show { FloatingBottomBar(items, selected = 0, onSelect = {}, mode = BottomToolbarMode__tabs, folded = folded, inset = inset) }
    val density = Density(RuntimeEnvironment.getApplication())
    val open = px(inset)
    val reel = ScreenToolbarRequest().apply { claim(this, BottomToolbarMode(BottomToolbarKind.overlay), ownBar = false, keepsTabs = false) }
    val rest = open
    assertEquals(rest, pageFoot(inset, reel, density, rest))
    folded = true
    compose.waitForIdle()
    assertTrue("the live inset did not follow the fold ($open, then ${px(inset)})", px(inset) < open)
    assertEquals("a reel's page changed size as the tabs folded", rest, pageFoot(inset, reel, density, rest))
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

  /** The stack's front: a pushed screen that says nothing hides the toolbar; one that asks for a reply gets it. */
  @Test fun thePushedScreensModeIsTheToolbars() {
    val host = BottomToolbarHost(stack = true)
    var pushed by mutableStateOf(false)
    host.front = { if (pushed) ToolbarFront(1L, pushed = true, sheet = false) else ToolbarFront("tab:home", pushed = false, sheet = false) }
    host.request("tab:home")
    val post = host.request(1L)
    assertEquals(BottomToolbarKind.tabs, host.mode().kind)
    pushed = true
    assertEquals(BottomToolbarKind.hidden, host.mode().kind)
    post.claim(this, BottomToolbarMode__reply("Reply", "", {}), ownBar = false, keepsTabs = false)
    assertEquals(BottomToolbarKind.reply, host.mode().kind)
    post.release(this)
    assertEquals(BottomToolbarKind.hidden, host.mode().kind)
  }
}

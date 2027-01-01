package org.oxy.robolectric

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.size
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.mutableStateOf
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.ComposeView
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.test.hasAnyAncestor
import androidx.compose.ui.test.hasScrollToIndexAction
import androidx.compose.ui.test.hasTestTag
import androidx.compose.ui.test.junit4.v2.createEmptyComposeRule
import androidx.compose.ui.test.performScrollToIndex
import androidx.compose.ui.unit.Density
import androidx.compose.ui.unit.dp
import org.junit.Assert.assertEquals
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
import so.oxy.bloom.ui.BloomThemeProvider
import so.oxy.bloom.ui.ChromeStack
import so.oxy.bloom.ui.Collapsible
import so.oxy.bloom.ui.LocalChromeStack
import so.oxy.bloom.ui.LocalPushedScreen
import so.oxy.bloom.ui.ScreenChrome
import so.oxy.bloom.ui.TabContent
import so.oxy.bloom.ui.TopToolbar
import so.oxy.bloom.ui.VirtualList
import so.oxy.bloom.ui.adaptiveControls

/**
 * The screen's top chrome stack, live (ADR 0020): the state its toolbar reads comes from the list in front and the strip that draws.
 *
 * A tab kept behind the one in front never speaks for the screen: Mention's Home kept the first feed it composed, scrolled with its strip held,
 * and its list went on docking the toolbar while the tab in front was at rest (or the reverse: the toolbar stayed transparent over the posts of the
 * tab in front). And a strip folded by its `Collapsible` (Home's logo tap) is not live from the frame it shuts: at the top the toolbar is
 * transparent, scrolled it shows its edge, never the opaque fill of a strip that is not there.
 */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34], qualifiers = "w412dp-h915dp")
class ChromeStackTest {
  @get:Rule val compose = createEmptyComposeRule()

  @Before fun installPlatform() = BloomPlatform.install(RuntimeEnvironment.getApplication())

  private var stack: ChromeStack? = null
  private var density: Density? = null

  private fun show(content: @Composable () -> Unit) {
    val activity = Robolectric.buildActivity(MainActivity::class.java).setup().get()
    val view = ComposeView(activity)
    activity.setContentView(view)
    view.setContent {
      BloomThemeProvider {
        ScreenChrome(topToolbar = { TopToolbar(title = "Feed") }) {
          stack = LocalChromeStack.current
          density = LocalDensity.current
          content()
        }
      }
    }
    compose.waitForIdle()
  }

  @Test fun anAdaptiveToolbarAndFirstRowStayLevelAcrossNavigation() {
    val pushed = mutableStateOf(false)
    val adaptive = mutableStateOf(true)
    val activity = Robolectric.buildActivity(MainActivity::class.java).setup().get()
    val view = ComposeView(activity)
    activity.setContentView(view)
    view.setContent {
      BloomThemeProvider {
        CompositionLocalProvider(LocalPushedScreen provides pushed.value, adaptiveControls.local provides adaptive.value) {
          ScreenChrome(topToolbar = {
            TopToolbar(title = "Chats", backHidden = true, leading = {
              Box(Modifier.size(24.dp).testTag("button"))
            })
          }) {
            VirtualList(listOf("First")) { Box(Modifier.fillMaxWidth().height(80.dp).testTag("first")) }
          }
        }
      }
    }
    fun top(tag: String) = compose.onNode(hasTestTag(tag), useUnmergedTree = true).fetchSemanticsNode().boundsInRoot.top
    fun positions(): Pair<Float, Float> {
      compose.waitForIdle()
      return top("button") to top("first")
    }
    val root = positions()
    assertTrue("the first item clears the bar", root.second > root.first)
    pushed.value = true
    assertEquals("a nested app inherits no extra toolbar padding", root, positions())
    adaptive.value = false
    val oldDetail = positions()
    pushed.value = false
    val oldRoot = positions()
    assertTrue("classic screens keep their inset", oldDetail.first > oldRoot.first && oldDetail.second > oldRoot.second)
  }

  private fun state() = stack!!.state(density!!)

  /** A feed: a strip pinned under the toolbar (row 0), posts under it. */
  @Composable private fun Feed(tag: String, strip: @Composable () -> Unit = { Box(Modifier.fillMaxWidth().height(38.dp).background(GREEN)) }) {
    VirtualList((0 until 40).map { "$tag$it" }, modifier = Modifier.testTag(tag), stickyIndices = listOf(0L)) { row ->
      if (row.index == 0L) strip() else Box(Modifier.fillMaxWidth().height(132.dp).background(MAGENTA))
    }
  }

  private fun scroll(tag: String, to: Int) {
    compose.onNode(hasScrollToIndexAction() and hasAnyAncestor(hasTestTag(tag))).performScrollToIndex(to)
    compose.waitForIdle()
  }

  @Test fun aKeptTabBehindNeverSpeaksForTheScreen() {
    val front = mutableStateOf("a")
    show { TabContent(front.value) { tab -> Feed(tab) } }
    // These are the shared "inset tabs at rest" and "inset tabs docked" conformance cases.
    assertEquals("the visible strip has content, but nothing under it yet", 0f, state().fill)
    assertEquals("the title keeps its reading gradient", 0.65f, state().edge)
    assertEquals(state().fill, state().memberFill)
    scroll("a", 6)
    assertEquals("posts under tab a's strip: the toolbar is filled", 1f, state().fill)
    assertEquals("a docked strip covers the gradient", 0f, state().edge)
    // Tab b in front, at its top; tab a is kept behind, composed first and still scrolled.
    front.value = "b"
    compose.waitForIdle()
    assertEquals("tab b at rest: tab a, kept behind, does not dock the toolbar", 0f, state().fill)
    assertEquals(0.65f, state().edge)
    assertEquals(state().fill, state().memberFill)
    assertEquals("tab b's own scroll is the page's", 0f, stack!!.offsetPx())
    scroll("b", 6)
    assertEquals("posts under tab b's strip: the toolbar is filled", 1f, state().fill)
    // Back to tab a, still scrolled: its strip is live again.
    front.value = "a"
    compose.waitForIdle()
    assertEquals(1f, state().fill)
    assertEquals(0, state().live)
  }

  @Test fun aFoldedStripIsNotLiveFromTheFrameItShuts() {
    val open = mutableStateOf(true)
    show {
      Feed("feed") {
        Collapsible(open.value) { Box(Modifier.fillMaxWidth().height(38.dp).background(GREEN)) }
      }
    }
    assertEquals("the strip at rest is live", 0, state().live)
    compose.mainClock.autoAdvance = false
    open.value = false
    // The write reaches the composition, which recomposes in the next frame; the fold's 300 ms have barely begun.
    androidx.compose.runtime.snapshots.Snapshot.sendApplyNotifications()
    compose.mainClock.advanceTimeByFrame()
    compose.mainClock.advanceTimeByFrame()
    val strip = stack!!.live()!!.members.first().member(true)
    assertTrue("the strip is folded", strip.folded)
    assertTrue("the strip is still folding (${strip.height} high)", strip.height > 0f)
    assertEquals("folded at the top: no live strip", -1, state().live)
    assertEquals("folded at the top: the toolbar is transparent", 0f, state().fill)
    assertEquals("folded at the top: the toolbar keeps its reading gradient", 0.65f, state().edge)
    compose.mainClock.autoAdvance = true
    compose.waitForIdle()
    scroll("feed", 6)
    assertEquals("scrolled with the strip folded: no opaque fill", 0f, state().fill)
    assertEquals("a folded strip keeps the inset reading gradient after scrolling", 0.65f, state().edge)
    open.value = true
    compose.waitForIdle()
    assertEquals("the strip back, posts under it: filled", 1f, state().fill)
  }

  private companion object {
    val MAGENTA = Color(0xFFFF00FF)
    val GREEN = Color(0xFF00A040)
  }
}

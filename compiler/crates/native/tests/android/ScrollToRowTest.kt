package org.oxy.robolectric

import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.layout.onGloballyPositioned
import androidx.compose.ui.layout.positionInRoot
import androidx.compose.ui.platform.ComposeView
import androidx.compose.ui.unit.dp
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import androidx.compose.ui.test.junit4.v2.createEmptyComposeRule
import org.robolectric.Robolectric
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.annotation.Config
import so.oxy.bloom.std.BloomPlatform
import so.oxy.bloom.ui.BloomThemeProvider
import so.oxy.bloom.ui.Environment
import so.oxy.bloom.ui.LocalTabScroll
import so.oxy.bloom.ui.ScrollAnchor
import so.oxy.bloom.ui.TabScrollTargets
import so.oxy.bloom.ui.VirtualList

/**
 * `@Environment(\.scrollTo)` on Android ([TabScrollTargets.toRow]): the screen's list that holds a row is taken to it, the row at the top of
 * the list's view, whether it was composed or not (a lazy list composes only the rows in sight), in a list read from its top and in a
 * conversation laid out from its foot. An id no list holds answers `false` and moves nothing; a row that arrives later is gone to when it is
 * asked for again. A screen whose targets are not a tab's page (`top` false: a pushed screen, a stack's root) keeps `\.scrollToTop` as it was.
 */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34], qualifiers = "w412dp-h915dp")
class ScrollToRowTest {
  @get:Rule val compose = createEmptyComposeRule()

  @Before fun installPlatform() = BloomPlatform.install(RuntimeEnvironment.getApplication())

  private data class Message(val id: String)

  private var scrollTo: ((String) -> Boolean)? = null
  private var scrollToTop: (() -> Boolean)? = null
  private var listTop = 0f
  private val rowTops = mutableMapOf<String, Float>()

  private fun show(content: @Composable () -> Unit): ComposeView {
    val activity = Robolectric.buildActivity(MainActivity::class.java).setup().get()
    val view = ComposeView(activity)
    activity.setContentView(view)
    view.setContent { BloomThemeProvider { content() } }
    compose.waitForIdle()
    return view
  }

  /** A screen's list of [messages], 48 high each in a 400 high view, its rows' tops recorded while they are composed. */
  @Composable private fun Thread(messages: List<Message>, anchor: ScrollAnchor) {
    scrollTo = Environment.scrollTo
    scrollToTop = Environment.scrollToTop
    Box(Modifier.fillMaxWidth().height(400.dp).onGloballyPositioned { listTop = it.positionInRoot().y }) {
      VirtualList(messages, itemKey = { m, _ -> m.id }, defaultScrollAnchor = anchor) { row ->
        val id = row.item.id
        Box(Modifier.fillMaxWidth().height(48.dp).onGloballyPositioned { rowTops[id] = it.positionInRoot().y })
      }
    }
  }

  private fun ask(id: String): Boolean {
    var held = false
    compose.runOnIdle { held = scrollTo!!(id) }
    compose.waitForIdle()
    return held
  }

  private fun assertAtTop(id: String) {
    val top = rowTops[id] ?: error("$id was never composed")
    assertEquals("$id at the top of the list's view", listTop, top, 2f)
  }

  private val eighty = (1..80).map { Message("m$it") }

  @Test fun aRowNotComposedYetIsGoneToAtTheTopOfTheView() {
    show { CompositionLocalProvider(LocalTabScroll provides TabScrollTargets(top = false)) { Thread(eighty, ScrollAnchor.top) } }
    assertFalse("a lazy list composes only the rows in sight", rowTops.containsKey("m60"))
    assertTrue(ask("m60"))
    assertAtTop("m60")
  }

  @Test fun aConversationLaidOutFromItsFootGoesToTheRowToo() {
    show { CompositionLocalProvider(LocalTabScroll provides TabScrollTargets(top = false)) { Thread(eighty, ScrollAnchor.bottom) } }
    assertFalse("it opens at its end", rowTops.containsKey("m10"))
    assertTrue(ask("m10"))
    assertAtTop("m10")
  }

  @Test fun anIdNoListHoldsMovesNothingAndARowThatArrivesLaterIsGoneToWhenAskedAgain() {
    var messages by mutableStateOf(emptyList<Message>())
    show { CompositionLocalProvider(LocalTabScroll provides TabScrollTargets(top = false)) { Thread(messages, ScrollAnchor.top) } }
    assertFalse("its rows have not arrived", ask("m50"))
    compose.runOnIdle { messages = eighty }
    compose.waitForIdle()
    // Nothing was kept: the rows arriving moved nothing.
    assertEquals(listTop, rowTops["m1"] ?: error("m1"), 2f)
    assertFalse(ask("nope"))
    assertEquals(listTop, rowTops["m1"] ?: error("m1"), 2f)
    assertTrue(ask("m50"))
    assertAtTop("m50")
  }

  @Test fun outsideAStacksScreenNoListHoldsTheRow() {
    show { Thread(eighty, ScrollAnchor.top) }
    assertFalse("no screen's targets: nothing holds the row", ask("m60"))
    assertEquals(listTop, rowTops["m1"] ?: error("m1"), 2f)
  }

  @Test fun aScreenThatIsNotATabsPageKeepsScrollToTopAsItWas() {
    show { CompositionLocalProvider(LocalTabScroll provides TabScrollTargets(top = false)) { Thread(eighty, ScrollAnchor.top) } }
    assertTrue(ask("m60"))
    var away = true
    compose.runOnIdle { away = scrollToTop!!() }
    compose.waitForIdle()
    assertFalse("`\\.scrollToTop` does nothing outside a tab's page, as before", away)
    assertAtTop("m60")
  }
}

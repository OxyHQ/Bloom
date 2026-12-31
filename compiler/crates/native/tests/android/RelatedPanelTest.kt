package org.oxy.robolectric

import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.width
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.ComposeView
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.test.junit4.v2.createEmptyComposeRule
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.performClick
import androidx.compose.ui.unit.dp
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.Robolectric
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.annotation.Config
import so.oxy.bloom.std.BloomPlatform
import so.oxy.bloom.ui.BloomThemeProvider
import so.oxy.bloom.ui.BloomSheet
import so.oxy.bloom.ui.LocalSheetDismiss
import so.oxy.bloom.ui.SheetDetent
import so.oxy.bloom.ui.LocalStackNavigator
import so.oxy.bloom.ui.NavigationStack
import so.oxy.bloom.ui.Navigator

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34], qualifiers = "w1300dp-h1020dp-land")
class RelatedPanelTest {
  @get:Rule val compose = createEmptyComposeRule()
  private enum class Page { Home, Post, Likes, Reposts, Settings }

  private lateinit var stack: Navigator
  private var height by mutableStateOf(720.dp)
  private val builds = mutableListOf<Page>()

  private fun openPost() {
    BloomPlatform.install(RuntimeEnvironment.getApplication())
    val activity = Robolectric.buildActivity(MainActivity::class.java).setup().get()
    val view = ComposeView(activity)
    activity.setContentView(view)
    view.setContent {
      BloomThemeProvider {
        // The activity gives the root exact window constraints. Let the column inside it resize.
        Box(Modifier.fillMaxSize()) {
          NavigationStack(
            root = Page.Home,
            related = listOf(Page.Likes, Page.Reposts),
            sheets = listOf(Page.Settings),
            modifier = Modifier.width(390.dp).height(height),
          ) { page ->
            stack = requireNotNull(LocalStackNavigator.current)
            remember { builds.add(page) }
            Box(Modifier.fillMaxSize().testTag(page.name))
          }
        }
      }
    }
    compose.runOnIdle { stack.push(Page.Post) }
    compose.runOnIdle { stack.push(Page.Likes) }
  }

  private fun bounds(page: Page) = compose.onNodeWithTag(page.name).fetchSemanticsNode().boundsInRoot

  @Test fun onlyAVisibleDismissHandleCanReplaceTheToolbarClose() {
    BloomPlatform.install(RuntimeEnvironment.getApplication())
    val activity = Robolectric.buildActivity(MainActivity::class.java).setup().get()
    val view = ComposeView(activity)
    activity.setContentView(view)
    var only by mutableStateOf(false)
    var visible by mutableStateOf(true)
    var rests by mutableStateOf(false)
    view.setContent {
      BloomThemeProvider {
        BloomSheet(true, {}, handleOnly = only, showDragIndicator = visible,
          detents = if (rests) listOf(SheetDetent.Fraction(0.7f)) else emptyList()) {
          val tag = if (LocalSheetDismiss.current == null) "handle" else "toolbar"
          Box(Modifier.width(256.dp).height(160.dp).testTag(tag))
        }
      }
    }
    compose.onNodeWithTag("toolbar").assertExists()
    compose.runOnIdle { only = true }
    compose.onNodeWithTag("handle").assertExists()
    compose.runOnIdle { visible = false }
    compose.onNodeWithTag("toolbar").assertExists()
    compose.runOnIdle { visible = true; rests = true }
    compose.onNodeWithTag("toolbar").assertExists()
  }

  @Test fun relatedSheetReservesRoomAndDismissesWithoutRebuildingItsOpener() {
    BloomPlatform.install(RuntimeEnvironment.getApplication())
    val activity = Robolectric.buildActivity(MainActivity::class.java).setup().get()
    val view = ComposeView(activity)
    activity.setContentView(view)
    var open by mutableStateOf(false)
    var dismissed = 0
    view.setContent {
      BloomThemeProvider {
        Box(Modifier.width(390.dp).height(height)) {
          BloomSheet(open, { open = it }, related = true, detents = listOf(SheetDetent.Fraction(0.7f)),
            onDismissed = { dismissed++ }, opener = {
              remember { builds.add(Page.Post) }
              Box(Modifier.fillMaxSize().testTag(Page.Post.name))
            }) {
            val close = requireNotNull(LocalSheetDismiss.current)
            Box(Modifier.fillMaxSize().testTag(Page.Likes.name).clickable { close() })
          }
        }
      }
    }
    val before = bounds(Page.Post)
    compose.runOnIdle { open = true }
    assertTrue(bounds(Page.Post).bottom < bounds(Page.Likes).top)
    compose.onNodeWithTag(Page.Likes.name).performClick()
    compose.onNodeWithTag(Page.Likes.name).assertDoesNotExist()
    assertEquals(before, bounds(Page.Post))
    assertEquals(1, dismissed)
    assertEquals(1, builds.count { it == Page.Post })
  }

  @Test fun besideKeepsThePresenterOnTheLeftAndUsesTheSheetInANarrowColumn() {
    BloomPlatform.install(RuntimeEnvironment.getApplication())
    val activity = Robolectric.buildActivity(MainActivity::class.java).setup().get()
    val view = ComposeView(activity)
    activity.setContentView(view)
    var width by mutableStateOf(1000.dp)
    var open by mutableStateOf(false)
    var dismissed = 0
    view.setContent {
      BloomThemeProvider {
        Box(Modifier.fillMaxSize()) {
          Box(Modifier.width(width).height(height)) {
            BloomSheet(open, { open = it }, beside = true, onDismissed = { dismissed++ }, opener = {
              remember { builds.add(Page.Post) }
              Box(Modifier.fillMaxSize().testTag(Page.Post.name))
            }) {
              val close = requireNotNull(LocalSheetDismiss.current)
              Box(Modifier.fillMaxSize().testTag(Page.Likes.name).clickable { close() })
            }
          }
        }
      }
    }
    val before = bounds(Page.Post)
    compose.runOnIdle { open = true }
    for ((total, detail) in listOf(1000 to 380, 1200 to 440, 808 to 320)) {
      compose.runOnIdle { width = total.dp }
      val first = bounds(Page.Post)
      val second = bounds(Page.Likes)
      assertEquals(before.height, first.height, 1f)
      assertEquals(with(compose.density) { 8.dp.toPx() }, second.left - first.right, 1f)
      assertEquals(with(compose.density) { detail.dp.toPx() }, second.width, 1f)
      assertEquals(with(compose.density) { (total - detail - 8).dp.toPx() }, first.width, 1f)
    }
    compose.runOnIdle { width = 807.dp }
    assertEquals(with(compose.density) { 807.dp.toPx() }, bounds(Page.Post).width, 1f)
    assertEquals(before.height, bounds(Page.Post).height, 1f)
    compose.runOnIdle { width = 1000.dp }
    assertTrue(bounds(Page.Post).right < bounds(Page.Likes).left)
    assertEquals(0, dismissed)
    compose.onNodeWithTag(Page.Likes.name).performClick()
    compose.onNodeWithTag(Page.Likes.name).assertDoesNotExist()
    assertEquals(before, bounds(Page.Post))
    assertEquals(1, dismissed)
    assertEquals(1, builds.count { it == Page.Post })
  }

  @Test fun aNarrowColumnInAWideWindowFitsTwoScreensOnlyWhenTallEnough() {
    openPost()
    assertTrue(bounds(Page.Post).bottom < bounds(Page.Likes).top)
    compose.runOnIdle { height = 360.dp }
    assertTrue(bounds(Page.Post).height < with(compose.density) { 400.dp.toPx() })
    assertTrue(bounds(Page.Post).bottom > bounds(Page.Likes).top)
    compose.runOnIdle { height = 720.dp }
    assertTrue(bounds(Page.Post).bottom < bounds(Page.Likes).top)
    assertEquals(1, builds.count { it == Page.Post })
    assertEquals(1, builds.count { it == Page.Likes })
    compose.runOnIdle { stack.push(Page.Reposts) }
    compose.onNodeWithTag(Page.Likes.name).assertDoesNotExist()
    assertTrue(bounds(Page.Post).bottom < bounds(Page.Reposts).top)
    compose.runOnIdle { stack.back() }
    compose.onNodeWithTag(Page.Reposts.name).assertDoesNotExist()
    compose.runOnIdle { stack.push(Page.Settings) }
    assertTrue(bounds(Page.Post).bottom > bounds(Page.Settings).top)
  }

  @Test
  @Config(qualifiers = "w412dp-h915dp")
  fun aTallPhoneKeepsTheSheet() {
    openPost()
    assertTrue(bounds(Page.Post).bottom > bounds(Page.Likes).top)
    compose.runOnIdle { stack.back() }
    compose.onNodeWithTag(Page.Likes.name).assertDoesNotExist()
    assertEquals(1, builds.count { it == Page.Post })
  }
}

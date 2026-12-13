package org.oxy.firstframe

import android.content.res.Configuration
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.layout.layout
import androidx.compose.ui.layout.onGloballyPositioned
import androidx.compose.ui.layout.positionInRoot
import androidx.compose.ui.platform.ComposeView
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.test.junit4.v2.createEmptyComposeRule
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.unit.IntSize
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
import org.robolectric.annotation.GraphicsMode
import so.oxy.bloom.std.BloomPlatform
import so.oxy.bloom.std.Viewport__shared
import so.oxy.bloom.ui.BloomThemeProvider
import so.oxy.bloom.ui.HStack
import so.oxy.bloom.ui.ScreenChrome
import so.oxy.bloom.ui.ScrollAnchor
import so.oxy.bloom.ui.ScrollView
import so.oxy.bloom.ui.TextAlignment
import so.oxy.bloom.ui.TitleAppearance
import so.oxy.bloom.ui.TitleLayout
import so.oxy.bloom.ui.TopToolbar
import so.oxy.bloom.ui.Skeleton
import so.oxy.bloom.ui.SkeletonGroup
import so.oxy.bloom.ui.TabContent
import so.oxy.bloom.ui.Text
import so.oxy.bloom.ui.VStack
import so.oxy.bloom.ui.VirtualList
import so.oxy.bloom.ui.ZStack

/** Every size the view is measured at, in order: the first is the first frame's. */
private fun Modifier.measured(into: MutableList<IntSize>): Modifier = layout { measurable, constraints ->
  val placeable = measurable.measure(constraints)
  into += IntSize(placeable.width, placeable.height)
  layout(placeable.width, placeable.height) { placeable.place(0, 0) }
}

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34], qualifiers = "w412dp-h915dp")
@GraphicsMode(GraphicsMode.Mode.NATIVE)
class FirstFrameLayoutTest {
  @get:Rule val compose = createEmptyComposeRule()

  // Robolectric starts no manifest provider: the app's context is installed as `BloomPlatformInit` would.
  @Before fun installPlatform() = BloomPlatform.install(RuntimeEnvironment.getApplication())

  private fun show(content: @Composable () -> Unit): ComposeView {
    compose.mainClock.autoAdvance = false
    val activity = Robolectric.buildActivity(MainActivity::class.java).setup().get()
    val view = ComposeView(activity)
    activity.setContentView(view)
    view.setContent { BloomThemeProvider { content() } }
    compose.waitForIdle()
    return view
  }

  /** Home's feed as Mention draws it: a tab's list in a ZStack in the screen's column, its skeleton while it loads. */
  @Composable
  private fun FeedLoading(list: MutableList<IntSize>, skeleton: MutableList<IntSize>) {
    ZStack {
      TabContent(of = "for_you") { _ ->
        VirtualList(
          emptyList<String>(),
          modifier = Modifier.testTag("list").measured(list),
          emptyState = {
            SkeletonGroup(modifier = Modifier.fillMaxWidth().testTag("skeleton").measured(skeleton)) {
              HStack(modifier = Modifier.fillMaxWidth()) {
                Skeleton("circle", modifier = Modifier.size(40.dp))
                VStack { Skeleton("box", modifier = Modifier.fillMaxWidth(0.48f).height(14.dp)) }
              }
            }
          },
        ) { row -> Text(row.item) }
      }
    }
  }

  private fun assertAcross(view: ComposeView, sizes: List<IntSize>, what: String) {
    assertTrue("$what was never measured", sizes.isNotEmpty())
    assertEquals("$what's first width", view.width, sizes.first().width)
    assertTrue("$what changed width after its first frame: $sizes", sizes.all { it.width == view.width })
  }

  @Test fun aListAndItsSkeletonAreTheColumnsWidthFromTheFirstFrame() {
    val list = mutableListOf<IntSize>()
    val skeleton = mutableListOf<IntSize>()
    val view = show { Column(Modifier.fillMaxSize()) { FeedLoading(list, skeleton) } }
    assertAcross(view, list, "the list")
    assertAcross(view, skeleton, "the skeleton")
  }

  /** The same in a screen that scrolls (the list is as long as its rows there, drawn in the page's scroll). */
  @Test fun anInlineListAndItsSkeletonAreTheColumnsWidthFromTheFirstFrame() {
    val list = mutableListOf<IntSize>()
    val skeleton = mutableListOf<IntSize>()
    val view = show { Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState())) { FeedLoading(list, skeleton) } }
    assertAcross(view, list, "the list")
    assertAcross(view, skeleton, "the skeleton")
  }

  /** A screen's bottom toolbar: the content ends 16 above it in the first pass that measures it, not a frame later. */
  @Test fun theContentKeepsClearOfTheBottomToolbarFromTheFirstFrame() {
    val content = mutableListOf<IntSize>()
    val view = show {
      ScreenChrome(topToolbar = null, bottomToolbar = { Box(Modifier.fillMaxWidth().height(64.dp).testTag("bar")) }) {
        Box(Modifier.fillMaxSize().testTag("content").measured(content))
      }
    }
    assertTrue("the content was never measured", content.isNotEmpty())
    assertTrue("the content's height moved after its first frame: $content", content.all { it == content.first() })
    val density = view.resources.displayMetrics.density
    val bar = compose.onNodeWithTag("bar").fetchSemanticsNode().boundsInRoot
    val box = compose.onNodeWithTag("content").fetchSemanticsNode().boundsInRoot
    assertEquals(bar.top - 16 * density, box.bottom, 1f)
  }

  /**
   * A conversation's toolbar (its portrait stacked over the name's capsule, taller than the row) over a short thread: the first line rests
   * under the title in the first frame it is laid out in and never moves after, not behind the title for a frame and then below it.
   */
  @Test fun theContentKeepsClearOfAStackedTitleFromTheFirstFrame() {
    val tops = mutableListOf<Float>()
    show {
      ScreenChrome(
        topToolbar = {
          TopToolbar(
            title = "Ana",
            titleAlign = TextAlignment.center,
            titleLayout = TitleLayout.stacked,
            titleAppearance = TitleAppearance.capsule,
            titleVisual = { Box(Modifier.size(72.dp).testTag("portrait")) },
          )
        },
      ) {
        ScrollView { Box(Modifier.fillMaxWidth().height(24.dp).testTag("first").onGloballyPositioned { tops += it.positionInRoot().y }) }
      }
    }
    compose.mainClock.advanceTimeByFrame()
    compose.waitForIdle()
    assertTrue("the first line was never laid out", tops.isNotEmpty())
    assertTrue("the first line moved after its first frame: $tops", tops.all { it == tops.first() })
    val portrait = compose.onNodeWithTag("portrait").fetchSemanticsNode().boundsInRoot
    assertTrue("the first line (${tops.first()}) rests under the title's portrait (${portrait.bottom})", tops.first() >= portrait.bottom)
  }

  /** A list that starts from its end (`.defaultScrollAnchor(.bottom)`, a conversation) with `count` rows of 40: where its last row's foot is, frame by frame. */
  private fun anchoredList(count: Int): Pair<List<Float>, Float> {
    val feet = mutableListOf<Float>()
    val view = show {
      Box(Modifier.fillMaxWidth().height(400.dp).testTag("box")) {
        VirtualList(
          (0 until count).map { "row $it" },
          defaultScrollAnchor = ScrollAnchor.bottom,
        ) { row ->
          Box(
            Modifier.fillMaxWidth().height(40.dp).then(
              if (row.index == (count - 1).toLong()) Modifier.onGloballyPositioned { feet += it.positionInRoot().y + it.size.height } else Modifier,
            ),
          )
        }
      }
    }
    compose.mainClock.advanceTimeByFrame()
    compose.waitForIdle()
    val box = compose.onNodeWithTag("box").fetchSemanticsNode().boundsInRoot
    return feet to box.bottom
  }

  /** A long conversation opens at its newest row in its first frame, and stays there. */
  @Test fun aListThatStartsFromItsEndOpensAtItsLastRowFromTheFirstFrame() {
    val (feet, bottom) = anchoredList(30)
    assertTrue("the last row was never laid out (the list opened at its top)", feet.isNotEmpty())
    assertEquals("the last row's foot in the first frame", bottom, feet.first(), 1f)
    assertTrue("the last row moved after its first frame: $feet", feet.all { it == feet.first() })
  }

  /** A short conversation rests at the foot of its room, over the composer, from the first frame. */
  @Test fun aShortListThatStartsFromItsEndRestsAtItsFoot() {
    val (feet, bottom) = anchoredList(3)
    assertTrue("the last row was never laid out", feet.isNotEmpty())
    assertEquals("the last row's foot in the first frame", bottom, feet.first(), 1f)
    assertTrue("the last row moved after its first frame: $feet", feet.all { it == feet.first() })
  }

  private fun assertViewport(wide: Boolean, regular: Boolean) {
    val seen = mutableListOf<Pair<Boolean, Boolean>>()
    show {
      val viewport = Viewport__shared
      seen += viewport.wide to viewport.regular
      Text(if (viewport.wide) "wide" else "narrow")
    }
    assertEquals("the first composition's window", wide to regular, seen.first())
    assertTrue("the window's class changed after the first frame: $seen", seen.all { it == seen.first() })
  }

  @Test fun aPhoneIsNarrowFromTheFirstFrame() = assertViewport(wide = false, regular = false)

  @Config(qualifiers = "w1280dp-h800dp")
  @Test fun aDesktopWindowIsWideFromTheFirstFrame() = assertViewport(wide = true, regular = true)

  /** The window resized (a rotation, split screen, a freeform window): the app's class follows it. */
  @Test fun aResizedWindowIsFollowed() {
    val controller = Robolectric.buildActivity(MainActivity::class.java).setup()
    val view = ComposeView(controller.get())
    controller.get().setContentView(view)
    view.setContent { BloomThemeProvider { Text(if (Viewport__shared.wide) "wide" else "narrow") } }
    compose.onNodeWithText("narrow").assertExists()
    RuntimeEnvironment.setQualifiers("w1280dp-h800dp")
    controller.configurationChange(Configuration(RuntimeEnvironment.getApplication().resources.configuration))
    compose.waitUntil(5000) { compose.onAllNodes(androidx.compose.ui.test.hasText("wide")).fetchSemanticsNodes().isNotEmpty() }
    RuntimeEnvironment.setQualifiers("w412dp-h915dp")
    controller.configurationChange(Configuration(RuntimeEnvironment.getApplication().resources.configuration))
    compose.waitUntil(5000) { compose.onAllNodes(androidx.compose.ui.test.hasText("narrow")).fetchSemanticsNodes().isNotEmpty() }
  }
}

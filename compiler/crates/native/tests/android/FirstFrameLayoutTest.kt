package org.oxy.firstframe

import android.content.res.Configuration
import android.graphics.Bitmap
import android.graphics.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.wrapContentWidth
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.mutableStateOf
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.layout.layout
import androidx.compose.ui.layout.onGloballyPositioned
import androidx.compose.ui.layout.positionInRoot
import androidx.compose.ui.platform.ComposeView
import androidx.compose.ui.platform.LocalLayoutDirection
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.test.junit4.v2.createEmptyComposeRule
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.unit.IntSize
import androidx.compose.ui.unit.LayoutDirection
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
import so.oxy.bloom.std.Animation__easeOut
import so.oxy.bloom.std.BloomKeyframes
import so.oxy.bloom.std.BloomPlatform
import so.oxy.bloom.std.KeyframeTrack__y
import so.oxy.bloom.std.Keyframe__linear
import so.oxy.bloom.std.bloomMotion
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
import so.oxy.bloom.ui.bloomFrame
import so.oxy.bloom.ui.flexShrink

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

  // Read the content's frame inside the motion, where the material and its corners draw.
  // Measuring only the slot outside it misses a one-frame flash of the final size.
  @Test fun aTrackActiveAtInsertionStartsAtFromOnTheFirstDraw() {
    val lift = KeyframeTrack__y(64.0, listOf(Keyframe__linear(0.0, 310.0)))
    val view = show {
      Box(Modifier.fillMaxSize()) {
        Box(Modifier.bloomMotion(keyframes = listOf(BloomKeyframes(lift, true))).size(44.dp).testTag("live"))
        Box(Modifier.bloomMotion(keyframes = listOf(BloomKeyframes(lift, false))).size(44.dp).testTag("history"))
      }
    }
    fun top(tag: String) = compose.onNodeWithTag(tag).fetchSemanticsNode().boundsInRoot.top / view.resources.displayMetrics.density
    assertEquals(64f, top("live"), 1f)
    assertEquals(0f, top("history"), 1f)
    compose.mainClock.advanceTimeBy(160)
    assertTrue(top("live") in 1f..63f)
    compose.mainClock.advanceTimeBy(320)
    assertEquals(0f, top("live"), 1f)
  }

  @Test fun switchingTabsStartsFromTheVisiblePageAndEndsOnlyOnTheNewPage() {
    val selected = mutableStateOf("list")
    val view = show {
      TabContent(of = selected.value) { page ->
        Box(Modifier.fillMaxSize().background(if (page == "list") Color.Black else Color.White))
      }
    }
    fun pixel(): Int {
      val image = Bitmap.createBitmap(view.width, view.height, Bitmap.Config.ARGB_8888)
      try {
        compose.runOnIdle { view.draw(Canvas(image)) }
        return android.graphics.Color.red(image.getPixel(view.width / 2, view.height / 2))
      } finally {
        image.recycle()
      }
    }
    assertEquals(0, pixel())
    selected.value = "detail"
    compose.mainClock.advanceTimeByFrame()
    assertEquals("the first frame keeps the old page", 0, pixel())
    compose.mainClock.advanceTimeBy(80)
    assertTrue("the next page is fading in", pixel() in 1..254)
    compose.mainClock.advanceTimeBy(360)
    assertEquals(255, pixel())
    selected.value = "list"
    compose.mainClock.advanceTimeByFrame()
    assertEquals(255, pixel())
    compose.mainClock.advanceTimeBy(360)
    assertEquals(0, pixel())
  }

  @Test fun aNonShrinkingPanelKeepsItsFixedHeightWhileItsWindowFolds() {
    val window = mutableStateOf(320.0)
    val panel = mutableListOf<IntSize>()
    val clip = mutableListOf<IntSize>()
    val ordinary = mutableListOf<IntSize>()
    val flexible = mutableListOf<IntSize>()
    val view = show {
      VStack {
        VStack(modifier = Modifier.bloomFrame(width = 300.0, height = window.value).measured(clip)) {
          ZStack(modifier = Modifier.flexShrink(0f).bloomFrame(width = 300.0, height = 320.0).measured(panel)) {
            Box(Modifier.fillMaxSize())
          }
        }
        VStack(modifier = Modifier.bloomFrame(width = 300.0, height = 88.0)) {
          Box(Modifier.bloomFrame(height = 320.0).measured(ordinary))
        }
        VStack(modifier = Modifier.bloomFrame(width = 300.0, height = 88.0)) {
          Box(Modifier.flexShrink(0f).measured(flexible).fillMaxSize())
        }
      }
    }
    val density = view.resources.displayMetrics.density
    for (extent in listOf(180.0, 56.0, 320.0)) {
      compose.runOnIdle { window.value = extent }
      repeat(3) {
        compose.mainClock.advanceTimeByFrame()
        compose.waitForIdle()
      }
      assertEquals("window at $extent", extent.toFloat(), clip.last().height / density, 1f)
      assertEquals("fixed panel at $extent", 320f, panel.last().height / density, 1f)
      assertEquals("default shrink", 88f, ordinary.last().height / density, 1f)
      assertEquals("no fixed height stays bounded", 88f, flexible.last().height / density, 1f)
    }
  }

  @Test fun fixedFramesResizeFromTheDisplayedSizeEvenOnTheFirstMeasure() {
    val settled = mutableStateOf(false)
    val first = mutableListOf<IntSize>()
    val second = mutableListOf<IntSize>()
    val inner = mutableListOf<IntSize>()
    val view = show {
      HStack {
        val timing = Animation__easeOut(duration = 160.0)
        Box(Modifier.bloomMotion(animation = timing, key = settled.value)
          .bloomFrame(width = if (settled.value) 68.0 else 214.0, height = 72.0).measured(first))
        VStack(modifier = Modifier.bloomMotion(animation = timing, key = settled.value)
          .bloomFrame(width = if (settled.value) 68.0 else 24.0, height = 72.0).measured(second)) {
          Box(Modifier.bloomMotion(animation = timing, key = settled.value)
            .bloomFrame(width = if (settled.value) 60.0 else 20.0, height = 72.0).measured(inner))
        }
      }
    }
    settled.value = true
    repeat(18) {
      compose.mainClock.advanceTimeByFrame()
      compose.waitForIdle()
    }
    val density = view.resources.displayMetrics.density
    for (sizes in listOf(first, second)) {
      assertTrue("the track did not animate: $sizes", sizes.map { it.width }.distinct().size > 2)
      assertEquals(68f * density, sizes.last().width.toFloat(), 1f)
      assertTrue("the height changed: $sizes", sizes.all { it.height == sizes.first().height })
    }
    assertTrue("the inner frame waited for the outer one: $inner", inner.any { it.width in (30 * density).toInt()..(50 * density).toInt() })
    assertEquals(60f * density, inner.last().width.toFloat(), 1f)
    assertTrue("the first slot jumped: $first", first.zipWithNext().all { (a, b) -> a.width >= b.width })
    assertTrue("the second slot jumped: $second", second.zipWithNext().all { (a, b) -> a.width <= b.width })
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

  @Test fun anExpandingToolbarActionKeepsTheMarkCentredFromItsFirstFrame() {
    val wide = mutableStateOf(false)
    val rtl = mutableStateOf(false)
    val narrow = mutableStateOf(false)
    val host = show {
      CompositionLocalProvider(LocalLayoutDirection provides if (rtl.value) LayoutDirection.Rtl else LayoutDirection.Ltr) {
        Box(Modifier.wrapContentWidth().fillMaxWidth(if (narrow.value) 0.78f else 1f)) {
          TopToolbar(
            title = "",
            titleVisual = { Box(Modifier.size(28.dp).testTag("mark")) },
            titleAlign = TextAlignment.center,
            leading = { Box(Modifier.size(104.dp, 44.dp).testTag("leading")) },
            toolbar = {
              Box(Modifier.size(if (wide.value) 270.dp else 72.dp, 44.dp).testTag("action"))
              Box(Modifier.size(44.dp).testTag("fixed"))
            },
            modifier = Modifier.testTag("bar"),
          )
        }
      }
    }
    fun bounds(tag: String) = compose.onNodeWithTag(tag).fetchSemanticsNode().boundsInRoot
    fun checkLayout() {
      // The window change reaches Compose on the test clock. Check every frame,
      // including any that still has the previous width, before checking the new size.
      repeat(3) {
        compose.mainClock.advanceTimeByFrame()
        compose.waitForIdle()
        val mark = bounds("mark")
        val fixed = bounds("fixed")
        val action = bounds("action")
        assertEquals("the icon keeps its size", mark.height, mark.width, 1f)
        assertEquals("no gap for an empty label", bounds("bar").center.x, mark.center.x, 1f)
        assertEquals("fixed control", fixed.height, fixed.width, 1f)
        assertTrue("the action keeps a touch target", action.width >= action.height - 1f)
        assertTrue("leading and mark", !mark.overlaps(bounds("leading")))
        assertTrue("mark and action", !mark.overlaps(action))
        assertTrue("fixed and action", !fixed.overlaps(action))
      }
      assertEquals("toolbar width", host.width * (if (narrow.value) 0.78f else 1f), bounds("bar").width, 1f)
      assertEquals("direction", rtl.value, bounds("leading").left > bounds("fixed").left)
    }
    checkLayout()
    compose.runOnIdle { wide.value = true }
    checkLayout()
    compose.runOnIdle { narrow.value = true }
    checkLayout()
    compose.runOnIdle { rtl.value = true }
    checkLayout()
    compose.runOnIdle { wide.value = false }
    checkLayout()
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

  @Config(qualifiers = "w844dp-h390dp")
  @Test fun heightThresholdsFollowAResizeEvenWhenTheWidthStaysTheSame() {
    val controller = Robolectric.buildActivity(MainActivity::class.java).setup()
    val view = ComposeView(controller.get())
    controller.get().setContentView(view)
    view.setContent {
      BloomThemeProvider {
        val split = Viewport__shared.fits(756.0) && Viewport__shared.fitsHeight(480.0)
        Text(if (split) "two panes" else "one pane")
      }
    }
    fun resize(h: Int, label: String) {
      RuntimeEnvironment.setQualifiers("w844dp-h${h}dp")
      controller.configurationChange(Configuration(RuntimeEnvironment.getApplication().resources.configuration))
      compose.waitUntil(5000) {
        compose.onAllNodes(androidx.compose.ui.test.hasText(label)).fetchSemanticsNodes().isNotEmpty()
      }
    }
    compose.onNodeWithText("one pane").assertExists()
    resize(480, "two panes")
    resize(479, "one pane")
  }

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

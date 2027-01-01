package org.oxy.robolectric

import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.RenderNode
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.drawWithContent
import androidx.compose.ui.geometry.Rect
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.asAndroidBitmap
import androidx.compose.ui.graphics.compositeOver
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.graphics.layer.CompositingStrategy
import androidx.compose.ui.graphics.toArgb
import androidx.compose.ui.platform.ComposeView
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.SemanticsActions
import androidx.compose.ui.test.captureToImage
import androidx.compose.ui.test.hasScrollToIndexAction
import androidx.compose.ui.test.isRoot
import androidx.compose.ui.test.junit4.v2.createEmptyComposeRule
import androidx.compose.ui.test.onFirst
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.performScrollToIndex
import androidx.compose.ui.test.performSemanticsAction
import androidx.compose.ui.unit.dp
import androidx.compose.ui.zIndex
import org.junit.AfterClass
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.BeforeClass
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.Robolectric
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode
import org.robolectric.annotation.Implementation
import org.robolectric.annotation.Implements
import so.oxy.bloom.glassmenu.backdrop.GlassBackdrop
import so.oxy.bloom.glassmenu.render.GlassRenderer
import so.oxy.bloom.glassmenu.render.GlassSurfaceState
import so.oxy.bloom.glassmenu.render.SharedStills
import so.oxy.bloom.std.BloomPlatform
import so.oxy.bloom.ui.Align
import so.oxy.bloom.ui.BloomOverlay
import so.oxy.bloom.ui.BloomThemeProvider
import so.oxy.bloom.ui.ButtonStyle
import so.oxy.bloom.ui.ChromePlacement
import so.oxy.bloom.ui.ChromeStack
import so.oxy.bloom.ui.Colors
import so.oxy.bloom.ui.GlassMenu
import so.oxy.bloom.ui.Icons
import so.oxy.bloom.ui.LocalBloomButtonStyle
import so.oxy.bloom.ui.LocalChromeStack
import so.oxy.bloom.ui.LocalContentBackdrop
import so.oxy.bloom.ui.LocalStackNavigator
import so.oxy.bloom.ui.NavigationStack
import so.oxy.bloom.ui.Navigator
import so.oxy.bloom.ui.ScreenBackdrop
import so.oxy.bloom.ui.ScreenChrome
import so.oxy.bloom.ui.ScrollArea
import so.oxy.bloom.ui.ScrollEdge
import so.oxy.bloom.ui.TopToolbar
import so.oxy.bloom.ui.TopToolbarIconButton
import so.oxy.bloom.ui.TopToolbarPresentation
import so.oxy.bloom.ui.TopToolbarTone
import so.oxy.bloom.ui.VirtualList
import so.oxy.bloom.ui.bloomGlass
import so.oxy.bloom.ui.rememberScreenBackdrop

/**
 * The screen's chrome and its glass, drawn (Robolectric's hardware renderer: the glass's lens runs as on a phone, Android 13+).
 *
 * A glass button of the top toolbar composites over what is directly under it on screen, its toolbar's fill included: on a bar, or once a
 * sticky row has docked under the toolbar, the button is glass on that fill, never a hole through it to the content (Mention's feed, the
 * owner's report of 2026-12-14). And the stuck chrome (the toolbar, the strip a list pins under it) is drawn over every row that scrolls
 * under it, whatever the row raises (its own glass, which the screen's host draws after the content, or a level of its own).
 *
 * The content is magenta: a pixel of the glass that reads the content is magenta; one that reads the toolbar's fill is not. Each test has a
 * control, a glass button over the content where nothing covers it, which must read magenta: without it a renderer that skipped the lens
 * would pass every check.
 *
 * Robolectric's Skia is older than a phone's: it cannot compile the glass's shader (a child shader's `.eval` in a function of its own), so
 * the glass here is [ClearGlass], which draws, inside the glass's shape, exactly the backdrop the glass is handed (what it would blur and
 * tint). Everything else (the toolbar, the screen's recording, the lens's placement and sample, the content's host) is the runtime's own.
 */
@RunWith(RobolectricTestRunner::class)
@Config(
  sdk = [34],
  qualifiers = "w412dp-h915dp",
  shadows = [ClearGlass::class, UncachedGlass::class],
  instrumentedPackages = ["so.oxy.bloom.glassmenu.render"],
)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
class ChromeGlassLayeringTest {
  @get:Rule val compose = createEmptyComposeRule()

  @Before fun installPlatform() = BloomPlatform.install(RuntimeEnvironment.getApplication())

  private var fill = Color.Unspecified

  private fun show(dark: Boolean = false, content: @Composable () -> Unit): ComposeView {
    val activity = Robolectric.buildActivity(MainActivity::class.java).setup().get()
    val view = ComposeView(activity)
    activity.setContentView(view)
    view.setContent {
      BloomThemeProvider(dark = dark) {
        fill = Colors.surfaceFill
        content()
      }
    }
    compose.waitForIdle()
    return view
  }

  private fun capture(): Bitmap = compose.onAllNodes(isRoot()).onFirst().captureToImage().asAndroidBitmap()

  private fun bounds(label: String): Rect =
    compose.onNodeWithContentDescription(label, useUnmergedTree = true).fetchSemanticsNode().boundsInRoot

  private fun tagged(tag: String): Rect = compose.onNodeWithTag(tag, useUnmergedTree = true).fetchSemanticsNode().boundsInRoot

  /** How magenta a pixel is: how far red and blue stand above green (0 for a grey). */
  private fun magenta(pixel: Int): Int =
    minOf(android.graphics.Color.red(pixel), android.graphics.Color.blue(pixel)) - android.graphics.Color.green(pixel)

  private fun describe(pixel: Int) =
    "rgb(${android.graphics.Color.red(pixel)}, ${android.graphics.Color.green(pixel)}, ${android.graphics.Color.blue(pixel)})"

  /** A pixel of a glass button's body: on its centre line, a fifth of the way down (inside the circle, above the glyph). */
  private fun glassPixel(image: Bitmap, button: Rect): Int =
    image.getPixel(button.center.x.toInt(), (button.top + button.height * 0.2f).toInt())

  private fun near(a: Int, b: Int, by: Int): Boolean =
    kotlin.math.abs(android.graphics.Color.red(a) - android.graphics.Color.red(b)) <= by &&
      kotlin.math.abs(android.graphics.Color.green(a) - android.graphics.Color.green(b)) <= by &&
      kotlin.math.abs(android.graphics.Color.blue(a) - android.graphics.Color.blue(b)) <= by

  /** A post: magenta, a column of glass buttons down its height (so whichever part of it is under the tabs, a glass is), at a level of its own when [raised]. */
  @Composable private fun Row(index: Int, raised: Boolean = false) {
    Column((if (raised) Modifier.zIndex(5f) else Modifier).fillMaxWidth().height(132.dp).background(MAGENTA)) {
      for (k in 0 until 3) TopToolbarIconButton(Icons.close, "Row $index.$k") {}
    }
  }

  /** Without a pinned member, glass samples the same reading gradient as its surroundings. */
  @Test fun aFloatingToolbarSuppliesTheMaterialAcrossContainersAndKeepsItLocal() {
    var leading: ButtonStyle? = null
    var trailing: ButtonStyle? = null
    var body: ButtonStyle? = null
    show {
      ScreenChrome(topToolbar = {
        TopToolbar(
          title = "Inbox",
          leading = { leading = LocalBloomButtonStyle.current },
          toolbar = { Box { trailing = LocalBloomButtonStyle.current } },
        )
      }) {
        body = LocalBloomButtonStyle.current
      }
    }
    assertTrue("leading and nested actions share glass", leading == ButtonStyle.glass && trailing == leading)
    assertTrue("the screen keeps its normal action", body == ButtonStyle.solid)
  }

  @Test fun aSharedGlassHostHidesRetainedControlsUntilBackExposesTheirScreen() {
    lateinit var viewport: ScreenBackdrop
    lateinit var stack: Navigator
    show {
      viewport = checkNotNull(rememberScreenBackdrop(Color.White))
      CompositionLocalProvider(LocalContentBackdrop provides viewport) {
        NavigationStack(root = "home") { page ->
          stack = checkNotNull(LocalStackNavigator.current)
          if (page == "list") {
            Box(Modifier.size(48.dp).bloomGlass())
            Box(Modifier.size(40.dp).bloomGlass())
          }
        }
      }
    }
    compose.runOnIdle { stack.push("list") }
    compose.runOnIdle {
      assertTrue("both actions belong to the list", viewport.glass.size == 2 && viewport.glass.all { it.visible() })
      stack.push("detail")
    }
    compose.runOnIdle {
      assertTrue("the controls are retained", viewport.glass.size == 2)
      assertTrue("the list's actions cannot cover the detail", viewport.glass.none { it.visible() })
      stack.back()
    }
    compose.runOnIdle {
      assertTrue("Back restores both actions once", viewport.glass.size == 2 && viewport.glass.all { it.visible() })
    }
  }

  @Test fun aViewportWithTwoEmbeddedSurfacesReturnsToDirectDrawingOnlyAfterBothLeave() {
    val count = mutableStateOf(0)
    lateinit var viewport: ScreenBackdrop
    lateinit var other: ScreenBackdrop
    show {
      viewport = checkNotNull(rememberScreenBackdrop(Color.White))
      other = checkNotNull(rememberScreenBackdrop(Color.White))
      repeat(count.value) { viewport.SinglePassSurface() }
    }
    for (n in listOf(0, 2, 1, 0, 1, 0)) {
      compose.runOnIdle { count.value = n }
      compose.runOnIdle {
        val expected = if (n > 0) CompositingStrategy.Offscreen else CompositingStrategy.Auto
        assertTrue("surfaces=$n", viewport.layer.compositingStrategy == expected)
        assertTrue(other.layer.compositingStrategy == CompositingStrategy.Auto)
      }
    }
  }

  @Test fun aBarsGlassButtonsSitOnItsGradient() {
    show {
      ScreenChrome(
        topToolbar = {
          TopToolbar(title = "Feed", presentation = TopToolbarPresentation.bar, toolbar = { TopToolbarIconButton(Icons.close, "Toolbar") {} })
        },
      ) {
        Box(Modifier.fillMaxSize().background(MAGENTA).padding(top = 300.dp)) { TopToolbarIconButton(Icons.close, "Control") {} }
      }
    }
    val image = capture()
    val control = glassPixel(image, bounds("Control"))
    assertTrue("the control reads the content (the lens ran): ${describe(control)}", magenta(control) > 40)
    val action = bounds("Toolbar")
    val button = glassPixel(image, action)
    val beside = image.getPixel(image.width / 5, (action.top + action.height * 0.2f).toInt())
    assertTrue("the visible gradient mixes content and surface: ${describe(beside)}", magenta(beside) in 24 until magenta(control))
    assertTrue("the glass samples that gradient: ${describe(button)} vs ${describe(beside)}", near(button, beside, 10))
  }

  /** The panel footer and a glass button directly above it must see the same fade. */
  @Test fun bottomGlassFollowsTheSoftEdge() = bottomEdge(ScrollEdge.soft)
  @Test fun bottomGlassFollowsTheToolbarFade() = bottomEdge(ScrollEdge.softToolbar)
  @Test fun bottomGlassUsesTheReadingEdgeByDefault() = bottomEdge(ScrollEdge.auto)
  @Test fun aPersistentEdgeAlsoKeepsContentVisible() = bottomEdge(ScrollEdge.always)
  @Test fun bottomGlassKeepsTheContentWithoutAnEdge() = bottomEdge(ScrollEdge.none)

  private fun bottomEdge(edge: ScrollEdge) {
    show {
      ScreenChrome(
        topToolbar = null, background = GREEN,
        bottomToolbarPlacement = ChromePlacement.overlay, bottomToolbarScrollEdge = edge,
        bottomToolbar = {
          Box(Modifier.fillMaxWidth().height(60.dp), contentAlignment = Alignment.Center) {
            Box(Modifier.size(96.dp, 52.dp).testTag("lens").bloomGlass())
          }
        },
      ) { Box(Modifier.fillMaxSize().background(MAGENTA)) }
    }
    val image = capture()
    val lens = tagged("lens")
    val x = lens.center.x.toInt()
    val beside = (lens.left - lens.width / 4).toInt()
    for (step in 1..9) {
      val y = (lens.top + step * lens.height / 10).toInt()
      val glass = image.getPixel(x, y)
      val page = image.getPixel(beside, y)
      assertTrue("$edge at $y: ${describe(glass)} over ${describe(page)}", near(glass, page, 6))
      if (step == 1 && edge in listOf(ScrollEdge.auto, ScrollEdge.always, ScrollEdge.soft)) {
        assertTrue("the page is still visible under the controls", magenta(page) > 160)
      }
      if (step == 9) {
        when (edge) {
          ScrollEdge.none -> assertTrue(near(page, MAGENTA.toArgb(), 4))
          else -> assertTrue("expected a fade at $y", magenta(page) < 120)
        }
      }
    }
  }

  /** The menu puts its trigger in another ComposeView, still in the toolbar's window. */
  @Test fun aMenuTriggerReadsItsOwnWindowBeforeItHasOpened() {
    show {
      ScreenChrome(
        topToolbar = null, background = GREEN,
        bottomToolbarPlacement = ChromePlacement.overlay, bottomToolbarScrollEdge = ScrollEdge.none,
        bottomToolbar = {
          Box(Modifier.fillMaxWidth().height(62.dp), contentAlignment = Alignment.Center) {
            GlassMenu(
              trigger = { Box(Modifier.size(52.dp).bloomGlass()) },
              presented = null, label = "Menu", modifier = Modifier.size(52.dp).testTag("trigger"),
            ) {}
          }
        },
      ) { Box(Modifier.fillMaxSize().background(MAGENTA)) }
    }
    val pixel = glassPixel(capture(), tagged("trigger"))
    assertTrue("menu glass must follow the page under it, got ${describe(pixel)}", near(pixel, MAGENTA.toArgb(), 6))
  }

  /** A tray's gradient covers the first part of the scroll, below the controls. Replacing the scroll must keep that order. */
  @Test fun anOverlaySeesTheIntermediateGradientAndTheCurrentScroll() {
    val covered = mutableStateOf(false)
    val page = mutableStateOf(0)
    show {
      ScreenChrome(
        topToolbar = null, background = GREEN,
        bottomToolbarPlacement = ChromePlacement.overlay, bottomToolbarScrollEdge = ScrollEdge.soft,
        bottomToolbar = {
          BloomOverlay(alignment = Align.top, overlay = {
            Box(Modifier.size(110.dp, 56.dp).testTag("lens").bloomGlass())
          }) {
            BloomOverlay(alignment = Align.top, overlay = {
              if (covered.value) Box(Modifier.fillMaxWidth().height(90.dp).background(Color.Blue.copy(alpha = 0.70f)))
            }) {
              key(page.value) {
                ScrollArea(modifier = Modifier.fillMaxWidth().height(180.dp).testTag("scroll")) {
                  repeat(24) { i ->
                    val color = if ((i + page.value) % 2 == 0) Color.Yellow else Color.Cyan
                    Box(Modifier.fillMaxWidth().height(24.dp).background(color))
                  }
                }
              }
            }
          }
        },
      ) { Box(Modifier.fillMaxSize().background(MAGENTA)) }
    }
    for (step in 0..4) {
      covered.value = step in 1..3
      if (step == 2) page.value++
      if (step == 3) compose.onNodeWithTag("scroll").performSemanticsAction(SemanticsActions.ScrollBy) { it(0f, 23f) }
      compose.waitForIdle()
      val image = capture()
      val lens = tagged("lens")
      for (row in 1..7) {
        val y = (lens.top + row * lens.height / 8).toInt()
        val glass = image.getPixel(lens.center.x.toInt(), y)
        val beside = image.getPixel((lens.left - lens.width / 4).toInt(), y)
        assertTrue("step $step at $y: ${describe(glass)} over ${describe(beside)}", near(glass, beside, 6))
      }
    }
  }

  /** A card in the content can translate and scale independently from the screen's chrome. */
  @Test fun unfoldingAContentCardReturnsItsGlassToTheRightRow() {
    val progress = mutableFloatStateOf(0f)
    val scroll = mutableFloatStateOf(0f)
    show {
      ScreenChrome(topToolbar = null, background = Color.Blue, bottomToolbar = { Box(Modifier.fillMaxWidth().height(48.dp)) {} }) {
        Box(Modifier.fillMaxSize(), contentAlignment = Alignment.TopCenter) {
          Column(Modifier.fillMaxWidth()) {
            repeat(12) { index ->
              Box(Modifier.fillMaxWidth().height(28.dp).background(if (index % 2 == 0) MAGENTA else GREEN))
            }
          }
          Box(Modifier.padding(top = (140f + scroll.floatValue).dp)) {
            Box(Modifier.graphicsLayer {
              translationY = -28.dp.toPx() * progress.floatValue
              scaleX = 1f - 0.035f * progress.floatValue
            }) {
              Box(Modifier.graphicsLayer { translationY = 12.dp.toPx() * progress.floatValue }) {
                Box(Modifier.graphicsLayer { translationY = -12.dp.toPx() * progress.floatValue }) {
                  Box(Modifier.size(144.dp, 56.dp).testTag("card-action").bloomGlass(), contentAlignment = Alignment.Center) {
                    Box(Modifier.size(8.dp).background(Color.Red))
                  }
                }
              }
            }
          }
        }
      }
    }
    for ((step, offset) in listOf(0f to 0f, 1f to 2f, 0f to 4f, 0f to 5f)) {
      progress.floatValue = step
      scroll.floatValue = offset
      compose.waitForIdle()
      val image = capture()
      val lens = tagged("card-action")
      val dot = image.getPixel(lens.center.x.toInt(), lens.center.y.toInt())
      assertTrue("the glass host drew the action: ${describe(dot)}", near(dot, Color.Red.toArgb(), 6))
      for (fraction in listOf(0.25f, 0.75f)) {
        val y = (lens.top + lens.height * fraction).toInt()
        val actual = image.getPixel(lens.center.x.toInt(), y)
        val expected = image.getPixel(image.width / 8, y)
        assertTrue("sample reference must be a stripe", near(expected, MAGENTA.toArgb(), 6) || near(expected, GREEN.toArgb(), 6))
        assertTrue("fold $step at $y: ${describe(actual)} over ${describe(expected)}", near(actual, expected, 6))
      }
    }
  }

  /** After an animated layer returns to identity the previous inverse must not stick to its glass. */
  @Test fun aTrayControlReturnsToItsOriginalSampleAfterMotion() {
    val distance = mutableFloatStateOf(0f)
    val zoom = mutableFloatStateOf(0f)
    var sceneDraws = 0
    show {
      ScreenChrome(
        topToolbar = null, background = GREEN,
        bottomToolbarPlacement = ChromePlacement.overlay, bottomToolbarScrollEdge = ScrollEdge.soft,
        bottomToolbar = {
          BloomOverlay(alignment = Align.top, overlay = {
            Box(Modifier.graphicsLayer {
              translationY = distance.floatValue
              scaleX = 1f + 0.2f * zoom.floatValue
              scaleY = scaleX
            }) {
              Box(Modifier.graphicsLayer { rotationZ = 20f * zoom.floatValue }) {
                Box(Modifier.size(110.dp, 56.dp).testTag("lens").bloomGlass())
              }
            }
          }) {
            ScrollArea(modifier = Modifier.fillMaxWidth().height(180.dp)) {
              repeat(12) { i ->
                Box(Modifier.fillMaxWidth().height(24.dp).background(if (i % 2 == 0) MAGENTA else GREEN))
              }
            }
          }
        },
      ) {
        Box(Modifier.fillMaxSize().drawWithContent { sceneDraws++; drawContent() }.background(Color.Blue))
      }
    }
    capture()
    val initial = sceneDraws
    for ((dy, scale) in listOf(0f to 0f, 20f to 0f, 0f to 0f, 0f to 1f, 0f to -1f, 0f to 0f)) {
      distance.floatValue = dy
      zoom.floatValue = scale
      compose.waitForIdle()
      val image = capture()
      val lens = tagged("lens")
      val y = lens.center.y.toInt()
      val beside = image.getPixel(image.width / 8, y)
      for (dx in listOf(-24, 0, 24)) {
        val glass = image.getPixel(lens.center.x.toInt() + dx, y)
        assertTrue("translation $dy, zoom $scale, x $dx: ${describe(glass)} over ${describe(beside)}", near(glass, beside, 6))
      }
    }
    assertTrue("moving the control drew the entire screen again", sceneDraws == initial)
  }

  @Test fun aLightPanelKeepsItsBodyUnderTheToolbarAndStrip() = panelChrome(false)
  @Test fun aDarkPanelKeepsItsBodyUnderTheToolbarAndStrip() = panelChrome(true)

  @Test fun aCoverReachesTheSameReadingGradientAndClearsAgain() {
    lateinit var stack: ChromeStack
    show(dark = true) {
      ScreenChrome(
        topToolbarPlacement = ChromePlacement.overlay,
        topToolbar = { TopToolbar(title = "Watch", tone = TopToolbarTone.onImage, toolbar = { TopToolbarIconButton(Icons.close, "Toolbar") {} }) },
      ) {
        stack = requireNotNull(LocalChromeStack.current)
        VirtualList((0 until 80).map { it.toString() }) {
          Box(Modifier.fillMaxWidth().height(18.dp).background(MAGENTA))
        }
      }
    }
    val markers = bounds("Toolbar")
    for (row in listOf(0, 1, 2, 3, 4, 8, 3, 2, 1, 0)) {
      compose.onNode(hasScrollToIndexAction()).performScrollToIndex(row)
      compose.waitForIdle()
      val image = capture()
      // The title sits 30dp above the edge, where the fixed 48dp ramp covers about 99% at full opacity.
      val center = image.getPixel(image.width / 5, markers.center.y.toInt())
      val progress = minOf(1f, row / 4f)
      val expected = fill.copy(alpha = 0.992f * 0.65f * progress).compositeOver(MAGENTA).toArgb()
      assertTrue("row $row: ${describe(center)} vs ${describe(expected)}", near(center, expected, 12))
      if (row >= 4) {
        val lower = image.getPixel(image.width / 5, (markers.bottom - 2f).toInt())
        assertTrue("the gradient still fades through the lower edge: ${describe(lower)}", magenta(lower) in (magenta(center) + 32)..232)
      }
      if (row == 8) {
        // Only actual video coverage takes precedence over the scroll edge of an onImage toolbar.
        stack.media["player"] = 0f to image.height.toFloat()
        compose.waitForIdle()
        val overVideo = capture().getPixel(image.width / 5, markers.center.y.toInt())
        assertTrue("clear over video: ${describe(overVideo)}", near(overVideo, MAGENTA.toArgb(), 4))
        stack.media.clear()
        compose.waitForIdle()
        val restored = capture().getPixel(image.width / 5, markers.center.y.toInt())
        assertTrue("restored when the video leaves: ${describe(restored)}", near(restored, center, 4))
      }
    }
  }

  private fun panelChrome(dark: Boolean) {
    show(dark) {
      Box(Modifier.fillMaxSize().background(fill)) {
        ScreenChrome(topToolbar = { TopToolbar(title = "Feed", toolbar = { TopToolbarIconButton(Icons.close, "Toolbar") {} }) }) {
          VirtualList((0 until 24).map { it.toString() }, stickyIndices = listOf(0L)) { row ->
            if (row.index == 0L) Box(Modifier.fillMaxWidth().height(44.dp).testTag("strip"))
            else Box(Modifier.fillMaxWidth().height(120.dp).background(MAGENTA))
          }
        }
      }
    }
    for (row in listOf(0, 5)) {
      if (row > 0) compose.onNode(hasScrollToIndexAction()).performScrollToIndex(row)
      compose.waitForIdle()
      val image = capture()
      for (y in listOf(bounds("Toolbar").center.y, tagged("strip").center.y)) {
        val pixel = image.getPixel(image.width / 5, y.toInt())
        assertTrue("row $row: ${describe(pixel)} matches panel ${describe(fill.toArgb())}", near(pixel, fill.toArgb(), 4))
      }
    }
  }

  /**
   * Mention's feed: the tabs pinned under the toolbar (`.stickyIndices([0])`), posts of glass and of their own level under them. Once the
   * tabs dock the toolbar has its fill, and its button sits on it; the tabs cover the rows under them, their glass and their level too.
   */
  @Test fun theStuckChromeIsOverTheContentAndItsGlassOnItsFill() {
    val rows = (0 until 30).toList()
    show {
      ScreenChrome(topToolbar = { TopToolbar(title = "Feed", toolbar = { TopToolbarIconButton(Icons.close, "Toolbar") {} }) }) {
        VirtualList(rows.map { it.toString() }, stickyIndices = listOf(0L)) { row ->
          val i = row.index.toInt()
          if (i == 0) Box(Modifier.fillMaxWidth().height(56.dp).background(GREEN).testTag("tabs")) {}
          else Row(i, raised = i == 3)
        }
      }
    }
    val list = compose.onNode(hasScrollToIndexAction())
    for (under in listOf(6, 3)) {
      list.performScrollToIndex(under)
      compose.waitForIdle()
      val image = capture()
      val tabs = tagged("tabs")
      // The control: a glass of a post well below the tabs, over nothing but its post, reads the magenta.
      val control = glassPixel(image, bounds("Row ${under + 3}.1"))
      assertTrue("the control reads the content (the lens ran): ${describe(control)}", magenta(control) > 40)
      // The posts under the tabs (their glass, their level) never show through them: every glass button the tabs cover is green there.
      val covered = (1 until rows.size).flatMap { i -> (0 until 3).map { k -> "Row $i.$k" } }
        .mapNotNull { label -> runCatching { bounds(label) }.getOrNull() }
        .filter { it.top < tabs.bottom - 2f && it.bottom > tabs.top + 2f }
      assertTrue("a post's glass is under the tabs at index $under", covered.isNotEmpty())
      for (glass in covered) {
        val y = ((maxOf(glass.top, tabs.top) + minOf(glass.bottom, tabs.bottom)) / 2f).toInt()
        for (x in listOf(glass.left + 4f, glass.center.x, tabs.center.x, tabs.right - 4f)) {
          val pixel = image.getPixel(x.toInt(), y)
          assertTrue("index $under: the tabs over a post's glass at ($x, $y) are ${describe(pixel)}", near(pixel, GREEN.toArgb(), 8))
        }
      }
      // The toolbar has docked: its button sits on its fill.
      val button = glassPixel(image, bounds("Toolbar"))
      assertTrue("row $under under the tabs: the toolbar's button reads its fill: ${describe(button)}", magenta(button) < 24)
    }
  }

  private companion object {
    val MAGENTA = Color(0xFFFF00FF)
    val GREEN = Color(0xFF00A040)

    /** The glass's lens draws on a hardware canvas only: Robolectric's PixelCopy renders through HWUI with this. */
    @JvmStatic @BeforeClass fun hardware() {
      System.setProperty("robolectric.pixelCopyRenderMode", "hardware")
    }

    @JvmStatic @AfterClass fun software() {
      System.clearProperty("robolectric.pixelCopyRenderMode")
    }
  }
}

/**
 * The glass's renderer without its shader ([ChromeGlassLayeringTest]): inside the glass's shape it draws the backdrop it is handed, as it is,
 * or the colour a glass with no backdrop stands on. A pixel of the glass is then what is under the glass on screen, as the glass reads it.
 */
@Implements(GlassRenderer::class)
class ClearGlass {
  @Implementation fun __constructor__(density: Float, minimumFieldStep: Float) {}

  @Implementation fun warmPipelines(canvas: Canvas): Boolean = false

  @Implementation fun prepare(state: GlassSurfaceState) {}

  @Implementation fun drawGlass(canvas: Canvas, backdrop: RenderNode, state: GlassSurfaceState, limits: android.graphics.Rect, page: GlassBackdrop?) {
    val saved = canvas.save()
    canvas.clipRect(state.incoming)
    canvas.drawRenderNode(backdrop)
    canvas.restoreToCount(saved)
  }

  @Implementation fun drawOnColor(canvas: Canvas, color: Int, state: GlassSurfaceState, limits: android.graphics.Rect) {
    val saved = canvas.save()
    canvas.clipRect(state.incoming)
    canvas.drawColor(color)
    canvas.restoreToCount(saved)
  }

  @Implementation fun release() {}
}

/** The bitmap cache uses HardwareBufferRenderer, unavailable under Robolectric.
 * Keep the real live fallback so a missing backdrop fails its colour assertion. */
@Implements(SharedStills::class)
class UncachedGlass {
  @Implementation fun acquire(look: Any, width: Int, height: Int, record: (android.graphics.RecordingCanvas) -> Unit) {}
}

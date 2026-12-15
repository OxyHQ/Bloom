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
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Rect
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.asAndroidBitmap
import androidx.compose.ui.graphics.compositeOver
import androidx.compose.ui.graphics.toArgb
import androidx.compose.ui.platform.ComposeView
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.test.captureToImage
import androidx.compose.ui.test.hasScrollToIndexAction
import androidx.compose.ui.test.isRoot
import androidx.compose.ui.test.junit4.v2.createEmptyComposeRule
import androidx.compose.ui.test.onFirst
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.performScrollToIndex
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
import so.oxy.bloom.std.BloomPlatform
import so.oxy.bloom.ui.BloomThemeProvider
import so.oxy.bloom.ui.ChromePlacement
import so.oxy.bloom.ui.ChromeStack
import so.oxy.bloom.ui.Colors
import so.oxy.bloom.ui.Icons
import so.oxy.bloom.ui.LocalChromeStack
import so.oxy.bloom.ui.ScreenChrome
import so.oxy.bloom.ui.TopToolbar
import so.oxy.bloom.ui.TopToolbarIconButton
import so.oxy.bloom.ui.TopToolbarPresentation
import so.oxy.bloom.ui.TopToolbarTone
import so.oxy.bloom.ui.VirtualList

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
  shadows = [ClearGlass::class],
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

  @Test fun aLightPanelKeepsItsBodyUnderTheToolbarAndStrip() = panelChrome(false)
  @Test fun aDarkPanelKeepsItsBodyUnderTheToolbarAndStrip() = panelChrome(true)

  @Test fun overlayKeepsTheHeroVisibleAtRestAndCoversHeadingsWhileScrolling() {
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
      val expected = fill.copy(alpha = 0.992f * progress).compositeOver(MAGENTA).toArgb()
      assertTrue("row $row: ${describe(center)} vs ${describe(expected)}", near(center, expected, 12))
      if (row >= 4) {
        val lower = image.getPixel(image.width / 5, (markers.bottom - 2f).toInt())
        assertTrue("the gradient still fades through the lower edge: ${describe(lower)}", magenta(lower) in 82..200)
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

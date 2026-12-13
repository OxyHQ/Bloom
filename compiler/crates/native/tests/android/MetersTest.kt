package so.oxy.editortest

import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.width
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.toArgb
import androidx.compose.ui.graphics.toPixelMap
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.test.*
import androidx.compose.ui.test.junit4.v2.createEmptyComposeRule
import androidx.compose.ui.unit.dp
import androidx.test.core.app.ActivityScenario
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import org.junit.Assert.*
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import so.oxy.bloom.ui.BloomPresets
import so.oxy.bloom.ui.BloomThemeProvider
import so.oxy.bloom.ui.CappedChipRow
import so.oxy.bloom.ui.Chip
import so.oxy.bloom.ui.ColorRole
import so.oxy.bloom.ui.Meter
import so.oxy.bloom.ui.ChartShape
import so.oxy.bloom.ui.Sparkline
import so.oxy.bloom.ui.SparklineTone
import so.oxy.bloom.ui.SplitBar
import so.oxy.bloom.ui.StatBar

/** Mention's G11 nodes on a device: the bars, the trend line and the capped row of pills. */
@RunWith(AndroidJUnit4::class)
class MetersTest {
  @get:Rule val compose = createEmptyComposeRule()

  private fun show(content: @androidx.compose.runtime.Composable () -> Unit, run: () -> Unit) {
    val ctx = InstrumentationRegistry.getInstrumentation().targetContext
    ActivityScenario.launch<ComponentActivity>(ctx.packageManager.getLaunchIntentForPackage(ctx.packageName)!!).use { scenario ->
      scenario.onActivity { it.setContent { BloomThemeProvider(preset = "gemies", dark = false) { content() } } }
      run()
    }
  }

  /** What the accessibility services see: every text and description in the window's accessibility tree. */
  private fun accessibilityTexts(): List<String> {
    val out = mutableListOf<String>()
    fun walk(node: android.view.accessibility.AccessibilityNodeInfo?) {
      if (node == null) return
      node.text?.let { out.add(it.toString()) }
      node.contentDescription?.let { out.add(it.toString()) }
      for (i in 0 until node.childCount) walk(node.getChild(i))
    }
    // The tree is built when a service first asks: ask until the window answers.
    val until = System.currentTimeMillis() + 3000
    do {
      out.clear()
      walk(InstrumentationRegistry.getInstrumentation().uiAutomation.rootInActiveWindow)
      if (out.isEmpty()) Thread.sleep(100)
    } while (out.isEmpty() && System.currentTimeMillis() < until)
    return out
  }

  /** The share of the middle row (of the painted bar) that is [fill], among [fill] and [track] pixels. */
  private fun fillShare(tag: String, fill: Int, track: Int): Double {
    val raster = compose.onNodeWithTag(tag).captureToImage().toPixelMap()
    var best = 0.0
    var bestRows = 0
    for (y in 0 until raster.height) {
      var f = 0
      var t = 0
      for (x in 0 until raster.width) {
        val p = raster[x, y].toArgb()
        if (p == fill) f++ else if (p == track) t++
      }
      // The bar's rows are the ones nearly all fill or track.
      if (f + t > raster.width * 0.9) {
        bestRows++
        best = f.toDouble() / (f + t)
      }
    }
    assertTrue("no bar rows in $tag", bestRows > 0)
    return best
  }

  @Test fun aStatBarIsAProgressbarFilledValueOfMax() {
    val palette = requireNotNull(BloomPresets.palette("gemies", false))
    show({ Box(Modifier.width(280.dp)) { StatBar("Storage", 40.0, 160.0, modifier = Modifier.testTag("bar")) } }) {
      compose.onNodeWithText("Storage").assertIsDisplayed()
      val node = compose.onNode(SemanticsMatcher.keyIsDefined(SemanticsProperties.ProgressBarRangeInfo)).fetchSemanticsNode()
      val info = node.config[SemanticsProperties.ProgressBarRangeInfo]
      assertEquals(0.25f, info.current, 0.001f)
      assertEquals("25%", node.config[SemanticsProperties.StateDescription])
      assertEquals("Storage", node.config[SemanticsProperties.ContentDescription].single())
      assertEquals(0.25, fillShare("bar", palette.primary.toArgb(), palette.popover.toArgb()), 0.03)
    }
  }

  @Test fun aStatBarClampsAndReadsAnEmptyRangeAsEmpty() {
    val palette = requireNotNull(BloomPresets.palette("gemies", false))
    show({
      Column(Modifier.width(280.dp)) {
        StatBar("Over", 250.0, 100.0, modifier = Modifier.testTag("over"))
        StatBar("Zero", 10.0, 0.0, modifier = Modifier.testTag("zero"))
      }
    }) {
      assertEquals(1.0, fillShare("over", palette.primary.toArgb(), palette.popover.toArgb()), 0.02)
      assertEquals(0.0, fillShare("zero", palette.primary.toArgb(), palette.popover.toArgb()), 0.02)
    }
  }

  @Test fun aSplitBarSplitsAtItsPercentWithItsValues() {
    val palette = requireNotNull(BloomPresets.palette("gemies", false))
    show({ Box(Modifier.width(280.dp)) { SplitBar("Flow", 62.0, "In 620", "Out 380", modifier = Modifier.testTag("split")) } }) {
      compose.onNodeWithText("62%").assertIsDisplayed()
      compose.onNodeWithText("In 620").assertIsDisplayed()
      compose.onNodeWithText("Out 380").assertIsDisplayed()
      assertEquals(0.62, fillShare("split", palette.primary.toArgb(), palette.popover.toArgb()), 0.03)
    }
  }

  /** `.segments(values, tints)`: each share of the total in its tint, one after another, the rest the track's. */
  @Test fun aSegmentedMeterDrawsEachShareInItsTint() {
    val palette = requireNotNull(BloomPresets.palette("gemies", false))
    show({
      Box(Modifier.width(280.dp)) {
        Meter(
          40.0, 100.0, thickness = 10.dp, modifier = Modifier.testTag("shares"),
          segments = listOf(25.0, 15.0), segmentTints = listOf(ColorRole.success, ColorRole.error),
        )
      }
    }) {
      val node = compose.onNode(SemanticsMatcher.keyIsDefined(SemanticsProperties.ProgressBarRangeInfo)).fetchSemanticsNode()
      assertEquals(0.4f, node.config[SemanticsProperties.ProgressBarRangeInfo].current, 0.001f)
      val raster = compose.onNodeWithTag("shares").captureToImage().toPixelMap()
      val y = raster.height / 2
      fun share(color: Int) = (0 until raster.width).count { raster[it, y].toArgb() == color }.toDouble() / raster.width
      assertEquals(0.25, share(palette.success.toArgb()), 0.03)
      assertEquals(0.15, share(palette.error.toArgb()), 0.03)
      assertEquals(0.6, share(palette.popover.toArgb()), 0.03)
    }
  }

  private fun painted(tag: String): Pair<Int, Int> {
    val raster = compose.onNodeWithTag(tag).captureToImage().toPixelMap()
    // The captured node sits on the page: what is painted is what differs from its corner.
    val page = raster[0, 0].toArgb()
    var inked = 0
    for (y in 0 until raster.height) for (x in 0 until raster.width) if (raster[x, y].toArgb() != page) inked++
    return inked to raster.width * raster.height
  }

  @Test fun aSparklineDrawsItsLineInItsToneAndNothingUnderTwoPoints() {
    val palette = requireNotNull(BloomPresets.palette("gemies", false))
    show({
      Column {
        Sparkline(listOf(1.0, 3.0, 2.0, 5.0, 4.0), width = 100.dp, height = 40.dp, filled = false, modifier = Modifier.testTag("curved"))
        Sparkline(listOf(1.0, 3.0, 2.0, 5.0, 4.0), width = 100.dp, height = 40.dp, shape = ChartShape.sharp, tint = SparklineTone.positive, filled = false, modifier = Modifier.testTag("sharp"))
        Sparkline(listOf(1.0), width = 100.dp, height = 40.dp, modifier = Modifier.testTag("one"))
        Sparkline(listOf(1.0, 2.0, 1.5), width = 100.dp, height = 40.dp, modifier = Modifier.testTag("filled"))
      }
    }) {
      val (curved, total) = painted("curved")
      assertTrue("a line is drawn", curved > 40)
      assertTrue("a line, not an area", curved < total / 4)
      assertEquals("one point draws nothing", 0, painted("one").first)
      // The line's pixels are its tone (accent: the chart's sixth hue; positive: the success ink).
      val raster = compose.onNodeWithTag("curved").captureToImage().toPixelMap()
      val ink = palette.chart6Active.toArgb() and 0xFFFFFF
      var inked = 0
      for (y in 0 until raster.height) for (x in 0 until raster.width) {
        val p = raster[x, y].toArgb()
        if (p ushr 24 == 255 && (p and 0xFFFFFF) == ink) inked++
      }
      assertTrue("the accent line has its own colour", inked > 20)
      val sharp = compose.onNodeWithTag("sharp").captureToImage().toPixelMap()
      val success = palette.successText.toArgb() and 0xFFFFFF
      var green = 0
      for (y in 0 until sharp.height) for (x in 0 until sharp.width) if ((sharp[x, y].toArgb() and 0xFFFFFF) == success && sharp[x, y].alpha > 0.99f) green++
      assertTrue("the positive line is the success ink", green > 20)
      // Under the line, the fill is soft: more pixels carry colour than the line alone.
      assertTrue("a filled sparkline paints its area", painted("filled").first > painted("curved").first / 4)
    }
  }

  @Test fun aCappedChipRowHoldsToItsLinesAndShowsTheRestOnPress() {
    show({
      Box(Modifier.width(220.dp)) {
        CappedChipRow(lines = 1) {
          for (i in 0 until 8) Chip(label = "Link $i", modifier = Modifier.testTag("chip$i"))
        }
      }
    }) {
      compose.waitForIdle()
      val shown = (0 until 8).filter { compose.onNodeWithTag("chip$it").isDisplayed() }
      assertTrue("some pills fit", shown.isNotEmpty())
      assertTrue("some pills do not", shown.size < 8)
      assertEquals("the fitting pills are the leading ones", (0 until shown.size).toList(), shown)
      val hidden = 8 - shown.size
      compose.onNodeWithText("+$hidden").assertIsDisplayed()
      compose.onNodeWithContentDescription("Show $hidden more").assertIsDisplayed()
      // One line: every drawn pill (and the "+N") shares its top.
      val tops = shown.map { compose.onNodeWithTag("chip$it").getUnclippedBoundsInRoot().top } +
        compose.onNodeWithText("+$hidden").getUnclippedBoundsInRoot().top
      assertTrue("one line: $tops", tops.maxOf { it.value } - tops.minOf { it.value } < 8f)
      // What a screen reader sees: the pills that fit and the "+N" pill, not the ones held back.
      val seen = accessibilityTexts()
      for (i in 0 until 8) assertEquals("chip $i in the accessibility tree: $seen", i < shown.size, seen.contains("Link $i"))
      assertTrue(seen.contains("Show $hidden more"))
      compose.onNodeWithText("+$hidden").performClick()
      compose.waitForIdle()
      for (i in 0 until 8) compose.onNodeWithTag("chip$i").assertExists()
      compose.onNodeWithText("+$hidden").assertDoesNotExist()
    }
  }

  @Test fun aCappedChipRowThatFitsHasNoMorePill() {
    show({
      Box(Modifier.width(300.dp)) {
        CappedChipRow { for (i in 0 until 3) Chip(label = "L$i", modifier = Modifier.testTag("c$i")) }
      }
    }) {
      for (i in 0 until 3) compose.onNodeWithTag("c$i").assertIsDisplayed()
      compose.waitForIdle()
      val seen = accessibilityTexts()
      assertTrue("no pill for nothing hidden: $seen", seen.none { it.startsWith("+") || it.startsWith("Show ") })
      assertTrue("the pills are read: $seen", seen.containsAll(listOf("L0", "L1", "L2")))
    }
  }

  @Test fun aCappedChipRowWrapsOntoItsSecondLine() {
    show({
      Box(Modifier.width(150.dp)) {
        CappedChipRow(lines = 2) { for (i in 0 until 4) Chip(label = "Link $i", modifier = Modifier.testTag("w$i")) }
      }
    }) {
      val tops = (0 until 4).filter { compose.onNodeWithTag("w$it").isDisplayed() }
        .map { compose.onNodeWithTag("w$it").getUnclippedBoundsInRoot().top.value }
      assertTrue("two lines: $tops", tops.distinct().size == 2)
    }
  }
}

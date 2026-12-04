package so.oxy.editortest

import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.width
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.mutableLongStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.ui.graphics.toArgb
import androidx.compose.ui.graphics.toPixelMap
import androidx.compose.ui.Modifier
import androidx.compose.ui.input.key.Key
import androidx.compose.ui.platform.LocalLayoutDirection
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.ProgressBarRangeInfo
import androidx.compose.ui.semantics.SemanticsActions
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.test.*
import androidx.compose.ui.test.junit4.v2.createEmptyComposeRule
import androidx.compose.ui.unit.LayoutDirection
import androidx.compose.ui.unit.dp
import androidx.test.core.app.ActivityScenario
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import org.junit.Assert.*
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import so.oxy.bloom.std.Binding
import so.oxy.bloom.ui.BloomPresets
import so.oxy.bloom.ui.BloomThemeProvider
import so.oxy.bloom.ui.DetentTrack

@RunWith(AndroidJUnit4::class)
class DetentTrackTest {
  @get:Rule val compose = createEmptyComposeRule()

  @Test fun paintsTrackMarksAndThumbFromTheCurrentTheme() {
    val ctx = InstrumentationRegistry.getInstrumentation().targetContext
    val mode = mutableStateOf(false)
    val theme = "gemies"
    ActivityScenario.launch<ComponentActivity>(ctx.packageManager.getLaunchIntentForPackage(ctx.packageName)!!).use { scenario ->
      scenario.onActivity { it.setContent {
        BloomThemeProvider(preset = theme, dark = mode.value) {
          Box(Modifier.width(280.dp)) {
            DetentTrack(Binding({ 1L }, {}), listOf("A", "B", "C"), modifier = Modifier.testTag("track-ink"))
          }
        }
      } }
      for (dark in listOf(false, true)) {
        compose.runOnIdle { mode.value = dark }
        val raster = compose.onNodeWithTag("track-ink").captureToImage().toPixelMap()
        val palette = requireNotNull(BloomPresets.palette(theme, dark))
        // All samples are well inside the painted regions at any device density.
        fun pixel(x: Double, y: Double) = raster[(x * raster.width).toInt(), (y * raster.height).toInt()].toArgb()
        assertEquals(palette.surface.toArgb(), pixel(.75, .22))
        assertEquals(palette.primaryForeground.toArgb(), pixel(.5, .5))
        assertEquals(palette.primary.toArgb(), pixel(.29, .5))
        val unused = pixel(244.0 / 280, .5)
        assertTrue(unused == palette.mutedForeground.toArgb() || unused == palette.foreground.toArgb())
      }
    }
  }

  @Test fun adjustsOncePerStopByTouchKeysAndAccessibilityInBothDirections() {
    val ctx = InstrumentationRegistry.getInstrumentation().targetContext
    val current = mutableLongStateOf(0)
    val direction = mutableStateOf(LayoutDirection.Ltr)
    val choices = mutableStateOf(listOf("Low", "Medium", "High", "Max"))
    val changes = mutableListOf<Long>()
    val commits = mutableListOf<Long>()
    ActivityScenario.launch<ComponentActivity>(ctx.packageManager.getLaunchIntentForPackage(ctx.packageName)!!).use { scenario ->
      scenario.onActivity { it.setContent { BloomThemeProvider {
        CompositionLocalProvider(LocalLayoutDirection provides direction.value) {
          Box(Modifier.width(280.dp)) {
            DetentTrack(Binding({ current.longValue }, { v -> changes.add(v); current.longValue = v }),
              choices.value, onCommit = { commits.add(current.longValue) }, modifier = Modifier.testTag("power"))
          }
        }
      } } }
      val track = compose.onNodeWithTag("power")
      track.assertHeightIsEqualTo(72.dp)
      fun stop(index: Long) {
        track.assert(SemanticsMatcher.expectValue(SemanticsProperties.StateDescription, choices.value[index.toInt()]))
        track.assert(SemanticsMatcher.expectValue(SemanticsProperties.ProgressBarRangeInfo,
          ProgressBarRangeInfo(index.toFloat(), 0f..3f, 2)))
        compose.runOnIdle { assertEquals(index,current.longValue) }
      }
      stop(0)
      compose.runOnIdle { assertTrue(changes.isEmpty()) }
      track.performTouchInput { click(centerRight) }; stop(3)
      track.performTouchInput { click(centerRight) }; stop(3)
      track.performSemanticsAction(SemanticsActions.SetProgress) { assertTrue(it(1.4f)) }; stop(1)
      track.performSemanticsAction(SemanticsActions.SetProgress) { assertFalse(it(1f)) }
      track.performSemanticsAction(SemanticsActions.RequestFocus)
      track.performKeyInput { pressKey(Key.DirectionRight) }; stop(2)
      compose.runOnIdle { assertEquals(listOf(3L, 3L), commits) }
      track.performKeyInput { pressKey(Key.Enter) }
      track.performSemanticsAction(SemanticsActions.OnClick)
      compose.runOnIdle {
        assertEquals(listOf(3L, 3L, 2L, 2L), commits)
        direction.value = LayoutDirection.Rtl
      }
      track.performKeyInput { pressKey(Key.DirectionRight) }; stop(1)
      track.performKeyInput { pressKey(Key.MoveHome) }; stop(0)
      track.performTouchInput { swipeRight(durationMillis = 350) }; stop(0)
      track.performTouchInput { swipeLeft(durationMillis = 350) }; stop(3)
      track.performTouchInput { click(centerRight) }; stop(0)
      compose.runOnIdle {
        assertEquals(listOf(3L,1L,2L,1L,0L,3L,2L,1L,0L,1L,2L,3L,0L), changes)
        assertEquals(listOf(3L, 3L, 2L, 2L, 0L, 3L, 0L), commits)
        choices.value = listOf("Only")
      }
      track.assertIsNotEnabled()
      track.assert(SemanticsMatcher.expectValue(SemanticsProperties.StateDescription,"Only"))
      compose.runOnIdle { choices.value = emptyList() }
      track.assertIsNotEnabled()
      track.assert(SemanticsMatcher.expectValue(SemanticsProperties.StateDescription,""))
      compose.runOnIdle { assertEquals(0L,current.longValue) }
    }
  }
}

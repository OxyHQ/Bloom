package org.oxy.robolectric

import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.platform.ComposeView
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.test.junit4.v2.createEmptyComposeRule
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.performTouchInput
import androidx.compose.ui.unit.dp
import org.junit.Assert.assertEquals
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.Robolectric
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.annotation.Config
import so.oxy.bloom.std.BloomPlatform
import so.oxy.bloom.ui.bloomPinch

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34])
class PinchGestureTest {
  @get:Rule val compose = createEmptyComposeRule()

  @Test @Config(qualifiers = "w412dp-h915dp-mdpi")
  fun firstMidpointAtStandardDensity() = checkMidpoint()

  @Test @Config(qualifiers = "w412dp-h915dp-xhdpi")
  fun firstMidpointAtDoubleDensity() = checkMidpoint()

  private fun checkMidpoint() {
    BloomPlatform.install(RuntimeEnvironment.getApplication())
    val activity = Robolectric.buildActivity(MainActivity::class.java).setup().get()
    val view = ComposeView(activity)
    val events = mutableListOf<String>()
    val origins = mutableListOf<Pair<Double, Double>>()
    var scale = 0.0
    activity.setContentView(view)
    view.setContent {
      Box(Modifier.padding(16.dp)) {
        Box(Modifier.size(240.dp).testTag("pinch").bloomPinch(
          onBegan = { events.add("start"); origins.add(it) },
          onChange = { events.add("change") },
          onEnded = { events.add("end"); scale = it.first },
        ))
      }
    }
    compose.waitForIdle()
    compose.onNodeWithTag("pinch").performTouchInput {
      val y = 50.dp.toPx()
      down(0, Offset(20.dp.toPx(), y))
      down(1, Offset(100.dp.toPx(), y))
      moveTo(1, Offset(140.dp.toPx(), y))
      moveTo(1, Offset(180.dp.toPx(), y))
      up(1)
      up(0)
    }
    compose.runOnIdle {
      assertEquals(listOf(60.0 to 50.0), origins)
      assertEquals(listOf("start", "change", "change", "end"), events)
      assertEquals(2.0, scale, 0.001)
    }
  }
}

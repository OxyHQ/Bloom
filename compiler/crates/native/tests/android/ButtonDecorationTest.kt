package so.oxy.sheettest

import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.runtime.mutableStateOf
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.toPixelMap
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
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
import so.oxy.bloom.ui.*

@RunWith(AndroidJUnit4::class)
class ButtonDecorationTest {
  @get:Rule val compose = createEmptyComposeRule()

  @Test fun oversizedLightDrawsAndUpdatesWithoutCoveringTheNextControl() {
    val context = InstrumentationRegistry.getInstrumentation().targetContext
    val launch = context.packageManager.getLaunchIntentForPackage(context.packageName)!!
    var activations = 0
    var decorativeTaps = 0
    var neighborTaps = 0
    val lightColor = mutableStateOf(Color.Magenta)
    ActivityScenario.launch<ComponentActivity>(launch).use { activity ->
      activity.onActivity { owner ->
        owner.setContent {
          BloomThemeProvider {
            Box(Modifier.size(180.dp, 100.dp).background(Color.White).testTag("controls"), contentAlignment = Alignment.Center) {
              Box(Modifier.align(Alignment.CenterStart).size(42.dp, 48.dp).clickable { neighborTaps++ })
              Button(content = { Text("Ask Alia") }, style = ButtonStyle.glass, tint = Tone.neutral,
                label = "Ask Alia", modifier = Modifier.size(96.dp, 36.dp), onPress = { activations++ },
                decoration = {
                  Canvas(Modifier.requiredSize(128.dp, 48.dp).clickable { decorativeTaps++ }
                    .semantics { contentDescription = "Decorative sparkle" }) { drawRect(lightColor.value) }
                })
            }
          }
        }
      }
      val controls = compose.onNodeWithTag("controls")
      val button = compose.onNodeWithContentDescription("Ask Alia")
      button.assertWidthIsEqualTo(96.dp).assertHeightIsEqualTo(36.dp)
      compose.onAllNodes(hasClickAction()).assertCountEquals(2)
      compose.onNodeWithContentDescription("Decorative sparkle").assertDoesNotExist()

      // The parent is 180dp wide. At x=38 the pointer is on the neighboring button,
      // four points outside the 96dp capsule, but still underneath its 128dp light.
      val initial = controls.captureToImage().toPixelMap()
      val point = Offset(initial.width * 38f / 180, initial.height / 2f)
      fun visibleLight() = controls.captureToImage().toPixelMap()[point.x.toInt(), point.y.toInt()]
      val magenta = visibleLight()
      assertTrue("Light beyond the capsule: $magenta", magenta.red > 0.6 && magenta.blue > 0.6 && magenta.green < 0.45)
      compose.runOnIdle { lightColor.value = Color.Green }
      val green = visibleLight()
      assertTrue("Repainted light beyond the capsule: $green", green.green > 0.6 && green.red < 0.45)
      controls.performTouchInput { click(point) }
      compose.runOnIdle {
        assertEquals(1, neighborTaps)
        assertEquals(0, decorativeTaps)
        assertEquals(0, activations)
      }
      button.performTouchInput { down(center); advanceEventTime(400); up() }
      compose.runOnIdle {
        assertEquals(1, activations)
        assertEquals(0, decorativeTaps)
        assertEquals(1, neighborTaps)
      }
    }
  }
}

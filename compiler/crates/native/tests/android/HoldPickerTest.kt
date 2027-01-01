package org.oxy.robolectric

import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.size
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.platform.ComposeView
import androidx.compose.ui.semantics.SemanticsActions
import androidx.compose.ui.test.*
import androidx.compose.ui.test.junit4.createEmptyComposeRule
import androidx.compose.ui.unit.dp
import org.junit.Assert.assertEquals
import org.junit.Before
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.Robolectric
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.annotation.Config
import so.oxy.bloom.std.BloomPlatform
import so.oxy.bloom.ui.Action
import so.oxy.bloom.ui.Icons
import so.oxy.bloom.ui.BloomThemeProvider
import so.oxy.bloom.ui.HoldOption
import so.oxy.bloom.ui.HoldPicker

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34])
class HoldPickerTest {
  @get:Rule val compose = createEmptyComposeRule()

  private var taps = 0
  private var choices = 0
  private val trigger get() = compose.onNodeWithContentDescription("Share")
  private val option get() = compose.onNodeWithContentDescription("Luz")

  @Before fun show() {
    BloomPlatform.install(RuntimeEnvironment.getApplication())
    val activity = Robolectric.buildActivity(MainActivity::class.java).setup().get()
    val view = ComposeView(activity)
    activity.setContentView(view)
    view.setContent {
      BloomThemeProvider {
        Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
          HoldPicker(
            trigger = { Action(Icons.sendPlane, "Share") },
            label = "Share",
            onPress = { taps++ },
            tray = { HoldOption({ Box(Modifier.size(48.dp)) }, "Luz", { choices++ }) },
          )
        }
      }
    }
    compose.waitForIdle()
  }

  @Test fun tapOrScrollNeverSelectsARecipient() {
    option.assertDoesNotExist()
    trigger.performTouchInput { click() }
    trigger.performTouchInput { down(center); moveBy(Offset(0f, -height * 2f)); up() }
    compose.waitForIdle()
    assertEquals(1, taps)
    assertEquals(0, choices)
    option.assertDoesNotExist()
  }

  @Test fun anAccessibleHoldThenAChoiceOnlyInvokesTheChoice() {
    trigger.performSemanticsAction(SemanticsActions.OnLongClick)
    option.assertIsDisplayed().performClick()
    option.assertDoesNotExist()
    assertEquals(0, taps)
    assertEquals(1, choices)
  }

  @Test fun slideFromTheRealPostActionAndLiftChoosesJustOnce() {
    trigger.performTouchInput { down(center) }
    compose.mainClock.advanceTimeBy(900)
    option.assertIsDisplayed()
    val target = option.fetchSemanticsNode().layoutInfo.coordinates
    val origin = trigger.fetchSemanticsNode().layoutInfo.coordinates
    val destination = compose.runOnIdle {
      val middle = Offset(target.size.width / 2f, target.size.height / 2f)
      target.localToScreen(middle) - origin.localToScreen(Offset.Zero)
    }
    trigger.performTouchInput { advanceEventTime(900); moveTo(destination); up() }
    compose.waitForIdle()
    assertEquals(0, taps)
    assertEquals(1, choices)
    option.assertDoesNotExist()
  }

  @Test fun cancellingOrLiftingOutsideNeverSends() {
    trigger.performTouchInput { down(center) }
    compose.mainClock.advanceTimeBy(900)
    trigger.performTouchInput { advanceEventTime(900); moveBy(Offset(0f, height * 2f)); up() }
    compose.waitForIdle()
    option.assertDoesNotExist()
    assertEquals(0, taps)
    assertEquals(0, choices)
  }

  @Test fun liftingOnTheTriggerLeavesTheChoicesOpenWithoutSending() {
    trigger.performTouchInput { down(center) }
    compose.mainClock.advanceTimeBy(900)
    trigger.performTouchInput { advanceEventTime(900); up() }
    option.assertIsDisplayed()
    assertEquals(0, taps)
    assertEquals(0, choices)
  }
}

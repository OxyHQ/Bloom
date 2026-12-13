package so.oxy.editortest

// The app's screensaver on a device (`docs/screensaver.mdx`): as it shows, its focus is inside it, so a directional key reaches its
// `.onMoveCommand` and it stays; the centre and Back wake it, swallowed, and the app keeps its focus and its screen. A Pixel in TV mode once woke it on the
// first right key: the host asked for the focus once, as its window was made, before its views were laid out and the window focused.

import android.view.KeyEvent
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.runtime.mutableStateListOf
import androidx.compose.ui.Modifier
import androidx.compose.ui.test.junit4.v2.createEmptyComposeRule
import androidx.test.core.app.ActivityScenario
import androidx.test.platform.app.InstrumentationRegistry
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import so.oxy.bloom.ui.*

class ScreensaverKeysTest {
  @get:Rule val compose = createEmptyComposeRule()

  @Test fun aDirectionalKeyReachesTheScreensaverAndTheCentreWakesIt() {
    val inst = InstrumentationRegistry.getInstrumentation()
    val ctx = inst.targetContext
    val moves = mutableStateListOf<MoveCommandDirection>()
    ActivityScenario.launch<ComponentActivity>(ctx.packageManager.getLaunchIntentForPackage(ctx.packageName)!!).use { activity ->
      activity.onActivity { it.setContent {
        BloomThemeProvider(dark = true) {
          BloomScreensaverHost(
            idleSeconds = 300,
            screensaver = {
              // As an app writes its root: the move command on the view that takes the focus, with the focus look Bloom adds.
              Box(Modifier.fillMaxSize().bloomFocusLook().bloomOnMoveCommand { moves += it }.bloomDefaultFocus().bloomFocusable())
            },
          ) { Text("app") }
        }
      } }
      compose.waitForIdle()
      inst.runOnMainSync { BloomScreensaver.show() }
      compose.waitForIdle()
      assertTrue(BloomScreensaver.showing)
      inst.sendKeyDownUpSync(KeyEvent.KEYCODE_DPAD_RIGHT)
      inst.sendKeyDownUpSync(KeyEvent.KEYCODE_DPAD_UP)
      compose.waitForIdle()
      assertEquals(listOf(MoveCommandDirection.right, MoveCommandDirection.up), moves.toList())
      assertTrue("a directional key it takes keeps it", BloomScreensaver.showing)
      inst.sendKeyDownUpSync(KeyEvent.KEYCODE_DPAD_CENTER)
      compose.waitForIdle()
      assertFalse("the centre wakes it", BloomScreensaver.showing)
      assertEquals(2, moves.size)
      // Back wakes it too, swallowed: whether it comes as a key or as the platform's back (predictive back), the app does not go back.
      inst.runOnMainSync { BloomScreensaver.show() }
      compose.waitForIdle()
      assertTrue(BloomScreensaver.showing)
      inst.sendKeyDownUpSync(KeyEvent.KEYCODE_BACK)
      compose.waitForIdle()
      assertFalse("Back wakes it", BloomScreensaver.showing)
      activity.onActivity { assertFalse("the app did not go back", it.isFinishing) }
    }
  }
}

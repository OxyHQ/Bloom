package org.oxy.robolectric

import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.size
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.runtime.withFrameNanos
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.ComposeView
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.test.junit4.v2.createEmptyComposeRule
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.performClick
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.launch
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
import so.oxy.bloom.std.BloomPlatform
import so.oxy.bloom.ui.BloomThemeProvider
import so.oxy.bloom.ui.rememberBloomScope

/**
 * A handler's async work completes after its view leaves ("handlers' async closures complete", the language's rule; the web and
 * SwiftUI run it so). `Task { }` in a view and a press that waits launch on `rememberBloomScope()`, as the kotlin-compose backend
 * emits them. Bound to the view's job, Oxy's account menu's "Sign out" (`close()`, then `Task { await account.signOut() }`) and the
 * sign-in dialog's `didSignIn()` were cancelled once their sheet closed: Mention showed the old account, or no profile, until a restart.
 */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34], qualifiers = "w412dp-h915dp")
class HandlerTaskTest {
  @get:Rule val compose = createEmptyComposeRule()

  @Before fun installPlatform() = BloomPlatform.install(RuntimeEnvironment.getApplication())

  private fun show(content: @Composable () -> Unit): ComposeView {
    val activity = Robolectric.buildActivity(MainActivity::class.java).setup().get()
    val view = ComposeView(activity)
    activity.setContentView(view)
    view.setContent { BloomThemeProvider { content() } }
    compose.waitForIdle()
    return view
  }

  /** The account menu's shape: the press closes the sheet that drew it, then awaits. */
  @Test fun aHandlersTaskCompletesAfterItsViewLeaves() {
    var open by mutableStateOf(true)
    val answer = CompletableDeferred<String>()
    var signedOut: String? = null
    show {
      if (open) {
        val scope = rememberBloomScope()
        Box(
          Modifier.size(48.dp).testTag("sign-out").clickable {
            open = false
            scope.launch { signedOut = answer.await() }
          },
        )
      }
    }
    compose.onNodeWithTag("sign-out").performClick()
    compose.waitForIdle()
    compose.onNodeWithTag("sign-out").assertDoesNotExist()
    assertEquals("the task ended before its answer", null, signedOut)
    answer.complete("signed out")
    compose.waitForIdle()
    assertEquals("the handler's task was cancelled when its view left", "signed out", signedOut)
  }

  /** A press's work still has the composition's frame clock (an animation a press starts). */
  @Test fun aHandlersTaskHasAFrameClock() {
    var framed = false
    show {
      val scope = rememberBloomScope()
      Box(Modifier.size(48.dp).testTag("press").clickable { scope.launch { withFrameNanos { }; framed = true } })
    }
    compose.onNodeWithTag("press").performClick()
    compose.waitForIdle()
    assertTrue("a press's task had no frame clock", framed)
  }

  /** One handler's task that throws is logged and ends alone: the next press still runs. */
  @Test fun aThrowingHandlerTaskEndsAlone() {
    var presses = 0
    var secondRan = false
    show {
      val scope = rememberBloomScope()
      Box(
        Modifier.size(48.dp).testTag("press").clickable {
          presses += 1
          val first = presses == 1
          scope.launch { if (first) error("the first press throws") else secondRan = true }
        },
      )
    }
    compose.onNodeWithTag("press").performClick()
    compose.waitForIdle()
    compose.onNodeWithTag("press").performClick()
    compose.waitForIdle()
    assertTrue("a press after one that threw did not run", secondRan)
  }
}

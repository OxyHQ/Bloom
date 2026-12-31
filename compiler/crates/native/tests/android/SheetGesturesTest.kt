package org.oxy.robolectric

import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.runtime.remember
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.input.nestedscroll.NestedScrollConnection
import androidx.compose.ui.input.nestedscroll.NestedScrollDispatcher
import androidx.compose.ui.input.nestedscroll.NestedScrollSource
import androidx.compose.ui.input.nestedscroll.nestedScroll
import androidx.compose.ui.platform.ComposeView
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.test.junit4.createEmptyComposeRule
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.performTouchInput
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
import so.oxy.bloom.ui.sheetDragging

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34])
class SheetGesturesTest {
  @get:Rule val compose = createEmptyComposeRule()

  @Before fun installPlatform() = BloomPlatform.install(RuntimeEnvironment.getApplication())

  @Test fun onlyAnActualPullMovesTheSheet() {
    val activity = Robolectric.buildActivity(MainActivity::class.java).setup().get()
    val view = ComposeView(activity)
    val scroll = NestedScrollDispatcher()
    var offset = 0f
    activity.setContentView(view)
    view.setContent {
      Box(Modifier.fillMaxSize().sheetDragging({ offset }, { offset += it }, {}, { offset = 0f })) {
        val child = remember { object : NestedScrollConnection {} }
        Box(Modifier.fillMaxSize().testTag("editor").nestedScroll(child, scroll))
      }
    }

    // Compose can scroll a focused editor by fractions of a pixel per frame as
    // prompts reappear after Backspace. Even this scroll is tagged UserInput.
    fun remainder(dy: Float) = scroll.dispatchPostScroll(Offset.Zero, Offset(0f, dy), NestedScrollSource.UserInput)
    compose.runOnIdle {
      repeat(30) { assertEquals(Offset.Zero, remainder(.75f)) }
      assertEquals(0f, offset, .01f)
    }
    val editor = compose.onNodeWithTag("editor")
    editor.performTouchInput { down(center) }
    compose.runOnIdle { assertEquals(Offset.Zero, remainder(.75f)) }
    // Move sideways to cross slop without moving the card directly.
    editor.performTouchInput { moveBy(Offset(width / 4f, 0f)) }
    compose.runOnIdle {
      assertEquals(Offset(0f, 20f), remainder(20f))
      assertEquals(20f, offset, .01f)
      assertEquals(Offset(0f, -20f), scroll.dispatchPreScroll(Offset(0f, -35f), NestedScrollSource.UserInput))
      assertEquals(0f, offset, .01f)
    }
    editor.performTouchInput { up() }
    compose.runOnIdle {
      assertEquals(Offset.Zero, remainder(2f))
      assertEquals(0f, offset, .01f)
    }
  }
}

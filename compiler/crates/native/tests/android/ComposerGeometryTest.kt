package org.oxy.robolectric

import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.width
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.mutableStateOf
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.ComposeView
import androidx.compose.ui.test.hasSetTextAction
import androidx.compose.ui.test.junit4.createEmptyComposeRule
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performScrollTo
import androidx.compose.ui.unit.dp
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
import so.oxy.bloom.std.Binding
import so.oxy.bloom.std.BloomPlatform
import so.oxy.bloom.ui.*

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34], qualifiers = "w320dp-h640dp")
class ComposerGeometryTest {
  @get:Rule val compose = createEmptyComposeRule()

  @Before fun installPlatform() = BloomPlatform.install(RuntimeEnvironment.getApplication())

  @Test fun theWelcomeStackDoesNotCropTheCoverAboveShortPanelActions() {
    val height = mutableStateOf(520.dp)
    val activity = Robolectric.buildActivity(MainActivity::class.java).setup().get()
    val view = ComposeView(activity)
    activity.setContentView(view)
    view.setContent {
      BloomThemeProvider {
        CompositionLocalProvider(adaptiveControls.local provides true) {
          Box {
            SuggestionStack(
              items = listOf("Draft", "Translate"), itemId = { it }, itemIcon = { "" }, itemTitle = { it },
              itemBody = { "Preview" }, itemAction = { "Use" }, greeting = "Hello", onSelect = {},
              heading = { Box(Modifier.width(110.dp).height(60.dp)) },
              modifier = Modifier.width(296.dp).height(height.value),
            )
          }
        }
      }
    }
    fun cover() = compose.onNodeWithContentDescription("Draft. Preview").fetchSemanticsNode().boundsInRoot
    val tall = cover()
    assertTrue(tall.height > 0f)
    compose.runOnIdle { height.value = 160.dp }
    assertEquals("whole cover at rest", tall.height, cover().height, 1f)
    compose.runOnIdle { height.value = 520.dp }
    assertEquals("original position", tall.top, cover().top, 1f)
  }

  @Test fun suggestionsShareOneLineInAShortPanelAndEveryActionStaysReachable() {
    val height = mutableStateOf(520.dp)
    val adaptive = mutableStateOf(true)
    var picked = ""
    val suggestions = listOf("Draft", "Translate", "Review").map { ComposerSuggestion(it, it) }
    val activity = Robolectric.buildActivity(MainActivity::class.java).setup().get()
    val view = ComposeView(activity)
    activity.setContentView(view)
    view.setContent {
      BloomThemeProvider {
        CompositionLocalProvider(adaptiveControls.local provides adaptive.value) {
          // The ComposeView itself is measured at exactly the Activity's size.
          Box {
            Box(Modifier.width(296.dp).height(height.value)) {
              ComposerSuggestionRows(suggestions, onSelect = { picked = it })
            }
          }
        }
      }
    }
    fun mark(label: String) = compose.onNodeWithText(label, useUnmergedTree = true)
      .fetchSemanticsNode().boundsInRoot.center
    val tall = mark("Translate").y - mark("Draft").y
    assertTrue(tall > 0)
    compose.runOnIdle { height.value = 300.dp }
    assertEquals(mark("Draft").y, mark("Translate").y, 1f)
    compose.onNodeWithText("Review").performScrollTo().performClick()
    compose.runOnIdle {
      assertEquals("Review", picked)
      adaptive.value = false
    }
    assertTrue(mark("Translate").y > mark("Draft").y)
    compose.runOnIdle {
      adaptive.value = true
      height.value = 520.dp
    }
    assertEquals(tall, mark("Translate").y - mark("Draft").y, 1f)
  }

  @Test fun oneRowOwnsTheButtonsAndTheEditor() {
    val draft = mutableStateOf("")
    val busy = mutableStateOf(false)
    val adaptive = mutableStateOf(true)
    val activity = Robolectric.buildActivity(MainActivity::class.java).setup().get()
    val view = ComposeView(activity)
    activity.setContentView(view)
    view.setContent {
      BloomThemeProvider {
        CompositionLocalProvider(adaptiveControls.local provides adaptive.value) {
          Box(Modifier.width(296.dp)) {
            PortableComposer(
              draft = Binding({ draft.value }, { draft.value = it }),
              layout = "pill", autoGrow = true, expandOnFocus = true, maxLines = 4,
              placeholder = "Ask", sendLabel = "Send", stopLabel = "Stop", disabled = false, busy = busy.value,
              onSubmit = {}, onStop = {}, accessoryLabel = "", onAccessory = null,
              microphoneLabel = "Dictate", onMicrophone = {},
              leading = { Button({ Icon(Icons.add) }, label = "Add", shape = ButtonShape.circle, iconOnly = true, onPress = {}) },
              modeControl = null, compactModeControl = null, trailing = null,
              emptyAction = { Button({ Icon(Icons.voiceMode) }, label = "Voice", shape = ButtonShape.circle, iconOnly = true, onPress = {}) },
              above = null, outside = null, recordingRow = null, hasAttachments = false,
              dockActionEdge = dockActionEdge,
            )
          }
        }
      }
    }
    fun button(label: String) = compose.onNodeWithContentDescription(label, useUnmergedTree = true)
      .fetchSemanticsNode().boundsInRoot
    fun row(vararg actions: String) {
      compose.waitForIdle()
      val add = button("Add")
      assertEquals(add.height, add.width, 1f)
      for (label in actions) {
        val action = button(label)
        assertEquals("$label diameter", add.width, action.width, 1f)
        assertEquals("$label height", add.height, action.height, 1f)
        assertEquals("$label centre", add.center.y, action.center.y, 1f)
      }
      val field = compose.onNode(hasSetTextAction()).fetchSemanticsNode().boundsInRoot
      assertEquals("field centre", add.center.y, field.center.y, 1f)
    }
    for (touch in listOf(true, false)) {
      compose.runOnIdle { adaptive.value = touch; draft.value = ""; busy.value = false }
      row("Dictate", "Voice")
      compose.runOnIdle { draft.value = "Hello" }
      row("Send")
      compose.runOnIdle { busy.value = true }
      row("Stop")
    }
  }
}

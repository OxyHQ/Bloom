package org.oxy.robolectric

import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.width
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.mutableStateOf
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.ComposeView
import androidx.compose.ui.test.hasSetTextAction
import androidx.compose.ui.test.junit4.createEmptyComposeRule
import androidx.compose.ui.test.onNodeWithContentDescription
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
import so.oxy.bloom.std.Binding
import so.oxy.bloom.std.BloomPlatform
import so.oxy.bloom.ui.*

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34], qualifiers = "w320dp-h640dp")
class ComposerGeometryTest {
  @get:Rule val compose = createEmptyComposeRule()

  @Before fun installPlatform() = BloomPlatform.install(RuntimeEnvironment.getApplication())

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

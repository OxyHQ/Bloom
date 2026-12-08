package so.oxy.editortest

import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.width
import androidx.compose.runtime.mutableStateOf
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.SemanticsActions
import androidx.compose.ui.graphics.toPixelMap
import androidx.compose.ui.test.*
import androidx.compose.ui.test.junit4.createEmptyComposeRule
import androidx.compose.ui.text.TextLayoutResult
import androidx.compose.ui.text.TextRange
import androidx.compose.ui.unit.dp
import androidx.test.core.app.ActivityScenario
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import org.junit.Assert.*
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import so.oxy.bloom.std.Binding
import so.oxy.bloom.ui.BloomThemeProvider
import so.oxy.bloom.ui.Button
import so.oxy.bloom.ui.TextEditor

@RunWith(AndroidJUnit4::class)
class TextEditorTest {
  @get:Rule val compose = createEmptyComposeRule()

  @Test fun wrappingHeightIsBoundedIndependentlyOfTheDraftAndIme() {
    val context = InstrumentationRegistry.getInstrumentation().targetContext
    val launch = context.packageManager.getLaunchIntentForPackage(context.packageName)!!
    ActivityScenario.launch<ComponentActivity>(launch).use { scenario ->
      val draft = mutableStateOf("")
      val limit = mutableStateOf(3L)
      val width = mutableStateOf(340.dp)
      val disabled = mutableStateOf(false)
      var submitted = ""
      scenario.onActivity { host ->
        host.setContent {
          BloomThemeProvider {
            Column(Modifier.width(width.value)) {
              TextEditor(Binding({ draft.value }, { draft.value = it }), placeholder = "Message",
                rows = 1L, autoResize = limit.value, disabled = disabled.value,
                modifier = Modifier.testTag("editor"))
              Button("Send", onPress = { submitted = draft.value; draft.value = "" })
            }
          }
        }
      }
      val editor = compose.onNodeWithTag("editor")
      fun height() = editor.fetchSemanticsNode().boundsInRoot.height
      editor.assertContentDescriptionEquals("Message")
      val single = height()
      editor.performClick().performTextInput("Hello")
      editor.assertIsFocused()
      assertEquals(single, height())
      editor.performTextReplacement("First\nsecond\nthird")
      val capped = height()
      assertTrue(capped > single)
      val large = "First\nsecond\nthird\nfourth\nlast line"
      editor.performTextReplacement(large)
      assertEquals(capped, height())
      compose.runOnIdle { limit.value = 1L }
      assertEquals(single, height())
      editor.performTextInputSelection(TextRange(large.length))
      editor.performTextInput("!")
      editor.assertIsFocused()
      compose.runOnIdle { assertEquals("$large!", draft.value) }
      val layouts = mutableListOf<TextLayoutResult>()
      editor.performSemanticsAction(SemanticsActions.GetTextLayoutResult) { it(layouts) }
      assertTrue(layouts.single().lineCount >= 5)
      // A collapsed selection only changes a caret a few pixels wide. Verify the actual glyphs
      // moved into the one-line viewport when the caret returned to the first line.
      val lastLine = editor.captureToImage().toPixelMap()
      editor.performTextInputSelection(TextRange.Zero)
      compose.waitUntil {
        val firstLine = editor.captureToImage().toPixelMap()
        (0 until firstLine.width).count { x ->
          (0 until firstLine.height).any { y -> firstLine[x, y] != lastLine[x, y] }
        } > firstLine.height / 2
      }
      editor.performTextInputSelection(TextRange(0, 5))
      editor.performTextInput("Edited")
      compose.onNodeWithText("Send").performClick()
      compose.runOnIdle { assertEquals("Edited\nsecond\nthird\nfourth\nlast line!", submitted) }
      editor.assertTextEquals("")
      compose.runOnIdle { limit.value = 8L }
      editor.performTextReplacement("a short message that wraps when the field narrows")
      val wide = height()
      compose.runOnIdle { width.value = 130.dp }
      assertTrue(height() > wide)
      compose.runOnIdle { disabled.value = true }
      editor.assertIsNotEnabled()
    }
  }
}

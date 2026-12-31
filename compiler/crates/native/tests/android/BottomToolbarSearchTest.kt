package so.oxy.editortest

import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.compose.foundation.layout.Column
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.test.*
import androidx.compose.ui.test.junit4.createEmptyComposeRule
import androidx.test.core.app.ActivityScenario
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import so.oxy.bloom.std.Binding
import so.oxy.bloom.std.BloomWords
import so.oxy.bloom.ui.*

@RunWith(AndroidJUnit4::class)
class BottomToolbarSearchTest {
  @get:Rule val compose = createEmptyComposeRule()

  @Test fun aFloatingSearchHasTheCompactComposerHeightAndClearsTheRealEditor() {
    val app = InstrumentationRegistry.getInstrumentation().targetContext
    ActivityScenario.launch<ComponentActivity>(app.packageManager.getLaunchIntentForPackage(app.packageName)!!).use { scene ->
      scene.onActivity { it.setContent {
        var query by remember { mutableStateOf("") }
        val binding = Binding({ query }, { query = it })
        BloomThemeProvider {
          Column {
            BottomToolbar(presentation = TopToolbarPresentation.floating) {
              Search(binding, modifier = Modifier.testTag("search plate"), label = "Find",
                onClearText = { query = "" })
            }
            PortableComposer(binding, "pill", true, false, 3, "Message", "Send", "Stop",
              false, false, {}, null, "", null, modifier = Modifier.testTag("composer plate"))
          }
        }
      } }
      val rect = compose.onNodeWithTag("composer plate").getUnclippedBoundsInRoot()
      val expected = rect.bottom - rect.top
      println("Original composer height = $expected")
      compose.onNodeWithTag("search plate").assertHeightIsEqualTo(expected)
      compose.onNodeWithContentDescription("Find").performClick().performTextInput("Example")
      compose.onNodeWithTag("search plate").assertHeightIsEqualTo(expected)
      compose.onNodeWithContentDescription(BloomWords.cancel).performClick()
      compose.onNodeWithContentDescription("Find").assertIsNotFocused().assertTextEquals("")
    }
  }
}

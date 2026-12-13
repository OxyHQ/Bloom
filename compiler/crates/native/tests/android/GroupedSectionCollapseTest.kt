package so.oxy.editortest

import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.width
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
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
import so.oxy.bloom.ui.BloomThemeProvider
import so.oxy.bloom.ui.GroupedSection
import so.oxy.bloom.ui.GroupedSectionCollapse
import so.oxy.bloom.ui.GroupedSectionItem

/**
 * `GroupedSectionCollapse(open) { rows }` on a device: shut it takes no room and the section sets no separator for it (the row after it is
 * set apart from the row before it by one 2 dp gap); open, its rows are the section's, each set apart by the section's 2 dp.
 */
@RunWith(AndroidJUnit4::class)
class GroupedSectionCollapseTest {
  @get:Rule val compose = createEmptyComposeRule()

  private var open by mutableStateOf(false)

  private fun show(run: () -> Unit) {
    val ctx = InstrumentationRegistry.getInstrumentation().targetContext
    ActivityScenario.launch<ComponentActivity>(ctx.packageManager.getLaunchIntentForPackage(ctx.packageName)!!).use { scenario ->
      scenario.onActivity {
        it.setContent {
          BloomThemeProvider(preset = "gemies", dark = false) {
            Box(Modifier.width(360.dp)) {
              GroupedSection(modifier = Modifier.testTag("section")) {
                Box(Modifier.height(52.dp).testTag("first"))
                GroupedSectionCollapse(open) {
                  Box(Modifier.height(40.dp).testTag("detail-a"))
                  Box(Modifier.height(40.dp).testTag("detail-b"))
                }
                Box(Modifier.height(52.dp).testTag("last"))
              }
            }
          }
        }
      }
      run()
    }
  }

  private fun top(tag: String) = compose.onNodeWithTag(tag, useUnmergedTree = true).getUnclippedBoundsInRoot().top

  @Test fun shutItTakesNoRoomAndNoSeparator() = show {
    compose.waitForIdle()
    assertEquals(top("first") + 52.dp + 2.dp, top("last"))
    compose.onNodeWithTag("detail-a", useUnmergedTree = true).assertIsNotDisplayed()
  }

  @Test fun openItsRowsAreTheSections() = show {
    open = true
    compose.mainClock.advanceTimeBy(400)
    compose.waitForIdle()
    assertEquals(top("first") + 52.dp + 2.dp, top("detail-a"))
    assertEquals(top("detail-a") + 40.dp + 2.dp, top("detail-b"))
    assertEquals(top("detail-b") + 40.dp + 2.dp, top("last"))
  }
}

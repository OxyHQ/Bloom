package so.oxy.editortest

import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalLayoutDirection
import androidx.compose.ui.test.*
import androidx.compose.ui.test.junit4.v2.createEmptyComposeRule
import androidx.compose.ui.unit.Density
import androidx.compose.ui.unit.LayoutDirection
import androidx.test.core.app.ActivityScenario
import androidx.test.platform.app.InstrumentationRegistry
import bloom.chatsidebar.screen.ChatChoice
import bloom.chatsidebar.screen.DrawerScreen
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import so.oxy.bloom.ui.BloomThemeProvider

class ChatSidebarTest {
  @get:Rule val compose = createEmptyComposeRule()
  private val rows = List(1000) { ChatChoice(it.toString(), "Chat "+it) }

  private fun screen(wide: Boolean = false, rtl: Boolean = false, run: () -> Unit) {
    val ctx = InstrumentationRegistry.getInstrumentation().targetContext
    ActivityScenario.launch<ComponentActivity>(ctx.packageManager.getLaunchIntentForPackage(ctx.packageName)!!).use { activity ->
      activity.onActivity {
        it.setContent {
          val physical = LocalDensity.current
          CompositionLocalProvider(
            LocalLayoutDirection provides if (rtl) LayoutDirection.Rtl else LayoutDirection.Ltr,
            LocalDensity provides if (wide) Density(0.8f) else physical,
          ) { BloomThemeProvider { DrawerScreen(rows, { selection = it }) } }
        }
      }
      run()
    }
  }

  private var selection = ""

  @Test fun selectingFromADrawerRetainsTheDraftAndBackRestoresThePage() = screen {
    val editor = compose.onNode(hasSetTextAction())
    editor.performTextReplacement("Draft")
    compose.onNodeWithText("Open chats").performClick()
    compose.onNodeWithText("Chat 0").assertIsDisplayed()
    editor.assertDoesNotExist()
    val mounted = compose.onAllNodes(hasText("Chat ", substring = true)).fetchSemanticsNodes().size
    assertTrue("Expected one virtualized viewport, got "+mounted, mounted in 1..75)
    compose.onNode(hasScrollAction()).performScrollToIndex(999)
    compose.onNodeWithText("Chat 999").performClick()
    compose.runOnIdle { assertEquals("999",selection) }
    editor.assertTextContains("Draft")
    compose.onNodeWithText("Open chats").performClick()
    compose.onNodeWithContentDescription("Close chats").performClick()
    editor.assertTextContains("Draft")
  }

  @Test fun leadingEdgeOpensInRightToLeftLayout() = screen(rtl = true) {
    compose.onRoot().performTouchInput { swipe(Offset(width-2f,centerY),Offset(width*.20f,centerY),220) }
    compose.onNodeWithText("Chat 0").assertIsDisplayed()
    compose.onNodeWithContentDescription("Close chats").performClick()
    compose.onNodeWithText("Open chats").assertIsDisplayed()
  }

  @Test fun aWideWindowKeepsBothPanesAvailable() = screen(wide = true) {
    compose.onNodeWithText("Chat 0").assertIsDisplayed()
    compose.onNodeWithText("Open chats").assertIsDisplayed()
    compose.onNodeWithText("Chat 3").performClick()
    compose.runOnIdle { assertEquals("3",selection) }
    compose.onNodeWithText("Chat 0").assertIsDisplayed()
    compose.onNodeWithContentDescription("Close chats").assertDoesNotExist()
  }
}

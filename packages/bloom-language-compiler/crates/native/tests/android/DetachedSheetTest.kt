package so.oxy.sheettest

import android.graphics.Bitmap
import android.view.View
import android.view.ViewGroup
import android.view.inspector.WindowInspector
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.text.BasicText
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.test.junit4.createEmptyComposeRule
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.unit.dp
import androidx.test.core.app.ActivityScenario
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import org.junit.Assert.*
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import so.oxy.bloom.ui.*

@RunWith(AndroidJUnit4::class)
class DetachedSheetTest {
  @get:Rule val compose = createEmptyComposeRule()

  @Test fun nestedGlassAndFlatSheetsKeepTheControlsInTheMovingWindow() {
    val instrumentation = InstrumentationRegistry.getInstrumentation()
    val context = instrumentation.targetContext
    val launcher = context.packageManager.getLaunchIntentForPackage(context.packageName)!!
    ActivityScenario.launch<ComponentActivity>(launcher).use { activity ->
      val outer = mutableStateOf(false)
      val inner = mutableStateOf(false)
      var presses = 0
      activity.onActivity { owner ->
        owner.setContent {
          BloomThemeProvider {
            Row(Modifier.fillMaxSize()) {
              Spacer(Modifier.weight(1f).fillMaxHeight().background(Color.Red))
              Spacer(Modifier.weight(1f).fillMaxHeight().background(Color.Blue))
            }
            FloatingRegion {
              BloomSheet(open = outer.value, onOpenChange = { outer.value = it }) {
                FloatingRegion {
                  BasicText("Child options", Modifier.fillMaxWidth().height(60.dp)
                    .bloomGlass(GlassValue.regular, 18.dp).clickable { inner.value = true })
                }
                BloomSheet(open = inner.value, onOpenChange = { inner.value = it }, material = SheetMaterial.flat,
                  detached = false, showDragIndicator = false, label = "Options") {
                  FloatingRegion {
                    BasicText("Done", Modifier.fillMaxWidth().height(60.dp)
                      .bloomBlur(18.dp).clickable { presses++; inner.value = false })
                  }
                }
              }
            }
          }
        }
      }

      fun roots(): List<View> = WindowInspector.getGlobalWindowViews().filter { it.isShown }
      fun containsWindowGlass(view: View): Boolean =
        view.javaClass.simpleName == "WindowGlass" ||
          (view is ViewGroup && (0 until view.childCount).any { containsWindowGlass(view.getChildAt(it)) })
      val baseline = compose.runOnIdle { roots().size }
      fun checkWindows(dialogs: Int) {
        compose.waitUntil(5_000) { roots().size == baseline + dialogs }
        compose.runOnIdle { assertFalse("No button is left in a window overlay", roots().any(::containsWindowGlass)) }
      }
      fun snapshot() = instrumentation.uiAutomation.takeScreenshot()
      fun background(bitmap: Bitmap, left: Boolean): Int = bitmap.getPixel(
        if (left) bitmap.width / 4 else bitmap.width * 3 / 4, bitmap.height / 3)

      // Android's starting window can still be fading while Compose reports its first idle frame.
      fun isBarePage(): Boolean {
        val shot = snapshot()
        return try {
          background(shot, true) == android.graphics.Color.RED && background(shot, false) == android.graphics.Color.BLUE
        } finally { shot.recycle() }
      }
      compose.waitUntil(5_000, ::isBarePage)
      val before = snapshot()
      compose.runOnIdle { outer.value = true }
      checkWindows(1)
      // The unpainted strip below the inner button is inside the actual glass sheet.
      val button = compose.onNodeWithText("Child options")
      val bounds = button.fetchSemanticsNode().boundsInWindow
      val painted = snapshot()
      val y = (bounds.bottom + 7).toInt()
      val left = painted.getPixel(painted.width / 4, y)
      val right = painted.getPixel(painted.width * 3 / 4, y)
      assertTrue("Glass samples the red and blue regions of the presenting window: ${Integer.toHexString(left)} / ${Integer.toHexString(right)}",
        android.graphics.Color.red(left) > android.graphics.Color.red(right) && android.graphics.Color.blue(right) > android.graphics.Color.blue(left))
      painted.recycle()

      button.performClick()
      checkWindows(2)
      val done = compose.onNodeWithText("Done")
      compose.onNodeWithContentDescription("Options").assertExists()
      assertTrue("The attached body is wider than the detached parent", done.fetchSemanticsNode().boundsInWindow.width > bounds.width)
      val flat = snapshot()
      val flatY = (done.fetchSemanticsNode().boundsInWindow.bottom + 7).toInt()
      assertEquals("Flat paints its plain theme fill", flat.getPixel(flat.width / 4, flatY), flat.getPixel(flat.width * 3 / 4, flatY))
      flat.recycle()
      done.performClick()
      checkWindows(1)
      assertEquals(1, presses)
      compose.runOnIdle { inner.value = true }
      checkWindows(2)
      compose.runOnIdle { outer.value = false }
      checkWindows(0)
      compose.onNodeWithText("Child options").assertDoesNotExist()
      compose.onNodeWithText("Done").assertDoesNotExist()
      compose.waitUntil(5_000, ::isBarePage)
      val after = snapshot()
      assertEquals(before.getPixel(before.width / 2, y), after.getPixel(after.width / 2, y))
      assertEquals(background(before, true), background(after, true))
      assertEquals(background(before, false), background(after, false))
      before.recycle()
      after.recycle()
    }
  }
}

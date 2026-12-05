package so.oxy.editortest

import android.accessibilityservice.AccessibilityService
import android.graphics.Bitmap
import android.graphics.Color as Pixel
import android.os.SystemClock
import android.view.InputDevice
import android.view.MotionEvent
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.test.*
import androidx.compose.ui.test.junit4.v2.createEmptyComposeRule
import androidx.compose.ui.unit.dp
import androidx.core.view.ViewCompat
import androidx.core.view.WindowInsetsCompat
import androidx.test.core.app.ActivityScenario
import androidx.test.platform.app.InstrumentationRegistry
import org.junit.Assert.*
import org.junit.Rule
import org.junit.Test
import so.oxy.bloom.std.Binding
import so.oxy.bloom.ui.*

class KeyboardOverlayTest {
  @get:Rule val compose = createEmptyComposeRule()

  @Test fun panelStaysAboveTheKeyboardAndClosesBackToTheSameEditor() {
    val inst = InstrumentationRegistry.getInstrumentation()
    val ctx = inst.targetContext
    val draft = mutableStateOf("draft")
    val opened = mutableStateOf(false)
    val binding = Binding({ opened.value }, { opened.value = it })
    ActivityScenario.launch<ComponentActivity>(ctx.packageManager.getLaunchIntentForPackage(ctx.packageName)!!).use { activity ->
      activity.onActivity { it.setContent {
        BloomThemeProvider(dark = true, colors = mapOf("background" to 0xff000000L)) {
          Column(Modifier.fillMaxSize().background(Color.White).padding(top = 72.dp)) {
            TextEditor(Binding({ draft.value }, { draft.value = it }), placeholder = "Message")
            Button("Power", onPress = { opened.value = true })
          }
          KeyboardOverlay(binding) {
            Box(Modifier.fillMaxWidth().height(60.dp).background(Color.Blue).testTag("power-slot"))
          }
        }
      } }

      fun currentEdge(ime: Boolean): Int {
        var edge = -1
        activity.onActivity {
          val root = it.window.decorView
          val insets = ViewCompat.getRootWindowInsets(root) ?: return@onActivity
          val type = if (ime) WindowInsetsCompat.Type.ime() else WindowInsetsCompat.Type.navigationBars()
          if (ime && !insets.isVisible(type)) return@onActivity
          val at = IntArray(2)
          root.getLocationOnScreen(at)
          edge = at[1] + root.height - insets.getInsets(type).bottom
        }
        return edge
      }
      fun tap(x: Float,y: Float) {
        val start = SystemClock.uptimeMillis()
        for (action in listOf(MotionEvent.ACTION_DOWN,MotionEvent.ACTION_UP)) {
          val event=MotionEvent.obtain(start,SystemClock.uptimeMillis(),action,x,y,0)
          event.source=InputDevice.SOURCE_TOUCHSCREEN
          try { assertTrue(inst.uiAutomation.injectInputEvent(event,true)) } finally {event.recycle()}
        }
      }
      fun tapPower() {
        val pos=compose.onNodeWithText("Power").fetchSemanticsNode().boundsInWindow.center
        tap(pos.x,pos.y)
      }
      fun raster():Bitmap { compose.waitForIdle(); return inst.uiAutomation.takeScreenshot() }
      fun brightness(image:Bitmap,y:Int):Double {
        var total=0; var n=0
        for (x in image.width/10 until image.width*9/10 step 5) {
          val c=image.getPixel(x,y)
          total+=Pixel.red(c)+Pixel.green(c)+Pixel.blue(c);n++
        }
        return total/(n*3.0)
      }
      val slot=compose.onNodeWithTag("power-slot")
      val editor=compose.onNode(hasSetTextAction())
      editor.performTouchInput { click() }
      compose.waitUntil(5000){currentEdge(true)>0}
      editor.performTextReplacement("keep draft")
      inst.waitForIdleSync()
      val before=raster()
      val edge=currentEdge(true)
      tapPower()
      slot.assertIsDisplayed()
      assertEquals(edge,currentEdge(true))
      val after=raster()
      val density=ctx.resources.displayMetrics.density
      val atTop=(edge+5*density).toInt()
      val fadeHeight = minOf(210 * density, (before.height - edge) * .67f)
      val belowFade = (edge + fadeHeight + 12 * density).toInt().coerceAtMost(before.height - 12)
      val topRatio=brightness(after,atTop)/brightness(before,atTop).coerceAtLeast(1.0)
      val bottomRatio=brightness(after,belowFade)/brightness(before,belowFade).coerceAtLeast(1.0)
      val aboveRatio=brightness(after,edge/2)/brightness(before,edge/2).coerceAtLeast(1.0)
      val slotBottom=slot.fetchSemanticsNode().boundsInWindow.bottom
      android.util.Log.i("KeyboardOverlayProof","IME="+edge+" slot="+slotBottom+" top="+topRatio+" bottom="+bottomRatio+" background="+aboveRatio)
      assertEquals(edge.toFloat(),slotBottom,3f)
      assertTrue("shade over actual keyboard: "+topRatio,topRatio<.30)
      assertTrue("keys below the fade: "+bottomRatio,bottomRatio in .85..1.15)
      assertTrue("dim behind selector: "+aboveRatio,aboveRatio in .40.. .53)
      before.recycle();after.recycle()

      assertTrue(inst.uiAutomation.performGlobalAction(AccessibilityService.GLOBAL_ACTION_BACK))
      compose.waitUntil(5000){!opened.value}
      assertTrue(currentEdge(true)>0)
      editor.assertIsFocused().assertTextContains("keep draft")
      tapPower()
      slot.assertIsDisplayed()
      tap(12f,edge/2f)
      compose.waitUntil(5000){!opened.value}
      editor.assertIsFocused()
      assertTrue(inst.uiAutomation.performGlobalAction(AccessibilityService.GLOBAL_ACTION_BACK))
      compose.waitUntil(5000){currentEdge(true)<0}
      tapPower()
      slot.assertIsDisplayed()
      assertEquals(currentEdge(false).toFloat(),slot.fetchSemanticsNode().boundsInWindow.bottom,3f)
    }
  }
}

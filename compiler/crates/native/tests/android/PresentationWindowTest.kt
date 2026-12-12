package so.oxy.presentationtest

import android.graphics.Bitmap
import android.graphics.drawable.ColorDrawable
import android.os.Build
import android.view.View
import android.view.WindowInsetsController
import android.view.WindowManager
import android.view.inspector.WindowInspector
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.text.BasicText
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.mutableStateOf
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.test.junit4.createEmptyComposeRule
import androidx.compose.ui.unit.dp
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import androidx.test.core.app.ActivityScenario
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import so.oxy.bloom.ui.BloomSheet
import so.oxy.bloom.ui.BloomThemeProvider
import so.oxy.bloom.ui.presentationWindow

/**
 * Every presented window is edge to edge (`PresentationWindow.kt`): its backdrop goes on under the status bar and the navigation bar
 * (never the solid black the system paints for a floating window that does not draw the bars' backgrounds), the bars' glyphs follow
 * the backdrop while it is up, and the app's own glyphs are back once it closes. A media viewer's dark backdrop and a Bloom sheet.
 */
@RunWith(AndroidJUnit4::class)
class PresentationWindowTest {
  @get:Rule val compose = createEmptyComposeRule()

  @Test fun presentedWindowsReachUnderTheBarsAndGiveTheAppItsGlyphsBack() {
    val instrumentation = InstrumentationRegistry.getInstrumentation()
    val context = instrumentation.targetContext
    val launcher = context.packageManager.getLaunchIntentForPackage(context.packageName)!!
    ActivityScenario.launch<ComponentActivity>(launcher).use { scenario ->
      val viewer = mutableStateOf(false)
      val sheet = mutableStateOf(false)
      lateinit var app: View
      scenario.onActivity { owner ->
        app = owner.window.decorView
        // The app's own glyphs: dark, over its light page.
        WindowCompat.getInsetsController(owner.window, app).apply {
          isAppearanceLightStatusBars = true
          isAppearanceLightNavigationBars = true
        }
        owner.setContent {
          BloomThemeProvider(dark = false) {
            Box(Modifier.fillMaxSize().background(Color.Red))
            if (viewer.value) {
              Dialog(
                onDismissRequest = { viewer.value = false },
                properties = DialogProperties(usePlatformDefaultWidth = false, decorFitsSystemWindows = false),
              ) {
                // A media viewer: a dark backdrop, light glyphs over it.
                val window = presentationWindow(lightBars = false)
                LaunchedEffect(window) {
                  window?.setBackgroundDrawable(ColorDrawable(android.graphics.Color.TRANSPARENT))
                  window?.setDimAmount(0f)
                }
                Box(Modifier.fillMaxSize().background(Color(0xFF0000C0)))
              }
            }
            BloomSheet(open = sheet.value, onOpenChange = { sheet.value = it }, label = "Sheet") {
              BasicText("In the sheet", Modifier.fillMaxWidth().height(60.dp))
            }
          }
        }
      }

      fun presented(): View? = WindowInspector.getGlobalWindowViews().firstOrNull {
        it.isShown && it !== app && (it.layoutParams as? WindowManager.LayoutParams)?.type == WindowManager.LayoutParams.TYPE_APPLICATION
      }
      fun snapshot(): Bitmap = instrumentation.uiAutomation.takeScreenshot()
      val bars = compose.runOnIdle {
        WindowInsetsCompat.toWindowInsetsCompat(app.rootWindowInsets).getInsets(WindowInsetsCompat.Type.systemBars())
      }
      assertTrue("the device has a status bar and a navigation bar to draw under", bars.top > 0 && bars.bottom > 0)
      // The middle of each bar's row, left of the centre (the clock's side is the far left, a cutout may be at the centre).
      fun statusPixel(shot: Bitmap) = shot.getPixel(shot.width * 3 / 8, bars.top / 2)
      fun navigationPixel(shot: Bitmap) = shot.getPixel(shot.width / 8, shot.height - bars.bottom / 2)
      fun isRed(pixel: Int) = android.graphics.Color.red(pixel) > 200 && android.graphics.Color.blue(pixel) < 60
      fun appBarsAreRed(): Boolean = snapshot().let { shot ->
        try { isRed(statusPixel(shot)) && isRed(navigationPixel(shot)) } finally { shot.recycle() }
      }
      fun appGlyphs(): Int = app.windowInsetsController!!.systemBarsAppearance
      val light = WindowInsetsController.APPEARANCE_LIGHT_STATUS_BARS or WindowInsetsController.APPEARANCE_LIGHT_NAVIGATION_BARS
      compose.waitUntil(5_000, ::appBarsAreRed)
      val glyphs = compose.runOnIdle { appGlyphs() }
      assertEquals("the app's glyphs are dark", light, glyphs and light)

      fun checkEdgeToEdge(what: String, lightBars: Boolean, backdrop: (Int) -> Boolean) {
        compose.waitUntil(5_000) { presented() != null }
        val root = compose.runOnIdle { presented()!! }
        val params = root.layoutParams as WindowManager.LayoutParams
        assertTrue("$what draws the bars' backgrounds", params.flags and WindowManager.LayoutParams.FLAG_DRAWS_SYSTEM_BAR_BACKGROUNDS != 0)
        assertTrue("$what lays out in the screen", params.flags and WindowManager.LayoutParams.FLAG_LAYOUT_IN_SCREEN != 0)
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
          assertEquals("$what reaches into the cutout", WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_ALWAYS, params.layoutInDisplayCutoutMode)
          assertEquals("$what is never inset by the window manager", 0, params.fitInsetsTypes)
          val display = context.getSystemService(WindowManager::class.java).currentWindowMetrics.bounds
          assertEquals("$what is as wide as the display", display.width(), root.width)
          assertEquals("$what is as tall as the display", display.height(), root.height)
        }
        val appearance = root.windowInsetsController!!.systemBarsAppearance and light
        assertEquals("$what's glyphs follow its backdrop", if (lightBars) light else 0, appearance)
        // The backdrop under both bars, never the black the system paints for a window that does not draw them.
        compose.waitUntil(5_000) {
          snapshot().let { shot -> try { backdrop(statusPixel(shot)) && backdrop(navigationPixel(shot)) } finally { shot.recycle() } }
        }
      }

      compose.runOnIdle { viewer.value = true }
      checkEdgeToEdge("the media viewer", lightBars = false) { pixel ->
        android.graphics.Color.blue(pixel) > 150 && android.graphics.Color.red(pixel) < 60
      }
      compose.runOnIdle { viewer.value = false }
      compose.waitUntil(5_000) { presented() == null }
      compose.waitUntil(5_000, ::appBarsAreRed)
      assertEquals("the app's glyphs are back after the viewer", glyphs and light, compose.runOnIdle { appGlyphs() } and light)

      compose.runOnIdle { sheet.value = true }
      // The sheet's backdrop dims and blurs the red page: still red under the bars, never black.
      checkEdgeToEdge("a sheet", lightBars = true) { pixel ->
        android.graphics.Color.red(pixel) > 60 && android.graphics.Color.red(pixel) > android.graphics.Color.blue(pixel) + 30
      }
      compose.runOnIdle { sheet.value = false }
      compose.waitUntil(5_000) { presented() == null }
      compose.waitUntil(5_000, ::appBarsAreRed)
      assertEquals("the app's glyphs are back after the sheet", glyphs and light, compose.runOnIdle { appGlyphs() } and light)
    }
  }
}

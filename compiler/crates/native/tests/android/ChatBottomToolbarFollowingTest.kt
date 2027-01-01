package so.oxy.editortest

import android.graphics.Bitmap
import android.os.Handler
import android.os.Looper
import android.view.PixelCopy
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.height
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.mutableStateOf
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.semantics.SemanticsActions
import androidx.compose.ui.test.*
import androidx.compose.ui.test.junit4.createEmptyComposeRule
import androidx.compose.ui.unit.dp
import androidx.test.core.app.ActivityScenario
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import so.oxy.bloom.ui.*

/** The same scroll end padding that follows the IME also preserves a reader's position. */
@RunWith(AndroidJUnit4::class)
class ChatBottomToolbarFollowingTest {
  @get:Rule val compose = createEmptyComposeRule()

  @Test fun nestedReaderKeepsOneTopInsetDuringNavigation() {
    val context = InstrumentationRegistry.getInstrumentation().targetContext
    val first = mutableStateOf(false)
    val second = mutableStateOf(false)
    ActivityScenario.launch<ComponentActivity>(
      context.packageManager.getLaunchIntentForPackage(context.packageName)!!
    ).use { scenario ->
      scenario.onActivity { host -> host.setContent { BloomThemeProvider {
        ScreenChrome(topToolbar = { Text("Default toolbar") }) {
          ScreenChrome(topToolbar = null, bottomToolbar = { Text("Editor") },
            bottomToolbarPlacement = ChromePlacement.overlay) {
            Box(Modifier.fillMaxSize()) {
              if (!first.value && !second.value) ScrollView { Text("Root row") }
              if (first.value) ScreenChrome(topToolbar = { Text("List toolbar") }) {
                ScrollView { Text("First row") }
              }
              if (second.value) ScreenChrome(topToolbar = { Text("Contact toolbar") }) {
                ScrollView { Text("Contact row") }
              }
            }
          }
        }
      } } }
      fun y(text: String) = compose.onNodeWithText(text).fetchSemanticsNode().boundsInWindow.top
      val start = y("Root row")
      val editor = y("Editor")
      assertTrue(start > y("Default toolbar"))
      compose.runOnIdle { first.value = true }
      compose.onNodeWithText("Default toolbar").assertDoesNotExist()
      assertEquals(start, y("First row"), 1f)
      // A pane and the pane replacing it can both own their toolbar during a push or pop.
      compose.runOnIdle { second.value = true }
      compose.runOnIdle { first.value = false }
      compose.onNodeWithText("Default toolbar").assertDoesNotExist()
      assertEquals(start, y("Contact row"), 1f)
      assertEquals(editor, y("Editor"), 1f)
      compose.runOnIdle { second.value = false }
      compose.onNodeWithText("Default toolbar").assertExists()
      assertEquals(start, y("Root row"), 1f)
    }
  }

  @Test fun growingBottomToolbarMovesTheEndButNotAnOlderMessage() {
    val context = InstrumentationRegistry.getInstrumentation().targetContext
    val padding = mutableStateOf(48.dp)
    val screen = ChromeStack()
    ActivityScenario.launch<ComponentActivity>(
      context.packageManager.getLaunchIntentForPackage(context.packageName)!!
    ).use { scenario ->
      scenario.onActivity { host -> host.setContent {
        CompositionLocalProvider(
          LocalChromeStack provides screen,
          LocalChromeInsets provides ChromeInsets(bottom = padding.value, followBottomToolbar = true),
        ) {
          ScrollView {
            repeat(100) { index -> Text("Row $index", modifier = Modifier.height(48.dp)) }
          }
        }
      } }
      val history = compose.onNodeWithText("Row 48")
      history.performScrollTo()
      val before = history.fetchSemanticsNode().boundsInRoot.top
      compose.runOnIdle { padding.value = 200.dp }
      assertEquals(before, history.fetchSemanticsNode().boundsInRoot.top, 1f)
      compose.runOnIdle { padding.value = 48.dp }

      val scroll = compose.onNode(hasScrollAction())
      scroll.performSemanticsAction(SemanticsActions.ScrollBy) { it(0f, 100_000f) }
      compose.waitForIdle()
      val last = compose.onNodeWithText("Row 99")
      val closed = last.fetchSemanticsNode().boundsInRoot.bottom
      compose.runOnIdle { padding.value = 200.dp }
      val expectedMove = with(compose.density) { (200.dp - 48.dp).toPx() }
      assertEquals(closed - expectedMove, last.fetchSemanticsNode().boundsInRoot.bottom, 1f)
      compose.runOnIdle { padding.value = 48.dp }
      assertEquals(closed, last.fetchSemanticsNode().boundsInRoot.bottom, 1f)
    }
  }
  @Test fun overlayKeepsTallControlsClearAndRevealsTheWallpaper() {
    val context = InstrumentationRegistry.getInstrumentation().targetContext
    val visible = mutableStateOf(true)
    val edge = mutableStateOf(ScrollEdge.softToolbar)
    ActivityScenario.launch<ComponentActivity>(
      context.packageManager.getLaunchIntentForPackage(context.packageName)!!
    ).use { scenario ->
      scenario.onActivity { host -> host.setContent { BloomThemeProvider {
        Box(Modifier.fillMaxSize().background(Brush.horizontalGradient(listOf(Color.Red, Color.Cyan)))) {
          ScreenChrome(topToolbar = null, bottomToolbarPlacement = ChromePlacement.overlay, bottomToolbarKeyboard = BottomToolbarKeyboard.follow,
            bottomToolbarScrollEdge = edge.value,
            bottomToolbar = { Text("BottomToolbar control", modifier = Modifier.height(104.dp)) }) {
            ScrollView {
              repeat(90) { Text(if (visible.value) "Reading text" else " ", modifier = Modifier.height(22.dp)) }
            }
          }
        }
      } } }
      compose.onNode(hasScrollAction()).performSemanticsAction(SemanticsActions.ScrollBy) { it(0f, 600f) }
      val bottomToolbar = compose.onNodeWithText("BottomToolbar control").fetchSemanticsNode().boundsInWindow
      fun shot(ink: Boolean): Bitmap {
        compose.runOnIdle { visible.value = ink }
        compose.waitForIdle()
        val done = CountDownLatch(1)
        var status = -1
        lateinit var bitmap: Bitmap
        scenario.onActivity { a ->
          val decor = a.window.decorView
          bitmap = Bitmap.createBitmap(decor.width, decor.height, Bitmap.Config.ARGB_8888)
          PixelCopy.request(a.window, bitmap, { result -> status = result; done.countDown() }, Handler(Looper.getMainLooper()))
        }
        assertTrue(done.await(3, TimeUnit.SECONDS))
        assertEquals(PixelCopy.SUCCESS, status)
        return bitmap
      }
      // A toolbar fade clears the transcript past its ramp, while the
      // default soft edge only fades it near the system gesture inset.
      val y = (bottomToolbar.top + with(compose.density) { (SOFT_EDGE_TOOLBAR + 4.dp).toPx() }).toInt()
      val clear = shot(false)
      val ink = shot(true)
      try {
        assertTrue(clear.getPixel(40, y) != clear.getPixel(clear.width - 40, y))
        for (row in y until y + 16) for (x in 0 until clear.width / 2 step 3) {
          assertEquals("background at $x,$row", clear.getPixel(x, row), ink.getPixel(x, row))
        }
        // Both .auto and .none should show text near the top of a tall toolbar.
        for (mode in listOf(ScrollEdge.auto, ScrollEdge.none)) {
          compose.runOnIdle { edge.value = mode }
          val transparent = shot(true)
          val transparentBlank = shot(false)
          try {
            var letterPixels = 0
            for (row in bottomToolbar.top.toInt() until bottomToolbar.center.y.toInt()) for (x in 0 until clear.width / 2 step 3) {
              val stroke = android.graphics.Color.red(transparent.getPixel(x, row))
              val background = android.graphics.Color.red(transparentBlank.getPixel(x, row))
              if (kotlin.math.abs(stroke - background) > 32) letterPixels++
            }
            assertTrue("the floating toolbar ($mode) hid the transcript", letterPixels > 50)
          } finally { transparent.recycle(); transparentBlank.recycle() }
        }
      } finally { clear.recycle(); ink.recycle() }
    }
  }
}

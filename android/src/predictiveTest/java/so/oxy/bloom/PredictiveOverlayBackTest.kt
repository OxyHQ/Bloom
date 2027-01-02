package so.oxy.bloom

import android.view.View
import android.view.ViewGroup
import android.view.WindowInsets
import androidx.activity.BackEventCompat
import androidx.activity.ComponentActivity
import androidx.activity.ComponentDialog
import androidx.activity.OnBackPressedCallback
import androidx.lifecycle.Lifecycle
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.Robolectric
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import org.robolectric.shadow.api.Shadow
import org.robolectric.shadows.ShadowLooper
import org.robolectric.shadows.ShadowViewRootImpl

/** Real AndroidX dispatch, including the separate window used by RN Modal. */
@RunWith(RobolectricTestRunner::class)
@Config(manifest = Config.NONE, sdk = [34])
@Suppress("DEPRECATION")
class PredictiveOverlayBackTest {
  private data class Frame(val phase: String, val progress: Float, val edge: Int)
  private class Fixture : AutoCloseable {
    val controller = Robolectric.buildActivity(ComponentActivity::class.java).setup()
    val activity = controller.get()
    val dispatcher = activity.onBackPressedDispatcher
    val events = mutableListOf<Frame>()
    val host = PredictiveOverlayBack(activity) { _, phase, progress, edge ->
      events.add(Frame(phase, progress, edge))
    }
    var fallbacks = 0

    init {
      dispatcher.addCallback(object : OnBackPressedCallback(true) {
        override fun handleOnBackPressed() { fallbacks++ }
      })
      activity.setContentView(host, ViewGroup.LayoutParams(0, 0))
      controller.visible().windowFocusChanged(true)
      host.ownsBack = true
    }

    fun ime(shown: Boolean) {
      host.dispatchApplyWindowInsets(WindowInsets.Builder()
        .setVisible(WindowInsets.Type.ime(), shown).build())
    }

    override fun close() {
      if (activity.lifecycle.currentState == Lifecycle.State.RESUMED) controller.pause()
      controller.stop().destroy()
    }
  }

  private fun swipe(progress: Float) = BackEventCompat(0f, 100f, progress, BackEventCompat.EDGE_RIGHT)

  @Test @Config(sdk = [31]) fun olderAndroidKeepsTheOriginalBackHandler() {
    assertFalse(PredictiveBackManagers.create().any { it.name == "BloomPredictiveOverlayBack" })
  }

  @Test fun exposesTheDirectEventToReanimated() {
    val manager = PredictiveBackManagers.create().single { it.name == "BloomPredictiveOverlayBack" }
    assertEquals(
      mapOf("registrationName" to "onBloomOverlayBack"),
      manager.getExportedCustomDirectEventTypeConstants()?.get("topBloomOverlayBack"),
    )
  }

  @Test fun previewCancelsOrCommitsExactlyOnceAndPhysicalBackNeedsNoStart() {
    Fixture().use { test ->
      val dispatcher = test.dispatcher
      dispatcher.dispatchOnBackStarted(swipe(0.1f))
      dispatcher.dispatchOnBackProgressed(swipe(0.66f))
      dispatcher.dispatchOnBackCancelled()
      assertEquals(listOf(
        Frame("start", 0.1f, BackEventCompat.EDGE_RIGHT),
        Frame("progress", 0.66f, BackEventCompat.EDGE_RIGHT),
        Frame("cancel", 0f, BackEventCompat.EDGE_RIGHT),
      ), test.events)
      dispatcher.dispatchOnBackStarted(swipe(0f))
      dispatcher.dispatchOnBackProgressed(swipe(0.5f))
      dispatcher.onBackPressed()
      dispatcher.onBackPressed()
      assertEquals(listOf("start", "progress", "commit", "commit"), test.events.drop(3).map { it.phase })
      assertEquals(0, test.fallbacks)
    }
  }

  @Test fun coveredOverlayCannotCommitAnInterruptedGestureEvenWhenRestored() {
    Fixture().use { test ->
      test.dispatcher.dispatchOnBackStarted(swipe(0f))
      test.host.ownsBack = false
      test.host.ownsBack = true
      test.dispatcher.dispatchOnBackProgressed(swipe(0.8f))
      test.dispatcher.onBackPressed()
      assertEquals(listOf("start", "cancel"), test.events.map { it.phase })
      assertEquals(0, test.fallbacks)
      test.dispatcher.onBackPressed()
      assertEquals("commit", test.events.last().phase)
    }
  }

  @Test fun imeCancelsOnceAndANewGestureCanStartAfterItCloses() {
    Fixture().use { test ->
      test.dispatcher.dispatchOnBackStarted(swipe(0.1f))
      test.ime(true)
      test.ime(true)
      test.dispatcher.dispatchOnBackCancelled()
      test.ime(false)
      test.dispatcher.dispatchOnBackStarted(swipe(0.2f))
      test.dispatcher.onBackPressed()
      assertEquals(listOf("start", "cancel", "start", "commit"), test.events.map { it.phase })
      assertEquals(0, test.fallbacks)
    }
  }

  @Test fun imeWindowFocusVisibilityLifecycleAndDetachmentReturnOwnership() {
    Fixture().use { test ->
      test.ime(true)
      test.dispatcher.onBackPressed()
      test.ime(false)
      test.controller.windowFocusChanged(false)
      test.dispatcher.onBackPressed()
      test.controller.windowFocusChanged(true)
      test.host.visibility = View.INVISIBLE
      test.dispatcher.onBackPressed()
      test.host.visibility = View.VISIBLE
      test.controller.pause()
      test.dispatcher.onBackPressed()
      assertTrue(test.events.isEmpty())
      test.controller.resume().windowFocusChanged(true)
      test.dispatcher.onBackPressed()
      assertEquals(listOf("commit"), test.events.map { it.phase })
      test.activity.setContentView(View(test.activity))
      assertFalse(test.host.isAttachedToWindow)
      test.dispatcher.onBackPressed()
      assertEquals(5, test.fallbacks)
    }
  }

  @Test fun dialogDispatchesToItsOwnWindowEvenWhileTheActivityHasADrawer() {
    Fixture().use { test ->
      val dialog = ComponentDialog(test.activity)
      val events = mutableListOf<String>()
      val host = PredictiveOverlayBack(dialog.context) { _, phase, _, _ -> events.add(phase) }
      dialog.setContentView(host)
      // RN registers its normal onRequestClose callback before showing the window.
      dialog.onBackPressedDispatcher.addCallback(dialog, object : OnBackPressedCallback(true) {
        override fun handleOnBackPressed() { events.add("requestClose") }
      })
      host.ownsBack = true
      dialog.show()
      try {
        ShadowLooper.idleMainLooper()
        Shadow.extract<ShadowViewRootImpl>(host.rootView.parent).callWindowFocusChanged(true)
        ShadowLooper.idleMainLooper()
        assertTrue(host.isAttachedToWindow)
        assertTrue(host.hasWindowFocus())
        assertTrue(host.isShown)
        assertTrue(dialog.onBackPressedDispatcher.hasEnabledCallbacks())
        dialog.onBackPressedDispatcher.dispatchOnBackStarted(swipe(0f))
        dialog.onBackPressedDispatcher.onBackPressed()
        assertEquals(listOf("start", "commit"), events)
        host.ownsBack = false
        dialog.onBackPressedDispatcher.onBackPressed()
        assertEquals(listOf("start", "commit", "requestClose"), events)
        assertTrue(test.events.isEmpty())
      } finally {
        dialog.dismiss()
      }
      assertFalse(dialog.onBackPressedDispatcher.hasEnabledCallbacks())
    }
  }
}

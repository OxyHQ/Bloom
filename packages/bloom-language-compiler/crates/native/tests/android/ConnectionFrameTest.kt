package org.oxy.connectioncheck

import android.content.Context
import android.net.ConnectivityManager
import android.net.NetworkCapabilities
import android.net.NetworkInfo
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.WindowInsetsSides
import androidx.compose.foundation.layout.only
import androidx.compose.foundation.layout.safeDrawing
import androidx.compose.foundation.layout.windowInsetsPadding
import androidx.compose.runtime.mutableStateOf
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.ComposeView
import androidx.core.graphics.Insets
import androidx.core.view.ViewCompat
import androidx.core.view.WindowInsetsCompat
import androidx.compose.ui.test.SemanticsMatcher
import androidx.compose.ui.test.assert
import androidx.compose.ui.test.assertIsFocused
import androidx.compose.ui.test.assertTextContains
import androidx.compose.ui.test.hasSetTextAction
import androidx.compose.ui.test.junit4.v2.createEmptyComposeRule
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performTextInput
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.test.core.app.ActivityScenario
import androidx.test.core.app.ApplicationProvider
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode
import org.robolectric.shadows.ShadowNetwork
import org.robolectric.shadows.ShadowNetworkCapabilities
import org.robolectric.shadows.ShadowNetworkInfo
import so.oxy.bloom.ui.BloomThemeProvider
import so.oxy.bloom.ui.ConnectionFrameLayout
import so.oxy.bloom.ui.Environment
import so.oxy.bloom.ui.Text

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34], qualifiers = "es-rES-w393dp-h852dp")
@GraphicsMode(GraphicsMode.Mode.NATIVE)
class ConnectionFrameTest {
  @get:Rule val compose = createEmptyComposeRule()

  @Test fun theGeneratedActivityShowsOfflineThenRestoredAroundTheSameDraft() {
    val app = ApplicationProvider.getApplicationContext<Context>()
    val network = shadowOf(app.getSystemService(ConnectivityManager::class.java))
    network.clearAllNetworks()
    network.setActiveNetworkInfo(null)
    val offline = "Sin conexión a internet"
    val restored = "Conexión restablecida"
    fun visible(text: String): Boolean = compose.onAllNodes(androidx.compose.ui.test.hasText(text))
      .fetchSemanticsNodes().isNotEmpty()
    fun field() = compose.onNode(hasSetTextAction())

    ActivityScenario.launch(MainActivity::class.java).use {
      compose.waitUntil(8000) { visible(offline) }
      compose.onNodeWithText(offline).assert(SemanticsMatcher.expectValue(SemanticsProperties.LiveRegion, LiveRegionMode.Polite))
      val firstField = field().fetchSemanticsNode()
      assertTrue(firstField.boundsInRoot.top >= compose.onNodeWithText(offline).fetchSemanticsNode().boundsInRoot.bottom)
      field().performClick().performTextInput("Borrador")
      field().assertIsFocused()

      val route = ShadowNetwork.newInstance(75)
      val capabilities = ShadowNetworkCapabilities.newInstance()
      val properties = shadowOf(capabilities)
      properties.addCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET)
      val callback = network.networkCallbacks.single()
      callback.onAvailable(route)
      callback.onCapabilitiesChanged(route, capabilities)
      compose.onNodeWithText(offline).assertExists()
      properties.addCapability(NetworkCapabilities.NET_CAPABILITY_VALIDATED)
      callback.onCapabilitiesChanged(route, capabilities)
      compose.waitUntil(8000) { visible(restored) }
      field().assertTextContains("Borrador").assertIsFocused()
      org.junit.Assert.assertEquals(firstField.id, field().fetchSemanticsNode().id)

      // A handoff followed by a stale loss from the old network must not flash offline.
      val nextRoute = ShadowNetwork.newInstance(76)
      callback.onAvailable(nextRoute)
      callback.onCapabilitiesChanged(nextRoute, capabilities)
      callback.onLost(route)
      compose.waitUntil(8000) { !visible(restored) }
      compose.onNodeWithText(offline).assertDoesNotExist()
      field().assertTextContains("Borrador").assertIsFocused()
      org.junit.Assert.assertEquals(firstField.id, field().fetchSemanticsNode().id)

      callback.onLost(nextRoute)
      compose.waitUntil(8000) { visible(offline) }
      field().performTextInput(" conservado")
      field().assertTextContains("Borrador conservado")
    }
    compose.waitUntil(5000) { network.networkCallbacks.isEmpty() }
  }

  @Suppress("DEPRECATION") // Robolectric seeds the OS route via its NetworkInfo fixtures.
  @Test fun startupOnAValidatedNetworkShowsOnlyTheApp() {
    val app = ApplicationProvider.getApplicationContext<Context>()
    val manager = app.getSystemService(ConnectivityManager::class.java)
    val network = shadowOf(manager)
    network.setActiveNetworkInfo(ShadowNetworkInfo.newInstance(
      NetworkInfo.DetailedState.CONNECTED, ConnectivityManager.TYPE_WIFI, 0, true, true))
    val capabilities = ShadowNetworkCapabilities.newInstance()
    shadowOf(capabilities).addCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET)
    shadowOf(capabilities).addCapability(NetworkCapabilities.NET_CAPABILITY_VALIDATED)
    network.setNetworkCapabilities(requireNotNull(manager.activeNetwork), capabilities)
    ActivityScenario.launch(MainActivity::class.java).use {
      compose.waitUntil(5000) { network.networkCallbacks.size == 1 }
      compose.onNode(hasSetTextAction()).performClick().performTextInput("Hola")
      compose.onNodeWithText("Sin conexión a internet").assertDoesNotExist()
      compose.onNodeWithText("Conexión restablecida").assertDoesNotExist()
      compose.onNode(hasSetTextAction()).assertTextContains("Hola")
    }
  }

  @Test fun noticeConsumesOnlyTheTopInsetOnceAndReturnsItToTheApp() {
    val message = mutableStateOf<String?>(null)
    lateinit var view: ComposeView
    ActivityScenario.launch(MainActivity::class.java).use { scenario ->
      scenario.onActivity { activity ->
        view = ComposeView(activity)
        activity.setContentView(view)
        view.setContent {
          BloomThemeProvider {
            ConnectionFrameLayout(message.value) {
              Box(Modifier.windowInsetsPadding(WindowInsets.safeDrawing.only(WindowInsetsSides.Top))) {
                val safe = Environment.safeArea
                Text("insets ${safe.top} ${safe.leading}")
              }
            }
          }
        }
      }
      compose.waitForIdle()
      scenario.onActivity {
        val density = view.resources.displayMetrics.density
        val top = (40 * density).toInt()
        val left = (12 * density).toInt()
        val insets = WindowInsetsCompat.Builder()
          .setInsets(WindowInsetsCompat.Type.statusBars(), Insets.of(0, top, 0, 0))
          .setInsets(WindowInsetsCompat.Type.displayCutout(), Insets.of(left, top, 0, 0))
          .build()
        ViewCompat.dispatchApplyWindowInsets(view, insets)
      }
      val before = compose.onNodeWithText("insets 40.0 12.0").fetchSemanticsNode()
      compose.runOnIdle { message.value = "Offline" }
      val frame = compose.onNodeWithText("Offline").fetchSemanticsNode().boundsInRoot
      val child = compose.onNodeWithText("insets 0.0 12.0").fetchSemanticsNode()
      val density = view.resources.displayMetrics.density
      org.junit.Assert.assertEquals(before.id, child.id)
      org.junit.Assert.assertEquals(frame.bottom + 4 * density, child.boundsInRoot.top, 1f)
      compose.runOnIdle { message.value = null }
      val after = compose.onNodeWithText("insets 40.0 12.0").fetchSemanticsNode()
      org.junit.Assert.assertEquals(before.boundsInRoot, after.boundsInRoot)
    }
  }
}

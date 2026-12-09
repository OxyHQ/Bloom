package org.mention.linkcheck

import android.content.Intent
import android.net.Uri
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.junit4.v2.createEmptyComposeRule
import androidx.test.core.app.ActivityScenario
import androidx.test.core.app.ApplicationProvider
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode
import so.oxy.bloom.ui.Navigation

/** A deep link's query reaches the route its path names: at a cold start (the stack not drawn yet) and while the app runs. */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34], qualifiers = "w393dp-h852dp")
@GraphicsMode(GraphicsMode.Mode.NATIVE)
class DeepLinkQueryTest {
  @get:Rule val compose = createEmptyComposeRule()

  private fun visible(text: String): Boolean = compose.onAllNodes(hasText(text)).fetchSemanticsNodes().isNotEmpty()

  @Test fun theQueryOfALinkThatStartsTheAppAndOfOneWhileItRunsReachesTheRoute() {
    val app = ApplicationProvider.getApplicationContext<android.content.Context>()
    val link = Intent(Intent.ACTION_VIEW, Uri.parse("mention://videos?postId=42")).setClass(app, MainActivity::class.java)
    ActivityScenario.launch<MainActivity>(link).use { scenario ->
      compose.waitUntil(8000) { visible("Videos 42") }
      scenario.onActivity { Navigation.open(Uri.parse("https://mention.org/videos?postId=7&mediaIndex=1")) }
      compose.waitUntil(8000) { visible("Videos 7") }
    }
  }
}

package so.oxy.bloom.ui

// The TV host (`docs/tv.mdx` §1 and §3): what the generated `MainActivity` of the TV bundle (`bloom build android --tv`) puts around the
// app. A TV may crop the edges of the picture (overscan), so the host makes [TvScreen.overscan] of each side the window's safe area: every
// `.safeAreaPadding()`, every Bloom bar and every read of the safe area keeps content inside it, while the page's colour reaches the edges.

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.core.graphics.Insets
import androidx.core.view.ViewCompat
import androidx.core.view.WindowInsetsCompat
import kotlin.math.roundToInt

object BloomTv {
  /**
   * The window's safe area on a TV: the system bars' insets raised to [TvScreen.overscan] of the screen on each side (48 × 27 dp on a
   * 1080p TV), as the activity's content and everything in it (Compose's `WindowInsets.safeDrawing`) receive them. Called once in
   * `onCreate`, before `setContent`.
   */
  fun install(activity: android.app.Activity) {
    val content = activity.findViewById<android.view.View>(android.R.id.content)
    ViewCompat.setOnApplyWindowInsetsListener(content) { view, insets ->
      val screen = view.resources.displayMetrics
      val x = (screen.widthPixels * TvScreen.overscan).roundToInt()
      val y = (screen.heightPixels * TvScreen.overscan).roundToInt()
      val overscan = Insets.of(x, y, x, y)
      val bars = WindowInsetsCompat.Type.systemBars()
      WindowInsetsCompat.Builder(insets)
        .setInsets(bars, Insets.max(insets.getInsets(bars), overscan))
        .setInsetsIgnoringVisibility(bars, Insets.max(insets.getInsetsIgnoringVisibility(bars), overscan))
        .build()
    }
  }
}

/** The TV bundle's page: [Colors.page] to the screen's edges, overscan and all, with the app on it. */
@Composable
fun BloomTvHost(content: @Composable () -> Unit) {
  Box(Modifier.fillMaxSize().background(Colors.page)) { content() }
}

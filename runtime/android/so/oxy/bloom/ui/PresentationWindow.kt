package so.oxy.bloom.ui

import android.graphics.Color
import android.os.Build
import android.view.View
import android.view.ViewGroup
import android.view.Window
import android.view.WindowManager.LayoutParams
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.ui.platform.LocalView
import androidx.compose.ui.window.DialogWindowProvider
import androidx.core.view.WindowCompat

/**
 * Every window Bloom presents over the app (the media viewer, a sheet, a dialog, a panel, the fullscreen video, the keyboard's overlay)
 * is edge to edge, as the app's own window is (`enableEdgeToEdge`): it covers the whole display, under the status bar, the camera
 * cutout and the navigation bar, its backdrop is drawn there and the bars' glyphs are drawn over it. Its content keeps clear of the
 * bars only where its layout asks (`WindowInsets.systemBars`, which the window still receives).
 *
 * Why: a dialog window is floating, so the platform neither extends it under the bars nor lets it draw their backgrounds. While it
 * held the focus without [LayoutParams.FLAG_DRAWS_SYSTEM_BAR_BACKGROUNDS] the system painted both bars solid black over the media
 * viewer's backdrop (Mention, Pixel 8 Pro, Android 16), although the window's frame already covered the display.
 *
 * The glyphs follow the backdrop ([lightBars]: dark glyphs over a light backdrop, light glyphs over a dark one). They belong to the
 * presentation's window, so when it closes the app's window has the focus again and its own glyphs come back: nothing to restore.
 */
object PresentationWindow {
  /** The layout half, for a window added by hand (`WindowManager.addView`, a panel's [LayoutParams]) as well as a dialog's. */
  fun layout(params: LayoutParams) {
    params.width = ViewGroup.LayoutParams.MATCH_PARENT
    params.height = ViewGroup.LayoutParams.MATCH_PARENT
    params.flags = params.flags or LayoutParams.FLAG_LAYOUT_IN_SCREEN or LayoutParams.FLAG_DRAWS_SYSTEM_BAR_BACKGROUNDS
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
      params.layoutInDisplayCutoutMode = LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_ALWAYS
      // The window is never inset by the window manager: its content reads the insets itself.
      params.setFitInsetsTypes(0)
      params.setFitInsetsSides(0)
    } else if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
      params.layoutInDisplayCutoutMode = LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES
    }
  }

  /** Makes [window] edge to edge, its bars transparent and their glyphs light over a light backdrop ([lightBars]) or dark ones. */
  fun edgeToEdge(window: Window, view: View, lightBars: Boolean) {
    // Its input counts for the app's screensaver, which also takes what wakes it (`Screensaver.kt`).
    BloomInput.observe(window)
    window.attributes = window.attributes.also(::layout)
    WindowCompat.setDecorFitsSystemWindows(window, false)
    @Suppress("DEPRECATION")
    window.statusBarColor = Color.TRANSPARENT
    @Suppress("DEPRECATION")
    window.navigationBarColor = Color.TRANSPARENT
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
      window.isStatusBarContrastEnforced = false
      window.isNavigationBarContrastEnforced = false
    }
    WindowCompat.getInsetsController(window, view).apply {
      isAppearanceLightStatusBars = lightBars
      isAppearanceLightNavigationBars = lightBars
    }
  }
}

/**
 * Inside a Compose `Dialog`: its window made edge to edge ([PresentationWindow]), again whenever [lightBars] changes. Returns the
 * window (null outside a dialog) for what the presentation sets itself (its background, dim, animations, blur).
 */
@Composable @androidx.compose.ui.UiComposable
fun presentationWindow(lightBars: Boolean): Window? {
  val view = LocalView.current
  val window = (view.parent as? DialogWindowProvider)?.window
  DisposableEffect(window, lightBars) {
    if (window != null) PresentationWindow.edgeToEdge(window, view, lightBars)
    onDispose {}
  }
  return window
}

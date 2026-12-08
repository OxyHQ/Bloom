package so.oxy.bloom.ui

import android.graphics.drawable.ColorDrawable
import android.os.Build
import android.view.Gravity
import android.view.ViewGroup.LayoutParams.MATCH_PARENT
import android.view.Window
import android.view.WindowManager.LayoutParams
import androidx.compose.animation.core.MutableTransitionState
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.rememberTransition
import androidx.compose.animation.core.tween
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.graphics.TransformOrigin
import androidx.activity.ComponentDialog
import androidx.activity.OnBackPressedCallback
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.layout.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.drawWithCache
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.platform.ComposeView
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalView
import androidx.compose.ui.semantics.dismiss
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.Density
import androidx.compose.ui.unit.dp
import androidx.core.view.WindowCompat
import so.oxy.bloom.std.Binding

/**
 * A focusable child of the editor's window. Android keeps the original input connection served,
 * while this panel can draw and receive touches over the IME. Its edge comes from the editor's
 * own insets; a window above the IME cannot use its own insets to locate that IME.
 */
@Composable
fun KeyboardOverlay(presented: Binding<Boolean>, content: @Composable () -> Unit) {
  val visibility = remember { MutableTransitionState(false) }
  visibility.targetState = presented.value
  if (!visibility.currentState && !visibility.targetState && visibility.isIdle) return
  val transition = rememberTransition(visibility, label = "Keyboard accessory")
  val reveal = transition.animateFloat(transitionSpec = { tween(150) }, label = "Reveal") { if (it) 1f else 0f }
  val host = LocalView.current
  val context = LocalContext.current
  val density = LocalDensity.current
  val parent = rememberCompositionContext()
  val close by rememberUpdatedState { presented.set(false) }
  val slot by rememberUpdatedState(content)
  // The parent window's insets, read where they are used (the frame's layout and draw), never while composing: the keyboard moves them
  // every frame as it rises, and the accessory's content must not recompose for that. The dialog's own window has no insets to read.
  val imeInsets = WindowInsets.ime
  val navigationInsets = WindowInsets.navigationBars
  val ime: Density.() -> Int = { imeInsets.getBottom(this) }
  val navigation: Density.() -> Int = { navigationInsets.getBottom(this) }
  DisposableEffect(host, context, parent) {
    val dialog = ComponentDialog(context, android.R.style.Theme_Material_NoActionBar)
    dialog.requestWindowFeature(Window.FEATURE_NO_TITLE)
    val window = requireNotNull(dialog.window)
    window.setType(LayoutParams.TYPE_APPLICATION_PANEL)
    window.attributes = window.attributes.apply {
      token = host.windowToken
      width = MATCH_PARENT
      height = MATCH_PARENT
      gravity = Gravity.TOP or Gravity.START
      title = "Bloom keyboard overlay"
      flags = flags or LayoutParams.FLAG_ALT_FOCUSABLE_IM or LayoutParams.FLAG_LAYOUT_IN_SCREEN or
        LayoutParams.FLAG_HARDWARE_ACCELERATED
      flags = flags and LayoutParams.FLAG_DIM_BEHIND.inv()
      flags = flags or ((host.rootView.layoutParams as? LayoutParams)?.flags?.and(LayoutParams.FLAG_SECURE) ?: 0)
      softInputMode = LayoutParams.SOFT_INPUT_ADJUST_NOTHING or LayoutParams.SOFT_INPUT_STATE_UNCHANGED
      windowAnimations = 0
      if (Build.VERSION.SDK_INT >= 28) layoutInDisplayCutoutMode = LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES
      if (Build.VERSION.SDK_INT >= 30) setFitInsetsTypes(0)
    }
    window.setFormat(android.graphics.PixelFormat.TRANSLUCENT)
    WindowCompat.setDecorFitsSystemWindows(window, false)
    window.setBackgroundDrawable(ColorDrawable(android.graphics.Color.TRANSPARENT))
    @Suppress("DEPRECATION")
    window.statusBarColor = android.graphics.Color.TRANSPARENT
    @Suppress("DEPRECATION")
    window.navigationBarColor = android.graphics.Color.TRANSPARENT
    if (Build.VERSION.SDK_INT >= 29) window.isNavigationBarContrastEnforced = false
    val view = ComposeView(context).apply {
      setParentCompositionContext(parent)
      setContent { KeyboardOverlayFrame(ime, navigation, { reveal.value }, { close() }, slot) }
    }
    dialog.setContentView(view)
    dialog.setOnCancelListener { close() }
    dialog.onBackPressedDispatcher.addCallback(object : OnBackPressedCallback(true) {
      override fun handleOnBackPressed() = close()
    })
    dialog.show()
    onDispose { dialog.dismiss(); view.disposeComposition() }
  }
}

@Composable
private fun KeyboardOverlayFrame(ime: Density.() -> Int, navigation: Density.() -> Int, reveal: () -> Float, close: () -> Unit, content: @Composable () -> Unit) {
  RecomposeProbe.hit("KeyboardOverlayFrame")
  val backdrop = Colors.background
  val veil = backdrop.copy(alpha = if (increasedControlContrast()) .82f else .54f)
  Box(Modifier.fillMaxSize().graphicsLayer { alpha = reveal() }.semantics { dismiss { close(); true } }) {
    Box(Modifier.matchParentSize().pointerInput(close) { detectTapGestures { close() } }.drawWithCache {
      val ime = ime().toFloat()
      val edge = (size.height - ime).coerceIn(0f, size.height)
      if (size.height <= 0f) return@drawWithCache onDrawBehind { }
      // Keep the controls on their own theme background. Fade across the IME beyond them.
      val gradient = mutableListOf(
        0f to veil,
        ((edge - 264.dp.toPx()).coerceAtLeast(0f) / size.height) to veil,
        ((edge - 132.dp.toPx()).coerceAtLeast(0f) / size.height) to backdrop,
        (edge / size.height) to backdrop,
      )
      if (ime > 0) {
        val fade = minOf(210.dp.toPx(), ime * .67f)
        gradient.add(((edge + fade).coerceAtMost(size.height) / size.height) to backdrop.copy(alpha = 0f))
      }
      val shade = Brush.verticalGradient(*gradient.toTypedArray())
      onDrawBehind { drawRect(shade) }
    })
    Box(Modifier.align(Alignment.BottomCenter).fillMaxWidth().footPadding { maxOf(ime(), navigation()) }
      .graphicsLayer {
        transformOrigin = TransformOrigin(.5f, 1f)
        val scale = .97f + .03f * reveal()
        scaleX = scale
        scaleY = scale
      }) { content() }
  }
}

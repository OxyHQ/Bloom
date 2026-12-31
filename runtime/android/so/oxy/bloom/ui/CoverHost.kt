package so.oxy.bloom.ui

import android.view.View
import androidx.compose.foundation.focusGroup
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.currentCompositionLocalContext
import androidx.compose.runtime.derivedStateOf
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableStateListOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.Modifier
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusProperties
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.input.InputMode
import androidx.compose.ui.input.key.Key
import androidx.compose.ui.input.key.KeyEventType
import androidx.compose.ui.input.key.key
import androidx.compose.ui.input.key.onPreviewKeyEvent
import androidx.compose.ui.input.key.type
import androidx.compose.ui.platform.LocalInputModeManager
import androidx.compose.ui.platform.LocalView
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.dialog
import androidx.compose.ui.semantics.semantics

/** A full-screen presentation belongs to the window that owns its source. No
 * window, surface or hidden viewer is allocated while the host has no cover. */
private class Cover(
  val blur: (() -> Float)?,
  val dismiss: () -> Unit,
  val content: @Composable @androidx.compose.ui.UiComposable (blurred: Boolean) -> Unit,
)

private class CoverHost(val view: View) {
  val covers = mutableStateListOf<Cover>()
  val page = FocusRequester()
  var restoreFocus = false
}

private val LocalCoverHost = staticCompositionLocalOf<CoverHost?> { null }

/** A single scene under the system bars, outside navigation, lists and their
 * clips. Only the front cover is interactive. Keep the page and its scroll
 * state alive behind it and isolate focus and accessibility as a dialog would. */
@Composable @androidx.compose.ui.UiComposable
fun BloomCoverHost(content: @Composable @androidx.compose.ui.UiComposable () -> Unit) {
  val view = LocalView.current
  val host = remember(view) { CoverHost(view) }
  val cover = host.covers.lastOrNull()
  val input = LocalInputModeManager.current
  if (input.inputMode == InputMode.Keyboard) {
    LaunchedEffect(host, cover != null) {
      if (cover != null) {
        host.restoreFocus = host.page.saveFocusedChild()
      } else if (host.restoreFocus) {
        host.page.restoreFocusedChild()
        host.restoreFocus = false
      }
    }
  }
  val page = remember(host) {
    Modifier.fillMaxSize().graphicsLayer()
      .focusProperties { onEnter = { if (host.covers.isNotEmpty()) cancelFocusChange() } }
      .focusRequester(host.page).focusGroup()
  }
  val effects = backdropBlurEnabled(view)
  // Observing coverage at draw time avoids a new display list just to
  // switch between an absent cover and a fully transparent one.
  val strength = remember(host) { derivedStateOf { host.covers.lastOrNull()?.blur?.invoke() ?: 0f } }
  Box(Modifier.fillMaxSize()) {
    // Keep layout and layer identities stable in both slots. Adding a
    // layout modifier here invalidates the entire presenting screen.
    Box(
      page.then(if (effects) Modifier.coverBackdrop { strength.value } else Modifier)
        .then(if (cover != null) Modifier.clearAndSetSemantics {} else Modifier),
    ) {
      Box(Modifier.fillMaxSize().graphicsLayer()) {
        CompositionLocalProvider(LocalCoverHost provides host, content = content)
      }
    }
    val modal = if (cover == null) Modifier else Modifier.semantics { dialog() }
      .onPreviewKeyEvent {
        if (it.key != Key.Escape) false else {
          if (it.type == KeyEventType.KeyUp) cover.dismiss()
          true
        }
      }
      .focusProperties { onExit = { cancelFocusChange() } }.focusGroup()
    Box(Modifier.matchParentSize().graphicsLayer().then(modal)) {
      if (cover != null) key(cover) { cover.content(effects && cover.blur != null) }
    }
  }
}

/** Send the presentation to its window's host with the caller's environment.
 * A dialog, embedded app or other window needs its own presentation instead. */
@Composable @androidx.compose.ui.UiComposable
internal fun PresentInWindow(
  dark: Boolean,
  blur: (() -> Float)?,
  dismiss: () -> Unit,
  content: @Composable @androidx.compose.ui.UiComposable (blurred: Boolean) -> Unit,
): Boolean {
  val host = LocalCoverHost.current ?: return false
  if (host.view !== LocalView.current) return false
  val current by rememberUpdatedState(content)
  val close by rememberUpdatedState(dismiss)
  val progress by rememberUpdatedState(blur)
  val environment by rememberUpdatedState(currentCompositionLocalContext)
  val bars = LocalSystemBars.current
  DisposableEffect(host, bars, dark, blur != null) {
    val cover = Cover(if (blur == null) null else ({ progress?.invoke() ?: 0f }), { close() }) { blurred ->
      CompositionLocalProvider(environment) {
        CompositionLocalProvider(LocalCoverHost provides null) { current(blurred) }
      }
    }
    host.covers.add(cover)
    bars?.cover(cover, host.view, dark)
    onDispose {
      host.covers.remove(cover)
      bars?.cover(cover, host.view, null)
    }
  }
  return true
}

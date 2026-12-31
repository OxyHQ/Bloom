package so.oxy.bloom.ui

import android.view.Window
import androidx.compose.foundation.gestures.awaitEachGesture
import androidx.compose.foundation.gestures.awaitFirstDown
import androidx.compose.foundation.gestures.detectVerticalDragGestures
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.input.nestedscroll.NestedScrollConnection
import androidx.compose.ui.input.nestedscroll.NestedScrollSource
import androidx.compose.ui.input.nestedscroll.nestedScroll
import androidx.compose.ui.input.pointer.PointerEventPass
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.input.pointer.util.VelocityTracker
import androidx.compose.ui.unit.Velocity

/**
 * Compose marks caret and keyboard relocation (ContentInViewNode) as UserInput too.
 * Only hand leftover scroll to a pull gesture while a pointer is dragging inside
 * this surface. Keep fling callbacks after lift so a real drag can settle.
 */
private class DragScroll(private val child: NestedScrollConnection) : NestedScrollConnection by child {
  var dragging = false

  override fun onPreScroll(available: Offset, source: NestedScrollSource): Offset =
    if (dragging) child.onPreScroll(available, source) else Offset.Zero

  override fun onPostScroll(consumed: Offset, available: Offset, source: NestedScrollSource): Offset =
    if (dragging) child.onPostScroll(consumed, available, source) else Offset.Zero
}

@Composable @androidx.compose.ui.UiComposable
internal fun Modifier.dragNestedScroll(connection: NestedScrollConnection): Modifier {
  val scroll = remember(connection) { DragScroll(connection) }
  return nestedScroll(scroll).pointerInput(scroll) {
    awaitEachGesture {
      val start = awaitFirstDown(requireUnconsumed = false, pass = PointerEventPass.Initial)
      try {
        do {
          val event = awaitPointerEvent(PointerEventPass.Initial)
          if (!scroll.dragging) {
            val point = event.changes.firstOrNull { it.id == start.id } ?: break
            scroll.dragging = (point.position - start.position).getDistance() >= viewConfiguration.touchSlop
          }
        } while (event.changes.any { it.pressed })
      } finally {
        scroll.dragging = false
      }
    }
  }
}

/** A sheet takes downward distance its scrollable child did not consume. An upward drag first
 * returns a displaced sheet to rest; the child owns scrolling through the rest of its content. */
@Composable @androidx.compose.ui.UiComposable
internal fun Modifier.sheetDragging(
  displaced: () -> Float,
  move: (Float) -> Unit,
  finish: (Float) -> Unit,
  cancel: () -> Unit,
  /** Whether the gesture moved the sheet: a fling the content took alone (a sheet resting below its top) is the content's. */
  engaged: () -> Boolean = { true },
): Modifier {
  val currentMove by rememberUpdatedState(move)
  val moved by rememberUpdatedState(engaged)
  val currentFinish by rememberUpdatedState(finish)
  val currentCancel by rememberUpdatedState(cancel)
  val distance by rememberUpdatedState(displaced)
  val connection = remember {
    object : NestedScrollConnection {
      override fun onPreScroll(available: Offset, source: NestedScrollSource): Offset {
        if (source != NestedScrollSource.UserInput || available.y >= 0f || distance() <= 0f) return Offset.Zero
        val dy = maxOf(available.y, -distance())
        currentMove(dy)
        return Offset(0f, dy)
      }

      override fun onPostScroll(consumed: Offset, available: Offset, source: NestedScrollSource): Offset {
        if (source != NestedScrollSource.UserInput || available.y <= 0f) return Offset.Zero
        currentMove(available.y)
        return Offset(0f, available.y)
      }

      override suspend fun onPreFling(available: Velocity): Velocity {
        if (distance() <= 0f || !moved()) return Velocity.Zero
        currentFinish(available.y)
        return Velocity(0f, available.y)
      }
    }
  }
  return dragNestedScroll(connection).pointerInput(Unit) {
    val tracker = VelocityTracker()
    detectVerticalDragGestures(
      onDragStart = { tracker.resetTracking() },
      onVerticalDrag = { change, dy ->
        tracker.addPosition(change.uptimeMillis, change.position)
        currentMove(dy)
        change.consume()
      },
      onDragEnd = { currentFinish(tracker.calculateVelocity().y) },
      onDragCancel = { if (distance() != 0f) currentCancel() },
    )
  }
}

/** A modal belongs to its own window, not the activity below it. On API 34+
 * collect the gesture from that window directly. The default priority leaves
 * IME dismissal to Android. Older dialogs already handle a committed Back. */
@Composable @androidx.compose.ui.UiComposable
internal fun PresentationBack(
  window: Window?, enabled: Boolean,
  begin: () -> Unit = {}, progress: (Float) -> Unit, cancel: () -> Unit, commit: () -> Unit,
) {
  if (android.os.Build.VERSION.SDK_INT < 34 || window == null || !enabled) return
  val onBegin by rememberUpdatedState(begin)
  val onProgress by rememberUpdatedState(progress)
  val onCancel by rememberUpdatedState(cancel)
  val onCommit by rememberUpdatedState(commit)
  DisposableEffect(window) {
    val dispatcher = window.onBackInvokedDispatcher
    val callback = object : android.window.OnBackAnimationCallback {
      override fun onBackStarted(event: android.window.BackEvent) = onBegin()
      override fun onBackProgressed(event: android.window.BackEvent) = onProgress(event.progress.coerceIn(0f, 1f))
      override fun onBackCancelled() = onCancel()
      override fun onBackInvoked() = onCommit()
    }
    dispatcher.registerOnBackInvokedCallback(android.window.OnBackInvokedDispatcher.PRIORITY_DEFAULT, callback)
    onDispose { dispatcher.unregisterOnBackInvokedCallback(callback) }
  }
}

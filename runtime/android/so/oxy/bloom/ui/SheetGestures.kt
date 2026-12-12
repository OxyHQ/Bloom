package so.oxy.bloom.ui

import android.view.Window
import androidx.activity.ComponentDialog
import androidx.activity.compose.LocalOnBackPressedDispatcherOwner
import androidx.activity.compose.PredictiveBackHandler
import androidx.compose.foundation.gestures.detectVerticalDragGestures
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.input.nestedscroll.NestedScrollConnection
import androidx.compose.ui.input.nestedscroll.NestedScrollSource
import androidx.compose.ui.input.nestedscroll.nestedScroll
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.input.pointer.util.VelocityTracker
import androidx.compose.ui.unit.Velocity
import kotlinx.coroutines.CancellationException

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
  return nestedScroll(connection).pointerInput(Unit) {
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

/** The dispatcher's window is the dialog itself. The system keyboard and any child dialog
 * retain their normal priority; the underlying screen never receives this sheet's gesture. */
@Composable @androidx.compose.ui.UiComposable
internal fun SheetPredictiveBack(
  window: Window?, enabled: Boolean,
  begin: () -> Unit, progress: (Float) -> Unit, cancel: () -> Unit, commit: () -> Unit,
) {
  val owner = window?.callback as? ComponentDialog ?: return
  val onBegin by rememberUpdatedState(begin)
  val onProgress by rememberUpdatedState(progress)
  val onCancel by rememberUpdatedState(cancel)
  val onCommit by rememberUpdatedState(commit)
  CompositionLocalProvider(LocalOnBackPressedDispatcherOwner provides owner) {
    PredictiveBackHandler(enabled) { events ->
      onBegin()
      try {
        events.collect { onProgress(it.progress.coerceIn(0f, 1f)) }
        onCommit()
      } catch (e: CancellationException) {
        onCancel()
        throw e
      }
    }
  }
}

package so.oxy.bloom.ui

import androidx.compose.foundation.layout.Box
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.runtime.withFrameNanos
import androidx.compose.ui.Modifier
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.input.key.Key
import androidx.compose.ui.input.key.KeyEventType
import androidx.compose.ui.input.key.isAltPressed
import androidx.compose.ui.input.key.isCtrlPressed
import androidx.compose.ui.input.key.isMetaPressed
import androidx.compose.ui.input.key.key
import androidx.compose.ui.input.key.onKeyEvent
import androidx.compose.ui.input.key.type
import kotlinx.coroutines.launch

/**
 * `.keyboardNavigation(.rows)` on a [VirtualList]: its rows are one focus group for a hardware keyboard or a D-pad, as the DOM's
 * roving group (`list-keys.ts`). `j` and `↓` (the D-pad's down) move the focus to the next row, `k` and `↑` to the previous one, each
 * row one stop (its view's press, the first focusable in it), so the D-pad steps over a post's buttons instead of through them;
 * Enter or the D-pad's centre opens the row, as its `clickable` does. A row the lazy list has not composed is scrolled to first,
 * and focused once it is; a focused row is brought into view by its own focus.
 */
internal class KeyboardRows {
  /** Each composed row's requester, by its index among the rows. */
  val requesters = HashMap<Int, FocusRequester>()

  /** How many rows the list has. */
  var count = 0

  suspend fun focus(index: Int, scroll: (suspend (Int) -> Unit)?) {
    requesters[index]?.let {
      it.requestFocus()
      return
    }
    scroll?.invoke(index) ?: return
    withFrameNanos {}
    requesters[index]?.requestFocus()
  }
}

/** How a lazy list brings one of its rows (by its index among the rows) into composition; none where every row is composed. */
internal val LocalRowScroll = staticCompositionLocalOf<(suspend (Int) -> Unit)?> { null }

/**
 * A row of a keyboard-navigable list. The keys are read after the row's own views had them (`onKeyEvent`): a field in the row
 * keeps its letters, and the D-pad's default move, which would walk through the row's buttons, is the group's step instead.
 */
@Composable @androidx.compose.ui.UiComposable
internal fun KeyboardRow(group: KeyboardRows, index: Int, content: @Composable () -> Unit) {
  val requester = remember { FocusRequester() }
  DisposableEffect(group, index, requester) {
    group.requesters[index] = requester
    onDispose { if (group.requesters[index] === requester) group.requesters.remove(index) }
  }
  val scroll = LocalRowScroll.current
  val scope = rememberCoroutineScope()
  Box(
    Modifier.focusRequester(requester).onKeyEvent { event ->
      if (event.type != KeyEventType.KeyDown || event.isCtrlPressed || event.isMetaPressed || event.isAltPressed) {
        return@onKeyEvent false
      }
      val step = when (event.key) {
        Key.J, Key.DirectionDown -> 1
        Key.K, Key.DirectionUp -> -1
        else -> return@onKeyEvent false
      }
      val to = (index + step).coerceIn(0, (group.count - 1).coerceAtLeast(0))
      if (to != index) scope.launch { group.focus(to, scroll) }
      true
    },
  ) { content() }
}

package so.oxy.bloom.ui

import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.tween
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.gestures.awaitEachGesture
import androidx.compose.foundation.gestures.awaitFirstDown
import androidx.compose.foundation.gestures.awaitLongPressOrCancellation
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.layout.Layout
import androidx.compose.ui.layout.onGloballyPositioned
import androidx.compose.ui.semantics.*
import androidx.compose.ui.unit.LayoutDirection
import androidx.compose.ui.unit.dp
import kotlin.math.roundToInt

// The options are registered only while the tray is on screen. Compare the
// actual target instance at lift, never an index in a changing directory.
private class HoldSession {
  val touch = HoldTargets<() -> Unit>()
  var open by mutableStateOf(false)

  fun dismiss() {
    open = false
    touch.hover = null
    touch.targets.clear()
  }

  fun choose(item: () -> Unit) {
    if (!open || !touch.targets.containsKey(item)) return
    dismiss()
    item()
  }
}

private val LocalHoldSession = staticCompositionLocalOf<HoldSession?> { null }

@Composable @androidx.compose.ui.UiComposable
fun HoldOption(
  content: @Composable () -> Unit, label: String, onPress: () -> Unit, modifier: Modifier = Modifier,
) {
  val session = LocalHoldSession.current
  val latest by rememberUpdatedState(onPress)
  val item: () -> Unit = remember(label) { { latest() } }
  val aimed = session?.touch?.hover === item
  DisposableEffect(session, item) {
    onDispose { session?.touch?.targets?.remove(item) }
  }
  Box(
    modifier.onGloballyPositioned { session?.touch?.targets?.put(item, it.screenRect()) }
      .clip(CircleShape)
      .then(if (aimed) Modifier.border(3.dp, Colors.primary, CircleShape) else Modifier)
      .clickable(role = Role.Button) { if (session == null) latest() else session.choose(item) }
      .semantics(mergeDescendants = true) { contentDescription = label },
  ) { content() }
}

@Composable @androidx.compose.ui.UiComposable
fun HoldPicker(
  trigger: @Composable () -> Unit, label: String, onPress: () -> Unit, tray: @Composable () -> Unit,
  modifier: Modifier = Modifier,
) {
  val session = remember { HoldSession() }
  val touch = session.touch
  val tap by rememberUpdatedState(onPress)
  val tick = rememberLongPressTick()
  val open = { session.open = true }
  Box(
    modifier.onGloballyPositioned { touch.anchor = it.screenRect() }
      .clickable(interactionSource = null, indication = null, role = Role.Button) { tap() }
      .semantics(mergeDescendants = true) {
        contentDescription = label
        onLongClick(label) { open(); true }
      }
      .pointerInput(session) {
        awaitEachGesture {
          val down = awaitFirstDown()
          down.consume()
          if (awaitLongPressOrCancellation(down.id) == null) {
            val up = currentEvent.changes.singleOrNull { it.id == down.id }
            if (up != null && !up.pressed && !up.isConsumed) {
              up.consume()
              tap()
            }
            return@awaitEachGesture
          }
          tick()
          open()
          val anchor = touch.anchor
          while (session.open) {
            val event = awaitPointerEvent()
            val pointer = event.changes.singleOrNull { it.id == down.id }
            if (pointer == null || pointer.isConsumed || event.changes.size > 1) {
              session.dismiss()
              break
            }
            val point = anchor.topLeft + pointer.position
            val hit = touch.hit(point)
            pointer.consume()
            if (!pointer.pressed) {
              if (hit != null && hit === touch.hover) session.choose(hit)
              else if (!anchor.contains(point)) session.dismiss()
              touch.hover = null
              break
            }
            touch.hover = hit
          }
        }
      },
  ) {
    CompositionLocalProvider(LocalTriggerPress provides { tap() }) { trigger() }
  }
  if (!session.open) return
  val anchor = remember { touch.anchor }
  val instant = Environment.accessibilityReduceMotion
  val motion = remember { Animatable(if (instant) 1f else 0f) }
  HoldWindow(label, session::dismiss, { motion.value }, highlight = anchor) { presenter, window ->
    LaunchedEffect(window) {
      if (!instant) motion.animateTo(1f, tween(145))
    }
    var origin by remember { mutableStateOf(Offset.Zero) }
    Layout(
      modifier = Modifier.fillMaxSize().windowInsetsPadding(WindowInsets.safeDrawing).padding(10.dp)
        .onGloballyPositioned { origin = it.localToScreen(Offset.Zero) },
      content = {
        HoldPlate(presenter, 40.dp, { motion.value }, Modifier) {
          Row(Modifier.horizontalScroll(rememberScrollState()).padding(8.dp)) {
            CompositionLocalProvider(LocalHoldSession provides session, content = tray)
          }
        }
      },
    ) { nodes, limits ->
      val panel = nodes.single().measure(limits.copy(minWidth = 0, minHeight = 0))
      val w = limits.fillWidth(panel.width)
      val h = limits.fillHeight(panel.height)
      val gap = 6.dp.roundToPx()
      val leading = 32.dp.roundToPx()
      layout(w, h) {
        val inset = if (layoutDirection == LayoutDirection.Rtl) panel.width - leading else leading
        val left = (anchor.center.x - origin.x).roundToInt() - inset
        val above = (anchor.top - origin.y).roundToInt() - panel.height - gap
        val top = if (above >= 0) above else (anchor.bottom - origin.y).roundToInt() + gap
        panel.place(left.coerceIn(0, (w - panel.width).coerceAtLeast(0)), top.coerceIn(0, (h - panel.height).coerceAtLeast(0)))
      }
    }
  }
}

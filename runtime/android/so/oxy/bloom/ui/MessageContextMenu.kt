// A turn keeps its measured place while its content is lifted into an accessible,
// full-window presentation. The glass, gesture feedback and scrim are Bloom's.
package so.oxy.bloom.ui

import android.view.View
import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.tween
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.gestures.awaitEachGesture
import androidx.compose.foundation.gestures.awaitFirstDown
import androidx.compose.foundation.gestures.awaitLongPressOrCancellation
import androidx.compose.foundation.gestures.waitForUpOrCancellation
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicText
import androidx.compose.foundation.verticalScroll
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Rect
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.layout.Layout
import androidx.compose.ui.layout.LayoutCoordinates
import androidx.compose.ui.layout.onGloballyPositioned
import androidx.compose.ui.platform.LocalView
import androidx.compose.ui.semantics.*
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.unit.Constraints
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import so.oxy.bloom.std.Binding
import kotlinx.coroutines.launch
import kotlin.math.roundToInt

data class BloomMessageAction(
  val label: String,
  val onPress: () -> Unit,
  val icon: IconData? = null,
  val hidden: Boolean = false,
  val destructive: Boolean = false,
  val startsGroup: Boolean = false,
)

class BloomMessagePicker(val label: String, val icon: IconData, val content: @Composable () -> Unit)

private fun LayoutCoordinates.screenRect(): Rect {
  val p = localToScreen(Offset.Zero)
  return Rect(p.x, p.y, p.x + size.width, p.y + size.height)
}

private const val MESSAGE_WASH = 0.32f

private class MessageTouch {
  var anchor = Rect.Zero
  val targets = mutableMapOf<String, Rect>()
  var hover by mutableStateOf<String?>(null)
  fun hit(point: Offset): String? = targets.entries.firstOrNull { it.value.contains(point) }?.key
}

@Composable @androidx.compose.ui.UiComposable
fun MessageContextMenu(
  content: @Composable () -> Unit,
  actions: List<BloomMessageAction>,
  modifier: Modifier = Modifier,
  menuLabel: String = "",
  reactionLabel: String = "",
  reactions: List<String> = emptyList(),
  selected: String = "",
  selection: Boolean? = null,
  picker: BloomMessagePicker? = null,
  speaker: (@Composable () -> Unit)? = null,
  reactionTint: Color = Colors.primary,
  mine: Boolean = false,
  onReact: ((String) -> Unit)? = null,
  onOpen: (() -> Unit)? = null,
  presented: Binding<Boolean>? = null,
) {
  val touch = remember { MessageTouch() }
  var local by remember { mutableStateOf(false) }
  val shown = presented?.get() ?: local
  var mounted by remember { mutableStateOf(false) }
  val show by rememberUpdatedState<(Boolean) -> Unit> { open ->
    if (presented != null) presented.set(open) else local = open
  }
  val tap by rememberUpdatedState(onOpen)
  val react by rememberUpdatedState(onReact)
  val tick = rememberLongPressTick()
  val selectable = selection != null
  Box(
    modifier
      .onGloballyPositioned { touch.anchor = it.screenRect() }
      .semantics(mergeDescendants = true) {
        if (selection != null) this.selected = selection
        if (onOpen != null) onClick { tap?.invoke(); true }
        else if (!selectable) onClick(menuLabel) { show(true); true }
        if (!selectable) onLongClick(menuLabel) { show(true); true }
      }
      .pointerInput(selectable) {
        awaitEachGesture {
          val down = awaitFirstDown()
          // Own a tap inside the bubble. The enclosing row can take the gaps
          // without also toggling this turn. SelectionDrag observes Initial
          // before these handlers and still wins a sustained press.
          down.consume()
          if (selectable) {
            waitForUpOrCancellation()?.let { it.consume(); tap?.invoke() }
            return@awaitEachGesture
          }
          val long = awaitLongPressOrCancellation(down.id)
          if (long == null) {
            val up = currentEvent.changes.firstOrNull { it.id == down.id }
            if (up != null && !up.pressed && !up.isConsumed) {
              up.consume()
              // Text opens its actions on tap as it does on the DOM. A voice
              // clip or a photograph keeps its own primary action.
              tap?.invoke() ?: show(true)
            }
            return@awaitEachGesture
          }
          tick()
          show(true)
          try {
            while (true) {
              val event = awaitPointerEvent()
              val pointer = event.changes.singleOrNull { it.id == down.id } ?: break
              if (pointer.isConsumed || event.changes.size > 1) break
              val hit = touch.hit(touch.anchor.topLeft + pointer.position)
              touch.hover = hit
              pointer.consume()
              if (!pointer.pressed) {
                if (hit != null) { show(false); react?.invoke(hit) }
                break
              }
            }
          } finally {
            touch.hover = null
          }
        }
      }
      .graphicsLayer { alpha = if (shown || mounted) 0f else 1f },
  ) { content() }
  if (!shown && !mounted) return
  // The keyboard can move the source after the press. The user's finger and
  // the quick targets must stay in the coordinate space in which it started.
  val anchor = remember { touch.anchor }
  val instant = Environment.accessibilityReduceMotion
  var expanded by remember { mutableStateOf(false) }
  val close = { show(false) }
  val presenter = LocalView.current
  val available = actions.filterNot { it.hidden }
  val marks = when {
    onReact == null || reactions.isEmpty() -> emptyList()
    selected.isEmpty() || selected in reactions -> reactions
    else -> listOf(selected) + reactions.dropLast(1)
  }
  DisposableEffect(touch) { onDispose { touch.targets.clear() } }
  MessageWindow(onDismiss = { if (expanded) expanded = false else close() }) {
    val window = presentationWindow(lightBars = !LocalDark.current)
    val motion = remember { Animatable(0f) }
    var retreat by remember { mutableFloatStateOf(0f) }
    val scope = rememberCoroutineScope()
    var reset by remember { mutableStateOf<kotlinx.coroutines.Job?>(null) }
    LaunchedEffect(window, shown) {
      window?.setDimAmount(0f)
      window?.setWindowAnimations(0)
      if (shown) {
        mounted = true
        motion.animateTo(1f, tween(if (instant) 0 else 175))
      } else {
        motion.animateTo(0f, tween(if (instant) 0 else 125))
        mounted = false
      }
    }
    PresentationBack(
      window, shown,
      begin = { reset?.cancel() },
      progress = { if (!instant && !expanded) retreat = it },
      cancel = {
        reset = scope.launch { Animatable(retreat).animateTo(0f, tween(135)) { retreat = value } }
      },
      commit = { if (expanded) expanded = false else close() },
    )
    val progress = { motion.value * (1f - retreat * 0.8f) }
    // A contextual lift keeps the surrounding conversation recognizable.
    // Feed the lens the same wash as the one drawn over the conversation.
    if (window != null) BloomWindowBlur(window, presenter) { progress() * 0.1f }
    Box(Modifier.fillMaxSize().semantics { paneTitle = menuLabel; dismiss { close(); true } }) {
      Box(Modifier.fillMaxSize().bloomBackdrop { progress() * MESSAGE_WASH }.clickable(interactionSource = null, indication = null) { close() })
      val windowSize = androidx.compose.ui.platform.LocalWindowInfo.current.containerSize
      val origin = remember { mutableStateOf(Offset.Zero) }
      Layout(
        modifier = Modifier.fillMaxSize().windowInsetsPadding(WindowInsets.safeDrawing).padding(10.dp)
          .onGloballyPositioned { origin.value = it.localToScreen(Offset.Zero) },
        content = {
          Box {
            val slots = marks.size + if (picker != null) 1 else 0
            val adaptive = adaptiveTouch
            val minimum = if (adaptive) ChromeMetrics.touchTarget else 32.dp
            val maximum = if (adaptive) minimum else 46.dp
            val limit = maximum * slots + 6.dp * (slots + 1)
            if (marks.isNotEmpty()) MessagePlate(presenter, 32.dp, progress, Modifier.widthIn(max = limit).fillMaxWidth()) {
              BoxWithConstraints(Modifier.fillMaxWidth()) {
                val gap = ((maxWidth - minimum * slots) / (slots + 1)).coerceIn(if (adaptive) 1.dp else 4.dp, 6.dp)
                val edge = ((maxWidth - gap * (slots + 1)) / slots).coerceIn(minimum, maximum)
                Row(
                  Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()).padding(gap),
                  horizontalArrangement = Arrangement.spacedBy(gap), verticalAlignment = Alignment.CenterVertically,
                ) {
                  marks.forEach { mark ->
                    val active = mark == selected
                    val hover = touch.hover == mark
                    Box(
                      Modifier.size(edge)
                        .onGloballyPositioned { touch.targets[mark] = it.screenRect() }
                        .clip(CircleShape)
                        .background(if (active || hover) reactionTint else Color.Transparent)
                        .semantics { contentDescription = "$reactionLabel $mark"; this.selected = active }
                        .clickable { close(); onReact?.invoke(mark) },
                      contentAlignment = Alignment.Center,
                    ) {
                      BasicText(mark, style = TextStyle(fontSize = (edge.value * if (hover) 0.66f else 0.59f).sp))
                    }
                  }
                  if (picker != null) {
                    Box(
                      Modifier.size(edge).clip(CircleShape)
                        .semantics { contentDescription = picker.label }
                        .clickable { expanded = !expanded },
                      contentAlignment = Alignment.Center,
                    ) { Icon(picker.icon, IconSize.lg, Colors.foreground) }
                  }
                }
              }
            }
          }
          Box(Modifier.verticalScroll(rememberScrollState()).clearAndSetSemantics {}) { content() }
          MessagePlate(presenter, 28.dp, progress, Modifier.widthIn(max = if (expanded) 360.dp else 246.dp).fillMaxWidth()) {
            if (expanded && picker != null) {
              Box(Modifier.padding(8.dp)) { picker.content() }
            } else {
              Column(Modifier.fillMaxWidth().verticalScroll(rememberScrollState()).padding(vertical = 6.dp)) {
                available.forEachIndexed { index, action ->
                  if (action.startsGroup && index > 0) {
                    Box(Modifier.padding(horizontal = 16.dp).fillMaxWidth().height(1.dp).background(Colors.border))
                  }
                  val ink = if (action.destructive) Colors.errorText else Colors.foreground
                  Row(
                    Modifier.fillMaxWidth().clickable { close(); action.onPress() }
                      .heightIn(min = if (adaptiveTouch) ChromeMetrics.touchTarget else 46.dp).padding(horizontal = 20.dp, vertical = 7.dp),
                    horizontalArrangement = Arrangement.spacedBy(14.dp),
                    verticalAlignment = Alignment.CenterVertically,
                  ) {
                    action.icon?.let { Icon(it, IconSize.md, ink) }
                    BasicText(action.label, style = TextStyle(fontSize = 17.sp, color = ink, fontFamily = BloomFonts.sans()))
                  }
                }
              }
            }
          }
          Box(Modifier.clearAndSetSemantics {}) { if (!mine) speaker?.invoke() }
        },
      ) { items, room ->
        val w = room.fillWidth(windowSize.width)
        val h = room.fillHeight(windowSize.height)
        val gap = 10.dp.roundToPx()
        val free = Constraints(maxWidth = w, maxHeight = h)
        // A short landscape window cannot stack a photo, the reaction tray and
        // the commands. Give the preview its own column and keep the menu next
        // to it, on the side with the most room. Long messages can still pan.
        val commandWidth = (if (expanded) 360 else 246).dp.roundToPx()
        val beside = h < 500.dp.roundToPx() && w - commandWidth - gap >= 340.dp.roundToPx()
        val column = if (beside) w - commandWidth - gap else w
        val tray = items[0].measure(free.copy(maxWidth = column))
        val traySpace = if (tray.height > 0) tray.height + gap else 0
        val space = (h - traySpace - if (beside) 0 else gap).coerceAtLeast(0)
        val menuHeight = if (beside) h else (space * 0.72f).toInt()
        val commands = items[2].measure(free.copy(maxWidth = minOf(w, commandWidth), maxHeight = menuHeight))
        val avatar = items[3].measure(free)
        val preview = if (beside) space else (space - commands.height).coerceAtLeast(0)
        val bubble = items[1].measure(Constraints(
          maxWidth = anchor.width.roundToInt().coerceIn(1, column.coerceAtLeast(1)),
          maxHeight = preview,
        ))
        layout(w, h) {
          val base = origin.value
          val before = beside && anchor.center.x - base.x >= w * 0.5f
          val low = traySpace
          val high = low + preview - bubble.height
          val next = (anchor.top - base.y).roundToInt().coerceIn(low, maxOf(low, high))
          val extent = maxOf(tray.width, bubble.width)
          val inset = avatar.width + 10.dp.roundToPx()
          val minX = if (before) commands.width + gap else 0
          val originX = (if (mine) anchor.right - extent else anchor.left) - base.x
          val left = originX.roundToInt().coerceIn(minX, minX + (column - extent).coerceAtLeast(0))
          fun aligned(width: Int): Int = left + if (mine) extent - width else 0
          val y = next + ((anchor.top - base.y - next) * (1f - progress())).roundToInt()
          tray.place(aligned(tray.width), y - traySpace)
          val start = aligned(bubble.width)
          if (start - minX >= inset && avatar.width > 0) {
            avatar.placeWithLayer(start - inset, y + bubble.height - avatar.height) { alpha = progress() }
          }
          bubble.place(start, y)
          if (beside) {
            val x = if (before) left - gap - commands.width else left + extent + gap
            val top = y + (bubble.height - commands.height) / 2
            commands.place(x, top.coerceIn(0, (h - commands.height).coerceAtLeast(0)))
          } else {
            commands.place(aligned(commands.width).coerceIn(0, (w - commands.width).coerceAtLeast(0)), y + bubble.height + gap)
          }
        }
      }
    }
  }
}

/** The window owns its safe area. The presenting thread's stacked title,
 * composer and scroll-backed glass do not belong to a list inside the picker. */
@Composable @androidx.compose.ui.UiComposable
private fun MessageWindow(onDismiss: () -> Unit, content: @Composable () -> Unit) {
  Dialog(
    onDismissRequest = onDismiss,
    properties = DialogProperties(usePlatformDefaultWidth = false, decorFitsSystemWindows = false),
  ) {
    CompositionLocalProvider(
      LocalChromeInsets provides ChromeInsets(),
      LocalChromeStack provides null,
      LocalScreenEdge provides null,
      LocalScreenBackdrop provides null,
      LocalContentBackdrop provides null,
      LocalScreenToolbarRequest provides null,
      content = content,
    )
  }
}

@Composable @androidx.compose.ui.UiComposable
private fun MessagePlate(
  view: View, radius: Dp, progress: () -> Float, modifier: Modifier, content: @Composable () -> Unit,
) {
  var origin by remember { mutableStateOf<Offset?>(null) }
  Box(
    modifier.graphicsLayer {
      alpha = progress()
      scaleX = 0.84f + 0.16f * alpha
      scaleY = scaleX
    }.onGloballyPositioned { origin = it.localToScreen(Offset.Zero) }
      .clip(RoundedCornerShape(radius))
      .bloomSheetGlass(view, radius, true, { progress() * MESSAGE_WASH }) { origin },
  ) { content() }
}

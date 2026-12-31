package so.oxy.bloom.ui

import androidx.compose.animation.core.CubicBezierEasing
import androidx.activity.compose.PredictiveBackHandler
import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.tween
import androidx.compose.foundation.focusGroup
import androidx.compose.foundation.gestures.awaitEachGesture
import androidx.compose.foundation.gestures.awaitFirstDown
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.ime
import androidx.compose.foundation.layout.imeAnimationSource
import androidx.compose.foundation.layout.imeAnimationTarget
import androidx.compose.foundation.layout.isImeVisible
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clipToBounds
import androidx.compose.ui.focus.onFocusChanged
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.input.pointer.PointerEventPass
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.input.key.Key
import androidx.compose.ui.input.key.KeyEventType
import androidx.compose.ui.input.key.key
import androidx.compose.ui.input.key.onPreviewKeyEvent
import androidx.compose.ui.input.key.type
import androidx.compose.ui.layout.Layout
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalFocusManager
import androidx.compose.ui.platform.LocalView
import androidx.compose.ui.platform.LocalWindowInfo
import androidx.compose.ui.semantics.clearAndSetSemantics
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.launch
import androidx.compose.ui.unit.Constraints
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.constrainHeight
import androidx.compose.ui.unit.constrainWidth
import kotlin.math.roundToInt

private val INLINE_GAP = 10.dp

private val composerEaseOut = CubicBezierEasing(0f, 0f, 0.58f, 1f)

/** Moving the placements keeps the same BasicTextField, IME session and action semantics. */
@OptIn(ExperimentalLayoutApi::class)
@Composable @androidx.compose.ui.UiComposable
fun ComposerFocusLayout(
  editor: @Composable () -> Unit,
  accessory: @Composable () -> Unit,
  action: @Composable () -> Unit,
  collapsed: (@Composable () -> Unit)? = null,
  modifier: Modifier = Modifier,
) {
  var focused by remember { mutableStateOf(false) }
  var folded by remember { mutableStateOf(false) }
  val active = focused && !folded
  var editorFocused by remember { mutableStateOf(false) }
  val focus = LocalFocusManager.current
  val ownsWindow = LocalBackInFront.current && LocalWindowInfo.current.isWindowFocused
  val density = LocalDensity.current
  val ime = WindowInsets.ime
  val origin = WindowInsets.imeAnimationSource
  val destination = WindowInsets.imeAnimationTarget
  val imeVisible by rememberUpdatedState(WindowInsets.isImeVisible)
  val motion = remember { Animatable(0f) }
  val ease = remember { tween<Float>(200, easing = composerEaseOut) }
  val scope = rememberCoroutineScope()
  LaunchedEffect(active) { motion.animateTo(if (active) 1f else 0f, ease) }

  // The IME owns its own predictive back. Follow the actual insets on the layout/draw
  // pass instead of installing another callback or starting a second animation.
  var sawKeyboard by remember { mutableStateOf(false) }
  val observing = editorFocused && ownsWindow
  LaunchedEffect(observing, density, ime, origin, destination) {
    sawKeyboard = false
    if (!observing) return@LaunchedEffect
    snapshotFlow {
      val current = ime.getBottom(density)
      when {
        current != origin.getBottom(density) || current != destination.getBottom(density) -> null
        else -> imeVisible || current > 0
      }
    }.collect { shown ->
      if (shown == true) sawKeyboard = true
      else if (shown == false && sawKeyboard) {
        motion.snapTo(0f)
        sawKeyboard = false
        focus.clearFocus()
      }
    }
  }
  val progress = {
    val current = ime.getBottom(density)
    val source = origin.getBottom(density)
    val target = destination.getBottom(density)
    when {
      observing && sawKeyboard && source > 0 && (target == 0 || target == source && current < source) ->
        (current.toFloat() / source).coerceIn(0f, 1f)
      observing && sawKeyboard && current == 0 && target == 0 && !imeVisible -> 0f
      else -> motion.value
    }
  }
  val keyboardOwnsBack by remember(ime, origin, destination, density) { derivedStateOf {
    imeVisible || ime.getBottom(density) > 0 || origin.getBottom(density) > 0 || destination.getBottom(density) > 0
  } }
  val host = LocalView.current
  if (android.os.Build.VERSION.SDK_INT >= 34 && active && observing && sawKeyboard) {
    DisposableEffect(host) {
      val owner = ComposerImeBackController(host, onFinished = { committed ->
        if (committed) scope.launch(start = kotlinx.coroutines.CoroutineStart.UNDISPATCHED) {
          motion.snapTo(0f)
          focus.clearFocus()
        }
      })
      owner.connect()
      onDispose { owner.disconnect() }
    }
  }
  PredictiveBackHandler(enabled = active && ownsWindow && !keyboardOwnsBack) { events ->
    val from = motion.value
    var previewed = false
    try {
      events.collect { event ->
        previewed = true
        motion.snapTo(from * (1f - event.progress))
      }
      if (previewed) motion.snapTo(0f)
      // A hardware keyboard may keep its first focusable element selected. Preserve
      // that focus and caret; the next pointer or editing key starts a new expansion.
      folded = true
    } catch (cancel: CancellationException) {
      if (active) scope.launch { motion.animateTo(1f, ease) }
      throw cancel
    }
  }
  val drawAccessory by remember { derivedStateOf { active || motion.value > 0f } }
  Layout(
    modifier = modifier.onFocusChanged {
      if (focused != it.hasFocus) folded = false
      focused = it.hasFocus
    }.then(if (folded) Modifier.onPreviewKeyEvent {
      if (it.type == KeyEventType.KeyDown && it.key != Key.Back && it.key != Key.Escape) folded = false
      false
    }.pointerInput(Unit) {
      awaitEachGesture { awaitFirstDown(requireUnconsumed = false); folded = false }
    } else Modifier).focusGroup().clipToBounds(),
    content = {
      Box(Modifier.onFocusChanged { editorFocused = it.hasFocus }.focusGroup()) {
        CompositionLocalProvider(LocalComposerEditor provides true) { editor() }
      }
      // The mode control appears once the pill is tall enough to hold its row clear of the field's line (the second half of the
      // expansion, and the first of the fold back), not over the line while the pill is still growing.
      Box(Modifier.graphicsLayer { alpha = ((progress() - 0.5f) * 2f).coerceIn(0f, 1f) }.then(
        if (active) Modifier else Modifier.clearAndSetSemantics {}.pointerInput(Unit) {
          awaitPointerEventScope {
            while (true) awaitPointerEvent(PointerEventPass.Initial).changes.forEach { it.consume() }
          }
        }
      )) {
        if (drawAccessory) accessory()
      }
      Box { action() }
      // The start control (the add button): one view that stays where it is, docked to the pill's foot at the start, folded or
      // expanded, as in Bloom's React pill (`ComposerFocusRows`, whose leading control never moves). Only the field beside it
      // moves, and the mode control that fades in after it.
      if (collapsed != null) {
        Box { collapsed() }
      }
    },
  ) { children, bounds ->
    val loose = bounds.copy(minWidth = 0, minHeight = 0)
    val actionBox = children[2].measure(loose)
    val start = if (children.size > 3) children[3].measure(loose) else null
    val startWidth = start?.width ?: 0
    // The gap between the start control and what follows it: the field folded (`inlineInputGap`), the mode control expanded.
    val gap = INLINE_GAP.roundToPx()
    val width = if (bounds.hasBoundedWidth) bounds.maxWidth else {
      bounds.constrainWidth(children[0].maxIntrinsicWidth(Constraints.Infinity) + actionBox.width + startWidth)
    }
    val f = progress()
    val fieldOffset = if (start == null) 0 else ((startWidth + gap) * (1f - f)).roundToInt()
    val fieldWidth = (width - (actionBox.width * (1f - f)).roundToInt() - fieldOffset).coerceAtLeast(0)
    val field = children[0].measure(loose.copy(minWidth = fieldWidth, maxWidth = fieldWidth))
    val modesStart = if (start == null) 0 else startWidth + gap
    val modes = children[1].measure(loose.copy(maxWidth = (width - modesStart - actionBox.width).coerceAtLeast(0)))
    val compact = maxOf(field.height, actionBox.height, start?.height ?: 0)
    val toolbarRow = maxOf(actionBox.height, modes.height, start?.height ?: 0)
    val expanded = field.height + toolbarRow
    val height = bounds.constrainHeight((compact + (expanded - compact) * f).roundToInt())
    layout(width, height) {
      // Centre a short line between the controls. As they drop below the editor
      // its top inset falls to zero, including on an interrupted expansion.
      val fieldTop = ((compact - field.height) * 0.5f * (1f - f)).roundToInt()
      field.placeRelative(fieldOffset, fieldTop)
      // Docked to the foot: the controls of the toolbar row never leave it, the pill grows above them.
      start?.placeRelative(0, height - start.height)
      modes.placeRelative(modesStart, height - modes.height)
      actionBox.placeRelative(width - actionBox.width, height - actionBox.height)
    }
  }
}

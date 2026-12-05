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
import androidx.compose.ui.unit.constrainHeight
import androidx.compose.ui.unit.constrainWidth
import kotlin.math.roundToInt

private val composerEaseOut = CubicBezierEasing(0f, 0f, 0.58f, 1f)

/** Moving the placements keeps the same BasicTextField, IME session and action semantics. */
@OptIn(ExperimentalLayoutApi::class)
@Composable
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
      Box(Modifier.onFocusChanged { editorFocused = it.hasFocus }.focusGroup()) { editor() }
      Box(Modifier.graphicsLayer { alpha = progress() }.then(
        if (active) Modifier else Modifier.clearAndSetSemantics {}.pointerInput(Unit) {
          awaitPointerEventScope {
            while (true) awaitPointerEvent(PointerEventPass.Initial).changes.forEach { it.consume() }
          }
        }
      )) {
        if (drawAccessory) accessory()
      }
      Box { action() }
      // What the folded pill shows at its start (the add button, the mode control's icon): it fades out as the
      // field takes the line and the toolbar row below takes its own.
      if (collapsed != null) {
        Box(Modifier.graphicsLayer { alpha = 1f - progress() }.then(
          if (!active) Modifier else Modifier.clearAndSetSemantics {}.pointerInput(Unit) {
            awaitPointerEventScope {
              while (true) awaitPointerEvent(PointerEventPass.Initial).changes.forEach { it.consume() }
            }
          }
        )) { collapsed() }
      }
    },
  ) { children, bounds ->
    val loose = bounds.copy(minWidth = 0, minHeight = 0)
    val actionBox = children[2].measure(loose)
    val start = if (children.size > 3) children[3].measure(loose) else null
    val startWidth = start?.width ?: 0
    val width = if (bounds.hasBoundedWidth) bounds.maxWidth else {
      bounds.constrainWidth(children[0].maxIntrinsicWidth(Constraints.Infinity) + actionBox.width + startWidth)
    }
    val f = progress()
    val fieldOffset = (startWidth * (1f - f)).roundToInt()
    val fieldWidth = (width - (actionBox.width * (1f - f)).roundToInt() - fieldOffset).coerceAtLeast(0)
    val field = children[0].measure(loose.copy(minWidth = fieldWidth, maxWidth = fieldWidth))
    val toolbar = children[1].measure(loose.copy(maxWidth = (width - actionBox.width).coerceAtLeast(0)))
    val compact = maxOf(field.height, actionBox.height, start?.height ?: 0)
    val expanded = field.height + maxOf(actionBox.height, toolbar.height)
    val height = bounds.constrainHeight((compact + (expanded - compact) * f).roundToInt())
    layout(width, height) {
      field.placeRelative(fieldOffset, 0)
      start?.placeRelative(0, compact - start.height)
      toolbar.placeRelative(0, field.height)
      actionBox.placeRelative(width - actionBox.width, height - actionBox.height)
    }
  }
}

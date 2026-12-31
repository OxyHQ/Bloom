// Bloom's `toast` on Android, written as the language writes it: the callable `toast(m)` /
// `toast(m, type = "error")` and the typed members `toast.success(m)`, `.error`, `.warning`,
// `.info` and `.loading`, each with the callable's named options. A toast is an event, not a view:
// the app's toaster draws it ([BloomToaster.show], set by the host that has Bloom's toaster);
// with none set, the platform's own toast shows its title and description.
//
// [BloomToastStack] is that toaster, drawn as Bloom's React Native toaster is on a phone (src/toast):
// the notification card at its compact scale, the newest in front at the bottom edge, up to three
// stacked behind it, each dismissed after its duration or with a swipe to the left. The generated
// MainActivity draws it over `App`: the app's root.
//
// A view can host the stack instead (`.toastHost()`, [BloomToastHost]): of the hosts whose screen is in
// front, the one drawn last draws it (a thread over the app's root, a sheet, which is a window of its
// own, over the screen under it), in its own layout: directly above the bottom toolbar of the screen
// it holds (the bar's room is claimed to it as the old kit's bottom edge was, so the stack rides the
// composer and the keyboard), else at its foot. Exactly one host or the root draws at a time (the old
// kit's single outlet), so a toast is never drawn twice.
package so.oxy.bloom.ui

import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.tween
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.gestures.detectHorizontalDragGestures
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.ime
import androidx.compose.foundation.layout.navigationBars
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.union
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.layout.windowInsetsPadding
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicText
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableStateListOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.layout.Layout
import androidx.compose.ui.layout.layoutId
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.unit.TextUnit
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import so.oxy.bloom.std.BloomMain
import so.oxy.bloom.std.BloomPlatform

/**
 * One toast as the program asked for it: its kind (`"success"`, `"error"`, `"warning"`, `"info"`,
 * `"loading"`, or the callable's `type`, `null` when it names none), its title and Bloom's options.
 */
data class BloomToast(
  val type: String?,
  val title: String,
  val description: String? = null,
  val duration: Number? = null,
  val id: Any? = null,
  val dismissible: Boolean? = null,
  /** A button on the toast: its label, and what it does (the toast goes after it). */
  val action: String? = null,
  val onAction: (() -> Unit)? = null,
  /** `true`: no timer; it stays until one of its buttons, a swipe or `toast.dismiss` takes it away (`duration` is not read). */
  val persistent: Boolean? = null,
  /**
   * A second button, before the first and quieter (a question's "Not now"): its label, and what it does (the toast goes after it).
   * With it the two are a row of their own, the first one filled in the accent.
   */
  val secondaryAction: String? = null,
  val onSecondaryAction: (() -> Unit)? = null,
)

/** Where a program's toasts go. */
object BloomToaster {
  /**
   * The app's toaster (Bloom's look, its stack and its swipe), called on the main thread. Unset,
   * a toast is the platform's own (`android.widget.Toast`) with its title and description.
   */
  @Volatile var show: ((BloomToast) -> Unit)? = null

  internal fun post(toast: BloomToast) {
    BloomMain.post(
      Runnable {
        // A host drawn without the root's toaster (an island's view) still draws Bloom's stack.
        val host = show ?: if (BloomToasts.hosts.isNotEmpty()) BloomToasts::show else null
        if (host != null) {
          host(toast)
          return@Runnable
        }
        // No context (a program that never started an app): the toast has nowhere to show.
        val context = runCatching { BloomPlatform.context }.getOrNull() ?: return@Runnable
        val text = toast.description?.let { "${toast.title}\n$it" } ?: toast.title
        val long = (toast.duration?.toDouble() ?: 0.0) > 2000.0 || toast.description != null
        android.widget.Toast.makeText(context, text, if (long) android.widget.Toast.LENGTH_LONG else android.widget.Toast.LENGTH_SHORT).show()
      },
    )
  }
}

/** Bloom's `toast` (the prelude's): the callable and its typed members. */
@Suppress("ClassName")
object toast {
  operator fun invoke(message: String, type: String? = null, description: String? = null, duration: Number? = null, id: Any? = null, dismissible: Boolean? = null, action: String? = null, onAction: (() -> Unit)? = null, persistent: Boolean? = null, secondaryAction: String? = null, onSecondaryAction: (() -> Unit)? = null) =
    BloomToaster.post(BloomToast(type, message, description, duration, id, dismissible, action, onAction, persistent, secondaryAction, onSecondaryAction))

  fun success(message: String, description: String? = null, duration: Number? = null, id: Any? = null, dismissible: Boolean? = null, action: String? = null, onAction: (() -> Unit)? = null, persistent: Boolean? = null, secondaryAction: String? = null, onSecondaryAction: (() -> Unit)? = null) =
    BloomToaster.post(BloomToast("success", message, description, duration, id, dismissible, action, onAction, persistent, secondaryAction, onSecondaryAction))

  fun error(message: String, description: String? = null, duration: Number? = null, id: Any? = null, dismissible: Boolean? = null, action: String? = null, onAction: (() -> Unit)? = null, persistent: Boolean? = null, secondaryAction: String? = null, onSecondaryAction: (() -> Unit)? = null) =
    BloomToaster.post(BloomToast("error", message, description, duration, id, dismissible, action, onAction, persistent, secondaryAction, onSecondaryAction))

  fun warning(message: String, description: String? = null, duration: Number? = null, id: Any? = null, dismissible: Boolean? = null, action: String? = null, onAction: (() -> Unit)? = null, persistent: Boolean? = null, secondaryAction: String? = null, onSecondaryAction: (() -> Unit)? = null) =
    BloomToaster.post(BloomToast("warning", message, description, duration, id, dismissible, action, onAction, persistent, secondaryAction, onSecondaryAction))

  fun info(message: String, description: String? = null, duration: Number? = null, id: Any? = null, dismissible: Boolean? = null, action: String? = null, onAction: (() -> Unit)? = null, persistent: Boolean? = null, secondaryAction: String? = null, onSecondaryAction: (() -> Unit)? = null) =
    BloomToaster.post(BloomToast("info", message, description, duration, id, dismissible, action, onAction, persistent, secondaryAction, onSecondaryAction))

  fun loading(message: String, description: String? = null, duration: Number? = null, id: Any? = null, dismissible: Boolean? = null, action: String? = null, onAction: (() -> Unit)? = null, persistent: Boolean? = null, secondaryAction: String? = null, onSecondaryAction: (() -> Unit)? = null) =
    BloomToaster.post(BloomToast("loading", message, description, duration, id, dismissible, action, onAction, persistent, secondaryAction, onSecondaryAction))

  /** `toast.dismiss(id)` takes the toast `id` off the screen, `toast.dismiss()` every toast. */
  fun dismiss(id: Any? = null) = BloomMain.post(Runnable { BloomToasts.dismiss(id) })
}

/** A toast on the stack: what it says, its kind, and how long it stays (`null`: until dismissed). */
class ToastEntry internal constructor(
  val id: Any,
  val title: String,
  val type: String?,
  val description: String?,
  val durationMs: Long?,
  // `dismissible: false`: no swipe takes it away.
  val dismissible: Boolean = true,
  val action: String? = null,
  val onAction: (() -> Unit)? = null,
  val secondaryAction: String? = null,
  val onSecondaryAction: (() -> Unit)? = null,
)

/** The toasts on screen, newest last (`toast-store.ts`). The host that draws ([hosts]' last, else the root's [BloomToastStack]) draws this one stack. */
object BloomToasts {
  val entries = mutableStateListOf<ToastEntry>()
  private var next = 0L

  /** The hosts whose screen is in front ([BloomToastHost]), in the order they came in front: the last one draws. */
  internal val hosts = mutableStateListOf<BloomToastHostState>()

  /** [host] came in front: it draws from now on, over every host that came before it. */
  internal fun enter(host: BloomToastHostState) {
    val entered = toastHostsEntered(hosts, host)
    hosts.clear()
    hosts.addAll(entered)
  }

  /** [host] is covered, or gone: the one that came in front before it draws again (the root's stack, with none). */
  internal fun leave(host: BloomToastHostState) {
    hosts.remove(host)
  }

  internal fun add(entry: (Any) -> ToastEntry, id: Any?): Any {
    val key: Any = id ?: synchronized(this) { ++next }
    val made = entry(key)
    val at = entries.indexOfFirst { it.id == key }
    if (at >= 0) entries[at] = made else entries.add(made)
    return key
  }

  /**
   * Puts [toast] on the stack: 3 s by default (`toastDefaults.duration`), a `loading` or `persistent` one until it
   * is dismissed or replaced; one with the `id` of a toast on screen replaces it.
   */
  fun show(toast: BloomToast) {
    add({ key ->
      val ms = when {
        toast.persistent == true -> null
        toast.duration != null -> toast.duration.toLong()
        toast.type == "loading" -> null
        else -> TOAST_DURATION_MS
      }
      ToastEntry(
        key, toast.title, toast.type, toast.description, ms, toast.dismissible != false, toast.action, toast.onAction,
        toast.secondaryAction, toast.onSecondaryAction,
      )
    }, toast.id)
  }

  /** Dismisses the toast `id`, or every toast. */
  fun dismiss(id: Any? = null) {
    if (id == null) entries.clear() else entries.removeAll { it.id == id }
  }
}

/** `toastDefaults.duration`. */
private const val TOAST_DURATION_MS = 3000L
/** `visibleToasts`, `gap`'s stacked offset (`stackGap`), `TOAST_MAX_ROW_WIDTH`, `MIN_STACK_SCALE_X`. */
private const val VISIBLE_TOASTS = 3
private val STACK_GAP = 8.dp
private val MAX_ROW_WIDTH = (400 + 16 * 2).dp
private const val MIN_STACK_SCALE_X = 0.8f

/**
 * Bloom's toaster ([BloomToaster.show] while it is composed): the toast stack, drawn over the content
 * beside it (the app's root): bottom-right, which on a phone
 * is the bottom edge, `max(inset + 8, 16)` above it, the row up to 432 wide with 16 at each side.
 */
@Composable @androidx.compose.ui.UiComposable
fun BloomToastStack(modifier: Modifier = Modifier) {
  // While it is drawn, it is the app's toaster: every `toast(…)` lands on this stack.
  androidx.compose.runtime.DisposableEffect(Unit) {
    val show: (BloomToast) -> Unit = BloomToasts::show
    BloomToaster.show = show
    onDispose { if (BloomToaster.show === show) BloomToaster.show = null }
  }
  // A host in front draws the stack in its place ([BloomToastHost]): the root draws nothing meanwhile.
  if (BloomToasts.hosts.isNotEmpty()) return
  WindowOverlayColors { WindowToasts(modifier) }
}

@Composable @androidx.compose.ui.UiComposable
private fun WindowToasts(modifier: Modifier) {
  val entries = BloomToasts.entries
  val shown = entries.takeLast(VISIBLE_TOASTS)
  // The rows bottom-right, the front one (the last) measured first: a collapsed stack shows the rows behind at its height, their
  // tops `stackGap` apart (`calculateToastVisibleHeight`), their content hidden. The height is handed over in the same pass, not
  // reported back for the next frame.
  Layout(
    content = {
      for ((index, entry) in shown.withIndex()) {
        key(entry.id) { ToastRow(entry, behind = shown.size - 1 - index) }
      }
    },
    modifier = modifier.fillMaxSize().windowInsetsPadding(WindowInsets.navigationBars).padding(bottom = 8.dp),
  ) { measurables, constraints ->
    val loose = constraints.copy(minWidth = 0, minHeight = 0)
    val front = measurables.lastOrNull()?.measure(loose)
    val frontHeight = front?.height?.coerceAtMost(constraints.maxHeight) ?: 0
    val behind = if (frontHeight > 0) loose.copy(minHeight = frontHeight, maxHeight = frontHeight) else loose
    val placeables = measurables.dropLast(1).map { it.measure(behind) } + listOfNotNull(front)
    val w = constraints.fillWidth(placeables.maxOfOrNull { it.width } ?: 0)
    val h = constraints.fillHeight(placeables.maxOfOrNull { it.height } ?: 0)
    layout(w, h) {
      for (placeable in placeables) placeable.place(w - placeable.width, h - placeable.height)
    }
  }
}

/**
 * A view that hosts the toasts (`.toastHost()`): what its bottom toolbars claim of its foot, by claimant ([claimBottomToolbar]), read
 * while it is laid out.
 */
@androidx.compose.runtime.Stable
class BloomToastHostState internal constructor() {
  private val claims = androidx.compose.runtime.mutableStateMapOf<Any, () -> Int>()

  /** [claimant] holds [room] px at the host's foot (a screen's bottom toolbar, from its top to the screen's foot), read at layout. */
  internal fun claim(claimant: Any, room: () -> Int) {
    claims[claimant] = room
  }

  internal fun release(claimant: Any) {
    claims.remove(claimant)
  }

  /**
   * The room claimed at the foot, the largest claim (the old kit's bottom edge: claims at one edge overlap, the tallest is what
   * the stack clears). Read in a layout block: a composer growing, or the keyboard it rides, moves the stack with no recomposition.
   */
  internal fun room(): Int = claims.values.maxOfOrNull { it() } ?: 0
}

/** The host around a view ([BloomToastHost]): a screen's chrome claims its bottom toolbar's room to it. */
val LocalBloomToastHost = androidx.compose.runtime.staticCompositionLocalOf<BloomToastHostState?> { null }

/** The stack's place in a host's layout ([BloomToastHost]). */
private object ToastHostSlot

/**
 * `.toastHost()`: [content] hosts the toasts raised while its screen is in front ([LocalBackInFront]); of the hosts in front, the one
 * that came in front last draws them. It lays the stack out itself, sized as [content] is (a pass-through for its parent): the rows
 * bottom-right, up to 432 wide, with their foot `windowEdgeGap(0, 8)` (16) above the room the screen inside claims for its bottom
 * toolbar, which already holds the system's insets; with none, `max(inset + 8, 16)` above its foot (the navigation bar's and the
 * keyboard's inset, none in a sheet, which sits above both).
 */
@Composable @androidx.compose.ui.UiComposable
fun BloomToastHost(modifier: Modifier = Modifier, content: @Composable () -> Unit) {
  val host = remember { BloomToastHostState() }
  val inFront = LocalBackInFront.current
  androidx.compose.runtime.DisposableEffect(host, inFront) {
    if (inFront) BloomToasts.enter(host)
    onDispose { BloomToasts.leave(host) }
  }
  val draws = drawingToastHost(BloomToasts.hosts) === host
  val inSheet = LocalSheetContent.current
  val system = WindowInsets.navigationBars.union(WindowInsets.ime)
  Layout(
    content = {
      androidx.compose.runtime.CompositionLocalProvider(LocalBloomToastHost provides host) {
        Box(propagateMinConstraints = true) { content() }
      }
      if (draws) ToastRows(BloomToasts.entries.takeLast(VISIBLE_TOASTS), Modifier.layoutId(ToastHostSlot))
    },
    modifier = modifier,
  ) { measurables, constraints ->
    val body = measurables.first { it.layoutId != ToastHostSlot }.measure(constraints)
    val rows = measurables.firstOrNull { it.layoutId == ToastHostSlot }
      ?.measure(androidx.compose.ui.unit.Constraints(maxWidth = body.width, maxHeight = body.height))
    layout(body.width, body.height) {
      body.place(0, 0)
      if (rows != null) {
        // Read as it is placed: the claim follows the bar (the keyboard rising under it) in the same frame, with no recomposition.
        val inset = if (inSheet) 0 else system.getBottom(this@Layout)
        val top = toastStackTop(body.height, rows.height, host.room(), inset, TOAST_EDGE_GAP.roundToPx(), TOAST_MIN_GAP.roundToPx())
        rows.place(body.width - rows.width, top)
      }
    }
  }
}

/**
 * A screen's bottom toolbar claims its room at the foot of the host around it ([BloomToastHostState.claim]) while it is drawn:
 * [room] read at layout, 0 while the bar is not shown.
 */
@Composable @androidx.compose.ui.UiComposable
internal fun ClaimToastHostRoom(room: () -> Int) {
  val host = LocalBloomToastHost.current ?: return
  val latest = androidx.compose.runtime.rememberUpdatedState(room)
  androidx.compose.runtime.DisposableEffect(host) {
    val claimant = Any()
    host.claim(claimant) { latest.value() }
    onDispose { host.release(claimant) }
  }
}

/** The rows over each other, the front one (the last) measured first ([BloomToastStack]'s rows, at their own size, for a host to place). */
@Composable @androidx.compose.ui.UiComposable
private fun ToastRows(shown: List<ToastEntry>, modifier: Modifier) {
  Layout(
    content = {
      for ((index, entry) in shown.withIndex()) {
        key(entry.id) { ToastRow(entry, behind = shown.size - 1 - index) }
      }
    },
    modifier = modifier,
  ) { measurables, constraints ->
    val loose = constraints.copy(minWidth = 0, minHeight = 0)
    val front = measurables.lastOrNull()?.measure(loose)
    val frontHeight = front?.height?.coerceAtMost(constraints.maxHeight) ?: 0
    val behind = if (frontHeight > 0) loose.copy(minHeight = frontHeight, maxHeight = frontHeight) else loose
    val placeables = measurables.dropLast(1).map { it.measure(behind) } + listOfNotNull(front)
    val w = placeables.maxOfOrNull { it.width } ?: 0
    val h = placeables.maxOfOrNull { it.height } ?: 0
    layout(w, h) {
      for (placeable in placeables) placeable.place(w - placeable.width, h - placeable.height)
    }
  }
}

/** The stack's foot above what holds the host's foot (`TOAST_EDGE_GAP`), and its least distance from it (`EDGE_GAP`, `windowEdgeGap`). */
private val TOAST_EDGE_GAP = 8.dp
private val TOAST_MIN_GAP = 16.dp

@Composable @androidx.compose.ui.UiComposable
private fun ToastRow(entry: ToastEntry, behind: Int) {
  val scope = rememberCoroutineScope()
  val density = LocalDensity.current
  // Enter: from 50 below, fading in, over 300 ms (`ENTERING_ANIMATION_DURATION`).
  val y = remember { Animatable(50f) }
  val alpha = remember { Animatable(0f) }
  val x = remember { Animatable(0f) }
  LaunchedEffect(Unit) {
    launch { y.animateTo(0f, tween(300)) }
    alpha.animateTo(1f, tween(300))
  }
  // Every toast runs its own timer, in front or behind (the engine pauses it only for hover, the
  // app in the background and an expanded stack); a replacement (`id`) starts it again.
  LaunchedEffect(entry) {
    val ms = entry.durationMs ?: return@LaunchedEffect
    delay(ms)
    launch { y.animateTo(50f, tween(200)) }
    alpha.animateTo(0f, tween(200))
    BloomToasts.dismiss(entry.id)
  }
  val lift = with(density) { (STACK_GAP * behind).toPx() }
  Box(
    Modifier
      .widthIn(max = MAX_ROW_WIDTH)
      .fillMaxWidth()
      .graphicsLayer {
        translationY = y.value * density.density - lift
        translationX = x.value
        // Narrower the further behind, against the row's own width (as it is drawn, not measured back into the composition).
        if (behind > 0 && size.width > 0f) scaleX = maxOf(MIN_STACK_SCALE_X, 1f - (STACK_GAP.toPx() * behind * 2) / size.width)
        this.alpha = alpha.value
      }
      .pointerInput(entry.id, entry.dismissible) {
        if (!entry.dismissible) return@pointerInput
        // Swipe to the left (`swipeToDismissDirection`): past a third of the row, it goes.
        detectHorizontalDragGestures(
          onDragEnd = {
            scope.launch {
              if (x.value < -size.width / 3f) {
                x.animateTo(-size.width.toFloat() * 1.2f, tween(200))
                BloomToasts.dismiss(entry.id)
              } else {
                x.animateTo(0f, tween(200))
              }
            }
          },
        ) { _, drag -> scope.launch { x.snapTo(minOf(0f, x.value + drag)) } }
      },
  ) {
    ToastCard(entry, contentVisible = behind == 0)
  }
}

/**
 * The card (`ToastContent`): the notification card at the toast's compact scale, radius 16 with a
 * 1 px outline, 12 above and below, 16 at the sides; a 28 status disc with the 20 glyph; the title
 * in `body-medium`, the description in `body-regular`.
 */
@Composable @androidx.compose.ui.UiComposable
private fun ToastCard(entry: ToastEntry, contentVisible: Boolean) {
  val p = BloomTheme.palette
  val shape = RoundedCornerShape(16.dp)
  // `resolveNotificationPaint`'s status discs (`resolveAccentColors(…, 'subtle')`).
  val (disc, accent) = when (entry.type) {
    "success" -> p.successSubtle to p.successText
    "error" -> p.errorSubtle to p.errorText
    "warning" -> p.warningSubtle to p.warningText
    "info" -> p.infoSubtle to p.infoText
    else -> p.muted to p.mutedForeground
  }
  val glyph = when (entry.type) {
    "success" -> Icons.checkboxCircleFill
    "error" -> Icons.errorWarningFill
    "warning" -> Icons.alertFill
    "info" -> Icons.informationFill
    else -> null
  }
  val sans = BloomFonts.sans()
  @Composable fun style(ramp: TextStyle, color: Color) =
    textStyleOf(ramp, TextUnit.Unspecified).copy(color = color, fontFamily = sans)
  Row(
    Modifier
      .padding(horizontal = 16.dp)
      .fillMaxWidth()
      .then(if (contentVisible) Modifier else Modifier.fillMaxHeight())
      .bloomMaterial(shape, p.card)
      .border(1.dp, p.input, shape)
      .padding(start = 16.dp, end = 16.dp, top = 12.dp, bottom = 12.dp)
      .semantics { liveRegion = LiveRegionMode.Polite },
    horizontalArrangement = Arrangement.spacedBy(12.dp),
    verticalAlignment = if (entry.description == null) Alignment.CenterVertically else Alignment.Top,
  ) {
    if (!contentVisible) return@Row
    if (entry.type == "loading" || glyph != null) {
      Box(Modifier.size(28.dp).clip(CircleShape).bloomMaterial(CircleShape, disc), contentAlignment = Alignment.Center) {
        if (entry.type == "loading") BloomSpinner(20.dp, accent) else Icon(glyph!!, IconSize.md, accent)
      }
    }
    Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(4.dp)) {
      BasicText(entry.title, style = style(Font.bodyMedium, p.foreground))
      if (entry.description != null) BasicText(entry.description, style = style(Font.bodyRegular, p.mutedForeground))
      // Two answers under the description, 10 below it (the column's 4 and 6 more).
      if (entry.secondaryAction != null && entry.description != null) ToastAnswers(entry, Modifier.padding(top = 6.dp))
    }
    if (entry.secondaryAction != null) {
      // Two answers with no description: a row after the title.
      if (entry.description == null) ToastAnswers(entry, Modifier)
    } else if (entry.action != null) {
      // The action: Bloom's Button, plain and compact in the accent (ADR 0015); it runs and the toast goes.
      Button(
        entry.action,
        onPress = {
          entry.onAction?.invoke()
          BloomToasts.dismiss(entry.id)
        },
        size = ButtonSize.compact,
        style = ButtonStyle.plain,
        tint = Tone.primary,
      )
    }
  }
}

/**
 * A toast's two answers (`secondaryAction:` beside `action:`, the old kit's `cancel` and `action`): Bloom's Button, compact, the quieter
 * one first (subtle, neutral), then the first (solid, in the accent), 8 apart, wrapping when the card is narrow. Each runs and the toast
 * goes.
 */
@OptIn(androidx.compose.foundation.layout.ExperimentalLayoutApi::class)
@Composable @androidx.compose.ui.UiComposable
private fun ToastAnswers(entry: ToastEntry, modifier: Modifier) {
  androidx.compose.foundation.layout.FlowRow(
    modifier,
    horizontalArrangement = Arrangement.spacedBy(8.dp),
    verticalArrangement = Arrangement.spacedBy(8.dp),
  ) {
    val secondary = entry.secondaryAction ?: return@FlowRow
    Button(
      secondary,
      onPress = {
        entry.onSecondaryAction?.invoke()
        BloomToasts.dismiss(entry.id)
      },
      size = ButtonSize.compact,
      style = ButtonStyle.subtle,
      tint = Tone.neutral,
    )
    if (entry.action != null) {
      Button(
        entry.action,
        onPress = {
          entry.onAction?.invoke()
          BloomToasts.dismiss(entry.id)
        },
        size = ButtonSize.compact,
        style = ButtonStyle.solid,
        tint = Tone.accent,
      )
    }
  }
}

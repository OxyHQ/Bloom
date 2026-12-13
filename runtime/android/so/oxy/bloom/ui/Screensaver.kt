package so.oxy.bloom.ui

// The app's screensaver on Android (`docs/screensaver.mdx`).
//
// - **The in-app host** ([BloomScreensaverHost]): the generated `MainActivity` draws it around the app's root when bloom.json declares
//   `app.screensaver`. After the app's idle (lengthened by the person's accessibility timeout) with no input while the app is in front and
//   no keep-awake hold, it draws the app's `Screensaver` full screen in a window of its own over every other (a sheet, a dialog), the
//   system bars hidden. The app's tree stays composed under it: its focus, scroll, route and state as they were; its media as it was.
// - **Input** ([BloomInput]): every key, touch, pointer and wheel of the app's windows comes here first (the activity's `dispatch…`, and
//   each presentation window's, [PresentationWindow]). The input that wakes the screensaver is swallowed, its up and its moves too.
// - **Keep awake** ([BloomKeepAwake], `.keepAwake()`, a playing [Video]): while one is held the idle never starts and the screen stays on
//   (`View.keepScreenOn`, the window's `FLAG_KEEP_SCREEN_ON`). The window's own flag, set by anything else, pauses the idle too.
// - **The system's host** ([BloomDreamService]): with `system: true` the app's `Screensaver` is also an Android dream, which Android TV
//   lists among its screensavers and a phone or tablet shows while it charges or is docked. The system owns its timeout and its waking.

import android.app.Activity
import android.os.Build
import android.os.SystemClock
import android.service.dreams.DreamService
import android.view.InputDevice
import android.view.KeyEvent
import android.view.MotionEvent
import android.view.View
import android.view.Window
import android.view.WindowManager
import android.view.accessibility.AccessibilityManager
import androidx.activity.OnBackPressedDispatcher
import androidx.activity.OnBackPressedDispatcherOwner
import androidx.activity.setViewTreeOnBackPressedDispatcherOwner
import androidx.compose.animation.core.LinearEasing
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.rememberInfiniteTransition
import androidx.compose.animation.core.tween
import androidx.compose.foundation.background
import androidx.compose.foundation.focusGroup
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.Modifier
import androidx.compose.ui.composed
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.focus.onFocusChanged
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.platform.ComposeView
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalView
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import androidx.core.view.WindowInsetsControllerCompat
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleOwner
import androidx.lifecycle.LifecycleRegistry
import androidx.lifecycle.ViewModelStore
import androidx.lifecycle.ViewModelStoreOwner
import androidx.lifecycle.compose.LocalLifecycleOwner
import androidx.lifecycle.repeatOnLifecycle
import androidx.lifecycle.setViewTreeLifecycleOwner
import androidx.lifecycle.setViewTreeViewModelStoreOwner
import androidx.savedstate.SavedStateRegistry
import androidx.savedstate.SavedStateRegistryController
import androidx.savedstate.SavedStateRegistryOwner
import androidx.savedstate.setViewTreeSavedStateRegistryOwner
import java.util.WeakHashMap
import kotlinx.coroutines.channels.Channel
import kotlinx.coroutines.withTimeoutOrNull

/** Inside a screensaver, who draws it (`"app"`, `"system"`): `@Environment(\.screensaver)`'s host. None anywhere else. */
val LocalScreensaver = staticCompositionLocalOf<String?> { null }

/** `@Environment(\.screensaver)`: the host drawing the screensaver the view is in, or none outside one. */
val Environment.screensaver: String?
  @Composable get() = LocalScreensaver.current

/** The app's screensaver: its clock, whether it shows, and the keep-awake holds. Main thread. */
object BloomScreensaver {
  internal val clock = ScreensaverIdle(ScreensaverSpec.idle * 1000L)

  /** The in-app hosts composed now: without one, input only counts and nothing shows. */
  internal var hosts = 0

  /** Whether it shows now: the host draws its window while this is true. */
  var showing by mutableStateOf(false)
    private set

  /** The keep-awake holds drawn now, in every window. */
  private var holds by mutableIntStateOf(0)

  /** The holds of each view (each composition's root), whose `keepScreenOn` they set. */
  private val viewHolds = WeakHashMap<View, Int>()

  /** Wakes the host's clock: the screensaver went away, or the last hold went. */
  private val nudges = Channel<Unit>(Channel.CONFLATED)

  /** Where a hovering pointer last was: a hover that did not move (one a new window brings) is no input. */
  private var hoverX = Float.NaN
  private var hoverY = Float.NaN

  /** The person's choice (`ScreensaverSettings`), null until read from the app's store: on where they made none. Compose state. */
  private val chosen = mutableStateOf<Boolean?>(null)
  private val listeners = java.util.concurrent.CopyOnWriteArrayList<() -> Unit>()
  private val context: android.content.Context? get() = runCatching { so.oxy.bloom.std.BloomPlatform.context }.getOrNull()

  /** Whether the app's own screensaver may show (`ScreensaverSettings.shared.isEnabled`), kept for the app on the device. */
  val enabled: Boolean
    get() {
      if (chosen.value == null) {
        chosen.value = context?.getSharedPreferences(STORE, android.content.Context.MODE_PRIVATE)?.getBoolean(ENABLED, true) ?: true
      }
      return chosen.value ?: true
    }

  /** The in-app screensaver on or off, kept for the next launch; off while it shows takes it away. The system's dream is the system's. */
  fun setEnabled(next: Boolean) {
    if (next == enabled) return
    chosen.value = next
    context?.getSharedPreferences(STORE, android.content.Context.MODE_PRIVATE)?.edit()?.putBoolean(ENABLED, next)?.apply()
    // Off while it shows takes it away; on again, the idle counts from now.
    if (!next && showing) showing = false
    if (next) clock.activity(SystemClock.uptimeMillis()) else clock.wake(SystemClock.uptimeMillis())
    nudges.trySend(Unit)
    for (listener in listeners) listener()
  }

  /** Calls [onChange] each time [enabled] changes; returns the call that stops it. */
  fun observe(onChange: () -> Unit): () -> Unit {
    listeners.add(onChange)
    return { listeners.remove(onChange) }
  }

  /** Whether a keep-awake hold is held now. */
  val keptAwake: Boolean get() = holds > 0

  /** A key of any of the app's windows: whether it is swallowed (it woke the screensaver, or is the rest of the key that did). */
  fun input(event: KeyEvent): Boolean {
    // The volume keys are the system's (the sound, the TV's own): they neither wake it nor count.
    if (event.keyCode in SYSTEM_KEYS) return false
    val kind = keyKind(event)
    return input(kind, event.keyCode)
  }

  /** A touch, a pointer, a wheel or a controller's stick of any of the app's windows: whether it is swallowed. */
  fun input(event: MotionEvent): Boolean {
    val kind = when (event.actionMasked) {
      MotionEvent.ACTION_DOWN -> IdleInput.pressDown
      MotionEvent.ACTION_HOVER_MOVE -> {
        val still = event.x == hoverX && event.y == hoverY
        hoverX = event.x
        hoverY = event.y
        if (still) return false
        IdleInput.hover
      }
      // A window coming under a still pointer gives it an enter and the one it left an exit: no input.
      MotionEvent.ACTION_HOVER_ENTER, MotionEvent.ACTION_HOVER_EXIT -> return false
      MotionEvent.ACTION_SCROLL -> IdleInput.hover
      else -> if (event.isFromSource(InputDevice.SOURCE_CLASS_JOYSTICK)) IdleInput.hover else IdleInput.press
    }
    return input(kind, 0)
  }

  private fun input(kind: IdleInput, code: Int): Boolean {
    val swallowed = clock.input(kind, code, SystemClock.uptimeMillis())
    if (showing && !clock.showing) {
      showing = false
      nudges.trySend(Unit)
    }
    return swallowed
  }

  /**
   * Back while it shows (its window's back dispatcher: on Android 13+ with predictive back, Back is no key the window's callback sees).
   * It wakes it as any key, and the dialog's callback has taken it: the app does not go back.
   */
  internal fun wakeByBack() {
    if (!showing) return
    clock.wake(SystemClock.uptimeMillis())
    showing = false
    nudges.trySend(Unit)
  }

  /** Shows it now: the TV's exit dialog's Screensaver, and a development build's `adb` intent ([debugIntent], docs/screensaver.mdx). */
  fun show() {
    if (hosts == 0) return
    clock.show()
    showing = true
  }

  /** The screensaver's own window while it shows: a directional key is offered to its screen first ([BloomInput]). */
  internal var window: Window? = null

  /**
   * A key of [window]: offered to the screensaver's own screen first ([deliver], its window's views) when it is a directional key (up, down, left, right) while
   * it shows (an `.onMoveCommand` there browses it), or the rest of one it took. Whether the screen took it; any other key is [input]'s.
   */
  internal fun browse(window: Window, event: KeyEvent, deliver: (KeyEvent) -> Boolean): Boolean {
    if (window !== this.window) return false
    val kind = keyKind(event)
    val directional = event.hasNoModifiers() && event.keyCode in DIRECTIONS
    if (!clock.offers(kind, event.keyCode, directional)) return false
    val taken = deliver(event)
    // The up of a key it took is its own, whatever its screen does with it.
    if (taken || kind == IdleInput.keyUp) clock.took(kind, event.keyCode)
    return taken || kind == IdleInput.keyUp
  }

  /**
   * A development build's intent that shows it now (`--ez bloom.screensaver true`): a debuggable build, or one installed as `<id>.dev`
   * (`bloom run android`'s, which runs at full speed and is not debuggable). Any other intent, or a store build, is not its.
   */
  fun debugIntent(context: android.content.Context, intent: android.content.Intent?) {
    if (intent?.getBooleanExtra(DEBUG_EXTRA, false) != true) return
    if (so.oxy.bloom.std.bloomDevelopment || context.packageName.endsWith(".dev")) show()
  }

  /** A hold [on] [view] (`.keepAwake()`, a playing video), or let go: the screen stays on and the idle waits while any is held. */
  internal fun hold(view: View, on: Boolean) {
    val count = (viewHolds[view] ?: 0) + if (on) 1 else -1
    if (count > 0) viewHolds[view] = count else viewHolds.remove(view)
    view.keepScreenOn = count > 0
    holds = (holds + if (on) 1 else -1).coerceAtLeast(0)
    // The idle counts again from the moment the last hold goes: a video that ends does not hand straight over to the screensaver.
    if (holds == 0) {
      clock.activity(SystemClock.uptimeMillis())
      nudges.trySend(Unit)
    }
  }

  /** The host's clock while the app is in front: shows the screensaver once the idle has passed with nothing held. */
  internal suspend fun run(idleMs: Long, window: () -> Window?) {
    clock.idleMs = idleMs
    clock.enter(SystemClock.uptimeMillis())
    try {
      while (true) {
        val flags = window()?.attributes?.flags ?: 0
        // Turned off (`ScreensaverSettings`) counts as held: the idle never passes until it is on again.
        val held = !enabled || holds > 0 || flags and WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON != 0
        val wait = clock.tick(SystemClock.uptimeMillis(), held)
        if (clock.showing) showing = true
        // A wait of none is a show: the next nudge (the wake) starts the count again.
        withTimeoutOrNull(if (wait == 0L) Long.MAX_VALUE else wait) { nudges.receive() }
      }
    } finally {
      clock.leave()
    }
  }

  /** A key as the clock reads it: down (a new press), a repeat of one held, or up. */
  private fun keyKind(event: KeyEvent): IdleInput = when {
    event.action == KeyEvent.ACTION_UP -> IdleInput.keyUp
    event.repeatCount > 0 -> IdleInput.keyRepeat
    else -> IdleInput.keyDown
  }

  private const val DEBUG_EXTRA = "bloom.screensaver"
  private const val STORE = "bloom.screensaver"
  private const val ENABLED = "enabled"
  private val DIRECTIONS = setOf(
    KeyEvent.KEYCODE_DPAD_UP, KeyEvent.KEYCODE_DPAD_DOWN, KeyEvent.KEYCODE_DPAD_LEFT, KeyEvent.KEYCODE_DPAD_RIGHT,
  )
  private val SYSTEM_KEYS = setOf(KeyEvent.KEYCODE_VOLUME_UP, KeyEvent.KEYCODE_VOLUME_DOWN, KeyEvent.KEYCODE_VOLUME_MUTE)
}

/**
 * The app's input, before anything of the app sees it: the generated `MainActivity` hands it every key and motion, and each window Bloom
 * presents (a sheet, a dialog, the screensaver's own) every one of its own ([observe]). The screensaver takes what wakes it; a key then goes
 * to the D-pad's focus start, the volume keys' sound and the app's `.keyboardShortcut`s.
 */
object BloomInput {
  /** A key of the activity's window: whether it is used (swallowed, or a shortcut pressed). */
  fun key(activity: Activity, event: KeyEvent): Boolean {
    if (BloomScreensaver.input(event)) return true
    BloomFocusStart.saw(event)
    BloomAudio.volumeKey(event)
    return BloomShortcuts.dispatch(activity, event)
  }

  /** A touch, pointer or wheel of the activity's window: whether it is swallowed. */
  fun motion(event: MotionEvent): Boolean = BloomScreensaver.input(event)

  /** Feeds every input of [window] (a presentation's) to the screensaver first. Once per window. */
  fun observe(window: Window) {
    val callback = window.callback ?: return
    if (callback is ObservedWindow) return
    window.callback = ObservedWindow(window, callback)
  }

  private class ObservedWindow(private val window: Window, private val inner: Window.Callback) : Window.Callback by inner {
    // In the screensaver's own window a directional key goes to its screen first; a key it leaves wakes it.
    override fun dispatchKeyEvent(event: KeyEvent): Boolean =
      BloomScreensaver.browse(window, event, inner::dispatchKeyEvent) ||
        BloomScreensaver.input(event) ||
        inner.dispatchKeyEvent(event)

    override fun dispatchTouchEvent(event: MotionEvent): Boolean =
      BloomScreensaver.input(event) || inner.dispatchTouchEvent(event)

    override fun dispatchGenericMotionEvent(event: MotionEvent): Boolean =
      BloomScreensaver.input(event) || inner.dispatchGenericMotionEvent(event)

    override fun dispatchTrackballEvent(event: MotionEvent): Boolean =
      BloomScreensaver.input(event) || inner.dispatchTrackballEvent(event)
  }
}

/**
 * The in-app host (the generated `MainActivity` draws it around the app's root): [content] as it is, and over it, once [idleSeconds] have
 * passed with no input while the app is in front and nothing keeps it awake, [screensaver] in a window of its own, until any input.
 * The person's accessibility timeout (Android's "time to take action") lengthens the idle. [formFactor] (`"phone"`, `"tablet"`) is the
 * one of the build's two it runs on (`app.screensaver.on`), told apart by the screen's smallest width (600 dp and over is a tablet);
 * null, both.
 */
@Composable @androidx.compose.ui.UiComposable
fun BloomScreensaverHost(
  idleSeconds: Int,
  formFactor: String? = null,
  screensaver: @Composable () -> Unit,
  content: @Composable () -> Unit,
) {
  content()
  val tablet = androidx.compose.ui.platform.LocalConfiguration.current.smallestScreenWidthDp >= 600
  if (formFactor != null && (formFactor == "tablet") != tablet) return
  DisposableEffect(Unit) {
    BloomScreensaver.hosts++
    onDispose { BloomScreensaver.hosts-- }
  }
  val context = LocalContext.current
  val lifecycle = LocalLifecycleOwner.current.lifecycle
  LaunchedEffect(idleSeconds, lifecycle, context) {
    val activity = context.activity()
    lifecycle.repeatOnLifecycle(Lifecycle.State.RESUMED) {
      BloomScreensaver.run(recommendedIdle(context, idleSeconds * 1000L)) { activity?.window }
    }
  }
  if (BloomScreensaver.showing) ScreensaverWindow(screensaver)
}

/** [idleMs] as the person's accessibility settings lengthen a timeout of controls and text (Android 10+). */
private fun recommendedIdle(context: android.content.Context, idleMs: Long): Long {
  if (Build.VERSION.SDK_INT < Build.VERSION_CODES.Q) return idleMs
  val manager = context.getSystemService(AccessibilityManager::class.java) ?: return idleMs
  val flags = AccessibilityManager.FLAG_CONTENT_CONTROLS or AccessibilityManager.FLAG_CONTENT_TEXT
  return maxOf(idleMs, manager.getRecommendedTimeoutMillis(idleMs.coerceAtMost(Int.MAX_VALUE.toLong()).toInt(), flags).toLong())
}

/** The screensaver's own window, over every other of the app's: full screen, the page's colour, no dim, no system bars. */
@Composable @androidx.compose.ui.UiComposable
private fun ScreensaverWindow(screensaver: @Composable () -> Unit) {
  Dialog(
    // Back reaches its window as the platform's back (predictive back hands it to the window's back dispatcher, never as a key): it
    // wakes it there, and the dialog's own callback has taken it, so the app does not go back.
    onDismissRequest = { BloomScreensaver.wakeByBack() },
    properties = DialogProperties(
      dismissOnBackPress = true,
      dismissOnClickOutside = false,
      usePlatformDefaultWidth = false,
      decorFitsSystemWindows = false,
    ),
  ) {
    val window = presentationWindow(lightBars = !LocalDark.current)
    val view = LocalView.current
    DisposableEffect(window, view) {
      if (window != null) {
        window.setDimAmount(0f)
        WindowCompat.getInsetsController(window, view).apply {
          systemBarsBehavior = WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE
          hide(WindowInsetsCompat.Type.systemBars())
        }
      }
      onDispose {}
    }
    DisposableEffect(window) {
      BloomScreensaver.window = window
      onDispose { if (BloomScreensaver.window === window) BloomScreensaver.window = null }
    }
    // Its focus starts inside it (its `.defaultFocus()` view, else its first focusable one), so a directional key reaches an
    // `.onMoveCommand` there; the app's own focus stays where it was, in the window under it.
    val start = remember { FocusRequester() }
    val focus = androidx.compose.ui.platform.LocalFocusManager.current
    val inside = remember { booleanArrayOf(false) }
    LaunchedEffect(start) { enterScreensaver(start, focus) { inside[0] } }
    CompositionLocalProvider(LocalScreensaver provides "app") {
      Box(
        Modifier.fillMaxSize().background(Colors.page)
          .onFocusChanged { inside[0] = it.hasFocus }
          .focusRequester(start)
          .focusGroup(),
      ) { screensaver() }
    }
  }
}

/**
 * Takes the focus into the screensaver's views: the first frames lay them out and give the window its focus, so a request before that
 * finds nothing to focus and fails without a word (a directional key then woke the screensaver instead of reaching its `.onMoveCommand`).
 * Each frame, until the focus is [inside] or [START_FRAMES] have passed: the group's request (its `.defaultFocus()` view, else its first
 * focusable one), else the window's first focusable view.
 */
internal suspend fun enterScreensaver(
  start: FocusRequester,
  focus: androidx.compose.ui.focus.FocusManager,
  inside: () -> Boolean,
) {
  repeat(START_FRAMES) {
    androidx.compose.runtime.withFrameNanos {}
    if (inside()) return
    val requested = runCatching { start.requestFocus() }.getOrDefault(false)
    if (!requested) runCatching { focus.moveFocus(androidx.compose.ui.focus.FocusDirection.Next) }
  }
}

/** How many frames the screensaver's focus is tried for as it shows (about half a second). */
private const val START_FRAMES = 30

/** A keep-awake hold while [on] and drawn: the screen stays on and the screensaver waits (`.keepAwake()`, a playing video). */
@Composable @androidx.compose.ui.UiComposable
fun BloomKeepAwake(on: Boolean) {
  if (!on) return
  val view = LocalView.current
  DisposableEffect(view) {
    BloomScreensaver.hold(view, true)
    onDispose { BloomScreensaver.hold(view, false) }
  }
}

/** `.keepAwake(value)`: while the view is drawn and [value] holds, the screen stays on and the screensaver waits. */
fun Modifier.bloomKeepAwake(value: Boolean = true): Modifier = composed {
  BloomKeepAwake(value)
  Modifier
}

/**
 * `.burnInDrift()`: the view moves a few points along a slow closed path ([burnInDrift], `ScreensaverSpec`: its reach, one loop), drawn
 * in its layer, so a picture that stays on a screen for hours never marks it and nothing around it moves.
 */
fun Modifier.bloomBurnInDrift(): Modifier = composed {
  val period = ScreensaverSpec.driftPeriod * 1000
  val loop = rememberInfiniteTransition(label = "burnInDrift")
  val progress by loop.animateFloat(
    initialValue = 0f,
    targetValue = 1f,
    animationSpec = infiniteRepeatable(tween(period, easing = LinearEasing)),
    label = "burnInDrift",
  )
  val reach = with(LocalDensity.current) { ScreensaverSpec.driftAmplitude.toPx() }
  graphicsLayer {
    val (x, y) = burnInDrift((progress * period).toLong(), period.toLong())
    translationX = x * reach
    translationY = y * reach
  }
}

/**
 * The system's host (`system: true`): the app's screensaver as an Android dream. The generated `ScreensaverDream` gives [Screensaver] (the
 * app's view in its theme, the TV host on a TV); this gives its window what Compose needs (a lifecycle, saved state, a view-model store
 * and a back dispatcher) and draws it full screen, not interactive: any input ends the dream, as the system decides.
 */
abstract class BloomDreamService :
  DreamService(), LifecycleOwner, SavedStateRegistryOwner, ViewModelStoreOwner, OnBackPressedDispatcherOwner {
  private val registry = LifecycleRegistry(this)
  private val saved = SavedStateRegistryController.create(this)
  private val store = ViewModelStore()
  private val back = OnBackPressedDispatcher()

  override val lifecycle: Lifecycle get() = registry
  override val savedStateRegistry: SavedStateRegistry get() = saved.savedStateRegistry
  override val viewModelStore: ViewModelStore get() = store
  override val onBackPressedDispatcher: OnBackPressedDispatcher get() = back

  /** The app's screensaver, in its theme. */
  @Composable
  protected abstract fun Screensaver()

  override fun onCreate() {
    super.onCreate()
    saved.performRestore(null)
    registry.handleLifecycleEvent(Lifecycle.Event.ON_CREATE)
  }

  override fun onAttachedToWindow() {
    super.onAttachedToWindow()
    isInteractive = false
    isFullscreen = true
    isScreenBright = true
    val decor = window.decorView
    decor.setViewTreeLifecycleOwner(this)
    decor.setViewTreeSavedStateRegistryOwner(this)
    decor.setViewTreeViewModelStoreOwner(this)
    decor.setViewTreeOnBackPressedDispatcherOwner(this)
    setContentView(
      ComposeView(this).apply {
        setContent { CompositionLocalProvider(LocalScreensaver provides "system") { Screensaver() } }
      },
    )
  }

  override fun onDreamingStarted() {
    super.onDreamingStarted()
    registry.handleLifecycleEvent(Lifecycle.Event.ON_START)
    registry.handleLifecycleEvent(Lifecycle.Event.ON_RESUME)
  }

  override fun onDreamingStopped() {
    registry.handleLifecycleEvent(Lifecycle.Event.ON_PAUSE)
    registry.handleLifecycleEvent(Lifecycle.Event.ON_STOP)
    super.onDreamingStopped()
  }

  override fun onDetachedFromWindow() {
    registry.handleLifecycleEvent(Lifecycle.Event.ON_DESTROY)
    store.clear()
    super.onDetachedFromWindow()
  }
}

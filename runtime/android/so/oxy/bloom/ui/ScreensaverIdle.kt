package so.oxy.bloom.ui

// The in-app screensaver's clock and its input rules (`docs/screensaver.mdx`), with no Android in it: `Screensaver.kt` feeds it every key,
// touch, pointer and wheel the app's windows see, and asks it when to show. Held by `tests/jvm/ScreensaverIdleConformance.kt`.

/** One input the app's windows saw, as the screensaver reads it. */
enum class IdleInput {
  /** A key went down: a new press of it, never the rest of one before. */
  keyDown,

  /** A key held down repeats. */
  keyRepeat,

  /** A key came up. */
  keyUp,

  /** A finger, a stylus or a mouse button went down: a press starts. */
  pressDown,

  /** The rest of a press: it moved, came up or was cancelled. */
  press,

  /** A pointer that hovers (a mouse, a stylus over the screen) moved, or a wheel turned. */
  hover,
}

/**
 * The screensaver's state: whether it shows, how long the app has had no input, and what of the input that woke it is still to swallow.
 *
 * - **Idle:** [idleMs] without input while the app is in front ([enter], [leave]) and no keep-awake hold (`held` in [tick]) shows it.
 *   A hold counts as input: when the last one goes the idle starts again from then.
 * - **Waking:** any input while it shows takes it away and is swallowed ([input] returns true), and so is the rest of that input: the
 *   key's repeats and its up, the press's moves and its up. The app sees nothing of it, and is where it was.
 * - **Browsing:** a directional key (up, down, left, right) while it shows is offered to the screensaver first ([offers]): one its screen takes (an
 *   `.onMoveCommand` where its focus is) is its own, with its up ([took]), and wakes nothing; one it leaves wakes it as any key.
 */
class ScreensaverIdle(var idleMs: Long) {
  /** Whether the screensaver shows now. */
  var showing: Boolean = false
    private set

  /** Whether the app is in front (the host's lifecycle is resumed): the idle counts only then. */
  var inFront: Boolean = false
    private set

  private var lastInput = 0L

  /** The keys whose down woke it: their repeats and their up are swallowed too. */
  private val wakingKeys = HashSet<Int>()

  /** The keys the screensaver's own screen took: their repeats and their up are its too. */
  private val browsingKeys = HashSet<Int>()

  /** The press that woke it: its moves and its up are swallowed, until the next press starts. */
  private var wakingPress = false

  /** The app came to the front: the idle counts from [now]. */
  fun enter(now: Long) {
    inFront = true
    lastInput = now
  }

  /** The app left the front: nothing counts until it comes back. A screensaver showing stays, as the app is left. */
  fun leave() {
    inFront = false
  }

  /** Input of [kind] (a key's [code] for a key, else any) at [now]: whether it is swallowed, never reaching the app. */
  fun input(kind: IdleInput, code: Int, now: Long): Boolean {
    lastInput = now
    if (showing) {
      showing = false
      when (kind) {
        IdleInput.keyDown, IdleInput.keyRepeat -> wakingKeys += code
        IdleInput.pressDown, IdleInput.press -> wakingPress = true
        IdleInput.keyUp, IdleInput.hover -> {}
      }
      return true
    }
    return when (kind) {
      // A new press is the app's, though the waking key's up never came (its window went away with it, and the up with the window).
      IdleInput.keyDown -> {
        wakingKeys.remove(code)
        false
      }
      IdleInput.keyRepeat -> code in wakingKeys
      IdleInput.keyUp -> wakingKeys.remove(code)
      IdleInput.pressDown -> {
        wakingPress = false
        false
      }
      IdleInput.press -> wakingPress
      IdleInput.hover -> false
    }
  }

  /**
   * The clock at [now], [held] while a keep-awake hold is held: whether the screensaver should show now ([showing] becomes true), else
   * how long until it may (`Long.MAX_VALUE` while nothing counts).
   */
  fun tick(now: Long, held: Boolean): Long {
    if (showing) return Long.MAX_VALUE
    if (!inFront) return Long.MAX_VALUE
    if (held) {
      lastInput = now
      return idleMs
    }
    val left = idleMs - (now - lastInput)
    if (left > 0) return left
    showing = true
    return 0
  }

  /**
   * Whether a key of [kind] ([code]; [directional] for an up, down, left or right key) goes to the screensaver's own screen before anything else:
   * a directional key going down while it shows, and the repeats and the up of a key its screen took (a new press of it is new).
   */
  fun offers(kind: IdleInput, code: Int, directional: Boolean): Boolean = when (kind) {
    IdleInput.keyDown -> {
      browsingKeys.remove(code)
      showing && directional
    }
    IdleInput.keyRepeat -> code in browsingKeys
    IdleInput.keyUp -> code in browsingKeys
    else -> false
  }

  /** The screensaver's screen took a key it was offered: it stays, and the key's repeats and up are its own. */
  fun took(kind: IdleInput, code: Int) {
    if (kind == IdleInput.keyUp) browsingKeys.remove(code) else browsingKeys += code
  }

  /** Something that counts as input without being one (the last keep-awake hold let go): the idle counts from [now]. Never wakes it. */
  fun activity(now: Long) {
    if (!showing) lastInput = now
  }

  /** Shows it now, whatever the clock says (a development build's `adb` intent). */
  fun show() {
    showing = true
  }

  /** Takes it away with no input to swallow (the host left), and counts the idle from [now]. */
  fun wake(now: Long) {
    showing = false
    lastInput = now
  }
}

/**
 * `.burnInDrift()`'s offset at [elapsedMs] into the loop, as a share of its reach: a figure eight through the view's own place, `x` the
 * reach's sine and `y` half of it at twice the pace, one loop each [periodMs]. The web's `bl-burn-in-drift` keyframes and iOS draw the same path.
 */
fun burnInDrift(elapsedMs: Long, periodMs: Long): Pair<Float, Float> {
  val turn = (elapsedMs % periodMs).toDouble() / periodMs * 2 * Math.PI
  return Pair(kotlin.math.sin(turn).toFloat(), (kotlin.math.sin(2 * turn) / 2).toFloat())
}

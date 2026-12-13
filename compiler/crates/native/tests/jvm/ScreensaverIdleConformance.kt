// The in-app screensaver's clock and input rules on Kotlin (runtime/android/so/oxy/bloom/ui/ScreensaverIdle.kt, no Android), held to what
// docs/screensaver.mdx says and the web's host does (screensaver.test.ts): it shows after the idle with no input while the app is in
// front and nothing holds it awake; a hold counts as input; the input that wakes it is swallowed with the rest of its key or press; and
// `.burnInDrift()`'s path is a closed figure eight through the view's own place. Run by scripts/screensaver-idle-conformance.sh.
import so.oxy.bloom.ui.IdleInput
import so.oxy.bloom.ui.ScreensaverIdle
import so.oxy.bloom.ui.burnInDrift
import kotlin.system.exitProcess

private var failures = 0

private fun expect(what: String, got: Any?, wanted: Any?) {
  if (got != wanted) {
    failures++
    println("FAIL $what: $got, wanted $wanted")
  }
}

private const val IDLE = 60_000L
private const val ENTER = 13
private const val BACK = 4

fun main() {
  // Nothing counts before the app is in front.
  val clock = ScreensaverIdle(IDLE)
  expect("not in front", clock.tick(1_000_000, held = false), Long.MAX_VALUE)
  clock.enter(0)
  expect("the wait until the idle", clock.tick(1_000, held = false), IDLE - 1_000)
  // Input counts: the idle starts again from it.
  expect("input before the idle is the app's", clock.input(IdleInput.keyDown, ENTER, 50_000), false)
  expect("its up is the app's", clock.input(IdleInput.keyUp, ENTER, 50_100), false)
  expect("the wait from the last input", clock.tick(100_000, held = false), IDLE - (100_000 - 50_100))
  // The idle passed: it shows.
  expect("it shows", clock.tick(110_100, held = false), 0L)
  expect("showing", clock.showing, true)
  expect("nothing to wait for while it shows", clock.tick(200_000, held = false), Long.MAX_VALUE)
  // The key that wakes it is swallowed, its repeats and its up too; the next key is the app's.
  expect("the waking key", clock.input(IdleInput.keyDown, ENTER, 200_000), true)
  expect("woken", clock.showing, false)
  expect("its repeat", clock.input(IdleInput.keyRepeat, ENTER, 200_050), true)
  expect("its up", clock.input(IdleInput.keyUp, ENTER, 200_100), true)
  expect("another key's up is the app's", clock.input(IdleInput.keyUp, BACK, 200_150), false)
  expect("the next down", clock.input(IdleInput.keyDown, ENTER, 200_200), false)
  expect("the next up", clock.input(IdleInput.keyUp, ENTER, 200_300), false)
  // A press that wakes it: its moves and its up are swallowed, the next press is the app's.
  expect("idle again", clock.tick(200_300 + IDLE, held = false), 0L)
  expect("the waking press", clock.input(IdleInput.pressDown, 0, 300_000), true)
  expect("its move", clock.input(IdleInput.press, 0, 300_010), true)
  expect("its up", clock.input(IdleInput.press, 0, 300_020), true)
  expect("the next press", clock.input(IdleInput.pressDown, 0, 300_500), false)
  expect("the next press's up", clock.input(IdleInput.press, 0, 300_600), false)
  // While it shows, a directional key (up, down, left, right) is offered to its own screen first: one it takes (an `.onMoveCommand`) is
  // its own, with its repeats and its up, and it stays; any other key (centre, back, play/pause) is never offered and wakes it.
  val RIGHT = 22
  val UP = 19
  val CENTER = 23
  clock.show()
  expect("a right key is offered", clock.offers(IdleInput.keyDown, RIGHT, directional = true), true)
  clock.took(IdleInput.keyDown, RIGHT)
  expect("it stays while its screen browses", clock.showing, true)
  expect("the right key's repeat is its", clock.offers(IdleInput.keyRepeat, RIGHT, directional = true), true)
  expect("the right key's up is its", clock.offers(IdleInput.keyUp, RIGHT, directional = true), true)
  clock.took(IdleInput.keyUp, RIGHT)
  expect("an up key is offered too", clock.offers(IdleInput.keyDown, UP, directional = true), true)
  clock.took(IdleInput.keyDown, UP)
  clock.took(IdleInput.keyUp, UP)
  expect("it stays while its screen shows its clock", clock.showing, true)
  expect("the centre is never offered", clock.offers(IdleInput.keyDown, CENTER, directional = false), false)
  expect("the centre wakes it", clock.input(IdleInput.keyDown, CENTER, 350_000), true)
  expect("woken by the centre", clock.showing, false)
  expect("its up is swallowed, not offered", clock.offers(IdleInput.keyUp, CENTER, directional = false), false)
  expect("its up", clock.input(IdleInput.keyUp, CENTER, 350_050), true)
  // A directional key its screen leaves wakes it as any key.
  clock.show()
  expect("a left key is offered", clock.offers(IdleInput.keyDown, 21, directional = true), true)
  expect("left untaken wakes it", clock.input(IdleInput.keyDown, 21, 360_000), true)
  expect("its up is swallowed", clock.input(IdleInput.keyUp, 21, 360_050), true)
  // Nothing is offered while it does not show: the app's keys are the app's.
  expect("not showing: nothing offered", clock.offers(IdleInput.keyDown, RIGHT, directional = true), false)

  // The waking key's up may never come (its window went away with it): the next press of that key is the app's all the same.
  clock.show()
  expect("the centre wakes it again", clock.input(IdleInput.keyDown, CENTER, 370_000), true)
  expect("its next press, its up lost, is the app's", clock.input(IdleInput.keyDown, CENTER, 371_000), false)
  expect("and that press's up too", clock.input(IdleInput.keyUp, CENTER, 371_100), false)
  // A key its screen took whose up was lost: the next press while it does not show is the app's.
  clock.show()
  clock.took(IdleInput.keyDown, RIGHT)
  expect("woken by the centre", clock.input(IdleInput.keyDown, CENTER, 372_000), true)
  expect("the right key's next press is not offered", clock.offers(IdleInput.keyDown, RIGHT, directional = true), false)

  // A hover or a wheel wakes it, and is swallowed alone.
  clock.show()
  expect("a hover wakes it", clock.input(IdleInput.hover, 0, 400_000), true)
  expect("the next hover is the app's", clock.input(IdleInput.hover, 0, 400_010), false)
  // A hold counts as input: while held the idle never passes, and once the last hold goes it counts from then.
  expect("held", clock.tick(400_010 + IDLE * 5, held = true), IDLE)
  expect("still held", clock.tick(400_010 + IDLE * 9, held = true), IDLE)
  clock.activity(400_010 + IDLE * 10)
  expect("the hold let go counts from then", clock.tick(400_010 + IDLE * 10 + 1_000, held = false), IDLE - 1_000)
  // A hold let go while it shows never wakes it.
  expect("idle", clock.tick(400_010 + IDLE * 12, held = false), 0L)
  clock.activity(400_010 + IDLE * 12 + 5)
  expect("a hold's end does not wake it", clock.showing, true)
  // Leaving the front stops the count; coming back counts from then, and what shows stays.
  clock.wake(2_000_000)
  clock.leave()
  expect("left", clock.tick(9_000_000, held = false), Long.MAX_VALUE)
  clock.enter(9_000_000)
  expect("back in front", clock.tick(9_000_000 + 1_000, held = false), IDLE - 1_000)
  // The person's longer timeout is the clock's.
  clock.idleMs = IDLE * 2
  expect("a longer idle", clock.tick(9_000_000 + IDLE, held = false), IDLE)

  // `.burnInDrift()`: a closed figure eight through the view's own place, the reach on x, half of it on y.
  val period = 120_000L
  fun near(a: Float, b: Float) = kotlin.math.abs(a - b) < 1e-4f
  val start = burnInDrift(0, period)
  expect("the drift starts in place", near(start.first, 0f) && near(start.second, 0f), true)
  val quarter = burnInDrift(period / 4, period)
  expect("a quarter is the reach", near(quarter.first, 1f) && near(quarter.second, 0f), true)
  val eighth = burnInDrift(period / 8, period)
  expect("an eighth", near(eighth.first, 0.70710677f) && near(eighth.second, 0.5f), true)
  val loop = burnInDrift(period, period)
  expect("the loop closes", near(loop.first, 0f) && near(loop.second, 0f), true)
  var widest = 0f
  for (t in 0 until period step 500) widest = maxOf(widest, kotlin.math.abs(burnInDrift(t, period).first), kotlin.math.abs(burnInDrift(t, period).second))
  expect("never past the reach", widest <= 1f, true)

  if (failures > 0) exitProcess(1)
  println("screensaver-idle-conformance: ok")
}

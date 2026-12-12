// The pull-to-refresh disc's place on Kotlin (runtime/android/so/oxy/bloom/ui/RefreshPlacement.kt): it comes down from the line
// under the screen's top room (the status bar and the floating top toolbar, ChromeInsets.top), never from the list's own top
// under the toolbar, and what of it is above that line is clipped. Run by scripts/refresh-placement-conformance.sh.
import so.oxy.bloom.ui.refreshDiscHidden
import so.oxy.bloom.ui.refreshDiscTop
import so.oxy.bloom.ui.refreshPullCrosses
import so.oxy.bloom.ui.refreshPullProgress
import so.oxy.bloom.ui.refreshPullStretch
import so.oxy.bloom.ui.TRACE_DASH
import so.oxy.bloom.ui.TRACE_DRAW_MS
import so.oxy.bloom.ui.TRACE_FADE
import so.oxy.bloom.ui.TRACE_HALO_FADE_MS
import so.oxy.bloom.ui.TRACE_HALO_MS
import so.oxy.bloom.ui.TRACE_LEG_MS
import so.oxy.bloom.ui.TRACK_ALPHA
import so.oxy.bloom.ui.TraceState
import so.oxy.bloom.ui.traceFrame

fun main() {
  // A 2.625 density phone (the Pixel): the status bar 24 dp (63 px), the floating toolbar's band 64 dp (168 px), the disc 40 dp
  // (105 px), its rest 64 dp (168 px) below the line.
  val status = 63f
  val band = 168f
  val disc = 105f
  val rest = 168f
  // inset, pull -> the disc's top in the list's box, and its px clipped above the line.
  val cases = listOf(
    Triple(status + band, rest, 231f + 63f) to 0f, // at rest under the toolbar: 24 dp below its foot, whole
    Triple(status + band, 0f, 126f) to 105f, // not pulled: all of it above the line, clipped
    Triple(status + band, 42f, 168f) to 63f, // pulled a little: out of the toolbar's foot, the rest clipped
    Triple(status + band, disc, 231f) to 0f, // its top on the line: whole
    Triple(status, rest, 126f) to 0f, // no toolbar: under the status bar
    Triple(0f, rest, 63f) to 0f, // a list in a sheet (no chrome): the list's top
    Triple(status + band, rest * 1.6f, 395f) to 0f, // pulled to the most: further down
  )
  var failed = 0
  for ((c, wantHidden) in cases) {
    val (inset, pull, wantTop) = c
    val top = refreshDiscTop(inset, pull, disc)
    val hidden = refreshDiscHidden(inset, top, disc)
    if (top != wantTop.toInt() || hidden != wantHidden) {
      failed++
      println("refresh-placement-conformance: inset $inset, pull $pull: top $top hidden $hidden, want top ${wantTop.toInt()} hidden $wantHidden")
    }
    // Whatever shows of the disc is below the line: never under the toolbar's glass.
    if (top + hidden < inset - 0.5f) {
      failed++
      println("refresh-placement-conformance: inset $inset, pull $pull: drawn from ${top + hidden}, above the toolbar's foot at $inset")
    }
  }
  // What an app's own indicator is told (`onPull`): the pull over its rest, 0 to 1; 1 once let go past it, 0 while refreshing.
  val progress = listOf(
    Triple(0f, false, false) to 0.0, // at rest: nothing
    Triple(rest / 2f, false, false) to 0.5, // half way to the threshold
    Triple(rest, false, false) to 1.0, // at the threshold
    Triple(rest * 1.6f, false, false) to 1.0, // past it: still 1
    Triple(rest / 4f, true, false) to 1.0, // let go past it, the app not refreshing yet: held at 1
    Triple(rest, false, true) to 0.0, // refreshing: the app's own look
  )
  for ((c, want) in progress) {
    val (pull, requested, spinning) = c
    val got = refreshPullProgress(pull, rest, requested, spinning)
    if (kotlin.math.abs(got - want) > 1e-6) {
      failed++
      println("refresh-placement-conformance: pull $pull requested $requested spinning $spinning: progress $got, want $want")
    }
  }
  // The haptic ticks once, as the pull crosses its threshold going down.
  val crossings = listOf(Pair(rest - 1f, rest) to true, Pair(rest, rest + 10f) to false, Pair(0f, rest / 2f) to false, Pair(rest + 5f, rest - 5f) to false)
  for ((c, want) in crossings) {
    if (refreshPullCrosses(c.first, c.second, rest) != want) {
      failed++
      println("refresh-placement-conformance: ${c.first} -> ${c.second}: crosses ${!want}, want $want")
    }
  }
  // A mark as the pull's indicator: the web's traceFrame, the same numbers.
  fun check(what: String, ok: Boolean) {
    if (!ok) {
      failed++
      println("refresh-placement-conformance: trace: $what")
    }
  }
  check("at rest it is the mark", traceFrame(TraceState.Rest, 0).let { it.mark == 1f && it.track == 0f && !it.dashed })
  check("half way to giving way", traceFrame(TraceState.Pull(TRACE_FADE / 2), 0).let { it.mark == 0.5f && it.track == 0.5f && !it.dashed })
  check("the dash enters at the start", traceFrame(TraceState.Pull(0.3f), 0).let { it.dashed && it.dashFrom == 0f })
  check("the dash is its length mid-run", traceFrame(TraceState.Pull(0.6f), 0).let { kotlin.math.abs(it.dashTo - it.dashFrom - TRACE_DASH) < 1e-4f })
  check("the dash has left at the threshold", traceFrame(TraceState.Pull(1f), 0).let { !it.dashed && it.scale == 1.25f })
  check("refreshing runs back first", traceFrame(TraceState.Loop(0, 1f), TRACE_LEG_MS / 4).dashFrom > traceFrame(TraceState.Loop(0, 1f), TRACE_LEG_MS * 5 / 4).dashFrom)
  check("refreshing, back in place", traceFrame(TraceState.Loop(0, 1f), 300).let { it.drop == 0f && it.scale == 1f })
  check("done draws the stroke in", traceFrame(TraceState.Done(0), TRACE_DRAW_MS / 2).let { it.dashFrom == 0f && it.dashTo > 0.5f })
  check("done, the halo", traceFrame(TraceState.Done(0), TRACE_DRAW_MS + 200).let { it.mark == 1f && it.halo == 1f })
  check("done, the halo gone", traceFrame(TraceState.Done(0), TRACE_DRAW_MS + TRACE_HALO_MS + TRACE_HALO_FADE_MS).halo == 0f)
  check("animations off: a fade", traceFrame(TraceState.Pull(1f), 0, still = true).let { kotlin.math.abs(it.mark - TRACK_ALPHA) < 1e-4f && !it.dashed && it.scale == 1f })
  // The toolbar's stretch: a rubber band, quick at first, never past three quarters of the threshold.
  check("no pull, no stretch", refreshPullStretch(0f, rest) == 0f)
  check("the stretch slows", refreshPullStretch(rest / 4, rest) > refreshPullStretch(rest / 2, rest) - refreshPullStretch(rest / 4, rest))
  check("the stretch has a most", refreshPullStretch(rest * 100, rest) <= rest * 0.75f + 0.01f)
  if (failed > 0) {
    println("refresh-placement-conformance: $failed of ${cases.size} cases differ")
    kotlin.system.exitProcess(1)
  }
  println("refresh-placement-conformance: ${cases.size} cases rest below the top room")
}

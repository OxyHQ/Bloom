package so.oxy.bloom.ui

import android.util.Log
import bloom.bloomthemeengine.colorengine.SchemeVariant

/**
 * The proof that Bloom's colour engine, written in Bloom and run on the device, gives the theme
 * React Native resolved (ADR 0003, before islands take their colours from the engine). For each
 * preset and scheme a host hands an island, once per process and off the main thread, it derives
 * the preset's seed on the device (`BloomPresets.seed`, `seedPaletteColors`) and compares every
 * palette field React Native also sent (`useColorTokens()`), as exact ARGB. As a control it also
 * compares the preset's build-time palette (`BloomPresets.palette`, the TypeScript engine's). One
 * line per check, tag `Bloom`: `BLOOM_THEME_PROOF preset=… dark=… engine=equal/compared …`.
 */
object ThemeProof {
  private const val TAG = "Bloom"
  private val done = HashSet<String>()

  fun check(preset: String?, dark: Boolean, colors: Map<String, Long>?) {
    if (colors.isNullOrEmpty()) return
    val name = preset ?: DEFAULT_PRESET
    synchronized(done) { if (!done.add("$name/$dark")) return }
    Thread({ Log.i(TAG, line(name, dark, colors)) }, "bloom-theme-proof").start()
  }

  /** The check's line (public for a JVM test). */
  fun line(name: String, dark: Boolean, colors: Map<String, Long>): String {
    val seed = BloomPresets.seed(name) ?: return "BLOOM_THEME_PROOF preset=$name dark=$dark no-seed"
    val variant = SchemeVariant.entries.firstOrNull { it.name == seed.variant }
    val start = System.nanoTime()
    val engine = seedPaletteColors(seed.hex, dark, seed.secondary, seed.tertiary, variant)
    val ms = (System.nanoTime() - start) / 1_000_000
    val fields = BloomPalette.FIELDS
    val static = BloomPresets.palette(name, dark)
    var compared = 0
    var equal = 0
    var staticEqual = 0
    val differ = ArrayList<String>()
    for (field in fields) {
      val host = colors[field] ?: continue
      val mine = engine[field] ?: continue
      compared++
      if (mine == host) equal++ else if (differ.size < 6) differ += "$field=${hex(mine)}/rn ${hex(host)}"
      if (static?.argbOf(field) == host) staticEqual++
    }
    return "BLOOM_THEME_PROOF preset=$name dark=$dark seed=${seed.hex} engine=$equal/$compared " +
      "static=$staticEqual/$compared solve=${ms}ms" + if (differ.isEmpty()) "" else " differ: ${differ.joinToString(", ")}"
  }

  private fun hex(argb: Long): String = "#%08x".format(argb and 0xffffffffL)
}

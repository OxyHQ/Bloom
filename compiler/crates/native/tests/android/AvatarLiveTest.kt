package org.oxy.robolectric

import androidx.compose.runtime.Composable
import androidx.compose.ui.platform.ComposeView
import androidx.compose.ui.test.junit4.v2.createEmptyComposeRule
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.Robolectric
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.annotation.Config
import so.oxy.bloom.std.BloomPlatform
import so.oxy.bloom.ui.AgentAvatar
import so.oxy.bloom.ui.BloomThemeProvider
import so.oxy.bloom.ui.AvatarCatalog
import so.oxy.bloom.ui.AvatarLook
import so.oxy.bloom.ui.AvatarMood
import so.oxy.bloom.ui.BavEntryInts
import so.oxy.bloom.ui.LiveAvatars
import so.oxy.bloom.ui.LiveEngine
import so.oxy.bloom.ui.LivePack
import so.oxy.bloom.ui.VectorVisibility
import androidx.compose.ui.unit.dp

/**
 * A character built from its parts, or in a mood, is drawn on Android by the engine ported from the DOM's (`AvatarLive.kt` over
 * `catalog.bac`), and its frames are the DOM engine's: the still and a few frames of each clip of eight characters (a preset's parts
 * written out, a bot body with eyes, eyewear and a crown of its own, eyes on a circle, a template's look, eyes spaced their own way, a
 * preset and a look of its own in the sad mood, with its head shake) compared path by path with what `live.ts` draws for them
 * (`avatar-live-reference.bin`, written by `runtime/web/scripts/avatars/live-reference.ts`). Before the port the box stayed empty.
 */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34])
class AvatarLiveTest {
  @get:Rule val compose = createEmptyComposeRule()

  @Before fun installPlatform() = BloomPlatform.install(RuntimeEnvironment.getApplication())

  private fun show(content: @Composable () -> Unit) {
    val activity = Robolectric.buildActivity(MainActivity::class.java).setup().get()
    val view = ComposeView(activity)
    activity.setContentView(view)
    view.setContent { BloomThemeProvider { content() } }
    compose.waitForIdle()
  }

  private fun resource(name: String): ByteArray =
    requireNotNull(javaClass.classLoader!!.getResourceAsStream(name)) { "no test resource $name" }.use { it.readBytes() }

  private class Reader(val bytes: ByteArray) {
    var at = 0
    fun u8() = bytes[at++].toInt() and 0xff
    fun varint(): Int {
      var result = 0
      var shift = 0
      while (true) {
        val b = u8()
        result = result or ((b and 0x7f) shl shift)
        if (b < 0x80) return result
        shift += 7
      }
    }
    fun f64(): Double {
      var bits = 0L
      for (i in 0 until 8) bits = bits or (u8().toLong() shl (8 * i))
      return java.lang.Double.longBitsToDouble(bits)
    }
    fun str(): String {
      val n = varint()
      return String(bytes, at, n, Charsets.UTF_8).also { at += n }
    }
    fun rgb() = (u8() shl 16) or (u8() shl 8) or u8()
    fun shape(): List<IntArray> {
      val length = varint()
      val end = at + length
      if (length == 0) return emptyList()
      val subpaths = List(varint()) {
        val n = varint()
        var x = 0
        var y = 0
        IntArray(n * 2).also { pts ->
          for (i in 0 until n) {
            x += zigzag()
            y += zigzag()
            pts[i * 2] = x
            pts[i * 2 + 1] = y
          }
        }
      }
      check(at == end)
      return subpaths
    }
    private fun zigzag(): Int = varint().let { (it ushr 1) xor -(it and 1) }
  }

  private class Path(
    val paint: Int, val fill: Int, val fillOpacity: Double, val glint: Boolean, val strokeKind: Int, val stroke: Int,
    val strokeWidth: Double, val opacity: Int, val outline: List<IntArray>, val clip: List<IntArray>,
  )

  private fun kotlinPaths(pack: LivePack, entries: IntArray): List<Path> {
    val slots = pack.slots()
    return List(entries.size / BavEntryInts) { i ->
      val slot = slots[entries[i * BavEntryInts]]
      val d = entries[i * BavEntryInts + 1]
      val c = entries[i * BavEntryInts + 2]
      Path(
        slot.paint, slot.fill, slot.fillOpacity.toDouble(), slot.glint, slot.strokeKind, slot.stroke, slot.strokeWidth.toDouble(),
        entries[i * BavEntryInts + 3], if (d == 0) emptyList() else pack.points(d), if (c == 0) emptyList() else pack.points(c),
      )
    }
  }

  /** The largest distance, in sixteenths of a canvas unit, between two shapes' points; -1 when their subpaths differ in number or length. */
  private fun deviation(a: List<IntArray>, b: List<IntArray>): Int {
    if (a.size != b.size) return -1
    var worst = 0
    for (s in a.indices) {
      if (a[s].size != b[s].size) return -1
      for (k in a[s].indices) worst = maxOf(worst, kotlin.math.abs(a[s][k] - b[s][k]))
    }
    return worst
  }

  @Test
  fun every_character_the_dom_draws_live_is_drawn_from_the_same_engine_on_kotlin() {
    val engine = LiveEngine(AvatarCatalog(resource("avatar-parts/catalog.bac")))
    val visibility = VectorVisibility()
    val reference = Reader(java.util.zip.InflaterInputStream(resource("avatar-live-reference.bin").inputStream()).readBytes())
    val report = StringBuilder()
    var frames = 0
    var exactShapes = 0
    var shapes = 0
    var worst = 0
    repeat(reference.varint()) {
      val name = reference.str()
      fun part() = reference.str().ifEmpty { null }
      val look = AvatarLook(part(), part(), part(), part(), part(), reference.f64().takeIf { !it.isNaN() })
      val sad = reference.u8() == 1
      val loops by lazy { engine.loops(look, sad) }
      repeat(reference.varint()) {
        val clip = reference.u8()
        val grid = reference.varint()
        val expected = List(reference.varint()) {
          Path(
            reference.u8(), reference.rgb(), reference.f64(), reference.u8() == 1, reference.u8(), reference.rgb(), reference.f64(),
            reference.u8(), reference.shape(), reference.shape(),
          )
        }
        val actual = if (clip == 255) {
          val (pack, entries) = engine.still(look, sad, visibility)
          kotlinPaths(pack, entries)
        } else kotlinPaths(loops.pack, loops.make(clip, grid, visibility))
        val where = "$name, ${if (clip == 255) "the still" else "clip $clip frame $grid"}"
        frames++
        assertEquals("$where: paths", expected.size, actual.size)
        for (i in expected.indices) {
          val e = expected[i]
          val a = actual[i]
          assertEquals("$where, path $i: paint", e.paint, a.paint)
          assertEquals("$where, path $i: fill", e.fill, a.fill)
          assertEquals("$where, path $i: fill opacity", e.fillOpacity, a.fillOpacity, 1e-6)
          assertEquals("$where, path $i: glint", e.glint, a.glint)
          assertEquals("$where, path $i: stroke", e.strokeKind, a.strokeKind)
          assertEquals("$where, path $i: stroke colour", e.stroke, a.stroke)
          assertEquals("$where, path $i: stroke width", e.strokeWidth, a.strokeWidth, 1e-6)
          assertEquals("$where, path $i: opacity", e.opacity.toDouble(), a.opacity.toDouble(), 1.0)
          for ((what, pair) in listOf("outline" to (e.outline to a.outline), "clip" to (e.clip to a.clip))) {
            val d = deviation(pair.first, pair.second)
            shapes++
            if (d == 0) exactShapes++
            if (d != 0) report.append("$where, path $i, $what: ${if (d < 0) "a different topology (${pair.first.map { it.size / 2 }} vs ${pair.second.map { it.size / 2 }})" else "$d/16"}\n")
            assertTrue("$where, path $i, $what: ${if (d < 0) "another topology" else "$d sixteenths off"}\n$report", d in 0..Tolerance)
            worst = maxOf(worst, d)
          }
        }
      }
    }
    println("AvatarLiveTest: $frames frames, $shapes shapes, $exactShapes exact, worst $worst/16 of a unit\n$report")
  }

  /** A part-built character on a screen draws its still from the app's catalogue (it drew an empty box before). */
  @Test
  fun a_character_built_from_parts_draws_its_still_from_the_apps_catalogue() {
    val look = AvatarLook(null, "circle", "oval", "none", "none", null)
    show { AgentAvatar(shape = "circle", eyes = "oval", eyewear = "none", accessory = "none", size = 48.dp, portrait = true) }
    compose.waitUntil(10_000) { LiveAvatars.peekStill(LiveAvatars.key(look, null)) != null }
    val still = LiveAvatars.peekStill(LiveAvatars.key(look, null))
    assertNotNull(still)
    assertTrue("the still has paths", still!!.stills[0]!!.entries.isNotEmpty())
    val sad = AvatarLook("gus")
    show { AgentAvatar(preset = "gus", size = 48.dp, mood = AvatarMood.sad, portrait = true) }
    compose.waitUntil(10_000) { LiveAvatars.peekStill(LiveAvatars.key(sad, AvatarMood.sad)) != null }
  }

  private companion object {
    /** Sixteenths of a canvas unit (a 216-unit crop): a hundredth of a dp at 162 dp. */
    const val Tolerance = 2
  }
}

// `String.onlyEmojiCount(max:)` (Core.bloom's `emojiOnlyCount`): how many emoji a text is when it is
// nothing else, whitespace aside, and at most `max`; 0 otherwise. The TypeScript runtime's rules
// (runtime/web/text/emoji.ts, which states them), line for line, over the same table
// (EmojiTable.generated.kt); tests/jvm/EmojiOnlyConformance.kt holds it to the corpus every platform
// reads (compiler/conformance/emoji-only/cases.txt).
package so.oxy.bloom.std

/** UTF-16 units allowed per emoji before a text is not read at all (the longest emoji is 15). */
private const val UNITS_PER_EMOJI = 24
private const val ZWJ = 0x200D
private const val VS15 = 0xFE0E
private const val VS16 = 0xFE0F
private const val KEYCAP = 0x20E3

/** The table's ranges as absolute starts, ends (exclusive) and kinds (1 text by default, 2 emoji). */
private class EmojiRanges(table: IntArray) {
  val starts = IntArray(table.size / 2)
  val ends = IntArray(table.size / 2)
  val kinds = ByteArray(table.size / 2)

  init {
    var at = 0
    for (i in starts.indices) {
      val length = table[i * 2 + 1]
      at += table[i * 2]
      starts[i] = at
      at += Math.abs(length)
      ends[i] = at
      kinds[i] = if (length > 0) 2 else 1
    }
  }
}

private val emojiRanges by lazy { EmojiRanges(EMOJI_RANGES) }

/** 0: no emoji, 1: an emoji that is text by default, 2: one that is an emoji by default. */
private fun emojiKind(cp: Int): Int {
  if (cp < 0x80) return if (cp == 0x23 || cp == 0x2A || cp in 0x30..0x39) 1 else 0
  val r = emojiRanges
  var lo = 0
  var hi = r.starts.size - 1
  while (lo <= hi) {
    val mid = (lo + hi) ushr 1
    if (cp < r.starts[mid]) hi = mid - 1 else if (cp >= r.ends[mid]) lo = mid + 1 else return r.kinds[mid].toInt()
  }
  return 0
}

/** JS's `\s`: the whitespace and line terminators ECMAScript names. */
private fun isEmojiSpace(cp: Int): Boolean = when (cp) {
  0x09, 0x0A, 0x0B, 0x0C, 0x0D, 0x20, 0xA0, 0x1680, 0x2028, 0x2029, 0x202F, 0x205F, 0x3000, 0xFEFF -> true
  else -> cp in 0x2000..0x200A
}

internal fun emojiOnlyCount(s: String, max: Long): Long {
  if (max <= 0L || s.isEmpty() || s.length.toLong() > max * UNITS_PER_EMOJI) return 0L
  var count = 0L
  var open = false
  var shown = false
  var pictographic = false
  var keycap = false
  var indicator = false
  var joining = false
  var i = 0
  while (i < s.length) {
    val cp = s.codePointAt(i)
    i += java.lang.Character.charCount(cp)
    if (isEmojiSpace(cp)) {
      if (open && !shown) return 0L
      open = false
      joining = false
      continue
    }
    if (cp == VS15) return 0L
    val tone = cp in 0x1F3FB..0x1F3FF
    val regional = cp in 0x1F1E6..0x1F1FF
    if (cp == ZWJ || cp == VS16 || cp == KEYCAP || cp in 0xE0020..0xE007F || (tone && open)) {
      if (!open || (cp == KEYCAP && !keycap) || (tone && !pictographic)) return 0L
      if (cp == KEYCAP || tone || (cp == VS16 && pictographic)) shown = true
      joining = cp == ZWJ && pictographic
      continue
    }
    if (regional && open && indicator) {
      indicator = false
      shown = true
      continue
    }
    val kind = emojiKind(cp)
    if (kind == 0) return 0L
    val base = cp < 0x80
    if (joining && !regional && !base) {
      joining = false
      shown = true
      continue
    }
    if (open && !shown) return 0L
    count++
    if (count > max) return 0L
    open = true
    shown = kind == 2 && !regional
    pictographic = !regional && !base && !tone
    keycap = base
    indicator = regional
    joining = false
  }
  return if (open && !shown) 0L else count
}

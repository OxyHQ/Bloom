// `Character.isLetter`, `isNumber`, `isWhitespace`, `isUppercase`, `isLowercase` and
// `isPunctuation` (Core.bloom's `isOne`), as the TypeScript runtime tests them: one grapheme
// cluster whose first scalar has the property, followed only by marks (`\p{L}\p{M}*`, …). JS's `\s`
// is spelt out (Java's is ASCII), and punctuation and whitespace are one scalar.
//
// It reads code points and their general categories, not a regex: feed rows call these once or
// more per character (a post's linkify), and a regex match per character cost Home's scroll on
// the Pixel 8a. tests/jvm/CharacterKindsConformance.kt checks it against those regexes for every
// scalar.
package so.oxy.bloom.std

import java.lang.Character as JChar

/** Whether every scalar of [s] from [from] on is a mark (Mn, Mc, Me): `\p{M}*`. */
private fun marksFrom(s: String, from: Int): Boolean {
  var i = from
  while (i < s.length) {
    val c = s.codePointAt(i)
    when (JChar.getType(c).toByte()) {
      JChar.NON_SPACING_MARK, JChar.COMBINING_SPACING_MARK, JChar.ENCLOSING_MARK -> {}
      else -> return false
    }
    i += JChar.charCount(c)
  }
  return true
}

/** JS's `\s`: the whitespace and line terminators ECMAScript names. */
private fun isJsSpace(cp: Int): Boolean = when (cp) {
  0x09, 0x0A, 0x0B, 0x0C, 0x0D, 0x20, 0xA0, 0x1680, 0x2028, 0x2029, 0x202F, 0x205F, 0x3000, 0xFEFF -> true
  else -> cp in 0x2000..0x200A
}

internal fun isOne(s: String, kind: String): Boolean {
  if (s.isEmpty()) return false
  val cp = s.codePointAt(0)
  val one = JChar.charCount(cp)
  val type = JChar.getType(cp).toByte()
  return when (kind) {
    "letter" -> when (type) {
      JChar.UPPERCASE_LETTER, JChar.LOWERCASE_LETTER, JChar.TITLECASE_LETTER, JChar.MODIFIER_LETTER,
      JChar.OTHER_LETTER,
      -> marksFrom(s, one)
      else -> false
    }
    "number" -> when (type) {
      JChar.DECIMAL_DIGIT_NUMBER, JChar.LETTER_NUMBER, JChar.OTHER_NUMBER -> marksFrom(s, one)
      else -> false
    }
    "uppercase" -> type == JChar.UPPERCASE_LETTER && marksFrom(s, one)
    "lowercase" -> type == JChar.LOWERCASE_LETTER && marksFrom(s, one)
    "whitespace" -> one == s.length && isJsSpace(cp)
    "punctuation" -> one == s.length && when (type) {
      JChar.CONNECTOR_PUNCTUATION, JChar.DASH_PUNCTUATION, JChar.START_PUNCTUATION, JChar.END_PUNCTUATION,
      JChar.INITIAL_QUOTE_PUNCTUATION, JChar.FINAL_QUOTE_PUNCTUATION, JChar.OTHER_PUNCTUATION,
      -> true
      else -> false
    }
    else -> false
  }
}

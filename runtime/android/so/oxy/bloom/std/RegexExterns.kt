// The standard library's regular expression externs (stdlib/Bloom/Regex.bloom's `extern module
// "./runtime"`) on the JVM and Android, as the TypeScript runtime's over JS's `RegExp` (runtime.ts
// `regexMatches`…). A pattern is JS's syntax (Regex.bloom's contract), so it is read as JS reads it
// and written out for `java.util.regex`: `.` and `\s` are JS's sets, `$` is the input's end (or a
// line's, with `m`), `^` with `m` follows each of JS's line terminators, `[^]` is any character,
// `[]` none, a `{` that is no quantifier is literal and `\u{…}` (with `u`) a code point. A match's
// `start` counts characters (grapheme clusters, `String.count`), a replacement reads `$1`, `$<name>`,
// `$&`, `` $` ``, `$'` and `$$` as `String.prototype.replace` does, and a split keeps its captures
// as `String.prototype.split` does. Held to test/regex-swift.test.ts by tests/jvm/RegexConformance.kt.
package so.oxy.bloom.std

import java.util.concurrent.ConcurrentHashMap
import java.util.regex.Matcher
import java.util.regex.Pattern
import java.util.regex.PatternSyntaxException

/** JS's line terminators, for `.`, `^` and `$`. */
private const val LINE = "\\n\\r\\u2028\\u2029"

/** JS's `\s`: its white space and line terminators (Java's `\s` is ASCII only). */
private const val SPACE = "\\t\\n\\u000B\\f\\r \\u00A0\\u1680\\u2000-\\u200A\\u2028\\u2029\\u202F\\u205F\\u3000\\uFEFF"

/** A JS pattern as `java.util.regex` reads it, and its named groups in order. */
private class Compiled(val pattern: Pattern, val names: List<String>)

private val compiled = ConcurrentHashMap<String, Compiled>()

/** Whether `{` at `at` starts a quantifier (`{2}`, `{2,}`, `{2,5}`); JS reads any other `{` as a literal. */
private fun quantifierEnd(p: String, at: Int): Int {
  var i = at + 1
  val digits = i
  while (i < p.length && p[i].isDigit()) i++
  if (i == digits) return -1
  if (i < p.length && p[i] == ',') {
    i++
    while (i < p.length && p[i].isDigit()) i++
  }
  return if (i < p.length && p[i] == '}') i else -1
}

/** `pattern` (JS's syntax) for `java.util.regex`, and the names of its named groups. */
private fun translate(pattern: String, flags: String): Pair<String, List<String>> {
  val multiline = 'm' in flags
  val dotAll = 's' in flags
  val unicode = 'u' in flags || 'v' in flags
  val out = StringBuilder()
  val names = ArrayList<String>()
  var inClass = false
  var i = 0
  while (i < pattern.length) {
    val c = pattern[i]
    if (c == '\\' && i + 1 < pattern.length) {
      val n = pattern[i + 1]
      when {
        n == 's' -> out.append(if (inClass) SPACE else "[$SPACE]")
        n == 'S' -> out.append("[^$SPACE]")
        // `[\b]` is a backspace in JS.
        n == 'b' && inClass -> out.append("\\x{8}")
        n == '0' && pattern.getOrNull(i + 2)?.isDigit() != true -> out.append("\\x{0}")
        n == 'u' && unicode && pattern.getOrNull(i + 2) == '{' && pattern.indexOf('}', i + 3) > 0 -> {
          val close = pattern.indexOf('}', i + 3)
          out.append("\\x{").append(pattern, i + 3, close).append('}')
          i = close + 1
          continue
        }
        n == '/' -> out.append('/')
        else -> out.append(c).append(n)
      }
      i += 2
      continue
    }
    if (inClass) {
      when (c) {
        ']' -> {
          inClass = false
          out.append(c)
        }
        // Java nests and intersects classes; JS reads both as characters.
        '[' -> out.append("\\[")
        '&' -> out.append("\\&")
        else -> out.append(c)
      }
      i++
      continue
    }
    when {
      pattern.startsWith("[^]", i) -> {
        out.append("[\\s\\S]")
        i += 3
      }
      pattern.startsWith("[]", i) -> {
        out.append("(?!)")
        i += 2
      }
      c == '[' -> {
        inClass = true
        out.append('[')
        i++
        if (pattern.getOrNull(i) == '^') {
          out.append('^')
          i++
        }
      }
      c == '(' && pattern.startsWith("(?<", i) && pattern.getOrNull(i + 3) != '=' && pattern.getOrNull(i + 3) != '!' -> {
        val close = pattern.indexOf('>', i + 3)
        if (close > 0) names.add(pattern.substring(i + 3, close))
        out.append(c)
        i++
      }
      c == '.' && !dotAll -> {
        out.append("[^$LINE]")
        i++
      }
      c == '^' -> {
        out.append(if (multiline) "(?:^|(?<=[$LINE]))" else "^")
        i++
      }
      c == '$' -> {
        out.append(if (multiline) "(?=[$LINE]|\\z)" else "\\z")
        i++
      }
      c == '{' -> {
        val end = quantifierEnd(pattern, i)
        if (end < 0) {
          out.append("\\{")
          i++
        } else {
          out.append(pattern, i, end + 1)
          i = end + 1
        }
      }
      c == '}' -> {
        out.append("\\}")
        i++
      }
      else -> {
        out.append(c)
        i++
      }
    }
  }
  return out.toString() to names
}

/** JS's flags: each of `dgimsuyv` once, and not both `u` and `v`. */
private fun validFlags(flags: String): Boolean =
  flags.all { it in "dgimsuyv" } && flags.toSet().size == flags.length && !('u' in flags && 'v' in flags)

private fun compile(pattern: String, flags: String): Compiled =
  compiled.getOrPut("$flags/$pattern") {
    val (source, names) = translate(pattern, flags)
    // JS's `i` folds case by Unicode's mappings, with or without `u`.
    val options = if ('i' in flags) Pattern.CASE_INSENSITIVE or Pattern.UNICODE_CASE else 0
    Compiled(Pattern.compile(source, if ('s' in flags) options or Pattern.DOTALL else options), names)
  }

/** A matcher that sees the whole input around its region (lookbehind, `^`), as a sticky JS match does. */
private fun matcher(re: Compiled, s: String): Matcher =
  re.pattern.matcher(s).useTransparentBounds(true).useAnchoringBounds(false)

private fun matchOf(m: Matcher, re: Compiled, s: String): RegexMatch {
  val groups = (1..m.groupCount()).map { m.group(it) }
  val named = LinkedHashMap<String, String>()
  for (name in re.names) {
    val value = runCatching { m.group(name) }.getOrNull()
    if (value != null) named[name] = value
  }
  return RegexMatch(m.group(), s.substring(0, m.start()).characters().size.toLong(), groups, named)
}

/** `null` when `pattern` is a valid expression; its error otherwise. */
internal fun regexError(pattern: String, flags: String): String? {
  if (!validFlags(flags)) return "Invalid flags supplied to RegExp constructor '$flags'"
  return try {
    compile(pattern, flags)
    null
  } catch (error: PatternSyntaxException) {
    "Invalid regular expression: /$pattern/$flags: ${error.description}"
  }
}

/** Every match of `pattern` in `s` (`limit` of them, when positive), in order. */
internal fun regexMatches(pattern: String, flags: String, s: String, limit: Long): List<RegexMatch> {
  val re = compile(pattern, flags)
  val m = matcher(re, s)
  val out = ArrayList<RegexMatch>()
  while (m.find()) {
    out.add(matchOf(m, re, s))
    if (limit > 0 && out.size >= limit) break
  }
  return out
}

/** The match of `pattern` spanning all of `s` (Swift's `wholeMatch(of:)`), or `null`. */
internal fun regexWhole(pattern: String, flags: String, s: String): RegexMatch? {
  val re = compile(pattern, flags.filter { it !in "gmy" })
  val m = re.pattern.matcher(s)
  return if (m.matches()) matchOf(m, re, s) else null
}

/** `s` with every match replaced, `replacement`'s `$` forms read as JS's `replace` reads them. */
internal fun regexReplace(pattern: String, flags: String, s: String, replacement: String): String {
  val re = compile(pattern, flags)
  val m = matcher(re, s)
  val out = StringBuilder()
  var last = 0
  while (m.find()) {
    out.append(s, last, m.start())
    substitute(out, replacement, m, re, s)
    last = m.end()
  }
  out.append(s, last, s.length)
  return out.toString()
}

/** One replacement (ECMAScript's GetSubstitution): `$$`, `$&`, `` $` ``, `$'`, `$n`, `$nn`, `$<name>`. */
private fun substitute(out: StringBuilder, replacement: String, m: Matcher, re: Compiled, s: String) {
  val count = m.groupCount()
  var i = 0
  while (i < replacement.length) {
    val c = replacement[i]
    val n = replacement.getOrNull(i + 1)
    if (c != '$' || n == null) {
      out.append(c)
      i++
      continue
    }
    when {
      n == '$' -> {
        out.append('$')
        i += 2
      }
      n == '&' -> {
        out.append(m.group())
        i += 2
      }
      n == '`' -> {
        out.append(s, 0, m.start())
        i += 2
      }
      n == '\'' -> {
        out.append(s, m.end(), s.length)
        i += 2
      }
      n.isDigit() -> {
        val one = n - '0'
        val two = replacement.getOrNull(i + 2)?.takeIf { it.isDigit() }?.let { one * 10 + (it - '0') }
        when {
          two != null && two in 1..count -> {
            out.append(m.group(two) ?: "")
            i += 3
          }
          one in 1..count -> {
            out.append(m.group(one) ?: "")
            i += 2
          }
          else -> {
            out.append(c)
            i++
          }
        }
      }
      n == '<' && re.names.isNotEmpty() -> {
        val close = replacement.indexOf('>', i + 2)
        if (close < 0) {
          out.append(c)
          i++
        } else {
          val name = replacement.substring(i + 2, close)
          if (name in re.names) out.append(m.group(name) ?: "")
          i = close + 1
        }
      }
      else -> {
        out.append(c)
        i++
      }
    }
  }
}

/** The parts of `s` between the matches of `pattern`, with their captures (ECMAScript's `@@split`). */
internal fun regexSplit(pattern: String, flags: String, s: String): List<String> {
  val re = compile(pattern, flags.filter { it != 'g' && it != 'y' })
  val m = matcher(re, s)
  if (s.isEmpty()) {
    m.region(0, 0)
    return if (m.lookingAt()) emptyList() else listOf(s)
  }
  val out = ArrayList<String>()
  var p = 0
  var q = 0
  while (q < s.length) {
    m.region(q, s.length)
    if (!m.lookingAt() || m.end() == p) {
      q++
      continue
    }
    out.add(s.substring(p, q))
    // A capture that did not take part is JS's `undefined`; `[String]` has no such element.
    for (g in 1..m.groupCount()) out.add(m.group(g) ?: "")
    p = m.end()
    q = p
  }
  out.add(s.substring(p))
  return out
}

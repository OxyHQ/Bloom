// The JSON of a BloomGO manifest and its poll answer (ADR 0005, D6): objects, arrays, strings,
// integers, booleans and null, which is all the compiler's canonical writer emits. Pure Kotlin, so
// the loader runs on the JVM (its conformance) and on Android alike. A number that is not an
// integer is an error, as it is in the compiler's reader.
package so.oxy.bloom.go

/** What went wrong loading a project, in words for the person to read. */
class BloomGoError(message: String) : Exception(message)

internal object BloomGoJson {
  fun parse(text: String): Any? {
    val p = Parser(text)
    val value = p.value(0)
    p.skip()
    if (p.i != text.length) throw BloomGoError("the JSON has text after its value")
    return value
  }

  private class Parser(val s: String) {
    var i = 0

    fun skip() {
      while (i < s.length && (s[i] == ' ' || s[i] == '\n' || s[i] == '\r' || s[i] == '\t')) i++
    }

    fun value(depth: Int): Any? {
      if (depth > 64) throw BloomGoError("the JSON nests too deeply")
      skip()
      if (i >= s.length) throw BloomGoError("the JSON ends early")
      return when (val c = s[i]) {
        '{' -> obj(depth)
        '[' -> arr(depth)
        '"' -> str()
        't' -> word("true", true)
        'f' -> word("false", false)
        'n' -> word("null", null)
        else -> if (c == '-' || c in '0'..'9') num() else throw BloomGoError("the JSON has `$c` where a value belongs")
      }
    }

    fun word(w: String, v: Any?): Any? {
      if (!s.startsWith(w, i)) throw BloomGoError("the JSON has a bad word at $i")
      i += w.length
      return v
    }

    fun num(): Long {
      val start = i
      if (s[i] == '-') i++
      while (i < s.length && s[i] in '0'..'9') i++
      if (i < s.length && (s[i] == '.' || s[i] == 'e' || s[i] == 'E')) throw BloomGoError("the JSON has a number that is not an integer")
      return s.substring(start, i).toLongOrNull() ?: throw BloomGoError("the JSON has a bad number at $start")
    }

    fun str(): String {
      i++
      val out = StringBuilder()
      while (true) {
        if (i >= s.length) throw BloomGoError("the JSON has an unterminated string")
        val c = s[i++]
        when {
          c == '"' -> return out.toString()
          c == '\\' -> {
            if (i >= s.length) throw BloomGoError("the JSON has an unterminated string")
            when (val e = s[i++]) {
              '"', '\\', '/' -> out.append(e)
              'b' -> out.append('\b')
              'f' -> out.append('\u000C')
              'n' -> out.append('\n')
              'r' -> out.append('\r')
              't' -> out.append('\t')
              'u' -> {
                if (i + 4 > s.length) throw BloomGoError("the JSON has a bad escape")
                out.append(s.substring(i, i + 4).toIntOrNull(16)?.toChar() ?: throw BloomGoError("the JSON has a bad escape"))
                i += 4
              }
              else -> throw BloomGoError("the JSON has a bad escape")
            }
          }
          c < ' ' -> throw BloomGoError("the JSON has a control character in a string")
          else -> out.append(c)
        }
      }
    }

    fun arr(depth: Int): List<Any?> {
      i++
      val out = ArrayList<Any?>()
      skip()
      if (i < s.length && s[i] == ']') { i++; return out }
      while (true) {
        out.add(value(depth + 1))
        skip()
        if (i >= s.length) throw BloomGoError("the JSON ends early")
        if (s[i] == ',') { i++; continue }
        if (s[i] == ']') { i++; return out }
        throw BloomGoError("the JSON has `${s[i]}` where `,` or `]` belongs")
      }
    }

    fun obj(depth: Int): Map<String, Any?> {
      i++
      val out = LinkedHashMap<String, Any?>()
      skip()
      if (i < s.length && s[i] == '}') { i++; return out }
      while (true) {
        skip()
        if (i >= s.length || s[i] != '"') throw BloomGoError("the JSON has a key that is not a string")
        val key = str()
        skip()
        if (i >= s.length || s[i] != ':') throw BloomGoError("the JSON has no `:` after a key")
        i++
        if (out.containsKey(key)) throw BloomGoError("the JSON repeats the key `$key`")
        out[key] = value(depth + 1)
        skip()
        if (i >= s.length) throw BloomGoError("the JSON ends early")
        if (s[i] == ',') { i++; continue }
        if (s[i] == '}') { i++; return out }
        throw BloomGoError("the JSON has `${s[i]}` where `,` or `}` belongs")
      }
    }
  }
}

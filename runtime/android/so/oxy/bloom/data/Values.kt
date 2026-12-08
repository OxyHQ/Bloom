// The value operations of the data layer's records (`@oxy.so/bloom-data`'s share.ts) and the JSON its
// durable copy stores. A record is a Bloom value: a struct (a Kotlin data class, compared by value), or
// JSON-shaped data (maps, lists, strings, numbers, Booleans), which merges key by key as on the web.
package so.oxy.bloom.data

/**
 * `next`, with every part equal to the same part of `prev` replaced by `prev`'s: `prev` itself when
 * the two are equal, so a reader comparing by identity sees no change.
 */
@Suppress("UNCHECKED_CAST")
fun <T> share(prev: Any?, next: T): T {
  if (prev === next) return next
  if (prev is List<*> && next is List<*>) {
    var equal = prev.size == next.size
    val out = ArrayList<Any?>(next.size)
    for (i in next.indices) {
      val value = share(prev.getOrNull(i), next[i])
      out.add(value)
      if (i >= prev.size || value !== prev[i]) equal = false
    }
    return (if (equal) prev else out) as T
  }
  if (prev is Map<*, *> && next is Map<*, *>) {
    var equal = prev.size == next.size
    val out = LinkedHashMap<Any?, Any?>()
    for ((k, v) in next) {
      val value = share(prev[k], v)
      out[k] = value
      if (value !== prev[k] || !prev.containsKey(k)) equal = false
    }
    return (if (equal) prev else out) as T
  }
  return if (prev == next) prev as T else next
}

/**
 * `base` with `partial` merged in: maps merge key by key at any depth; anything else (a struct, a
 * list, a primitive) replaces. The result is shared with `base`.
 */
fun <T> merge(base: T, partial: Any?): T = share(base, mergeValue(base, partial))

@Suppress("UNCHECKED_CAST")
private fun <T> mergeValue(base: Any?, partial: Any?): T {
  if (partial !is Map<*, *> || base !is Map<*, *>) return partial as T
  val out = LinkedHashMap<Any?, Any?>(base)
  for ((k, v) in partial) {
    if (v == null && !partial.containsKey(k)) continue
    out[k] = mergeValue(base[k], v)
  }
  return out as T
}

/** JSON as `JSON.stringify` writes it, for JSON-shaped values; `null` for anything else (a struct). */
fun jsonOf(value: Any?): String? = StringBuilder().let { if (writeJson(it, value)) it.toString() else null }

private fun writeJson(out: StringBuilder, value: Any?): Boolean {
  when (value) {
    null -> out.append("null")
    is String -> out.append(hashKey(listOf(value)).let { it.substring(1, it.length - 1) })
    is Boolean -> out.append(value)
    is Long, is Int, is Short, is Byte -> out.append(value)
    is Number -> out.append(jsNumber(value.toDouble()))
    is List<*> -> {
      out.append('[')
      value.forEachIndexed { i, item ->
        if (i > 0) out.append(',')
        if (!writeJson(out, item)) return false
      }
      out.append(']')
    }
    is Map<*, *> -> {
      out.append('{')
      var first = true
      for ((k, v) in value) {
        if (v == null && k == null) continue
        if (!first) out.append(',')
        first = false
        writeJson(out, k.toString())
        out.append(':')
        if (!writeJson(out, v)) return false
      }
      out.append('}')
    }
    else -> return false
  }
  return true
}

/** JSON as `JSON.parse` reads it: numbers are doubles, objects keep their key order. */
fun parseJson(text: String): Any? = JsonReader(text).document()

private class JsonReader(private val s: String) {
  private var i = 0

  fun document(): Any? = value().also {
    skip()
    if (i != s.length) error("JSON: unexpected text at $i")
  }

  private fun value(): Any? {
    skip()
    return when (s[i]) {
      '"' -> string()
      '[' -> {
        i++
        val out = ArrayList<Any?>()
        skip()
        if (s[i] == ']') {
          i++
          return out
        }
        while (true) {
          out.add(value())
          skip()
          if (s[i++] == ']') return out
        }
        @Suppress("UNREACHABLE_CODE")
        out
      }
      '{' -> {
        i++
        val out = LinkedHashMap<String, Any?>()
        skip()
        if (s[i] == '}') {
          i++
          return out
        }
        while (true) {
          skip()
          val k = string()
          skip()
          i++
          out[k] = value()
          skip()
          if (s[i++] == '}') return out
        }
        @Suppress("UNREACHABLE_CODE")
        out
      }
      't' -> true.also { i += 4 }
      'f' -> false.also { i += 5 }
      'n' -> null.also { i += 4 }
      else -> {
        val start = i
        while (i < s.length && (s[i].isDigit() || s[i] in "+-.eE")) i++
        if (start == i) error("JSON: unexpected '${s[i]}' at $i")
        s.substring(start, i).toDouble()
      }
    }
  }

  private fun string(): String {
    i++
    val out = StringBuilder()
    while (s[i] != '"') {
      if (s[i] == '\\') {
        i++
        when (val e = s[i]) {
          'n' -> out.append('\n')
          't' -> out.append('\t')
          'r' -> out.append('\r')
          'b' -> out.append('\b')
          'f' -> out.append('\u000C')
          'u' -> {
            out.append(s.substring(i + 1, i + 5).toInt(16).toChar())
            i += 4
          }
          else -> out.append(e)
        }
      } else {
        out.append(s[i])
      }
      i++
    }
    i++
    return out.toString()
  }

  private fun skip() {
    while (i < s.length && s[i].isWhitespace()) i++
  }
}

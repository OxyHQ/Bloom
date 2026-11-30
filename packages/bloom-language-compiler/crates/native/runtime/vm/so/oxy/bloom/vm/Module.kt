// The Bloom VM (ADR 0004 D4): a Bloom IR module as the encoding holds it (docs/bloom-ir.mdx,
// "Encoding"), decoded with every check `crates/ir/src/binary.rs` makes: the magic, the version
// (this VM's major, a minor at most its own), no flags, every count within the bytes, every
// label, handler and line on an instruction, no unknown opcode or kind, no trailing bytes.
package so.oxy.bloom.vm

/** A module or a package the VM refuses, and why. */
class VmLoadError(message: String) : Exception(message)

/** A register's kind. `I`, `F` and `B` live in a `LongArray`, `R` in an `Array<Any?>`. */
object Kinds {
  const val I = 0
  const val F = 1
  const val B = 2
  const val R = 3

  fun letter(k: Int): Char = "ifbr"[k]
}

class IrConst(@JvmField val tag: Int, @JvmField val bits: Long, @JvmField val str: Int) {
  /** The register kind it loads into. */
  val kind: Int get() = when (tag) { 0 -> Kinds.I; 1 -> Kinds.F; else -> Kinds.R }
}

class IrCase(@JvmField val name: Int, @JvmField val fieldNames: IntArray, @JvmField val fieldKinds: IntArray)

/** A layout a module defines: a type the store build lacks, or a new layout at a cold start. */
class IrTypeDef(
  @JvmField val shape: Int,
  @JvmField val fieldNames: IntArray,
  @JvmField val fieldKinds: IntArray,
  @JvmField val cases: Array<IrCase>,
) {
  companion object {
    const val STRUCT = 0
    const val ENUM = 1
    const val CLASS = 2
  }
}

/** A type the module names: the store build's (its symbol and layout hash), or defined here. */
class IrType(@JvmField val symbol: Int, @JvmField val layout: Long, @JvmField val def: IrTypeDef?)

class IrImport(@JvmField val kind: Int, @JvmField val symbol: Int, @JvmField val sig: Long)

/**
 * A function as decoded: `ops[i]` is instruction `i`'s opcode and `args[i]` its operands as the
 * opcode table lays them out (a range is two, a table its count then its labels), with labels as
 * instruction indices.
 */
class IrFunction(
  @JvmField val symbol: Int,
  @JvmField val flags: Int,
  @JvmField val params: Int,
  @JvmField val captures: Int,
  @JvmField val kinds: IntArray,
  @JvmField val ops: IntArray,
  @JvmField val args: Array<IntArray>,
  /** `(start, end, target, register)` per handler, instruction indices. */
  @JvmField val handlers: Array<IntArray>,
  /** `(instruction, line)` pairs, flattened. */
  @JvmField val lines: IntArray,
) {
  fun has(flag: Int): Boolean = flags and flag != 0
}

class IrModule(
  @JvmField val name: String,
  @JvmField val major: Int,
  @JvmField val minor: Int,
  @JvmField val strings: Array<String>,
  @JvmField val consts: Array<IrConst>,
  @JvmField val types: Array<IrType>,
  @JvmField val imports: Array<IrImport>,
  @JvmField val functions: Array<IrFunction>,
) {
  fun string(i: Int): String = strings.getOrNull(i) ?: "<bad string $i>"

  companion object {
    /** Decodes a `.blir` module, or refuses it. */
    fun decode(bytes: ByteArray): IrModule = Reader(bytes).module()
  }
}

/** The first 8 bytes of a SHA-256, as one `Long` (big-endian: its hex reads the same). */
fun hash8(bytes: ByteArray, at: Int): Long {
  var v = 0L
  for (i in 0 until 8) v = (v shl 8) or (bytes[at + i].toLong() and 0xff)
  return v
}

private class Reader(private val b: ByteArray) {
  private var i = 0

  private fun fail(why: String): Nothing = throw VmLoadError("not a Bloom IR module: $why")

  private fun need(n: Int) {
    if (n < 0 || i + n > b.size) fail("truncated at byte $i")
  }

  fun u8(): Int { need(1); return b[i++].toInt() and 0xff }

  fun u16(): Int { need(2); val v = (b[i].toInt() and 0xff) or ((b[i + 1].toInt() and 0xff) shl 8); i += 2; return v }

  fun u32(): Int {
    need(4)
    val v = (b[i].toInt() and 0xff) or ((b[i + 1].toInt() and 0xff) shl 8) or
      ((b[i + 2].toInt() and 0xff) shl 16) or ((b[i + 3].toInt() and 0xff) shl 24)
    i += 4
    return v
  }

  fun u64(): Long {
    val lo = u32().toLong() and 0xffffffffL
    val hi = u32().toLong() and 0xffffffffL
    return lo or (hi shl 32)
  }

  fun h8(): Long { need(8); val v = hash8(b, i); i += 8; return v }

  fun str(): String {
    val n = u32()
    if (n < 0) fail("a string past the end")
    need(n)
    val s = try {
      java.nio.charset.StandardCharsets.UTF_8.newDecoder().decode(java.nio.ByteBuffer.wrap(b, i, n)).toString()
    } catch (_: java.nio.charset.CharacterCodingException) {
      fail("a string that is not UTF-8")
    }
    i += n
    return s
  }

  fun kind(): Int { val k = u8(); if (k > 3) fail("register kind $k"); return k }

  /** A count, refused when even `min` bytes each would pass the end. */
  fun count(min: Int): Int {
    val n = u32()
    if (n < 0 || n.toLong() * maxOf(min, 1) > (b.size - i)) fail("a count of ${n.toUInt()} past the end")
    return n
  }

  fun module(): IrModule {
    need(4)
    if (b[0] != 'B'.code.toByte() || b[1] != 'L'.code.toByte() || b[2] != 'I'.code.toByte() || b[3] != 'R'.code.toByte()) {
      fail("no BLIR magic")
    }
    i = 4
    val major = u16()
    val minor = u16()
    if (major != OpTable.MAJOR || minor > OpTable.MINOR) {
      fail("version $major.$minor; this VM runs ${OpTable.MAJOR}.${OpTable.MINOR}")
    }
    if (u32() != 0) fail("unknown flags")
    val name = str()
    val strings = Array(count(4)) { str() }
    val consts = Array(count(5)) {
      when (val tag = u8()) {
        0, 1 -> IrConst(tag, u64(), 0)
        2 -> IrConst(2, 0, u32())
        else -> fail("constant tag $tag")
      }
    }
    val types = Array(count(13)) {
      val symbol = u32()
      val layout = h8()
      val def = when (val d = u8()) {
        0 -> null
        1 -> {
          val shape = u8()
          if (shape > 2) fail("type shape $shape")
          val nf = u16()
          val fn = IntArray(nf)
          val fk = IntArray(nf)
          for (f in 0 until nf) { fn[f] = u32(); fk[f] = kind() }
          val cases = Array(u16()) {
            val cname = u32()
            val np = u16()
            val pn = IntArray(np)
            val pk = IntArray(np)
            for (f in 0 until np) { pn[f] = u32(); pk[f] = kind() }
            IrCase(cname, pn, pk)
          }
          IrTypeDef(shape, fn, fk, cases)
        }
        else -> fail("type flag $d")
      }
      IrType(symbol, layout, def)
    }
    val imports = Array(count(13)) {
      val k = u8()
      if (k < 1 || k > 5) fail("import kind $k")
      IrImport(k, u32(), h8())
    }
    val functions = Array(count(20)) { function() }
    if (i != b.size) fail("${b.size - i} bytes after the module")
    return IrModule(name, major, minor, strings, consts, types, imports, functions)
  }

  private fun function(): IrFunction {
    val symbol = u32()
    val flags = u16()
    val params = u16()
    val captures = u16()
    val kinds = IntArray(u16()) { kind() }
    val len = u32()
    if (len < 0) fail("code past the end")
    need(len)
    val start = i
    val end = i + len
    val ops = ArrayList<Int>()
    val args = ArrayList<IntArray>()
    val at = ArrayList<Int>()
    // (instruction, operand) of each label, resolved to an instruction index once all are read.
    val labels = ArrayList<Long>()
    while (i < end) {
      at.add(i - start)
      val op = u8()
      val layout = OpTable.OPERANDS[op] ?: fail("opcode 0x%02X".format(op))
      val a = ArrayList<Int>(layout.size + 2)
      for (o in layout) {
        when (o and 0xf) {
          Opd.DST, Opd.DST_OR_VOID, Opd.SRC, Opd.IDX -> a.add(u16())
          Opd.RANGE -> { a.add(u16()); a.add(u16()) }
          Opd.LABEL -> { labels.add((ops.size.toLong() shl 32) or a.size.toLong()); a.add(u32()) }
          Opd.TABLE -> {
            val n = u16()
            a.add(n)
            repeat(n) { labels.add((ops.size.toLong() shl 32) or a.size.toLong()); a.add(u32()) }
          }
          else -> a.add(u32())
        }
      }
      if (i > end) fail("an instruction past its function's code")
      ops.add(op)
      args.add(a.toIntArray())
    }
    val offsets = at.toIntArray()
    fun index(off: Int, what: String): Int {
      val k = java.util.Arrays.binarySearch(offsets, off)
      if (k < 0) fail("$what offset ${off.toUInt()} is not an instruction")
      return k
    }
    // A handler's end may be the code's end (one past the last instruction).
    fun indexOrEnd(off: Int, what: String): Int = if (off == len) offsets.size else index(off, what)
    for (l in labels) {
      val ins = (l ushr 32).toInt()
      val opd = (l and 0xffffffffL).toInt()
      args[ins][opd] = index(args[ins][opd], "a jump to")
    }
    val handlers = Array(u16()) {
      val s = u32()
      val e = u32()
      val t = u32()
      intArrayOf(index(s, "a handler's start"), indexOrEnd(e, "a handler's end"), index(t, "a handler's target"), u16())
    }
    val nl = count(8)
    val lines = IntArray(nl * 2)
    for (k in 0 until nl) {
      lines[2 * k] = index(u32(), "a line's")
      lines[2 * k + 1] = u32()
    }
    return IrFunction(symbol, flags, params, captures, kinds, ops.toIntArray(), args.toTypedArray(), handlers, lines)
  }
}

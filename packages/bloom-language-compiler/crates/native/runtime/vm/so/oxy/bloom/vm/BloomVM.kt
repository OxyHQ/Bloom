// The Bloom VM (ADR 0004, Bloom Updates, prototype): it loads a Bloom IR module (bloom-native
// `--target ir`, crates/native/src/ir.rs) and interprets its functions. What the IR calls as a
// native is the ahead-of-time compiled standard library (the same Kotlin functions the Kotlin
// backend's output calls), so an interpreted module pays the interpreter only for its own code.
//
// Values: Bloom's `Int` is a `Long`, `Double` a `Double`, `Bool`, `String`, `none` is `null`, a
// struct is a `BStruct` (its fields in the module's order), a list an `ArrayList`, a function a
// `FnRef` (an IR function) or a Kotlin function (a native). A fieldless enum's case is its
// ordinal (`Long`).
package so.oxy.bloom.vm

import java.nio.ByteBuffer
import java.nio.ByteOrder

/** A struct value: equal to another of the same type with equal fields (Bloom's `Equatable`). */
class BStruct(@JvmField val type: Int, @JvmField val fields: Array<Any?>) {
  override fun equals(other: Any?): Boolean =
    other is BStruct && other.type == type && fields.contentEquals(other.fields)

  override fun hashCode(): Int = type * 31 + fields.contentHashCode()
}

/** An IR function as a value. */
class FnRef(@JvmField val index: Int)

class Function(
  @JvmField val name: String,
  @JvmField val params: Int,
  @JvmField val locals: Int,
  @JvmField val consts: Array<Any?>,
  @JvmField val code: ByteArray,
)

/** A native: the AOT function the IR calls, by name; `vm` lets it call back into IR functions. */
fun interface Native {
  fun call(vm: BloomVM, args: Array<Any?>): Any?
}

class BloomVM(bytes: ByteArray, natives: Map<String, Native>) {
  @JvmField val functions: Array<Function>
  @JvmField val structNames: Array<String>
  private val counts: IntArray
  private val nativeTable: Array<Native>
  private val byName = HashMap<String, Int>()

  init {
    val b = ByteBuffer.wrap(bytes).order(ByteOrder.LITTLE_ENDIAN)
    val magic = ByteArray(4).also { b.get(it) }
    require(String(magic) == "BLIR") { "not Bloom IR" }
    require(b.short.toInt() == 1) { "Bloom IR version" }
    val strings = Array(b.int) {
      val n = b.int
      val s = ByteArray(n).also { b.get(it) }
      String(s, Charsets.UTF_8)
    }
    val nstructs = b.int
    counts = IntArray(nstructs)
    structNames = Array(nstructs) { i ->
      val name = strings[b.short.toInt() and 0xffff]
      counts[i] = b.short.toInt()
      repeat(counts[i]) { b.short }
      name
    }
    nativeTable = Array(b.int) {
      val name = strings[b.short.toInt() and 0xffff]
      natives[name] ?: Native { _, _ -> throw IllegalStateException("native $name is not bound") }
    }
    functions = Array(b.int) {
      val name = strings[b.short.toInt() and 0xffff]
      val params = b.short.toInt()
      val locals = b.short.toInt()
      val consts = arrayOfNulls<Any?>(b.int)
      for (i in consts.indices) {
        consts[i] = when (b.get().toInt()) {
          0 -> b.long
          1 -> b.double
          2 -> strings[b.short.toInt() and 0xffff]
          3 -> b.get().toInt() != 0
          else -> null
        }
      }
      val code = ByteArray(b.int).also { b.get(it) }
      Function(name, params, locals, consts, code)
    }
    functions.forEachIndexed { i, f -> byName[f.name] = i }
  }

  fun index(name: String): Int = byName[name] ?: throw IllegalArgumentException("no IR function $name")

  /** Calls an IR function by name. */
  fun call(name: String, vararg args: Any?): Any? = invoke(index(name), arrayOf(*args))

  /** Calls a function value (an IR function or a native) with `args`. */
  fun callValue(fn: Any?, vararg args: Any?): Any? = when (fn) {
    is FnRef -> invoke(fn.index, arrayOf(*args))
    is Native -> fn.call(this, arrayOf(*args))
    else -> throw IllegalStateException("not a function: $fn")
  }

  private fun u16(code: ByteArray, at: Int): Int = (code[at].toInt() and 0xff) or ((code[at + 1].toInt() and 0xff) shl 8)

  private fun u32(code: ByteArray, at: Int): Int =
    (code[at].toInt() and 0xff) or ((code[at + 1].toInt() and 0xff) shl 8) or
      ((code[at + 2].toInt() and 0xff) shl 16) or ((code[at + 3].toInt() and 0xff) shl 24)

  @Suppress("UNCHECKED_CAST")
  fun invoke(index: Int, args: Array<Any?>): Any? {
    val f = functions[index]
    val code = f.code
    val consts = f.consts
    val locals = arrayOfNulls<Any?>(maxOf(f.locals, args.size))
    System.arraycopy(args, 0, locals, 0, args.size)
    val stack = arrayOfNulls<Any?>(32)
    var sp = 0
    var pc = 0
    while (true) {
      when (code[pc].toInt()) {
        1 -> { stack[sp++] = consts[u16(code, pc + 1)]; pc += 3 }
        2 -> { stack[sp++] = locals[u16(code, pc + 1)]; pc += 3 }
        3 -> { locals[u16(code, pc + 1)] = stack[--sp]; pc += 3 }
        4 -> { sp--; pc += 1 }
        5 -> { stack[sp - 1] = (stack[sp - 1] as BStruct).fields[u16(code, pc + 1)]; pc += 3 }
        6 -> {
          val type = u16(code, pc + 1)
          val n = fieldCount(type)
          val fields = arrayOfNulls<Any?>(n)
          sp -= n
          System.arraycopy(stack, sp, fields, 0, n)
          stack[sp++] = BStruct(type, fields)
          pc += 3
        }
        7 -> {
          val callee = u16(code, pc + 1)
          val argc = code[pc + 3].toInt() and 0xff
          val a = arrayOfNulls<Any?>(argc)
          sp -= argc
          System.arraycopy(stack, sp, a, 0, argc)
          stack[sp++] = invoke(callee, a)
          pc += 4
        }
        8 -> {
          val n = nativeTable[u16(code, pc + 1)]
          val argc = code[pc + 3].toInt() and 0xff
          if (argc == 255) {
            stack[sp++] = n
          } else {
            val a = arrayOfNulls<Any?>(argc)
            sp -= argc
            System.arraycopy(stack, sp, a, 0, argc)
            stack[sp++] = n.call(this, a)
          }
          pc += 4
        }
        9 -> { stack[sp++] = FnRef(u16(code, pc + 1)); pc += 3 }
        10 -> return stack[sp - 1]
        11 -> pc = u32(code, pc + 1)
        12 -> { pc = if (stack[--sp] as Boolean) pc + 5 else u32(code, pc + 1) }
        13 -> { sp--; stack[sp - 1] = (stack[sp - 1] as Long) + (stack[sp] as Long); pc += 1 }
        14 -> { sp--; stack[sp - 1] = (stack[sp - 1] as Long) - (stack[sp] as Long); pc += 1 }
        15 -> { sp--; stack[sp - 1] = (stack[sp - 1] as Long) * (stack[sp] as Long); pc += 1 }
        16 -> { sp--; stack[sp - 1] = (stack[sp - 1] as Long) / (stack[sp] as Long); pc += 1 }
        17 -> { sp--; stack[sp - 1] = (stack[sp - 1] as Long) % (stack[sp] as Long); pc += 1 }
        18 -> { sp--; stack[sp - 1] = (stack[sp - 1] as Long) < (stack[sp] as Long); pc += 1 }
        19 -> { sp--; stack[sp - 1] = (stack[sp - 1] as Long) <= (stack[sp] as Long); pc += 1 }
        20 -> { sp--; stack[sp - 1] = (stack[sp - 1] as Long) > (stack[sp] as Long); pc += 1 }
        21 -> { sp--; stack[sp - 1] = (stack[sp - 1] as Long) >= (stack[sp] as Long); pc += 1 }
        22 -> { sp--; stack[sp - 1] = (stack[sp - 1] as Double) + (stack[sp] as Double); pc += 1 }
        23 -> { sp--; stack[sp - 1] = (stack[sp - 1] as Double) - (stack[sp] as Double); pc += 1 }
        24 -> { sp--; stack[sp - 1] = (stack[sp - 1] as Double) * (stack[sp] as Double); pc += 1 }
        25 -> { sp--; stack[sp - 1] = (stack[sp - 1] as Double) / (stack[sp] as Double); pc += 1 }
        26 -> { sp--; stack[sp - 1] = (stack[sp - 1] as Double) < (stack[sp] as Double); pc += 1 }
        27 -> { sp--; stack[sp - 1] = (stack[sp - 1] as Double) > (stack[sp] as Double); pc += 1 }
        28 -> { sp--; stack[sp - 1] = stack[sp - 1] == stack[sp]; pc += 1 }
        29 -> { sp--; stack[sp - 1] = stack[sp - 1] != stack[sp]; pc += 1 }
        30 -> { stack[sp - 1] = !(stack[sp - 1] as Boolean); pc += 1 }
        31 -> { stack[sp - 1] = -(stack[sp - 1] as Long); pc += 1 }
        32 -> {
          val n = u16(code, pc + 1)
          val sb = StringBuilder()
          for (i in sp - n until sp) sb.append(show(stack[i]))
          sp -= n
          stack[sp++] = sb.toString()
          pc += 3
        }
        33 -> {
          val n = u16(code, pc + 1)
          val list = ArrayList<Any?>(maxOf(n, 4))
          for (i in sp - n until sp) list.add(stack[i])
          sp -= n
          stack[sp++] = list
          pc += 3
        }
        34 -> { sp--; stack[sp - 1] = (stack[sp - 1] as List<Any?>)[(stack[sp] as Long).toInt()]; pc += 1 }
        35 -> { stack[sp - 1] = (stack[sp - 1] as List<Any?>).size.toLong(); pc += 1 }
        36 -> { pc = if (stack[sp - 1] != null) u32(code, pc + 1) else { sp--; pc + 5 } }
        else -> throw IllegalStateException("bad opcode ${code[pc]} at $pc in ${f.name}")
      }
    }
  }

  private fun fieldCount(type: Int): Int = counts[type]

  /** A value as `"\(x)"` writes it. */
  private fun show(v: Any?): String = when (v) {
    null -> "nil"
    is Double -> if (v == Math.floor(v) && !v.isInfinite() && Math.abs(v) < 1e16) "${v.toLong()}.0" else v.toString()
    else -> v.toString()
  }
}

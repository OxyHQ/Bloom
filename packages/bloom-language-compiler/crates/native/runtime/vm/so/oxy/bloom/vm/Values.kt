// The Bloom VM's own values: closures (platform function values, so AOT code calls one as it
// calls a Kotlin lambda), a callee as a function value, and the tables of layouts a patch defines.
// Every other value is the AOT code's own.
package so.oxy.bloom.vm

import kotlin.coroutines.Continuation

/** Register helpers: a value boxed from its kind, and stored into one. */
internal object Regs {
  @JvmStatic fun box(p: LongArray, r: Array<Any?>, at: Int, kind: Int): Any? = when (kind) {
    Kinds.I -> p[at]
    Kinds.F -> Double.fromBits(p[at])
    Kinds.B -> p[at] != 0L
    else -> r[at]
  }

  @JvmStatic fun store(p: LongArray, r: Array<Any?>, at: Int, kind: Int, v: Any?) {
    when (kind) {
      Kinds.I -> p[at] = unboxI(v)
      Kinds.F -> p[at] = unboxF(v).toRawBits()
      Kinds.B -> p[at] = if (unboxB(v)) 1L else 0L
      Kinds.R -> r[at] = v
    }
  }

  @JvmStatic fun unboxI(v: Any?): Long = v as? Long ?: throw VmTrap(if (v == null) "unwrapped an `Int?` that is none" else "not an Int: $v")

  @JvmStatic fun unboxF(v: Any?): Double = v as? Double ?: throw VmTrap(if (v == null) "unwrapped a `Double?` that is none" else "not a Double: $v")

  @JvmStatic fun unboxB(v: Any?): Boolean = v as? Boolean ?: throw VmTrap(if (v == null) "unwrapped a `Bool?` that is none" else "not a Bool: $v")

  /** Copies register `from` (kind `fk`) of one frame to `to` (kind `tk`), boxing or unboxing. */
  @JvmStatic fun move(p: LongArray, r: Array<Any?>, from: Int, fk: Int, to: Int, tk: Int) {
    if (fk == tk) {
      if (fk == Kinds.R) r[to] = r[from] else p[to] = p[from]
    } else {
      store(p, r, to, tk, box(p, r, from, fk))
    }
  }
}

/**
 * A closure of a VM function over its captures (`CLOSURE`, `FUNC_LOCAL`, a patched function as a
 * value). It is a platform function value of every arity, so a closure that crosses into AOT code
 * is called as any Kotlin lambda is; the VM calls it directly. Its `arity` is its function's (an
 * async one's continuation counted, as a `suspend` lambda's is): Kotlin's `is Function2<*, *, *>`
 * reads it, so an adapter tells a two-parameter closure from a one-parameter one.
 */
class VmClosure private constructor(
  @JvmField val fn: VmFunction,
  @JvmField val capP: LongArray?,
  @JvmField val capR: Array<Any?>?,
) : Function0<Any?>, Function1<Any?, Any?>, Function2<Any?, Any?, Any?>, Function3<Any?, Any?, Any?, Any?>,
  Function4<Any?, Any?, Any?, Any?, Any?>, Function5<Any?, Any?, Any?, Any?, Any?, Any?>,
  Function6<Any?, Any?, Any?, Any?, Any?, Any?, Any?>, kotlin.jvm.internal.FunctionBase<Any?> {
  override val arity: Int get() = if (fn.async) fn.params + 1 else fn.params

  override fun invoke(): Any? = call(arrayOf())

  override fun invoke(p1: Any?): Any? = call(arrayOf(p1))

  override fun invoke(p1: Any?, p2: Any?): Any? = call(arrayOf(p1, p2))

  override fun invoke(p1: Any?, p2: Any?, p3: Any?): Any? = call(arrayOf(p1, p2, p3))

  override fun invoke(p1: Any?, p2: Any?, p3: Any?, p4: Any?): Any? = call(arrayOf(p1, p2, p3, p4))

  override fun invoke(p1: Any?, p2: Any?, p3: Any?, p4: Any?, p5: Any?): Any? = call(arrayOf(p1, p2, p3, p4, p5))

  override fun invoke(p1: Any?, p2: Any?, p3: Any?, p4: Any?, p5: Any?, p6: Any?): Any? = call(arrayOf(p1, p2, p3, p4, p5, p6))

  private fun call(args: Array<Any?>): Any? {
    // An async closure called by Kotlin as a `suspend` function: its continuation comes last.
    if (fn.async && args.size == fn.params + 1 && args[fn.params] is Continuation<*>) {
      @Suppress("UNCHECKED_CAST")
      val cont = args[fn.params] as Continuation<Any?>
      val own = args.copyOf(fn.params)
      val body: suspend () -> Any? = { Async.invokeBoxed(fn, own, capP, capR) }
      @Suppress("UNCHECKED_CAST")
      return (body as Function1<Continuation<Any?>, Any?>).invoke(cont)
    }
    if (args.size != fn.params) throw VmTrap("${fn.symbol} takes ${fn.params} arguments, given ${args.size}")
    return Interp.invokeBoxed(fn, args, capP, capR)
  }

  override fun toString(): String = "(closure ${fn.symbol})"

  companion object {
    @JvmStatic fun of(fn: VmFunction, capP: LongArray?, capR: Array<Any?>?): VmClosure = VmClosure(fn, capP, capR)
  }
}

/** A callee (an AOT function or a native) as a function value, when its adapter has none. */
class CalleeFunction(@JvmField val callee: Callee) :
  Function0<Any?>, Function1<Any?, Any?>, Function2<Any?, Any?, Any?>, Function3<Any?, Any?, Any?, Any?>,
  Function4<Any?, Any?, Any?, Any?, Any?> {
  override fun invoke(): Any? = call(arrayOf())

  override fun invoke(p1: Any?): Any? = call(arrayOf(p1))

  override fun invoke(p1: Any?, p2: Any?): Any? = call(arrayOf(p1, p2))

  override fun invoke(p1: Any?, p2: Any?, p3: Any?): Any? = call(arrayOf(p1, p2, p3))

  override fun invoke(p1: Any?, p2: Any?, p3: Any?, p4: Any?): Any? = call(arrayOf(p1, p2, p3, p4))

  private fun call(args: Array<Any?>): Any? {
    val st = VmStack.current()
    val sp0 = st.enter()
    try {
      val b = st.push(args.size)
      for (k in args.indices) {
        val kind = kindOf(callee.kinds[k])
        Regs.store(st.p, st.r, b + k, kind, args[k])
      }
      return callee.call(st.p, st.r, b)
    } finally {
      st.leave(sp0)
    }
  }
}

internal fun kindOf(letter: Char): Int = when (letter) { 'i' -> Kinds.I; 'f' -> Kinds.F; 'b' -> Kinds.B; else -> Kinds.R }

/**
 * A value of a layout a patch defines (a type the store build lacks, or a model's new layout at a
 * cold start). Equal to another of its type with equal fields, as a data class is.
 */
class VmStruct(@JvmField val table: DefinedTable, @JvmField val fields: Array<Any?>) {
  override fun equals(other: Any?): Boolean = other is VmStruct && other.table === table && fields.contentEquals(other.fields)

  override fun hashCode(): Int = System.identityHashCode(table) * 31 + fields.contentHashCode()

  override fun toString(): String = table.symbol.substringAfterLast('.') + "(" + fields.joinToString(", ") + ")"
}

/** An enum value of a defined layout: its case and payload. */
class VmCase(@JvmField val table: DefinedTable, @JvmField val case: Int, @JvmField val payload: Array<Any?>) {
  override fun equals(other: Any?): Boolean =
    other is VmCase && other.table === table && other.case == case && payload.contentEquals(other.payload)

  override fun hashCode(): Int = (System.identityHashCode(table) * 31 + case) * 31 + payload.contentHashCode()

  override fun toString(): String = table.caseName(case) + if (payload.isEmpty()) "" else "(" + payload.joinToString(", ") + ")"
}

/** The table of a layout the module defines: its values are `VmStruct`s and `VmCase`s, fields boxed. */
class DefinedTable(symbol: String, layout: Long, @JvmField val def: IrTypeDef, private val m: IrModule) :
  TypeTable(symbol, layout, def.shape, String(CharArray(def.fieldKinds.size) { Kinds.letter(def.fieldKinds[it]) })) {
  override fun isInstance(o: Any?): Boolean = (o is VmStruct && o.table === this) || (o is VmCase && o.table === this)

  private val units = arrayOfNulls<VmCase>(def.cases.size).also { u ->
    for (c in def.cases.indices) if (def.cases[c].fieldNames.isEmpty()) u[c] = VmCase(this, c, emptyArray())
  }

  fun caseName(c: Int): String = m.string(def.cases[c].name)

  override fun make(p: LongArray, r: Array<Any?>, at: Int): Any =
    VmStruct(this, Array(def.fieldKinds.size) { Regs.box(p, r, at + it, def.fieldKinds[it]) })

  override fun get(o: Any, i: Int): Any? = (o as VmStruct).fields[i]

  override fun with(o: Any, i: Int, p: LongArray, r: Array<Any?>, reg: Int): Any {
    val s = o as VmStruct
    val f = s.fields.copyOf()
    f[i] = Regs.box(p, r, reg, def.fieldKinds[i])
    return VmStruct(this, f)
  }

  override fun set(o: Any, i: Int, p: LongArray, r: Array<Any?>, reg: Int) {
    (o as VmStruct).fields[i] = Regs.box(p, r, reg, def.fieldKinds[i])
  }

  override fun case(o: Any): Int = (o as VmCase).case

  override fun caseValue(c: Int): Any? = units[c]

  override fun makeCase(c: Int, p: LongArray, r: Array<Any?>, at: Int): Any {
    val kinds = def.cases[c].fieldKinds
    return VmCase(this, c, Array(kinds.size) { Regs.box(p, r, at + it, kinds[it]) })
  }

  override fun payload(o: Any, c: Int, f: Int): Any? = (o as VmCase).payload[f]

  override fun caseKinds(c: Int): String = String(CharArray(def.cases[c].fieldKinds.size) { Kinds.letter(def.cases[c].fieldKinds[it]) })
}

/** A UI native the runtime dispatches by its symbol (`ui.node.*`, `ui.mod.*`): the view driver's. */
class UiNative(@JvmField val symbol: String)

/** Design tokens by name (`TOKEN`), as the UI host makes them. */
internal object Tokens {
  fun of(ui: UiHost, name: String): Any = name
}

// The Bloom VM on ART (ADR 0004 D4, Bloom Updates): a patch's modules linked against the store
// build and quickened, ready for the interpreter (Interp.kt).
//
// - Registers: every function has one numbering for all kinds, each register both a `LongArray`
//   slot (an `Int`, a `Double`'s bits, a `Bool` as 0 or 1) and an `Array<Any?>` slot (any other
//   value, as the AOT code holds it), of which its kind uses one. A range of any kinds stays
//   contiguous, so a call passes its arguments in place and a type table reads a struct's fields
//   straight from the caller's registers, with no boxing.
// - Frames live on a per-thread stack (`VmStack`): a call pushes the callee's registers above the
//   caller's and pops them on return, clearing its references for the GC.
// - Quickening (docs/bloom-ir.mdx, "What the VMs provide"): each import resolved once (a native,
//   an AOT function or a patched one, a type table, a global); a `CALL` of this patch's own
//   binding made direct; every value-producing instruction specialised by its destination's kind;
//   a compare followed by its branch fused.
package so.oxy.bloom.vm

/** A thread's VM stack: the registers of every VM frame running on it, and the last return. */
class VmStack {
  @JvmField var p = LongArray(1024)
  @JvmField var r = arrayOfNulls<Any?>(1024)
  @JvmField var sp = 0

  /** The frame an AOT guard reserved (`VmEntry.begin`), whose arguments it writes. */
  @JvmField var base = 0

  /** The `sp` before that guard's entry, which its `end*` returns the stack to. */
  @JvmField var entrySp = 0

  /**
   * Entries from AOT code running on this thread (a guard's, a closure's, a host's): a safe point
   * needs none anywhere (BloomPatch). Only an entry counts, not each VM call within it.
   */
  @Volatile @JvmField var depth = 0

  /** The highest `sp` since the outermost entry: its references are cleared when it returns. */
  @JvmField var high = 0

  // VM frames below the running one, within an `exec`: each caller's function, register base and
  // the pc of its call. A VM-to-VM call is a frame record, not a JVM call.
  @JvmField var fns = arrayOfNulls<VmFunction>(64)
  @JvmField var fbs = IntArray(64)
  @JvmField var fpcs = IntArray(64)
  @JvmField var fsp = 0

  fun pushFrame(fn: VmFunction, b: Int, pc: Int) {
    val i = fsp
    if (i == fns.size) {
      if (i >= MAX_FRAMES) throw VmTrap("the VM's stack overflowed ($i frames)")
      fns = fns.copyOf(i * 2)
      fbs = fbs.copyOf(i * 2)
      fpcs = fpcs.copyOf(i * 2)
    }
    fns[i] = fn
    fbs[i] = b
    fpcs[i] = pc
    fsp = i + 1
  }

  // The last `RET`: its kind, and its value in `retP` (i, f, b) or `retR` (r).
  @JvmField var retKind = Kinds.R
  @JvmField var retP = 0L
  @JvmField var retR: Any? = null

  /**
   * A frame of `n` registers on top; its base. `p`/`r` may be new arrays after it. A frame's
   * registers are not cleared: IR writes a register before it reads it (the lowering's rule), and
   * references are dropped when the outermost entry returns ([leave]).
   */
  fun push(n: Int): Int {
    val b = sp
    val e = b + n
    if (e > p.size) grow(e)
    sp = e
    if (e > high) high = e
    return b
  }

  /** Pops the frame at `b` (and anything above it). */
  fun pop(b: Int) {
    sp = b
  }

  /** An entry from AOT code begins: its frame is pushed by the caller after this. */
  fun enter(): Int {
    depth++
    return sp
  }

  /** The entry that began at `sp0` returns: the stack is back to `sp0`, and when it was the outermost one, every reference it left is dropped. */
  fun leave(sp0: Int) {
    sp = sp0
    if (--depth == 0) {
      java.util.Arrays.fill(r, 0, high, null)
      high = 0
      retR = null
    }
  }

  private fun grow(need: Int) {
    if (need > MAX) throw VmTrap("the VM's stack overflowed ($need registers)")
    var n = p.size
    while (n < need) n *= 2
    p = p.copyOf(n)
    r = r.copyOf(n)
  }

  /** The last result, boxed. */
  fun result(): Any? = when (retKind) {
    Kinds.I -> retP
    Kinds.F -> Double.fromBits(retP)
    Kinds.B -> retP != 0L
    else -> retR
  }

  companion object {
    /** 4 Mi registers (64 MiB of `p` and `r`): Swift's own stack would have overflowed by then. */
    const val MAX = 1 shl 22

    /** 1 Mi frames: deeper recursion is Swift's stack overflow too. */
    const val MAX_FRAMES = 1 shl 20
    private val local = ThreadLocal.withInitial { VmStack().also { VmStacks.register(it) } }

    @JvmStatic fun current(): VmStack = local.get()
  }
}

/** Every thread's stack, so a safe point can see that no VM frame runs anywhere. */
object VmStacks {
  private val all = java.util.Collections.synchronizedList(ArrayList<java.lang.ref.WeakReference<VmStack>>())

  fun register(s: VmStack) {
    all.add(java.lang.ref.WeakReference(s))
  }

  /** No VM frame on any thread. */
  fun idle(): Boolean = synchronized(all) {
    all.removeAll { it.get() == null }
    all.all { (it.get()?.depth ?: 0) == 0 }
  }
}

/** A loaded function: its IR, and its quickened code once its patch is linked. */
class VmFunction(@JvmField val module: VmModule, @JvmField val ir: IrFunction, @JvmField val symbol: String) {
  /** The code it runs: its IR, with small callees inlined at link time (`Inliner`). */
  @JvmField var body: IrFunction = ir
  @JvmField var nregs = ir.kinds.size
  @JvmField var kinds = ir.kinds
  @JvmField val params = ir.params
  @JvmField val captures = ir.captures
  @JvmField val async = ir.has(Flags.ASYNC)
  @JvmField val view = ir.has(Flags.VIEW)
  @JvmField val builder = ir.has(Flags.BUILDER)

  /** Its parameters' kinds, one letter each (a callee's `kinds`). */
  @JvmField val paramKinds = String(CharArray(ir.params) { Kinds.letter(ir.kinds[it]) })

  /** Quickened code: `Q` opcodes and their operands, labels as indices into it. */
  @JvmField var code = IntArray(0)

  /**
   * Whether it is linked: inlined and quickened, with every function its code can reach. A patch
   * loaded `lazy` links a function at its first entry from the store build (`VmPatch.ensure`).
   */
  @JvmField @Volatile var linked = false

  /** What the code names: callees, tables, globals, constants. */
  @JvmField var pool = arrayOfNulls<Any?>(0)

  /** Handlers, quickened: `(start, end, target, register)` per handler, pcs into `code`. */
  @JvmField var handlers = IntArray(0)

  /** Each IR instruction's pc in `code`, plus one past the end. */
  @JvmField var pcs = IntArray(0)

  /**
   * The view frame's props this function reads, itself or through the closures it makes (`PROP`):
   * the view driver keys a content closure's memo on these only, as an AOT lambda captures only
   * what it reads.
   */
  val propsRead: IntArray by lazy {
    val seen = HashSet<VmFunction>()
    val out = java.util.TreeSet<Int>()
    fun walk(f: VmFunction) {
      if (!seen.add(f)) return
      for (k in f.ir.ops.indices) {
        when (f.ir.ops[k]) {
          Op.PROP -> out.add(f.ir.args[k][2])
          Op.CLOSURE, Op.FUNC_LOCAL -> walk(f.module.functions[f.ir.args[k][1]])
        }
      }
    }
    walk(this)
    out.toIntArray()
  }

  /** Each IR instruction's operands as quickening planned them (a driver performs a `YIELD` with these). */
  @JvmField var args: Array<IntArray> = ir.args

  override fun toString(): String = symbol
}

/** One loaded module: its functions, linked against the host and the rest of its patch. */
class VmModule(@JvmField val ir: IrModule) {
  @JvmField val functions = Array(ir.functions.size) { VmFunction(this, ir.functions[it], ir.string(ir.functions[it].symbol)) }

  /** Each import as the linker resolved it (a `VmFunction`, a `Callee`, a `GlobalRef`…), once. */
  @JvmField val resolved = arrayOfNulls<Any?>(ir.imports.size)

  /** The module's types: the host's tables, or tables of layouts it defines. */
  @JvmField var types = arrayOfNulls<TypeTable>(0)

  fun function(symbol: String): VmFunction? = functions.firstOrNull { it.symbol == symbol }
}

/**
 * A patch: its modules verified, checked against the store build and linked. Its functions that
 * are not `local` are its bindings, which `BloomPatch` puts in the guards' slots.
 */
class VmPatch(@JvmField val host: BloomHost, @JvmField val modules: List<VmModule>) {
  private val linkers = HashMap<VmModule, Linker>()

  internal fun linker(m: VmModule): Linker = linkers.getOrPut(m) { Linker(host, this, m) }

  /** Its bindings by symbol. */
  @JvmField val bindings: Map<String, VmFunction> = HashMap<String, VmFunction>().also { m ->
    for (mod in modules) for (f in mod.functions) if (!f.ir.has(Flags.LOCAL)) m[f.symbol] = f
  }

  /** A type a module defines over one the store build has: its layout changed, a cold start's. */
  @JvmField val changesLayouts: Boolean = modules.any { mod ->
    mod.ir.types.any { t -> t.def != null && host.type(mod.ir.string(t.symbol)) != null }
  }

  /** Calls the patch's binding `symbol` with boxed arguments (a test's or a host's entry). */
  fun call(symbol: String, vararg args: Any?): Any? {
    val f = bindings[symbol] ?: throw IllegalArgumentException("the patch binds no `$symbol`")
    if (!f.linked) ensure(f)
    return Interp.invokeBoxed(f, arrayOf(*args), null, null)
  }

  /**
   * Links `f` and every function of the patch its code can reach (its calls, closures and function
   * values, found in each quickened function's pool), so code running on the VM only ever reaches
   * linked code. An entry from the store build calls it when `f` is not linked yet.
   */
  fun ensure(f: VmFunction) {
    synchronized(this) {
      if (f.linked) return
      val work = ArrayDeque<VmFunction>()
      val seen = HashSet<VmFunction>()
      work.add(f)
      seen.add(f)
      val done = ArrayList<VmFunction>()
      while (work.isNotEmpty()) {
        val g = work.removeFirst()
        if (g.linked) continue
        linker(g.module).linkOne(g)
        done.add(g)
        // What its code names: quickened calls and values (the pool), and the calls a driver
        // performs from the IR (an async call, a view's content), by their imports.
        val reach = ArrayList<Any?>()
        reach.addAll(g.pool)
        val body = g.body
        for (k in body.ops.indices) {
          val a = body.args[k]
          when (body.ops[k]) {
            Op.CALL, Op.FUNC -> reach.add(linker(g.module).callee(a[1]))
            Op.CALL_LOCAL, Op.CLOSURE, Op.FUNC_LOCAL -> reach.add(g.module.functions[a[1]])
          }
        }
        for (v in reach) {
          val h = when (v) {
            is VmFunction -> v
            is VmClosure -> v.fn
            else -> null
          }
          if (h != null && !h.linked && seen.add(h)) work.add(h)
        }
      }
      // Published together, once all of them are: another thread sees linked code or none.
      for (g in done) g.linked = true
    }
  }

  companion object {
    /**
     * Decodes, verifies, checks against `host` and links `modules` (the `.blir` bytes). `lazy`
     * (a cold start's patch, bound on the main thread before the first frame) leaves each
     * function's inlining and quickening to its first entry: the main thread pays only for the
     * check, and for the functions the first frames run.
     */
    fun load(host: BloomHost, modules: List<ByteArray>, lazy: Boolean = false): VmPatch {
      val decoded = modules.map { IrModule.decode(it) }
      val errors = ArrayList<String>()
      for (m in decoded) errors += Verify.errors(m)
      if (errors.isNotEmpty()) throw VmLoadError("the patch does not verify:\n" + errors.joinToString("\n"))
      val vms = decoded.map { VmModule(it) }
      val patch = VmPatch(host, vms)
      for (m in vms) patch.linker(m).check()
      for (m in vms) patch.linker(m).types()
      if (!lazy) {
        for (m in vms) patch.linker(m).link()
        for (m in vms) for (f in m.functions) f.linked = true
      }
      return patch
    }
  }
}

/**
 * The loader's ABI check (`Abi::check_module`) and the quickener. Every import must name what
 * the store build (or the patch) has, with the same signature hash; every type the store build's
 * layout, unless the module defines it.
 */
internal class Linker(val host: BloomHost, val patch: VmPatch, val m: VmModule) {
  private val ir = m.ir

  fun check() {
    val errors = ArrayList<String>()
    for (imp in ir.imports) {
      val sym = ir.string(imp.symbol)
      val patched = imp.kind == ImportKinds.FN && patch.bindings.containsKey(sym)
      if (patched) continue
      val sig = host.signature(imp.kind, sym)
      if (sig == null) {
        // An environment key or a UI native the runtime dispatches by name is the UI host's.
        if (imp.kind == ImportKinds.NATIVE && sym.startsWith("ui.")) continue
        if (imp.kind == ImportKinds.ENV || imp.kind == ImportKinds.VIEW) continue
        errors += "`$sym` (${kindWord(imp.kind)}) is not in the store build"
      } else if (imp.kind == ImportKinds.NATIVE && sig != imp.sig && sig != ANY_SIG) {
        errors += "`$sym` has another signature in the store build"
      }
    }
    for (t in ir.types) {
      val sym = ir.string(t.symbol)
      if (t.def != null || sym.startsWith("std.")) continue
      val table = host.type(sym)
      if (table == null) errors += "the type `$sym` is not in the store build"
      else if (table.layout != t.layout) errors += "the type `$sym` has another layout in the store build"
    }
    if (errors.isNotEmpty()) throw VmLoadError("module ${ir.name} does not fit the store build:\n" + errors.joinToString("\n"))
  }

  /** The module's type tables: the store build's, or the layouts it defines. */
  fun types() {
    m.types = Array(ir.types.size) { i ->
      val t = ir.types[i]
      val sym = ir.string(t.symbol)
      val def = t.def
      if (def != null) DefinedTable(sym, t.layout, def, ir) else host.type(sym)
    }
  }

  /** Every function of the module, inlined then quickened. */
  fun link() {
    for (f in m.functions) inline(f)
    for (f in m.functions) Quickener(f).run()
  }

  /** One function (a lazy patch's, at its first entry). Quickening reads only its callees' IR. */
  fun linkOne(f: VmFunction) {
    inline(f)
    Quickener(f).run()
  }

  private fun inline(f: VmFunction) {
    f.body = Inliner(f).run()
    f.nregs = f.body.kinds.size
    f.kinds = f.body.kinds
  }

  private fun kindWord(k: Int) = when (k) { 1 -> "fn"; 2 -> "native"; 3 -> "global"; 4 -> "view"; else -> "env" }

  /** Resolves import `i` to what it calls or reads. */
  fun callee(i: Int): Any = m.resolved[i] ?: resolveImport(i).also { m.resolved[i] = it }

  private fun resolveImport(i: Int): Any {
    val imp = ir.imports[i]
    val sym = ir.string(imp.symbol)
    return when (imp.kind) {
      ImportKinds.FN -> patch.bindings[sym] ?: host.function(sym) ?: throw VmLoadError("no function `$sym`")
      ImportKinds.NATIVE -> host.native(sym) ?: host.ui?.let { UiNative(sym) } ?: throw VmLoadError("no native `$sym`")
      ImportKinds.GLOBAL -> host.global(sym) ?: throw VmLoadError("no global `$sym`")
      ImportKinds.ENV -> host.ui?.env(sym) ?: throw VmLoadError("no environment key `$sym`")
      else -> sym
    }
  }

  /**
   * Inlines a function's small callees (as hermesc -O does): a direct `CALL` or `CALL_LOCAL` of a
   * function of the same module and patch with no handlers, captures or suspension, of at most
   * [MAX] instructions, whose arguments and results have its kinds. The callee's registers are
   * appended to the caller's, its labels relocated, each `RET` a move into the call's destination
   * and a jump past it. The caller's labels, handlers and lines are remapped, so a throw inside the
   * inlined code lands where it would have from the call. A function that yields to a driver (a
   * view's body, a builder, an async function) is left as it is.
   */
  inner class Inliner(val f: VmFunction) {
    private val fi = f.ir

    private fun target(i: Int): IrFunction? {
      val op = fi.ops[i]
      if (op != Op.CALL && op != Op.CALL_LOCAL) return null
      val a = fi.args[i]
      val g = (if (op == Op.CALL_LOCAL) m.functions[a[1]] else callee(a[1])) as? VmFunction ?: return null
      val gi = g.ir
      if (g === f || g.module !== f.module || gi.handlers.isNotEmpty() || gi.captures != 0 || gi.ops.size > MAX) return null
      if (gi.flags and (Flags.ASYNC or Flags.VIEW or Flags.BUILDER or Flags.ACTOR) != 0) return null
      if (gi.ops.any { it in Op.STATE..Op.HOOK || it == Op.AWAIT }) return null
      if (a[3] != gi.params) return null
      for (k in 0 until a[3]) if (fi.kinds[a[2] + k] != gi.kinds[k]) return null
      val d = a[0]
      for (j in gi.ops.indices) {
        when (gi.ops[j]) {
          Op.RET -> if (d != VOID && fi.kinds[d] != gi.kinds[gi.args[j][0]]) return null
          Op.RET_UNIT -> if (d != VOID && fi.kinds[d] != Kinds.R) return null
        }
      }
      return gi
    }

    /** Each callee instruction's size once inlined: a `RET` into a destination is a move and a jump. */
    private fun size(g: IrFunction, j: Int, d: Int): Int = when (g.ops[j]) {
      Op.RET, Op.RET_UNIT -> if (d != VOID) 2 else 1
      else -> 1
    }

    fun run(): IrFunction {
      if (fi.flags and (Flags.ASYNC or Flags.VIEW or Flags.BUILDER) != 0) return fi
      if (fi.ops.any { it in Op.STATE..Op.HOOK || it == Op.AWAIT }) return fi
      val n = fi.ops.size
      val inl = arrayOfNulls<IrFunction>(n)
      var any = false
      for (i in 0 until n) {
        inl[i] = target(i)
        if (inl[i] != null) any = true
      }
      if (!any) return fi
      val map = IntArray(n + 1)
      var pos = 0
      for (i in 0 until n) {
        map[i] = pos
        val g = inl[i]
        pos += if (g == null) 1 else g.params + (0 until g.ops.size).sumOf { size(g, it, fi.args[i][0]) }
      }
      map[n] = pos
      val kinds = ArrayList<Int>(fi.kinds.size * 2)
      for (k in fi.kinds) kinds.add(k)
      val ops = IntArrayBuilder()
      val args = ArrayList<IntArray>(pos)
      fun relabel(op: Int, a: IntArray, shift: (Int) -> Int, reg: (Int) -> Int): IntArray {
        val out = a.copyOf()
        var j = 0
        for (o in OpTable.OPERANDS[op]!!) {
          when (o and 0xf) {
            Opd.DST, Opd.SRC -> { out[j] = reg(a[j]); j++ }
            Opd.DST_OR_VOID -> { if (a[j] != VOID) out[j] = reg(a[j]); j++ }
            Opd.RANGE -> { out[j] = reg(a[j]); j += 2 }
            Opd.LABEL -> { out[j] = shift(a[j]); j++ }
            Opd.TABLE -> {
              val c = a[j++]
              repeat(c) { out[j] = shift(a[j]); j++ }
            }
            else -> j++
          }
        }
        return out
      }
      for (i in 0 until n) {
        val g = inl[i]
        if (g == null) {
          ops.add(fi.ops[i])
          args.add(relabel(fi.ops[i], fi.args[i], { map[it] }, { it }))
          continue
        }
        val a = fi.args[i]
        val d = a[0]
        val base = kinds.size
        for (k in g.kinds) kinds.add(k)
        for (k in 0 until g.params) {
          ops.add(Op.MOV)
          args.add(intArrayOf(base + k, a[2] + k))
        }
        val start = map[i] + g.params
        val gmap = IntArray(g.ops.size + 1)
        var at = start
        for (j in g.ops.indices) {
          gmap[j] = at
          at += size(g, j, d)
        }
        gmap[g.ops.size] = at
        val after = map[i + 1]
        for (j in g.ops.indices) {
          val op = g.ops[j]
          when {
            op == Op.RET && d != VOID -> {
              ops.add(Op.MOV); args.add(intArrayOf(d, base + g.args[j][0]))
              ops.add(Op.JMP); args.add(intArrayOf(after))
            }
            op == Op.RET_UNIT && d != VOID -> {
              ops.add(Op.UNIT); args.add(intArrayOf(d))
              ops.add(Op.JMP); args.add(intArrayOf(after))
            }
            op == Op.RET || op == Op.RET_UNIT -> { ops.add(Op.JMP); args.add(intArrayOf(after)) }
            else -> {
              ops.add(op)
              args.add(relabel(op, g.args[j], { gmap[it] }, { base + it }))
            }
          }
        }
      }
      val handlers = Array(fi.handlers.size) { k -> fi.handlers[k].let { h -> intArrayOf(map[h[0]], map[h[1]], map[h[2]], h[3]) } }
      val lines = IntArray(fi.lines.size).also { l ->
        for (k in fi.lines.indices step 2) {
          l[k] = map[fi.lines[k]]
          l[k + 1] = fi.lines[k + 1]
        }
      }
      return IrFunction(fi.symbol, fi.flags, fi.params, fi.captures, kinds.toIntArray(), ops.toArray(), args.toTypedArray(), handlers, lines)
    }
  }

  inner class Quickener(val f: VmFunction) {
    private val fi = f.body
    private val out = IntArrayBuilder()
    private val pool = ArrayList<Any?>()
    private val poolIndex = HashMap<Any, Int>()

    private fun poolOf(v: Any?): Int {
      if (v == null) return poolNull()
      return poolIndex.getOrPut(Identity(v)) { pool.add(v); pool.size - 1 }
    }

    private var nullIndex = -1

    private fun poolNull(): Int {
      if (nullIndex < 0) { pool.add(null); nullIndex = pool.size - 1 }
      return nullIndex
    }

    private fun kind(reg: Int): Int = fi.kinds[reg]

    private fun dk(reg: Int): Int = if (reg == VOID) DK_VOID else fi.kinds[reg]

    /** Whether the registers `first..first+count` have exactly `kinds`. */
    private fun fits(first: Int, count: Int, kinds: String): Boolean {
      if (kinds.length != count) return false
      for (k in 0 until count) if (Kinds.letter(fi.kinds[first + k]) != kinds[k]) return false
      return true
    }

    // The plan: instructions dropped, operands rewritten, immediates folded, moves fused.
    private val ops = fi.ops
    private val args = Array(fi.args.size) { fi.args[it].copyOf() }
    private val skip = BooleanArray(ops.size)
    private val imm = arrayOfNulls<Int>(ops.size)
    private val movn = arrayOfNulls<IntArray>(ops.size)

    /** An `EQ_R`/`NE_R` against an enum class's case just made, fused with its `JF`: (other operand, the case). */
    private val idk = arrayOfNulls<Pair<Int, Any>>(ops.size)

    fun run() {
      plan()
      val n = ops.size
      // Two passes: each instruction's quickened size first (labels need every pc), then the code.
      val pcs = IntArray(n + 1)
      var at = 0
      for (i in 0 until n) {
        pcs[i] = at
        at += size(i)
      }
      pcs[n] = at
      for (i in 0 until n) {
        val before = out.size
        emit(i, pcs)
        check(out.size - before == size(i)) { "quickening ${OpTable.NAMES[ops[i]]} in ${f.symbol}" }
      }
      f.code = out.toArray()
      f.pool = pool.toTypedArray()
      f.pcs = pcs
      f.args = args
      f.handlers = IntArray(fi.handlers.size * 4).also { h ->
        fi.handlers.forEachIndexed { k, x ->
          h[4 * k] = pcs[x[0]]
          h[4 * k + 1] = pcs[x[1]]
          h[4 * k + 2] = pcs[x[2]]
          h[4 * k + 3] = x[3]
        }
      }
    }

    /** Each register instruction `i` reads. */
    private inline fun reads(i: Int, each: (Int) -> Unit) {
      val layout = OpTable.OPERANDS[ops[i]]!!
      val a = fi.args[i]
      var j = 0
      for (o in layout) {
        when (o and 0xf) {
          Opd.SRC -> each(a[j++])
          Opd.RANGE -> {
            val first = a[j++]
            val count = a[j++]
            for (r in first until first + count) each(r)
          }
          Opd.TABLE -> j += 1 + a[j]
          else -> j++
        }
      }
    }

    /** The position of instruction `op`'s destination among its operands, or -1. */
    private fun destPos(op: Int): Int {
      val first = OpTable.OPERANDS[op]!!.firstOrNull() ?: return -1
      return if ((first and 0xf) == Opd.DST || (first and 0xf) == Opd.DST_OR_VOID) 0 else -1
    }

    /**
     * Peepholes that keep the IR's meaning, each only where no jump lands inside the pattern and
     * the temporary is read nowhere else (the lowering's temporaries):
     * - `INT %t, k` then `OP %d, %a, %t` (arithmetic, a compare before its `JF`): the immediate;
     * - `OP %t, …` then `MOV %d, %t`: `OP` writes `%d`;
     * - a run of `MOV`s: one `MOVN`.
     */
    private fun plan() {
      val n = ops.size
      val target = BooleanArray(n + 1)
      for (i in 0 until n) {
        val a = fi.args[i]
        when (ops[i]) {
          Op.JMP -> target[a[0]] = true
          Op.JT, Op.JF, Op.JNONE, Op.JSOME -> target[a[1]] = true
          Op.SWITCH -> {
            target[a[1]] = true
            for (k in 0 until a[2]) target[a[3 + k]] = true
          }
        }
      }
      for (h in fi.handlers) {
        target[h[0]] = true
        target[h[1]] = true
        target[h[2]] = true
      }
      val readCount = IntArray(fi.kinds.size)
      for (i in 0 until n) reads(i) { readCount[it]++ }
      for (h in fi.handlers) readCount[h[3]] += 2
      for (i in 0 until n - 1) {
        if (ops[i] != Op.INT || target[i + 1]) continue
        val t = args[i][0]
        val o = ops[i + 1]
        val a = args[i + 1]
        val folds = o in Op.ADD_I..Op.REM_I || (o in Op.EQ_I..Op.GE_I && fusesWithJf(i + 1))
        if (folds && a[2] == t && a[1] != t && readCount[t] == 1) {
          skip[i] = true
          imm[i + 1] = args[i][1]
        }
      }
      // `ENUM %c, case` (an enum class's), `EQ_R %d, %a, %c`, `JF %d`: one identity test and branch.
      for (i in 0 until n - 2) {
        if (ops[i] != Op.ENUM || args[i][4] != 0 || target[i + 1]) continue
        val o = ops[i + 1]
        if ((o != Op.EQ_R && o != Op.NE_R) || ops[i + 2] != Op.JF || fi.args[i + 2][0] != fi.args[i + 1][0]) continue
        val c = args[i][0]
        val t = m.types[args[i][1]]
        if (t == null || !t.enumClass || readCount[c] != 1) continue
        val k = t.caseValue(args[i][2]) ?: continue
        val a = args[i + 1]
        val other = if (a[1] == c) a[2] else if (a[2] == c) a[1] else continue
        if (other == c) continue
        skip[i] = true
        idk[i + 1] = other to k
      }
      for (i in 0 until n - 1) {
        if (skip[i] || skip[i + 1] || ops[i + 1] != Op.MOV || target[i + 1]) continue
        val dpos = destPos(ops[i])
        if (dpos < 0) continue
        val t = args[i][dpos]
        if (t == VOID || args[i + 1][1] != t || readCount[t] != 1) continue
        if (ops[i] in Op.EQ_I..Op.GE_I && fusesWithJf(i)) continue
        if (idk[i] != null) continue
        args[i][dpos] = args[i + 1][0]
        skip[i + 1] = true
      }
      var i = 0
      while (i < n) {
        if (ops[i] != Op.MOV || skip[i]) {
          i++
          continue
        }
        val pairs = ArrayList<Int>()
        var j = i
        while (j < n && ops[j] == Op.MOV && !skip[j] && (j == i || !target[j])) {
          pairs += args[j][0]
          pairs += args[j][1]
          j++
        }
        if (j - i >= 2) {
          movn[i] = pairs.toIntArray()
          for (k in i + 1 until j) skip[k] = true
        }
        i = j
      }
    }

    /** Whether instruction `i` (a compare into `d`) fuses with the `JF d` after it. */
    private fun fusesWithJf(i: Int): Boolean {
      val op = ops[i]
      if (op !in Op.EQ_I..Op.GE_I) return false
      if (i + 1 >= ops.size || ops[i + 1] != Op.JF) return false
      return fi.args[i + 1][0] == fi.args[i][0]
    }

    private fun size(i: Int): Int {
      if (skip[i]) return 0
      movn[i]?.let { return 2 + it.size }
      val a = args[i]
      val op = ops[i]
      if (imm[i] != null) return if (op in Op.EQ_I..Op.GE_I) 5 else 4
      if (idk[i] != null) return 5
      return when (op) {
        Op.NOP -> 1
        Op.MOV -> 3
        Op.CONST -> if (ir.consts[a[1]].tag == 2) 3 else 4
        Op.INT, Op.BOOL -> 4
        Op.NONE, Op.UNIT -> 3
        in Op.EQ_I..Op.GE_I -> if (fusesWithJf(i)) 5 else 4
        Op.SWITCH -> 4 + a[2]
        Op.RET -> 3
        Op.RET_UNIT -> 1
        Op.TRAP -> 2
        Op.THROW -> 2
        Op.CALL, Op.NATIVE -> if (isUiNative(i) || suspends(i)) 2 else 6
        Op.CALL_LOCAL -> if (fnSuspends(ir.functions[a[1]])) 2 else 6
        Op.CALL_VALUE -> if (fi.has(Flags.ASYNC)) 2 else 6
        Op.FUNC, Op.FUNC_LOCAL, Op.NATIVE_REF, Op.TOKEN -> 3
        Op.CLOSURE -> 5
        Op.SPAWN -> 3
        Op.SPAWN_LET -> 2
        Op.IS -> 4
        Op.AWAIT -> 2
        Op.NEW -> 5
        Op.GET -> if (reader(a[2], a[3]) != null) 4 else 6
        Op.SET -> 5
        Op.WITH -> 6
        Op.ENUM -> if (a[4] == 0 && enumConst(a[1], a[2]) != null) 3 else 6
        Op.CASE -> 4
        Op.PAYLOAD -> 7
        Op.TUPLE, Op.LIST, Op.DICT -> 4
        Op.ELEM -> 5
        Op.INDEX -> 5
        Op.LEN -> 3
        Op.CELL -> 4
        Op.CELL_GET -> 4
        Op.CELL_SET -> 4
        Op.GLOBAL -> 4
        Op.GLOBAL_SET -> 4
        Op.CONCAT -> 4
        in Op.STATE..Op.HOOK -> 2
        else -> 1 + a.size
      }
    }

    private fun isUiNative(i: Int): Boolean =
      ops[i] == Op.NATIVE && callee(args[i][1]) is UiNative

    private fun fnSuspends(g: IrFunction): Boolean = g.flags and Flags.ASYNC != 0

    /** A call that suspends: an `async` callee, from an `async` function (the suspend driver's). */
    private fun suspends(i: Int): Boolean {
      if (!fi.has(Flags.ASYNC)) return false
      return when (val c = callee(args[i][1])) {
        is VmFunction -> c.async
        is Callee -> c.suspends
        else -> false
      }
    }

    /** A payload-less case made once, when the type's table has it. */
    private fun enumConst(type: Int, case: Int): Any? = m.types[type]?.caseValue(case)

    private fun emit(i: Int, pcs: IntArray) {
      if (skip[i]) return
      val a = args[i]
      val o = out
      movn[i]?.let { pairs ->
        o.add(Q.MOVN, pairs.size / 2)
        for (x in pairs) o.add(x)
        return
      }
      idk[i]?.let { (other, k) ->
        o.add(if (ops[i] == Op.EQ_R) Q.IDK_JF else Q.NIDK_JF, a[0], other, poolOf(k), pcs[args[i + 1][1]])
        return
      }
      imm[i]?.let { k ->
        val op = ops[i]
        if (op in Op.EQ_I..Op.GE_I) {
          o.add(Q_CMPK_JF[op - Op.EQ_I], a[0], a[1], k, pcs[args[i + 1][1]])
        } else {
          o.add(Q_IK[op - Op.ADD_I], a[0], a[1], k)
        }
        return
      }
      when (val op = ops[i]) {
        Op.NOP -> o.add(Q.NOP)
        Op.MOV -> o.add(if (kind(a[0]) == Kinds.R) Q.MOV_R else Q.MOV_P, a[0], a[1])
        Op.CONST -> {
          val c = ir.consts[a[1]]
          if (c.tag == 2) o.add(Q.LDR, a[0], poolOf(ir.string(c.str)))
          else o.add(Q.LDP, a[0], c.bits.toInt(), (c.bits ushr 32).toInt())
        }
        Op.INT -> { val v = a[1].toLong(); o.add(Q.LDP, a[0], v.toInt(), (v ushr 32).toInt()) }
        Op.BOOL -> o.add(Q.LDP, a[0], a[1], 0)
        Op.NONE -> o.add(Q.LDR, a[0], poolNull())
        Op.UNIT -> o.add(Q.LDR, a[0], poolOf(Unit))
        Op.BOX_I -> o.add(Q.BOX_I, a[0], a[1])
        Op.BOX_F -> o.add(Q.BOX_F, a[0], a[1])
        Op.BOX_B -> o.add(Q.BOX_B, a[0], a[1])
        Op.UNBOX_I -> o.add(Q.UNBOX_I, a[0], a[1])
        Op.UNBOX_F -> o.add(Q.UNBOX_F, a[0], a[1])
        Op.UNBOX_B -> o.add(Q.UNBOX_B, a[0], a[1])
        in Op.ADD_I..Op.BNOT_I, in Op.ADD_F..Op.F2I, in Op.EQ_F..Op.NOT, Op.STR_I, Op.STR_F, Op.STR_B -> {
          o.add(qOf(op))
          for (x in a) o.add(x)
        }
        in Op.EQ_I..Op.GE_I -> {
          if (fusesWithJf(i)) {
            o.add(Q_CMP_JF[op - Op.EQ_I], a[0], a[1], a[2], pcs[args[i + 1][1]])
          } else {
            o.add(qOf(op), a[0], a[1], a[2])
          }
        }
        Op.CONCAT -> o.add(Q.CONCAT, a[0], a[1], a[2])
        Op.JMP -> o.add(Q.JMP, pcs[a[0]])
        Op.JT -> o.add(Q.JT, a[0], pcs[a[1]])
        Op.JF -> o.add(Q.JF, a[0], pcs[a[1]])
        Op.JNONE -> o.add(Q.JNONE, a[0], pcs[a[1]])
        Op.JSOME -> o.add(Q.JSOME, a[0], pcs[a[1]])
        Op.SWITCH -> {
          o.add(Q.SWITCH, a[0], pcs[a[1]], a[2])
          for (k in 0 until a[2]) o.add(pcs[a[3 + k]])
        }
        Op.RET -> if (kind(a[0]) == Kinds.R) o.add(Q.RET_R, a[0], 0) else o.add(Q.RET_P, a[0], kind(a[0]))
        Op.RET_UNIT -> o.add(Q.RET_UNIT)
        Op.TRAP -> o.add(Q.TRAP, poolOf(ir.string(a[0])))
        Op.THROW -> o.add(Q.THROW, a[0])
        Op.CALL, Op.NATIVE, Op.CALL_LOCAL -> {
          if ((op == Op.CALL_LOCAL && fnSuspends(ir.functions[a[1]])) || (op != Op.CALL_LOCAL && (isUiNative(i) || suspends(i)))) {
            o.add(Q.YIELD, i)
            return
          }
          val target: Any = if (op == Op.CALL_LOCAL) m.functions[a[1]] else callee(a[1])
          val (first, count) = a[2] to a[3]
          when (target) {
            is VmFunction -> o.add(if (fits(first, count, target.paramKinds)) Q.CALL_VM else Q.CALL_VM_CONV, a[0], dk(a[0]), poolOf(target), first, count)
            is Callee -> o.add(if (fits(first, count, target.kinds)) Q.CALL_C else Q.CALL_C_CONV, a[0], dk(a[0]), poolOf(target), first, count)
            else -> throw VmLoadError("${f.symbol}: `$target` is not callable")
          }
        }
        Op.CALL_VALUE -> if (fi.has(Flags.ASYNC)) o.add(Q.YIELD, i) else o.add(Q.CALL_VALUE, a[0], dk(a[0]), a[1], a[2], a[3])
        Op.FUNC -> o.add(Q.LDR, a[0], poolOf(functionValue(callee(a[1]))))
        Op.FUNC_LOCAL -> o.add(Q.LDR, a[0], poolOf(VmClosure.of(m.functions[a[1]], null, null)))
        Op.NATIVE_REF -> o.add(Q.LDR, a[0], poolOf(functionValue(callee(a[1]))))
        Op.TOKEN -> o.add(Q.LDR, a[0], poolOf(host.ui?.let { Tokens.of(it, ir.string(a[1])) } ?: ir.string(a[1])))
        Op.CLOSURE -> o.add(Q.CLOSURE, a[0], poolOf(m.functions[a[1]]), a[2], a[3])
        Op.SPAWN -> o.add(Q.SPAWN, a[0], a[1])
        // `async let`: the suspend driver starts it as a child of the running task (its order).
        Op.SPAWN_LET -> o.add(Q.YIELD, i)
        Op.IS -> o.add(Q.IS, a[0], a[1], poolOf(table(a[2])))
        Op.AWAIT -> o.add(Q.YIELD, i)
        Op.NEW -> o.add(Q.NEW, a[0], poolOf(table(a[1])), a[2], a[3])
        Op.GET -> {
          val rd = reader(a[2], a[3])
          if (rd != null) o.add(Q_GETF[kind(a[0])], a[0], a[1], poolOf(rd))
          else o.add(Q.GET, a[0], kind(a[0]), a[1], poolOf(table(a[2])), a[3])
        }
        Op.SET -> o.add(Q.SET, a[0], poolOf(table(a[1])), a[2], a[3])
        Op.WITH -> o.add(Q.WITH, a[0], a[1], poolOf(table(a[2])), a[3], a[4])
        Op.ENUM -> {
          val k = if (a[4] == 0) enumConst(a[1], a[2]) else null
          if (k != null) o.add(Q.LDR, a[0], poolOf(k))
          else o.add(Q.ENUM, a[0], poolOf(table(a[1])), a[2], a[3], a[4])
        }
        Op.CASE -> {
          val t = table(a[2])
          if (t.enumClass) o.add(Q.CASE_ENUM, a[0], a[1], 0) else o.add(Q.CASE, a[0], a[1], poolOf(t))
        }
        Op.PAYLOAD -> o.add(Q.PAYLOAD, a[0], kind(a[0]), a[1], poolOf(table(a[2])), a[3], a[4])
        Op.TUPLE -> o.add(Q.TUPLE, a[0], a[1], a[2])
        Op.ELEM -> o.add(Q.ELEM, a[0], kind(a[0]), a[1], a[2])
        Op.LIST -> o.add(Q.LIST, a[0], a[1], a[2])
        Op.DICT -> o.add(Q.DICT, a[0], a[1], a[2])
        Op.INDEX -> o.add(Q.INDEX, a[0], kind(a[0]), a[1], a[2])
        Op.LEN -> o.add(Q.LEN, a[0], a[1])
        Op.CELL -> o.add(Q.CELL, a[0], a[1], kind(a[1]))
        Op.CELL_GET -> o.add(Q.CELL_GET, a[0], kind(a[0]), a[1])
        Op.CELL_SET -> o.add(Q.CELL_SET, a[0], a[1], kind(a[1]))
        Op.GLOBAL -> o.add(Q.GLOBAL, a[0], kind(a[0]), poolOf(callee(a[1])))
        Op.GLOBAL_SET -> o.add(Q.GLOBAL_SET, poolOf(callee(a[0])), a[1], kind(a[1]))
        in Op.STATE..Op.HOOK -> o.add(Q.YIELD, i)
        else -> throw VmLoadError("${f.symbol}: opcode 0x%02X".format(op))
      }
    }

    /** Field `i` of type `t`'s own reader, when the store build's table has one. */
    private fun reader(t: Int, i: Int): FieldRead? = m.types[t]?.reader(i)

    private fun table(t: Int): TypeTable =
      m.types[t] ?: throw VmLoadError("${f.symbol}: no table for the type `${ir.string(ir.types[t].symbol)}`")

    private fun functionValue(c: Any): Any = when (c) {
      is VmFunction -> VmClosure.of(c, null, null)
      is Callee -> c.value ?: CalleeFunction(c)
      else -> throw VmLoadError("${f.symbol}: `$c` is no function")
    }
  }

  companion object {
    /** The most instructions an inlined callee has. */
    const val MAX = 64

    /** A host's signature for a symbol it binds by name only (a UI native dispatched by its label). */
    const val ANY_SIG = 0L
  }
}

/** A destination's kind when the result is not used. */
const val DK_VOID = 4

/** The interpreter's quickened opcodes (dense, so its `when` is a table switch). */
object Q {
  // Numbered so the opcodes `Interp.exec` runs come first (0 until HOT) and the ones it hands to
  // `slow` after: exec's `when` is then one dense switch (D8/R8 turned the scattered one into a
  // chain of compares ahead of five switches). Code that computes an opcode reads the tables below.
  const val HOT = 63

  const val NOP = 0
  const val MOV_P = 1
  const val MOV_R = 2
  const val LDP = 3
  const val LDR = 4
  const val BOX_I = 5
  const val BOX_F = 63
  const val BOX_B = 64
  const val UNBOX_I = 6
  const val UNBOX_F = 65
  const val UNBOX_B = 66
  const val ADD_I = 7
  const val SUB_I = 8
  const val MUL_I = 67
  const val DIV_I = 68
  const val REM_I = 69
  const val NEG_I = 70
  const val WADD_I = 71
  const val WSUB_I = 72
  const val WMUL_I = 73
  const val AND_I = 74
  const val OR_I = 75
  const val XOR_I = 76
  const val SHL_I = 77
  const val SHR_I = 78
  const val BNOT_I = 79
  const val ADD_F = 80
  const val SUB_F = 81
  const val MUL_F = 82
  const val DIV_F = 83
  const val REM_F = 84
  const val NEG_F = 85
  const val I2F = 86
  const val F2I = 87
  const val EQ_I = 9
  const val NE_I = 10
  const val LT_I = 11
  const val LE_I = 12
  const val GT_I = 13
  const val GE_I = 14
  const val EQ_F = 88
  const val NE_F = 89
  const val LT_F = 90
  const val LE_F = 91
  const val GT_F = 92
  const val GE_F = 93
  const val EQ_B = 15
  const val EQ_R = 16
  const val NE_R = 17
  const val ID_R = 18
  const val NOT = 19
  const val STR_I = 94
  const val STR_F = 95
  const val STR_B = 96
  const val CONCAT = 97
  const val JMP = 20
  const val JT = 21
  const val JF = 22
  const val JNONE = 23
  const val JSOME = 24
  const val SWITCH = 25
  const val RET_P = 26
  const val RET_R = 27
  const val RET_UNIT = 28
  const val TRAP = 29
  const val THROW = 30
  const val CALL_VM = 31
  const val CALL_VM_CONV = 32
  const val CALL_C = 33
  const val CALL_C_CONV = 98
  const val CALL_VALUE = 34
  const val CLOSURE = 99
  const val SPAWN = 100
  const val NEW = 35
  const val GET = 36
  const val SET = 101
  const val WITH = 102
  const val ENUM = 103
  const val CASE = 104
  const val PAYLOAD = 105
  const val TUPLE = 106
  const val ELEM = 107
  const val LIST = 108
  const val DICT = 109
  const val INDEX = 37
  const val LEN = 38
  const val CELL = 110
  const val CELL_GET = 111
  const val CELL_SET = 112
  const val GLOBAL = 113
  const val GLOBAL_SET = 114

  /** Back to the driver at this instruction (a UI op, a suspension): operand, its IR index. */
  const val YIELD = 39

  // A compare fused with the `JF` on its result: `d a b label`, in `EQ_I`..`GE_I`'s order; the
  // `JF` stays after it for jumps to it, and the compare falls through past it.
  const val EQ_I_JF = 40
  const val NE_I_JF = 41
  const val LT_I_JF = 42
  const val LE_I_JF = 43
  const val GT_I_JF = 44
  const val GE_I_JF = 45

  /** A run of moves: `n`, then `n` (destination, source) pairs. */
  const val MOVN = 46

  // `ADD_I`..`REM_I` with an immediate second operand: `d a k`.
  const val ADD_IK = 47
  const val SUB_IK = 48
  const val MUL_IK = 115
  const val DIV_IK = 116
  const val REM_IK = 49

  // A compare with an immediate, fused with its `JF`: `d a k label`.
  const val EQ_IK_JF = 50
  const val NE_IK_JF = 51
  const val LT_IK_JF = 52
  const val LE_IK_JF = 53
  const val GT_IK_JF = 54
  const val GE_IK_JF = 55

  /** `CASE` of an `enum class` value: its `ordinal`. `d a _`. */
  const val CASE_ENUM = 56

  /** `a !== b`: `NE_R` against an `enum class` case. */
  const val NID_R = 57

  // `EQ_R`/`NE_R` against an enum class's case (pooled), fused with its `JF`: `d a k label`.
  const val IDK_JF = 58
  const val NIDK_JF = 59

  // `GET` through the field's own reader (`TypeTable.reader`), by the destination's kind, in
  // `Kinds` order: `d o reader`.
  const val GET_FI = 60
  const val GET_FF = 117

  /** `IS`: whether `a` is a value of the pooled table's type. `d a table`. */
  const val IS = 118
  const val GET_FB = 61
  const val GET_FR = 62
}

// Quickened opcodes by their IR opcode's offset in its group (`Q`'s numbering is exec's order).
private val Q_INT = intArrayOf(Q.ADD_I, Q.SUB_I, Q.MUL_I, Q.DIV_I, Q.REM_I, Q.NEG_I, Q.WADD_I, Q.WSUB_I, Q.WMUL_I, Q.AND_I, Q.OR_I, Q.XOR_I, Q.SHL_I, Q.SHR_I, Q.BNOT_I)
private val Q_FLOAT = intArrayOf(Q.ADD_F, Q.SUB_F, Q.MUL_F, Q.DIV_F, Q.REM_F, Q.NEG_F, Q.I2F, Q.F2I)
private val Q_CMP = intArrayOf(Q.EQ_I, Q.NE_I, Q.LT_I, Q.LE_I, Q.GT_I, Q.GE_I, Q.EQ_F, Q.NE_F, Q.LT_F, Q.LE_F, Q.GT_F, Q.GE_F, Q.EQ_B, Q.EQ_R, Q.NE_R, Q.ID_R, Q.NOT)
private val Q_IK = intArrayOf(Q.ADD_IK, Q.SUB_IK, Q.MUL_IK, Q.DIV_IK, Q.REM_IK)
private val Q_CMP_JF = intArrayOf(Q.EQ_I_JF, Q.NE_I_JF, Q.LT_I_JF, Q.LE_I_JF, Q.GT_I_JF, Q.GE_I_JF)
private val Q_CMPK_JF = intArrayOf(Q.EQ_IK_JF, Q.NE_IK_JF, Q.LT_IK_JF, Q.LE_IK_JF, Q.GT_IK_JF, Q.GE_IK_JF)
private val Q_GETF = intArrayOf(Q.GET_FI, Q.GET_FF, Q.GET_FB, Q.GET_FR)

/** The quickened opcode of an IR one that keeps its operands. */
private fun qOf(op: Int): Int = when (op) {
  in Op.ADD_I..Op.BNOT_I -> Q_INT[op - Op.ADD_I]
  in Op.ADD_F..Op.F2I -> Q_FLOAT[op - Op.ADD_F]
  in Op.EQ_I..Op.NOT -> Q_CMP[op - Op.EQ_I]
  Op.STR_I -> Q.STR_I
  Op.STR_F -> Q.STR_F
  Op.STR_B -> Q.STR_B
  else -> throw IllegalStateException("no quickened form of ${OpTable.NAMES[op]}")
}

/** A pool key by identity (values such as strings are pooled by equality anyway). */
private class Identity(val v: Any) {
  override fun equals(other: Any?): Boolean = other is Identity && (other.v === v || (v is String && v == other.v))

  override fun hashCode(): Int = if (v is String) v.hashCode() else System.identityHashCode(v)
}

internal class IntArrayBuilder {
  private var a = IntArray(64)
  var size = 0
    private set

  fun add(vararg xs: Int) {
    if (size + xs.size > a.size) a = a.copyOf(maxOf(a.size * 2, size + xs.size))
    for (x in xs) a[size++] = x
  }

  fun toArray(): IntArray = a.copyOf(size)
}

// The Bloom VM's interpreter (ADR 0004 D4): one loop over quickened code (Vm.kt), its registers
// unboxed on the thread's VmStack. The rules are docs/bloom-ir.mdx's "Semantics": Swift's
// arithmetic (overflow traps), the store build's interpolation (`jsNumber`), handlers in table
// order, traps no handler sees.
//
// `exec` runs a frame until it returns (-1) or reaches an instruction its driver performs (its
// pc): a UI op inside a view's body (the Compose driver, ViewDriver.kt) or a suspension inside
// an `async` function (the suspend driver, Async.kt). Ordinary code never yields, so the hot path
// pays for neither Compose nor coroutines.
package so.oxy.bloom.vm

import so.oxy.bloom.std.BloomError
import so.oxy.bloom.std.bloomThrown
import so.oxy.bloom.std.count
import so.oxy.bloom.std.jsNumber

object Interp {
  /** Runs `fn` with boxed arguments on the current thread: a host's or a closure's entry. */
  @JvmStatic fun invokeBoxed(fn: VmFunction, args: Array<Any?>, capP: LongArray?, capR: Array<Any?>?): Any? {
    val st = VmStack.current()
    val sp0 = st.enter()
    try {
      val b = st.push(fn.nregs)
      for (k in 0 until fn.params) Regs.store(st.p, st.r, b + k, fn.kinds[k], args[k])
      captures(st, b, fn, capP, capR)
      run(fn, st, b)
      return st.result()
    } finally {
      st.leave(sp0)
    }
  }

  @JvmStatic fun yielded(fn: VmFunction): Nothing = throw VmTrap("${fn.symbol} needs its driver (a view's body or an async function)")

  /** Runs `fn`'s frame at `b` to its return; it must not yield. */
  @JvmStatic fun run(fn: VmFunction, st: VmStack, b: Int) {
    val pc = exec(fn, st, b, 0)
    if (pc >= 0) throw VmTrap("${fn.symbol} needs its driver (a view's body or an async function) at ${OpTable.NAMES[fn.body.ops[fn.code[pc + 1]]]}")
  }

  @JvmStatic fun captures(st: VmStack, b: Int, fn: VmFunction, capP: LongArray?, capR: Array<Any?>?) {
    val n = fn.captures
    if (n == 0) return
    System.arraycopy(capP!!, 0, st.p, b + fn.params, n)
    System.arraycopy(capR!!, 0, st.r, b + fn.params, n)
  }

  /** Drops the VM frames above `fbase` (a trap or a cancellation leaving `exec`). */
  @JvmStatic fun unwind(st: VmStack, fbase: Int) {
    while (st.fsp > fbase) st.fns[--st.fsp] = null
  }

  /** A trap no handler sees: Swift's runtime failure. */
  @JvmStatic fun trap(why: String): Nothing = throw VmTrap(why)

  /** Whether a handler may catch `e`: a thrown Bloom error or a native's, never a trap or a cancellation. */
  @JvmStatic fun catchable(e: Throwable): Boolean =
    e !is VmTrap && e !is kotlin.coroutines.cancellation.CancellationException && e !is Error

  /** The pc of the first handler covering `pc`, its target and register; -1 when none. */
  @JvmStatic fun handler(fn: VmFunction, pc: Int): Int {
    val h = fn.handlers
    var k = 0
    while (k < h.size) {
      if (pc >= h[k] && pc < h[k + 1]) return k
      k += 4
    }
    return -1
  }

  /**
   * Runs `fn`'s frame at `b` from `start`. -1 when it returned (the value in `st.ret*`), else the
   * pc of a `YIELD` its driver performs.
   */
  @JvmStatic fun exec(fn0: VmFunction, st: VmStack, b0: Int, start: Int): Int {
    var fn = fn0
    var code = fn.code
    var pool = fn.pool
    var b = b0
    var pc = start
    // Frames below this depth are another exec's: a return or a throw at it leaves this one.
    val fbase = st.fsp
    while (true) {
      var p = st.p
      var r = st.r
      try {
        while (true) {
          when (code[pc]) {
            Q.NOP -> pc += 1
            Q.MOV_P -> { p[b + code[pc + 1]] = p[b + code[pc + 2]]; pc += 3 }
            Q.MOV_R -> { r[b + code[pc + 1]] = r[b + code[pc + 2]]; pc += 3 }
            Q.LDP -> { p[b + code[pc + 1]] = (code[pc + 2].toLong() and 0xffffffffL) or (code[pc + 3].toLong() shl 32); pc += 4 }
            Q.LDR -> { r[b + code[pc + 1]] = pool[code[pc + 2]]; pc += 3 }
            Q.BOX_I -> { r[b + code[pc + 1]] = p[b + code[pc + 2]]; pc += 3 }
            Q.UNBOX_I -> { p[b + code[pc + 1]] = Regs.unboxI(r[b + code[pc + 2]]); pc += 3 }
            Q.ADD_I -> {
              val x = p[b + code[pc + 2]]
              val y = p[b + code[pc + 3]]
              val s = x + y
              if (((x xor s) and (y xor s)) < 0) trap("arithmetic overflow in `+`")
              p[b + code[pc + 1]] = s
              pc += 4
            }
            Q.SUB_I -> {
              val x = p[b + code[pc + 2]]
              val y = p[b + code[pc + 3]]
              val s = x - y
              if (((x xor y) and (x xor s)) < 0) trap("arithmetic overflow in `-`")
              p[b + code[pc + 1]] = s
              pc += 4
            }
            Q.EQ_I -> { p[b + code[pc + 1]] = bit(p[b + code[pc + 2]] == p[b + code[pc + 3]]); pc += 4 }
            Q.NE_I -> { p[b + code[pc + 1]] = bit(p[b + code[pc + 2]] != p[b + code[pc + 3]]); pc += 4 }
            Q.LT_I -> { p[b + code[pc + 1]] = bit(p[b + code[pc + 2]] < p[b + code[pc + 3]]); pc += 4 }
            Q.LE_I -> { p[b + code[pc + 1]] = bit(p[b + code[pc + 2]] <= p[b + code[pc + 3]]); pc += 4 }
            Q.GT_I -> { p[b + code[pc + 1]] = bit(p[b + code[pc + 2]] > p[b + code[pc + 3]]); pc += 4 }
            Q.GE_I -> { p[b + code[pc + 1]] = bit(p[b + code[pc + 2]] >= p[b + code[pc + 3]]); pc += 4 }
            Q.EQ_B -> { p[b + code[pc + 1]] = bit(p[b + code[pc + 2]] == p[b + code[pc + 3]]); pc += 4 }
            Q.EQ_R -> { p[b + code[pc + 1]] = bit(r[b + code[pc + 2]] == r[b + code[pc + 3]]); pc += 4 }
            Q.NE_R -> { p[b + code[pc + 1]] = bit(r[b + code[pc + 2]] != r[b + code[pc + 3]]); pc += 4 }
            Q.NOT -> { p[b + code[pc + 1]] = p[b + code[pc + 2]] xor 1L; pc += 3 }
            Q.ID_R -> { p[b + code[pc + 1]] = bit(r[b + code[pc + 2]] === r[b + code[pc + 3]]); pc += 4 }
            Q.NID_R -> { p[b + code[pc + 1]] = bit(r[b + code[pc + 2]] !== r[b + code[pc + 3]]); pc += 4 }
            Q.IDK_JF -> { val c = r[b + code[pc + 2]] === pool[code[pc + 3]]; p[b + code[pc + 1]] = bit(c); pc = if (c) pc + 8 else code[pc + 4] }
            Q.NIDK_JF -> { val c = r[b + code[pc + 2]] !== pool[code[pc + 3]]; p[b + code[pc + 1]] = bit(c); pc = if (c) pc + 8 else code[pc + 4] }
            Q.CASE_ENUM -> {
              val o = r[b + code[pc + 2]] ?: trap("the case of none")
              p[b + code[pc + 1]] = (o as Enum<*>).ordinal.toLong()
              pc += 4
            }

            Q.LT_I_JF -> {
              val c = p[b + code[pc + 2]] < p[b + code[pc + 3]]
              p[b + code[pc + 1]] = bit(c)
              pc = if (c) pc + 8 else code[pc + 4]
            }
            Q.LE_I_JF -> {
              val c = p[b + code[pc + 2]] <= p[b + code[pc + 3]]
              p[b + code[pc + 1]] = bit(c)
              pc = if (c) pc + 8 else code[pc + 4]
            }
            Q.GT_I_JF -> {
              val c = p[b + code[pc + 2]] > p[b + code[pc + 3]]
              p[b + code[pc + 1]] = bit(c)
              pc = if (c) pc + 8 else code[pc + 4]
            }
            Q.GE_I_JF -> {
              val c = p[b + code[pc + 2]] >= p[b + code[pc + 3]]
              p[b + code[pc + 1]] = bit(c)
              pc = if (c) pc + 8 else code[pc + 4]
            }
            Q.EQ_I_JF -> {
              val c = p[b + code[pc + 2]] == p[b + code[pc + 3]]
              p[b + code[pc + 1]] = bit(c)
              pc = if (c) pc + 8 else code[pc + 4]
            }
            Q.NE_I_JF -> {
              val c = p[b + code[pc + 2]] != p[b + code[pc + 3]]
              p[b + code[pc + 1]] = bit(c)
              pc = if (c) pc + 8 else code[pc + 4]
            }

            Q.JMP -> pc = code[pc + 1]
            Q.JT -> pc = if (p[b + code[pc + 1]] != 0L) code[pc + 2] else pc + 3
            Q.JF -> pc = if (p[b + code[pc + 1]] == 0L) code[pc + 2] else pc + 3
            Q.JNONE -> pc = if (r[b + code[pc + 1]] == null) code[pc + 2] else pc + 3
            Q.JSOME -> pc = if (r[b + code[pc + 1]] != null) code[pc + 2] else pc + 3
            Q.SWITCH -> {
              val v = p[b + code[pc + 1]]
              val n = code[pc + 3]
              pc = if (v >= 0 && v < n) code[pc + 4 + v.toInt()] else code[pc + 2]
            }
            Q.RET_P -> {
              val v = p[b + code[pc + 1]]
              val k = code[pc + 2]
              if (st.fsp == fbase) {
                st.retP = v
                st.retKind = k
                return -1
              }
              st.sp = b
              val f = --st.fsp
              fn = st.fns[f]!!
              st.fns[f] = null
              b = st.fbs[f]
              pc = st.fpcs[f]
              code = fn.code
              pool = fn.pool
              val d = b + code[pc + 1]
              when (val dk = code[pc + 2]) {
                DK_VOID -> {}
                Kinds.R -> r[d] = when (k) { Kinds.I -> v; Kinds.F -> Double.fromBits(v); else -> v != 0L }
                else -> p[d] = v
              }
              pc += 6
            }
            Q.RET_R, Q.RET_UNIT -> {
              val v = if (code[pc] == Q.RET_R) r[b + code[pc + 1]] else Unit
              if (st.fsp == fbase) {
                st.retR = v
                st.retKind = Kinds.R
                return -1
              }
              st.sp = b
              val f = --st.fsp
              fn = st.fns[f]!!
              st.fns[f] = null
              b = st.fbs[f]
              pc = st.fpcs[f]
              code = fn.code
              pool = fn.pool
              val d = b + code[pc + 1]
              when (code[pc + 2]) {
                DK_VOID -> {}
                Kinds.R -> r[d] = v
                Kinds.I -> p[d] = Regs.unboxI(v)
                Kinds.F -> p[d] = Regs.unboxF(v).toRawBits()
                else -> p[d] = bit(Regs.unboxB(v))
              }
              pc += 6
            }
            Q.TRAP -> trap(pool[code[pc + 1]] as String)
            Q.THROW -> {
              val v = r[b + code[pc + 1]]
              throw if (v is Throwable) v else BloomError(v)
            }

            Q.CALL_VM -> {
              val g = pool[code[pc + 3]] as VmFunction
              val nb = st.push(g.nregs)
              val first = b + code[pc + 4]
              val count = code[pc + 5]
              p = st.p
              r = st.r
              for (k in 0 until count) {
                p[nb + k] = p[first + k]
                r[nb + k] = r[first + k]
              }
              st.pushFrame(fn, b, pc)
              fn = g
              code = g.code
              pool = g.pool
              b = nb
              pc = 0
            }
            Q.CALL_VM_CONV -> {
              val g = pool[code[pc + 3]] as VmFunction
              val nb = st.push(g.nregs)
              val first = code[pc + 4]
              val count = code[pc + 5]
              for (k in 0 until count) Regs.move(st.p, st.r, b + first + k, fn.kinds[first + k], nb + k, g.kinds[k])
              p = st.p
              r = st.r
              st.pushFrame(fn, b, pc)
              fn = g
              code = g.code
              pool = g.pool
              b = nb
              pc = 0
            }
            Q.CALL_C -> {
              val c = pool[code[pc + 3]] as Callee
              val at = b + code[pc + 4]
              val d = b + code[pc + 1]
              when (code[pc + 2]) {
                Kinds.I -> { val v = c.callI(p, r, at); p = st.p; r = st.r; p[d] = v }
                Kinds.F -> { val v = c.callF(p, r, at); p = st.p; r = st.r; p[d] = v.toRawBits() }
                Kinds.B -> { val v = c.callB(p, r, at); p = st.p; r = st.r; p[d] = bit(v) }
                Kinds.R -> { val v = c.call(p, r, at); p = st.p; r = st.r; r[d] = v }
                else -> { c.call(p, r, at); p = st.p; r = st.r }
              }
              pc += 6
            }
            Q.CALL_VALUE -> {
              val v = r[b + code[pc + 3]]
              if (v is VmClosure) {
                val g = v.fn
                val first = code[pc + 4]
                val count = code[pc + 5]
                if (g.params != count) trap("${g.symbol} takes ${g.params} arguments, given $count")
                val nb = st.push(g.nregs)
                for (k in 0 until count) Regs.move(st.p, st.r, b + first + k, fn.kinds[first + k], nb + k, g.kinds[k])
                captures(st, nb, g, v.capP, v.capR)
                p = st.p
                r = st.r
                st.pushFrame(fn, b, pc)
                fn = g
                code = g.code
                pool = g.pool
                b = nb
                pc = 0
              } else {
                callValue(fn, st, b, v, code[pc + 1], code[pc + 2], code[pc + 4], code[pc + 5])
                p = st.p
                r = st.r
                pc += 6
              }
            }
            Q.NEW -> { r[b + code[pc + 1]] = (pool[code[pc + 2]] as TypeTable).make(p, r, b + code[pc + 3]); pc += 5 }
            Q.GET -> {
              val o = r[b + code[pc + 3]] ?: trap("a field of none")
              val t = pool[code[pc + 4]] as TypeTable
              val i = code[pc + 5]
              val d = b + code[pc + 1]
              when (code[pc + 2]) {
                Kinds.I -> p[d] = t.getI(o, i)
                Kinds.F -> p[d] = t.getF(o, i).toRawBits()
                Kinds.B -> p[d] = bit(t.getB(o, i))
                else -> r[d] = t.get(o, i)
              }
              pc += 6
            }
            Q.GET_FR -> { r[b + code[pc + 1]] = (pool[code[pc + 3]] as FieldRead).r(r[b + code[pc + 2]] ?: trap("a field of none")); pc += 4 }
            Q.GET_FI -> { p[b + code[pc + 1]] = (pool[code[pc + 3]] as FieldRead).i(r[b + code[pc + 2]] ?: trap("a field of none")); pc += 4 }
            Q.GET_FB -> { p[b + code[pc + 1]] = bit((pool[code[pc + 3]] as FieldRead).b(r[b + code[pc + 2]] ?: trap("a field of none"))); pc += 4 }
            Q.INDEX -> {
              val v = index(r[b + code[pc + 3]], p[b + code[pc + 4]])
              val d = b + code[pc + 1]
              when (code[pc + 2]) {
                Kinds.R -> r[d] = v
                Kinds.I -> p[d] = v as Long
                else -> Regs.store(p, r, d, code[pc + 2], v)
              }
              pc += 5
            }
            Q.LEN -> { p[b + code[pc + 1]] = len(r[b + code[pc + 2]]); pc += 3 }
            Q.YIELD -> {
              if (st.fsp != fbase) yielded(fn)
              return pc
            }
            Q.MOVN -> {
              val n = code[pc + 1]
              var k = pc + 2
              val end = k + 2 * n
              while (k < end) {
                val d = b + code[k]
                val a = b + code[k + 1]
                p[d] = p[a]
                r[d] = r[a]
                k += 2
              }
              pc = end
            }
            Q.ADD_IK -> {
              val x = p[b + code[pc + 2]]
              val y = code[pc + 3].toLong()
              val s = x + y
              if (((x xor s) and (y xor s)) < 0) trap("arithmetic overflow in `+`")
              p[b + code[pc + 1]] = s
              pc += 4
            }
            Q.SUB_IK -> {
              val x = p[b + code[pc + 2]]
              val y = code[pc + 3].toLong()
              val s = x - y
              if (((x xor y) and (x xor s)) < 0) trap("arithmetic overflow in `-`")
              p[b + code[pc + 1]] = s
              pc += 4
            }
            Q.REM_IK -> {
              val y = code[pc + 3].toLong()
              if (y == 0L) trap("division by zero in `%`")
              p[b + code[pc + 1]] = if (y == -1L) 0L else p[b + code[pc + 2]] % y
              pc += 4
            }
            Q.EQ_IK_JF -> { val c = p[b + code[pc + 2]] == code[pc + 3].toLong(); p[b + code[pc + 1]] = bit(c); pc = if (c) pc + 8 else code[pc + 4] }
            Q.NE_IK_JF -> { val c = p[b + code[pc + 2]] != code[pc + 3].toLong(); p[b + code[pc + 1]] = bit(c); pc = if (c) pc + 8 else code[pc + 4] }
            Q.LT_IK_JF -> { val c = p[b + code[pc + 2]] < code[pc + 3].toLong(); p[b + code[pc + 1]] = bit(c); pc = if (c) pc + 8 else code[pc + 4] }
            Q.LE_IK_JF -> { val c = p[b + code[pc + 2]] <= code[pc + 3].toLong(); p[b + code[pc + 1]] = bit(c); pc = if (c) pc + 8 else code[pc + 4] }
            Q.GT_IK_JF -> { val c = p[b + code[pc + 2]] > code[pc + 3].toLong(); p[b + code[pc + 1]] = bit(c); pc = if (c) pc + 8 else code[pc + 4] }
            Q.GE_IK_JF -> { val c = p[b + code[pc + 2]] >= code[pc + 3].toLong(); p[b + code[pc + 1]] = bit(c); pc = if (c) pc + 8 else code[pc + 4] }

            else -> {
              pc = slow(fn, st, b, pc)
              p = st.p
              r = st.r
            }
          }
        }
      } catch (e: Throwable) {
        if (!catchable(e)) {
          unwind(st, fbase)
          throw e
        }
        // The innermost frame with a handler covering its pc catches it; the frames above it end.
        while (true) {
          val h = if (fn.handlers.isEmpty()) -1 else handler(fn, pc)
          if (h >= 0) {
            st.sp = b + fn.nregs
            st.r[b + fn.handlers[h + 3]] = bloomThrown(e)
            pc = fn.handlers[h + 2]
            break
          }
          if (st.fsp == fbase) throw e
          st.sp = b
          val f = --st.fsp
          fn = st.fns[f]!!
          st.fns[f] = null
          b = st.fbs[f]
          pc = st.fpcs[f]
          code = fn.code
          pool = fn.pool
        }
      }
    }
  }

  /** The instructions that are not on the hot path, kept out of `exec` so the JIT compiles it whole; the next pc. */
  @JvmStatic private fun slow(fn: VmFunction, st: VmStack, b: Int, pc0: Int): Int {
    val code = fn.code
    val pool = fn.pool
    var p = st.p
    var r = st.r
    var pc = pc0
    when (code[pc]) {
        Q.IS -> { p[b + code[pc + 1]] = bit((pool[code[pc + 3]] as TypeTable).isInstance(r[b + code[pc + 2]])); pc += 4 }
        Q.GET_FF -> { p[b + code[pc + 1]] = (pool[code[pc + 3]] as FieldRead).f(r[b + code[pc + 2]] ?: trap("a field of none")).toRawBits(); pc += 4 }
        Q.BOX_F -> { r[b + code[pc + 1]] = Double.fromBits(p[b + code[pc + 2]]); pc += 3 }
        Q.BOX_B -> { r[b + code[pc + 1]] = p[b + code[pc + 2]] != 0L; pc += 3 }
        Q.UNBOX_F -> { p[b + code[pc + 1]] = Regs.unboxF(r[b + code[pc + 2]]).toRawBits(); pc += 3 }
        Q.UNBOX_B -> { p[b + code[pc + 1]] = if (Regs.unboxB(r[b + code[pc + 2]])) 1L else 0L; pc += 3 }

        Q.MUL_I -> {
          p[b + code[pc + 1]] = mulExact(p[b + code[pc + 2]], p[b + code[pc + 3]])
          pc += 4
        }
        Q.DIV_I -> {
          val x = p[b + code[pc + 2]]
          val y = p[b + code[pc + 3]]
          if (y == 0L) trap("division by zero")
          if (y == -1L && x == Long.MIN_VALUE) trap("arithmetic overflow in `/`")
          p[b + code[pc + 1]] = x / y
          pc += 4
        }
        Q.REM_I -> {
          val y = p[b + code[pc + 3]]
          if (y == 0L) trap("division by zero in `%`")
          p[b + code[pc + 1]] = if (y == -1L) 0L else p[b + code[pc + 2]] % y
          pc += 4
        }
        Q.NEG_I -> {
          val x = p[b + code[pc + 2]]
          if (x == Long.MIN_VALUE) trap("arithmetic overflow in `-`")
          p[b + code[pc + 1]] = -x
          pc += 3
        }
        Q.WADD_I -> { p[b + code[pc + 1]] = p[b + code[pc + 2]] + p[b + code[pc + 3]]; pc += 4 }
        Q.WSUB_I -> { p[b + code[pc + 1]] = p[b + code[pc + 2]] - p[b + code[pc + 3]]; pc += 4 }
        Q.WMUL_I -> { p[b + code[pc + 1]] = p[b + code[pc + 2]] * p[b + code[pc + 3]]; pc += 4 }
        Q.AND_I -> { p[b + code[pc + 1]] = p[b + code[pc + 2]] and p[b + code[pc + 3]]; pc += 4 }
        Q.OR_I -> { p[b + code[pc + 1]] = p[b + code[pc + 2]] or p[b + code[pc + 3]]; pc += 4 }
        Q.XOR_I -> { p[b + code[pc + 1]] = p[b + code[pc + 2]] xor p[b + code[pc + 3]]; pc += 4 }
        Q.SHL_I -> { p[b + code[pc + 1]] = shl(p[b + code[pc + 2]], p[b + code[pc + 3]]); pc += 4 }
        Q.SHR_I -> { p[b + code[pc + 1]] = shr(p[b + code[pc + 2]], p[b + code[pc + 3]]); pc += 4 }
        Q.BNOT_I -> { p[b + code[pc + 1]] = p[b + code[pc + 2]].inv(); pc += 3 }

        Q.ADD_F -> { p[b + code[pc + 1]] = (f(p, b, code[pc + 2]) + f(p, b, code[pc + 3])).toRawBits(); pc += 4 }
        Q.SUB_F -> { p[b + code[pc + 1]] = (f(p, b, code[pc + 2]) - f(p, b, code[pc + 3])).toRawBits(); pc += 4 }
        Q.MUL_F -> { p[b + code[pc + 1]] = (f(p, b, code[pc + 2]) * f(p, b, code[pc + 3])).toRawBits(); pc += 4 }
        Q.DIV_F -> { p[b + code[pc + 1]] = (f(p, b, code[pc + 2]) / f(p, b, code[pc + 3])).toRawBits(); pc += 4 }
        Q.REM_F -> { p[b + code[pc + 1]] = (f(p, b, code[pc + 2]) % f(p, b, code[pc + 3])).toRawBits(); pc += 4 }
        Q.NEG_F -> { p[b + code[pc + 1]] = (-f(p, b, code[pc + 2])).toRawBits(); pc += 3 }
        Q.I2F -> { p[b + code[pc + 1]] = p[b + code[pc + 2]].toDouble().toRawBits(); pc += 3 }
        Q.F2I -> { p[b + code[pc + 1]] = f2i(f(p, b, code[pc + 2])); pc += 3 }

        Q.EQ_F -> { p[b + code[pc + 1]] = bit(f(p, b, code[pc + 2]) == f(p, b, code[pc + 3])); pc += 4 }
        Q.NE_F -> { p[b + code[pc + 1]] = bit(f(p, b, code[pc + 2]) != f(p, b, code[pc + 3])); pc += 4 }
        Q.LT_F -> { p[b + code[pc + 1]] = bit(f(p, b, code[pc + 2]) < f(p, b, code[pc + 3])); pc += 4 }
        Q.LE_F -> { p[b + code[pc + 1]] = bit(f(p, b, code[pc + 2]) <= f(p, b, code[pc + 3])); pc += 4 }
        Q.GT_F -> { p[b + code[pc + 1]] = bit(f(p, b, code[pc + 2]) > f(p, b, code[pc + 3])); pc += 4 }
        Q.GE_F -> { p[b + code[pc + 1]] = bit(f(p, b, code[pc + 2]) >= f(p, b, code[pc + 3])); pc += 4 }
        Q.ID_R -> { p[b + code[pc + 1]] = bit(r[b + code[pc + 2]] === r[b + code[pc + 3]]); pc += 4 }
        Q.STR_I -> { r[b + code[pc + 1]] = p[b + code[pc + 2]].toString(); pc += 3 }
        Q.STR_F -> { r[b + code[pc + 1]] = jsNumber(f(p, b, code[pc + 2])); pc += 3 }
        Q.STR_B -> { r[b + code[pc + 1]] = if (p[b + code[pc + 2]] != 0L) "true" else "false"; pc += 3 }
        Q.CONCAT -> { r[b + code[pc + 1]] = concat(r, b + code[pc + 2], code[pc + 3]); pc += 4 }

        Q.CALL_C_CONV -> {
          callConverted(fn, st, b, pool[code[pc + 3]] as Callee, code[pc + 1], code[pc + 2], code[pc + 4], code[pc + 5])
          p = st.p
          r = st.r
          pc += 6
        }
        Q.CLOSURE -> {
          val g = pool[code[pc + 2]] as VmFunction
          r[b + code[pc + 1]] = closure(fn, g, p, r, b, code[pc + 3], code[pc + 4])
          pc += 5
        }
        Q.SPAWN -> { r[b + code[pc + 1]] = Async.spawn(r[b + code[pc + 2]]); pc += 3 }

        Q.SET -> {
          val o = r[b + code[pc + 1]] ?: trap("a field of none")
          (pool[code[pc + 2]] as TypeTable).set(o, code[pc + 3], p, r, b + code[pc + 4])
          pc += 5
        }
        Q.WITH -> {
          val o = r[b + code[pc + 2]] ?: trap("a field of none")
          r[b + code[pc + 1]] = (pool[code[pc + 3]] as TypeTable).with(o, code[pc + 4], p, r, b + code[pc + 5])
          pc += 6
        }
        Q.ENUM -> {
          r[b + code[pc + 1]] = (pool[code[pc + 2]] as TypeTable).makeCase(code[pc + 3], p, r, b + code[pc + 4])
          pc += 6
        }
        Q.CASE -> {
          val o = r[b + code[pc + 2]] ?: trap("the case of none")
          p[b + code[pc + 1]] = (pool[code[pc + 3]] as TypeTable).case(o).toLong()
          pc += 4
        }
        Q.PAYLOAD -> {
          val o = r[b + code[pc + 3]] ?: trap("a payload of none")
          val t = pool[code[pc + 4]] as TypeTable
          val c = code[pc + 5]
          val i = code[pc + 6]
          val d = b + code[pc + 1]
          when (code[pc + 2]) {
            Kinds.I -> p[d] = t.payloadI(o, c, i)
            Kinds.F -> p[d] = t.payloadF(o, c, i).toRawBits()
            Kinds.B -> p[d] = bit(t.payloadB(o, c, i))
            else -> r[d] = t.payload(o, c, i)
          }
          pc += 7
        }
        Q.TUPLE -> { r[b + code[pc + 1]] = tuple(fn, p, r, b, code[pc + 2], code[pc + 3]); pc += 4 }
        Q.ELEM -> { Regs.store(p, r, b + code[pc + 1], code[pc + 2], elem(r[b + code[pc + 3]], code[pc + 4])); pc += 5 }
        Q.LIST -> { r[b + code[pc + 1]] = list(fn, p, r, b, code[pc + 2], code[pc + 3]); pc += 4 }
        Q.DICT -> { r[b + code[pc + 1]] = dict(fn, p, r, b, code[pc + 2], code[pc + 3]); pc += 4 }
        Q.CELL -> { r[b + code[pc + 1]] = Cell(Regs.box(p, r, b + code[pc + 2], code[pc + 3])); pc += 4 }
        Q.CELL_GET -> {
          @Suppress("UNCHECKED_CAST")
          val cell = r[b + code[pc + 3]] as Cell
          Regs.store(p, r, b + code[pc + 1], code[pc + 2], cell.value)
          pc += 4
        }
        Q.CELL_SET -> {
          @Suppress("UNCHECKED_CAST")
          val cell = r[b + code[pc + 1]] as Cell
          cell.value = Regs.box(p, r, b + code[pc + 2], code[pc + 3])
          pc += 4
        }
        Q.GLOBAL -> {
          val v = (pool[code[pc + 3]] as GlobalRef).get()
          p = st.p
          r = st.r
          Regs.store(p, r, b + code[pc + 1], code[pc + 2], v)
          pc += 4
        }
        Q.GLOBAL_SET -> { (pool[code[pc + 1]] as GlobalRef).set(Regs.box(p, r, b + code[pc + 2], code[pc + 3])); pc += 4 }
        Q.MUL_IK -> {
          p[b + code[pc + 1]] = mulExact(p[b + code[pc + 2]], code[pc + 3].toLong())
          pc += 4
        }
        Q.DIV_IK -> {
          val y = code[pc + 3].toLong()
          val x = p[b + code[pc + 2]]
          if (y == 0L) trap("division by zero")
          if (y == -1L && x == Long.MIN_VALUE) trap("arithmetic overflow in `/`")
          p[b + code[pc + 1]] = x / y
          pc += 4
        }
      else -> trap("bad quickened opcode ${code[pc]} at $pc in ${fn.symbol}")
    }
    return pc
  }

  @JvmStatic private fun f(p: LongArray, b: Int, reg: Int): Double = Double.fromBits(p[b + reg])

  /** Swift's `*` on `Int`: overflow traps. */
  @JvmStatic fun mulExact(x: Long, y: Long): Long {
    val hi = Math.multiplyHigh(x, y)
    val lo = x * y
    if ((hi != 0L || lo < 0) && (hi != -1L || lo >= 0)) trap("arithmetic overflow in `*`")
    return lo
  }

  @JvmStatic private fun bit(c: Boolean): Long = if (c) 1L else 0L

  /** Swift's `<<`: a negative count shifts right, 64 or more gives 0. */
  @JvmStatic fun shl(a: Long, n: Long): Long = when {
    n >= 64 -> 0L
    n >= 0 -> a shl n.toInt()
    n <= -64 -> if (a < 0) -1L else 0L
    else -> a shr (-n).toInt()
  }

  /** Swift's `>>`, arithmetic: a negative count shifts left. */
  @JvmStatic fun shr(a: Long, n: Long): Long = when {
    n >= 64 -> if (a < 0) -1L else 0L
    n >= 0 -> a shr n.toInt()
    n <= -64 -> 0L
    else -> a shl (-n).toInt()
  }

  /** `Int(x)`: truncated toward zero; NaN or out of range traps. */
  @JvmStatic fun f2i(x: Double): Long {
    if (x.isNaN() || x < -9.223372036854775808E18 || x >= 9.223372036854775808E18) trap("`Int($x)`: not an Int")
    return x.toLong()
  }

  @JvmStatic private fun concat(r: Array<Any?>, at: Int, n: Int): String {
    if (n == 2) return (r[at] as String) + (r[at + 1] as String)
    val sb = StringBuilder()
    for (k in at until at + n) sb.append(r[k] as String)
    return sb.toString()
  }

  /** A VM call's result into its destination (`dk`), converting its kind when they differ. */
  @JvmStatic fun result(st: VmStack, p: LongArray, r: Array<Any?>, d: Int, dk: Int) {
    when (dk) {
      DK_VOID -> {}
      Kinds.R -> r[d] = if (st.retKind == Kinds.R) st.retR else st.result()
      else -> p[d] = if (st.retKind != Kinds.R) st.retP else when (dk) {
        Kinds.I -> Regs.unboxI(st.retR)
        Kinds.F -> Regs.unboxF(st.retR).toRawBits()
        else -> bit(Regs.unboxB(st.retR))
      }
    }
  }

  @JvmStatic private fun callConverted(fn: VmFunction, st: VmStack, b: Int, c: Callee, d: Int, dk: Int, first: Int, count: Int) {
    val nb = st.push(count)
    try {
      for (k in 0 until count) {
        val want = if (k < c.kinds.length) kindOf(c.kinds[k]) else Kinds.R
        Regs.move(st.p, st.r, b + first + k, fn.kinds[first + k], nb + k, want)
      }
      val v = c.call(st.p, st.r, nb)
      if (dk != DK_VOID) Regs.store(st.p, st.r, b + d, dk, v)
    } finally {
      st.pop(nb)
    }
  }

  /** `CALL_VALUE`: a VM closure is entered directly; any other function value is called boxed. */
  @JvmStatic fun callValue(fn: VmFunction, st: VmStack, b: Int, v: Any?, d: Int, dk: Int, first: Int, count: Int) {
    if (v is VmClosure) {
      val g = v.fn
      if (g.params != count) trap("${g.symbol} takes ${g.params} arguments, given $count")
      val nb = st.push(g.nregs)
      for (k in 0 until count) Regs.move(st.p, st.r, b + first + k, fn.kinds[first + k], nb + k, g.kinds[k])
      captures(st, nb, g, v.capP, v.capR)
      run(g, st, nb)
      st.pop(nb)
      result(st, st.p, st.r, b + d, dk)
      return
    }
    val args = Array(count) { Regs.box(st.p, st.r, b + first + it, fn.kinds[first + it]) }
    val out = callFunction(v, args)
    if (dk != DK_VOID) Regs.store(st.p, st.r, b + d, dk, out)
  }

  /** Calls a platform function value with boxed arguments. */
  @Suppress("UNCHECKED_CAST")
  @JvmStatic fun callFunction(v: Any?, a: Array<Any?>): Any? = when (a.size) {
    0 -> (v as Function0<Any?>).invoke()
    1 -> (v as Function1<Any?, Any?>).invoke(a[0])
    2 -> (v as Function2<Any?, Any?, Any?>).invoke(a[0], a[1])
    3 -> (v as Function3<Any?, Any?, Any?, Any?>).invoke(a[0], a[1], a[2])
    4 -> (v as Function4<Any?, Any?, Any?, Any?, Any?>).invoke(a[0], a[1], a[2], a[3])
    5 -> (v as Function5<Any?, Any?, Any?, Any?, Any?, Any?>).invoke(a[0], a[1], a[2], a[3], a[4])
    6 -> (v as Function6<Any?, Any?, Any?, Any?, Any?, Any?, Any?>).invoke(a[0], a[1], a[2], a[3], a[4], a[5])
    else -> trap("a function value of ${a.size} arguments")
  }

  @JvmStatic private fun closure(fn: VmFunction, g: VmFunction, p: LongArray, r: Array<Any?>, b: Int, first: Int, count: Int): VmClosure {
    val cp = LongArray(count)
    val cr = arrayOfNulls<Any?>(count)
    for (k in 0 until count) {
      val from = fn.kinds[first + k]
      val want = g.kinds[g.params + k]
      val v = if (from == want) null else Regs.box(p, r, b + first + k, from)
      when {
        from == want && want == Kinds.R -> cr[k] = r[b + first + k]
        from == want -> cp[k] = p[b + first + k]
        else -> Regs.store(cp, cr, k, want, v)
      }
    }
    return VmClosure.of(g, cp, cr)
  }

  @JvmStatic private fun tuple(fn: VmFunction, p: LongArray, r: Array<Any?>, b: Int, first: Int, n: Int): Any {
    fun e(k: Int) = Regs.box(p, r, b + first + k, fn.kinds[first + k])
    return when (n) {
      2 -> Pair(e(0), e(1))
      3 -> Triple(e(0), e(1), e(2))
      4 -> so.oxy.bloom.std.Tuple4(e(0), e(1), e(2), e(3))
      5 -> so.oxy.bloom.std.Tuple5(e(0), e(1), e(2), e(3), e(4))
      6 -> so.oxy.bloom.std.Tuple6(e(0), e(1), e(2), e(3), e(4), e(5))
      7 -> so.oxy.bloom.std.Tuple7(e(0), e(1), e(2), e(3), e(4), e(5), e(6))
      8 -> so.oxy.bloom.std.Tuple8(e(0), e(1), e(2), e(3), e(4), e(5), e(6), e(7))
      else -> trap("a tuple of $n")
    }
  }

  @JvmStatic private fun elem(t: Any?, i: Int): Any? = when (t) {
    is Pair<*, *> -> if (i == 0) t.first else t.second
    is Triple<*, *, *> -> when (i) { 0 -> t.first; 1 -> t.second; else -> t.third }
    is so.oxy.bloom.std.Tuple4<*, *, *, *> -> when (i) { 0 -> t.first; 1 -> t.second; 2 -> t.third; else -> t.fourth }
    is so.oxy.bloom.std.Tuple5<*, *, *, *, *> -> when (i) { 0 -> t.first; 1 -> t.second; 2 -> t.third; 3 -> t.fourth; else -> t.fifth }
    is so.oxy.bloom.std.Tuple6<*, *, *, *, *, *> -> when (i) { 0 -> t.first; 1 -> t.second; 2 -> t.third; 3 -> t.fourth; 4 -> t.fifth; else -> t.sixth }
    is so.oxy.bloom.std.Tuple7<*, *, *, *, *, *, *> -> when (i) { 0 -> t.first; 1 -> t.second; 2 -> t.third; 3 -> t.fourth; 4 -> t.fifth; 5 -> t.sixth; else -> t.seventh }
    is so.oxy.bloom.std.Tuple8<*, *, *, *, *, *, *, *> -> when (i) { 0 -> t.first; 1 -> t.second; 2 -> t.third; 3 -> t.fourth; 4 -> t.fifth; 5 -> t.sixth; 6 -> t.seventh; else -> t.eighth }
    else -> trap("element $i of a non-tuple")
  }

  @JvmStatic private fun list(fn: VmFunction, p: LongArray, r: Array<Any?>, b: Int, first: Int, n: Int): MutableList<Any?> {
    val out = ArrayList<Any?>(maxOf(n, 4))
    for (k in first until first + n) out.add(Regs.box(p, r, b + k, fn.kinds[k]))
    return out
  }

  @JvmStatic private fun dict(fn: VmFunction, p: LongArray, r: Array<Any?>, b: Int, first: Int, n: Int): MutableMap<Any?, Any?> {
    // `[Double: V]`: the AOT code's `DoubleKeyMap` (`-0.0` is `0.0`, NaN is found by nothing).
    @Suppress("UNCHECKED_CAST")
    val out: MutableMap<Any?, Any?> =
      if (n >= 2 && (fn.kinds[first] == Kinds.F || r[b + first] is Double)) so.oxy.bloom.std.DoubleKeyMap<Any?>() as MutableMap<Any?, Any?>
      else LinkedHashMap()
    var k = first
    while (k + 1 < first + n) {
      out[Regs.box(p, r, b + k, fn.kinds[k])] = Regs.box(p, r, b + k + 1, fn.kinds[k + 1])
      k += 2
    }
    return out
  }

  @JvmStatic private fun index(a: Any?, i: Long): Any? {
    val xs = a as? List<*> ?: trap("an index into a non-array")
    if (i < 0 || i >= xs.size) trap("index $i out of range (count ${xs.size})")
    return xs[i.toInt()]
  }

  @JvmStatic private fun len(a: Any?): Long = when (a) {
    is Collection<*> -> a.size.toLong()
    is String -> a.count
    is Map<*, *> -> a.size.toLong()
    else -> trap("the count of $a")
  }
}

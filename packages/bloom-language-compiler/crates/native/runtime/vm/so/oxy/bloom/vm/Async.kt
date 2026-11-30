// The Bloom VM's suspend driver (docs/bloom-ir.mdx, "Async"): an `async` function runs on the
// interpreter until a suspension point (a `CALL` of an `async` callee, `AWAIT`, a function value
// called from it), which the driver performs as a Kotlin suspension, then resumes it.
//
// An async function's frames live on a stack of its own, not its thread's: a coroutine may
// resume on another thread, and the thread's stack moves on meanwhile. Its sync callees run on
// that same private stack, and never suspend.
package so.oxy.bloom.vm

import kotlinx.coroutines.async
import so.oxy.bloom.std.TaskHandle
import so.oxy.bloom.std.bloomThrown

object Async {
  /** Calls the async function `fn` with boxed arguments: an AOT guard's or a closure's entry. */
  suspend fun invokeBoxed(fn: VmFunction, args: Array<Any?>, capP: LongArray?, capR: Array<Any?>?): Any? {
    val st = VmStack().also { VmStacks.register(it) }
    st.enter()
    val b = st.push(fn.nregs)
    try {
      for (k in 0 until fn.params) Regs.store(st.p, st.r, b + k, fn.kinds[k], args[k])
      Interp.captures(st, b, fn, capP, capR)
      run(fn, st, b)
      return st.result()
    } finally {
      st.leave(0)
    }
  }

  /** Runs `fn`'s frame at `b` (on its async stack `st`) to its return, suspending where it does. */
  suspend fun run(fn: VmFunction, st: VmStack, b: Int) {
    var pc = 0
    while (true) {
      pc = Interp.exec(fn, st, b, pc)
      if (pc < 0) return
      val i = fn.code[pc + 1]
      try {
        perform(fn, st, b, fn.body.ops[i], fn.args[i])
        pc += 2
      } catch (e: Throwable) {
        if (!Interp.catchable(e)) throw e
        val h = Interp.handler(fn, pc)
        if (h < 0) throw e
        st.sp = b + fn.nregs
        st.r[b + fn.handlers[h + 3]] = bloomThrown(e)
        pc = fn.handlers[h + 2]
      }
    }
  }

  private suspend fun perform(fn: VmFunction, st: VmStack, b: Int, op: Int, a: IntArray) {
    when (op) {
      Op.CALL, Op.NATIVE, Op.CALL_LOCAL -> {
        val target: Any = if (op == Op.CALL_LOCAL) fn.module.functions[a[1]] else resolve(fn, a[1])
        call(fn, st, b, target, a[0], a[2], a[3], null, null)
      }
      Op.CALL_VALUE -> {
        val v = st.r[b + a[1]]
        if (v is VmClosure) call(fn, st, b, v.fn, a[0], a[2], a[3], v.capP, v.capR)
        else Interp.callValue(fn, st, b, v, a[0], dk(fn, a[0]), a[2], a[3])
      }
      Op.SPAWN -> st.r[b + a[0]] = spawnHere(st.r[b + a[1]])
      Op.AWAIT -> {
        val v = await(st.r[b + a[1]])
        Regs.store(st.p, st.r, b + a[0], fn.kinds[a[0]], v)
      }
      else -> throw VmTrap("${fn.symbol}: ${OpTable.NAMES[op]} outside a view's body")
    }
  }

  private fun dk(fn: VmFunction, d: Int): Int = if (d == VOID) DK_VOID else fn.kinds[d]

  /** The callee of import `i`, as the linker resolved it (kept on the function by the quickener). */
  private fun resolve(fn: VmFunction, i: Int): Any = fn.module.resolved[i] ?: throw VmTrap("${fn.symbol}: import $i is unresolved")

  private suspend fun call(fn: VmFunction, st: VmStack, b: Int, target: Any, d: Int, first: Int, count: Int, capP: LongArray?, capR: Array<Any?>?) {
    val dk = dk(fn, d)
    when (target) {
      is VmFunction -> {
        val nb = st.push(target.nregs)
        for (k in 0 until count) Regs.move(st.p, st.r, b + first + k, fn.kinds[first + k], nb + k, target.kinds[k])
        Interp.captures(st, nb, target, capP, capR)
        if (target.async) run(target, st, nb) else Interp.run(target, st, nb)
        st.pop(nb)
        Interp.result(st, st.p, st.r, b + d, dk)
      }
      is Callee -> {
        val nb = st.push(count)
        val v = try {
          for (k in 0 until count) {
            val want = if (k < target.kinds.length) kindOf(target.kinds[k]) else Kinds.R
            Regs.move(st.p, st.r, b + first + k, fn.kinds[first + k], nb + k, want)
          }
          if (target.suspends) target.callSuspend(st.p, st.r, nb) else target.call(st.p, st.r, nb)
        } finally {
          st.pop(nb)
        }
        if (dk != DK_VOID) Regs.store(st.p, st.r, b + d, dk, v)
      }
      else -> throw VmTrap("${fn.symbol}: `$target` is not callable")
    }
  }

  /** `AWAIT`: a task's result; its error is thrown. */
  suspend fun await(v: Any?): Any? = when (v) {
    is TaskHandle<*> -> v.value.await()
    is so.oxy.bloom.std.Pending<*> -> v.await()
    is kotlinx.coroutines.Deferred<*> -> v.await()
    else -> throw VmTrap("AWAIT of a value that is no task: $v")
  }

  /**
   * `SPAWN` in an async function: the task starts on the caller's dispatcher, as the store build's
   * `async let` starts its child (so tasks spawned in a row start in that order), and with a job of
   * its own, as a `Task { }` outlives its caller.
   */
  private suspend fun spawnHere(v: Any?): Any {
    val ctx = kotlinx.coroutines.currentCoroutineContext()
    val scope = kotlinx.coroutines.CoroutineScope(ctx.minusKey(kotlinx.coroutines.Job) + kotlinx.coroutines.SupervisorJob())
    val signal = so.oxy.bloom.std.TaskSignal()
    return TaskHandle(signal, scope.async { start(v) })
  }

  private suspend fun start(v: Any?): Any? = when (v) {
    is VmClosure -> if (v.fn.async) invokeBoxed(v.fn, emptyArray(), v.capP, v.capR) else Interp.invokeBoxed(v.fn, emptyArray(), v.capP, v.capR)
    else -> Interp.callFunction(v, emptyArray())
  }

  /** `SPAWN`: starts the function value `v` (no arguments) as a task (`Task { }`, `async let`). */
  fun spawn(v: Any?): Any = so.oxy.bloom.std.spawn<Any?> { _ ->
    when (v) {
      is VmClosure -> if (v.fn.async) invokeBoxed(v.fn, emptyArray(), v.capP, v.capR) else Interp.invokeBoxed(v.fn, emptyArray(), v.capP, v.capR)
      else -> Interp.callFunction(v, emptyArray())
    }
  }
}

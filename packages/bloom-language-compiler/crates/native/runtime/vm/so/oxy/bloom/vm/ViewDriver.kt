// The Bloom VM's Compose driver (docs/bloom-ir.mdx, "Views"): a view's body, or a builder
// closure, interpreted while Compose composes it. The interpreter (Interp.exec) runs the body's
// code and stops at each UI instruction, which this driver performs: the modifier chain (`MODS`,
// `MOD`), the view frame's state cells and props (`STATE`, `STATE_SET`, `BINDING`, `PROP`), and
// each node (`NODE`) drawn through BloomUI's own composables in a replace group of its site, so a
// patched body's structure never collides with the AOT body's slot table.
//
// A view's AOT entry (a patchable build's guard) hands the driver its props and its `@State`
// cells, remembered above the guard: a screen keeps its state when a patch binds, and `key(entry)`
// restarts the body's own `remember`s when one patch replaces another, as a remount would.
//
// The nodes and modifiers dispatched here are the ones the measured bodies draw; the generated
// dispatch over the language spec's whole catalog is the backend's (ADR 0004 D4, lang-kotlin-1's
// agreement), and an undispatched one traps with its name. Compiled only in a Compose build.
package so.oxy.bloom.vm

import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.RowScope
import androidx.compose.runtime.Composable
import androidx.compose.runtime.MutableState
import androidx.compose.runtime.NonSkippableComposable
import androidx.compose.runtime.currentComposer
import androidx.compose.runtime.key
import androidx.compose.runtime.remember
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.Dp
import so.oxy.bloom.std.Binding
import so.oxy.bloom.ui.HStack
import so.oxy.bloom.ui.Space
import so.oxy.bloom.ui.Spacer
import so.oxy.bloom.ui.Text
import so.oxy.bloom.ui.VStack
import so.oxy.bloom.ui.bloomPadding

/** A view's frame (register 0 of its body): its props, its `@State` cells, its caller's modifier. */
class VmViewFrame(
  @JvmField var props: Array<Any?>,
  @JvmField val states: Array<MutableState<*>>,
  @JvmField var modifier: Modifier,
)

/** A modifier chain (`MODS`, `MOD`): each modifier's native and arguments, the last one first. */
class VmMods(@JvmField val prev: VmMods?, @JvmField val native: String, @JvmField val args: Array<Any?>) {
  companion object {
    @JvmField val EMPTY = VmMods(null, "", emptyArray())
  }
}

object ViewDriver {
  /** A view's body on the VM: the guard of a patchable view calls it with its props and cells. */
  @Composable
  fun Body(e: VmEntry, props: Array<Any?>, states: Array<MutableState<*>>, modifier: Modifier) {
    e.ready()
    key(e) {
      val frame = remember { VmViewFrame(props, states, modifier) }
      frame.props = props
      frame.modifier = modifier
      Drive(e.fn, frame, null, null, null)
    }
  }

  /**
   * Runs `fn` (a view's body, with `frame` its register 0, or a builder closure, with its
   * captures) under composition, performing each UI instruction it reaches. `scope` is the layout
   * scope its nodes are drawn in (a `RowScope` for an `HStack`'s content). Never skipped: its
   * frame is one remembered object whose props change in place, so Compose cannot see a change
   * in its arguments; skipping happens at the nodes' memoised content, as for an AOT body.
   */
  @Composable
  @NonSkippableComposable
  fun Drive(fn: VmFunction, frame: VmViewFrame?, capP: LongArray?, capR: Array<Any?>?, scope: Any?) {
    val st = VmStack.current()
    val sp0 = st.enter()
    val b = st.push(fn.nregs)
    if (frame != null) st.r[b] = frame
    Interp.captures(st, b, fn, capP, capR)
    // A view's caller's modifier is its body's first node's, as the AOT body passes it on.
    var root: Modifier? = frame?.modifier
    var pc = 0
    while (true) {
      pc = Interp.exec(fn, st, b, pc)
      if (pc < 0) break
      val i = fn.code[pc + 1]
      val a = fn.args[i]
      when (fn.body.ops[i]) {
        Op.NODE -> {
          val mods = st.r[b + a[3]] as VmMods
          val args = range(fn, st, b, a[4], a[5])
          currentComposer.startReplaceGroup(a[1])
          Node(symbol(fn, a[2]), mods, args, scope, root ?: Modifier)
          currentComposer.endReplaceGroup()
          root = null
          if (a[0] != VOID) st.r[b + a[0]] = Unit
        }
        // A hook (`@Query`…): a native that keeps state across renders, in a replace group of its
        // site so its remembered state keeps its place. Hooks are composable natives the bindings
        // do not adapt yet: one traps with its name.
        Op.HOOK -> throw VmTrap("${fn.symbol}: the hook ${symbol(fn, a[2])} is not dispatched yet")
        else -> perform(fn, st, b, fn.body.ops[i], a)
      }
      pc += 2
    }
    st.leave(sp0)
  }

  /** The UI instructions that draw nothing. */
  private fun perform(fn: VmFunction, st: VmStack, b: Int, op: Int, a: IntArray) {
    val p = st.p
    val r = st.r
    when (op) {
      Op.MODS -> r[b + a[0]] = VmMods.EMPTY
      Op.MOD -> r[b + a[0]] = VmMods(r[b + a[1]] as VmMods, symbol(fn, a[3]), range(fn, st, b, a[4], a[5]))
      Op.STATE -> Regs.store(p, r, b + a[0], fn.kinds[a[0]], (r[b + a[1]] as VmViewFrame).states[a[2]].value)
      Op.STATE_SET -> {
        @Suppress("UNCHECKED_CAST")
        val cell = (r[b + a[0]] as VmViewFrame).states[a[1]] as MutableState<Any?>
        cell.value = Regs.box(p, r, b + a[2], fn.kinds[a[2]])
      }
      Op.BINDING -> {
        @Suppress("UNCHECKED_CAST")
        val cell = (r[b + a[1]] as VmViewFrame).states[a[2]] as MutableState<Any?>
        r[b + a[0]] = Binding<Any?>({ cell.value }, { cell.value = it })
      }
      Op.PROP -> Regs.store(p, r, b + a[0], fn.kinds[a[0]], (r[b + a[1]] as VmViewFrame).props[a[2]])
      Op.EMIT -> {}
      else -> throw VmTrap("${fn.symbol}: ${OpTable.NAMES[op]} is not driven yet")
    }
  }

  private fun symbol(fn: VmFunction, imp: Int): String = fn.module.ir.string(fn.module.ir.imports[imp].symbol)

  private fun range(fn: VmFunction, st: VmStack, b: Int, first: Int, count: Int): Array<Any?> =
    Array(count) { Regs.box(st.p, st.r, b + first + it, fn.kinds[first + it]) }

  /** A design token by name (`TOKEN "sm"`), as a length. */
  private fun space(v: Any?): Dp = when (v) {
    "xs" -> Space.xs
    "sm" -> Space.sm
    "md" -> Space.md
    "lg" -> Space.lg
    "xl" -> Space.xl
    is Dp -> v
    is Double -> Dp(v.toFloat())
    is Long -> Dp(v.toFloat())
    else -> throw VmTrap("no length token $v")
  }

  /**
   * A builder closure as a node's content, remembered while its function, what it captures and
   * the props of a captured frame it reads (`propsRead`) stay the same: Compose then skips the
   * node's content as it skips an AOT body's memoised lambda, which captures only what it reads.
   */
  @Composable
  private fun <T> content(c: VmClosure, make: (VmClosure) -> T): T {
    val caps = c.capR ?: emptyArray()
    val reads = c.fn.propsRead
    val keys = ArrayList<Any?>(caps.size + reads.size + 1)
    keys.add(c.fn)
    for (k in caps.indices) {
      val v = caps[k]
      keys.add(v ?: c.capP?.get(k))
      if (v is VmViewFrame) for (i in reads) keys.add(v.props[i])
    }
    return remember(*keys.toTypedArray()) { make(c) }
  }

  @Composable
  private fun Node(symbol: String, mods: VmMods, args: Array<Any?>, scope: Any?, root: Modifier) {
    var modifier = root
    var spacing: Dp? = null
    // The chain in source order.
    val chain = ArrayList<VmMods>()
    var m: VmMods? = mods
    while (m != null && m !== VmMods.EMPTY) {
      chain.add(m)
      m = m.prev
    }
    for (k in chain.indices.reversed()) {
      val x = chain[k]
      when (x.native) {
        "ui.mod.padding(_:)" -> modifier = modifier.bloomPadding(space(x.args[0]))
        "ui.mod.spacing(_:)" -> spacing = space(x.args[0])
        else -> throw VmTrap("the modifier ${x.native} is not dispatched yet")
      }
    }
    when (symbol) {
      "ui.node.Text(_:)" -> Text(args[0] as String, modifier = modifier)
      "ui.node.Spacer()" -> when (scope) {
        is RowScope -> with(scope) { Spacer() }
        is ColumnScope -> with(scope) { Spacer() }
        else -> throw VmTrap("a Spacer outside a stack")
      }
      "ui.node.HStack(_:)" -> {
        val c = content(args[0] as VmClosure) { cl -> rowContent(cl) }
        if (spacing == null) HStack(modifier = modifier, content = c) else HStack(spacing = spacing, modifier = modifier, content = c)
      }
      "ui.node.VStack(_:)" -> {
        val c = content(args[0] as VmClosure) { cl -> columnContent(cl) }
        if (spacing == null) VStack(modifier = modifier, content = c) else VStack(spacing = spacing, modifier = modifier, content = c)
      }
      "ui.node.VStack(spacing:_:)" -> {
        val c = content(args[1] as VmClosure) { cl -> columnContent(cl) }
        VStack(spacing = space(args[0]), modifier = modifier, content = c)
      }
      else -> throw VmTrap("the node $symbol is not dispatched yet")
    }
  }

  private fun rowContent(c: VmClosure): @Composable RowScope.() -> Unit = { Drive(c.fn, null, c.capP, c.capR, this) }

  private fun columnContent(c: VmClosure): @Composable ColumnScope.() -> Unit = { Drive(c.fn, null, c.capP, c.capR, this) }
}

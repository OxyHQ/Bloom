// The Bloom VM's verifier (docs/bloom-ir.mdx, "Verification"): the rules of the reference
// verifier, `crates/ir/src/verify.rs`, checked before anything runs. The conformance suite runs
// both on the same refused modules, so the two stay one rule set.
package so.oxy.bloom.vm

object Verify {
  /** Every rule a module breaks, as `function @instruction: why`; empty when it may run. */
  fun errors(m: IrModule): List<String> {
    val out = ArrayList<String>()
    val ns = m.strings.size
    m.consts.forEachIndexed { i, c -> if (c.tag == 2 && (c.str < 0 || c.str >= ns)) out.add("${m.name}: constant $i names string ${c.str}") }
    for (t in m.types) {
      if (t.symbol < 0 || t.symbol >= ns) out.add("${m.name}: a type names string ${t.symbol}")
      val d = t.def ?: continue
      val names = d.fieldNames.toList() + d.cases.flatMap { listOf(it.name) + it.fieldNames.toList() }
      for (n in names) if (n < 0 || n >= ns) out.add("${m.name}: a type's field names string $n")
    }
    for (imp in m.imports) if (imp.symbol < 0 || imp.symbol >= ns) out.add("${m.name}: an import names string ${imp.symbol}")
    val seen = HashSet<Int>()
    for (f in m.functions) {
      if (!seen.add(f.symbol)) out.add("${m.name}: two functions bind `${m.string(f.symbol)}`")
      Checker(m, f, out).check()
    }
    return out
  }

  private class Checker(val m: IrModule, val f: IrFunction, val out: MutableList<String>) {
    private fun error(at: Int?, why: String) {
      out.add(if (at == null) "${m.string(f.symbol)}: $why" else "${m.string(f.symbol)} @$at: $why")
    }

    fun check() {
      if (f.symbol < 0 || f.symbol >= m.strings.size) return error(null, "its symbol names string ${f.symbol}")
      if (f.flags and Flags.ALL.inv() != 0) error(null, "unknown flags 0x%x".format(f.flags and Flags.ALL.inv()))
      if (f.params + f.captures > f.kinds.size) error(null, "fewer registers than parameters and captures")
      if (f.has(Flags.VIEW) && f.kinds.firstOrNull() != Kinds.R) error(null, "a view's body takes its view frame in an `r` register 0")
      val n = f.ops.size
      if (n == 0) error(null, "no code") else if (!OpTable.terminates(f.ops[n - 1])) error(n - 1, "the code falls off its end")
      for (h in f.handlers) {
        if (h[0] >= h[1] || h[1] > n || h[2] >= n) error(null, "a handler ${h[0]}..${h[1]} → ${h[2]} outside the code")
        reg(null, h[3], Kinds.R, "a handler's error")
      }
      var last = -1
      var k = 0
      while (k < f.lines.size) {
        val pc = f.lines[k]
        if (pc >= n || last >= pc) error(null, "a line entry at $pc out of order")
        last = pc
        k += 2
      }
      for (at in 0 until n) instr(at, f.ops[at], f.args[at])
    }

    private fun reg(at: Int?, r: Int, want: Int, what: String): Int {
      if (r < 0 || r >= f.kinds.size) {
        error(at, "$what names register $r of ${f.kinds.size}")
        return -1
      }
      val k = f.kinds[r]
      if (want >= 0 && k != want) error(at, "$what is register $r of kind ${Kinds.letter(k)}, not ${Kinds.letter(want)}")
      return k
    }

    private fun instr(at: Int, op: Int, a: IntArray) {
      val layout = OpTable.OPERANDS[op] ?: return error(at, "opcode 0x%02X".format(op))
      val name = OpTable.NAMES[op]!!
      val kinds = ArrayList<Int>()
      var j = 0
      for (o in layout) {
        if (j >= a.size) return error(at, "$name is missing operands")
        val v = a[j++]
        val want = (o shr 4) - 1
        when (o and 0xf) {
          Opd.DST, Opd.SRC -> kinds.add(reg(at, v, want, name))
          Opd.DST_OR_VOID -> if (v != VOID) kinds.add(reg(at, v, -1, name))
          Opd.RANGE -> {
            if (j >= a.size) return error(at, "$name is missing operands")
            val count = a[j++]
            if (v + count > f.kinds.size) error(at, "$name names registers $v..${v + count}")
            if (op == Op.CONCAT) for (r in v until v + count) reg(at, r, Kinds.R, "a string to join")
            if (op == Op.CALL_LOCAL || op == Op.CLOSURE) {
              val callee = m.functions.getOrNull(a[1])
              if (callee != null) {
                val wantCount = if (op == Op.CLOSURE) callee.captures else callee.params
                if (count != wantCount) {
                  error(at, "$count values for a function of $wantCount ${if (op == Op.CLOSURE) "captures" else "parameters"}")
                }
              }
            }
          }
          Opd.CONST -> {
            val c = m.consts.getOrNull(v)
            if (c == null) error(at, "constant $v of ${m.consts.size}") else kinds.add(c.kind)
          }
          Opd.STR -> if (v < 0 || v >= m.strings.size) error(at, "string $v of ${m.strings.size}")
          Opd.IMP -> {
            val imp = m.imports.getOrNull(v)
            val ik = o shr 4
            if (imp == null) error(at, "import $v of ${m.imports.size}")
            else if (imp.kind != ik) error(at, "$name takes a ${importWord(ik)} import, not `${m.string(imp.symbol)}` (${importWord(imp.kind)})")
          }
          Opd.TYPE -> if (v < 0 || v >= m.types.size) error(at, "type $v of ${m.types.size}")
          Opd.FUNC -> if (v < 0 || v >= m.functions.size) error(at, "function $v of ${m.functions.size}")
          Opd.LABEL -> if (v < 0 || v >= f.ops.size) error(at, "a jump to $v of ${f.ops.size}")
          Opd.TABLE -> repeat(v) {
            if (j >= a.size) return error(at, "$name is missing operands")
            val l = a[j++]
            if (l < 0 || l >= f.ops.size) error(at, "a jump to $l of ${f.ops.size}")
          }
        }
      }
      if (j < a.size) error(at, "$name has extra operands")
      when (op) {
        Op.MOV, Op.CONST -> if (kinds.size == 2 && kinds[0] >= 0 && kinds[1] >= 0 && kinds[0] != kinds[1]) {
          error(at, "$name from a ${Kinds.letter(kinds[1])} into a ${Kinds.letter(kinds[0])} register")
        }
        Op.BOOL -> if (a[1] > 1) error(at, "BOOL takes 0 or 1")
        Op.AWAIT, Op.SPAWN_LET -> if (!f.has(Flags.ASYNC)) error(at, "${OpTable.NAMES[op]} outside an async function")
        Op.NODE, Op.VIEW, Op.EMIT, Op.HOOK -> if (!f.has(Flags.VIEW) && !f.has(Flags.BUILDER)) error(at, "$name outside a view's body or a builder")
        Op.GET, Op.SET, Op.WITH, Op.NEW, Op.ENUM, Op.CASE, Op.PAYLOAD -> layout(at, op, a)
      }
    }

    private fun layout(at: Int, op: Int, a: IntArray) {
      val ty = when (op) { Op.SET, Op.NEW, Op.ENUM -> a[1]; else -> a[2] }
      val index = when (op) { Op.GET, Op.WITH, Op.PAYLOAD -> a[3]; Op.SET, Op.ENUM -> a[2]; else -> -1 }
      val def = m.types.getOrNull(ty)?.def ?: return
      val enumOp = op == Op.ENUM || op == Op.CASE || op == Op.PAYLOAD
      if (enumOp != (def.shape == IrTypeDef.ENUM)) return error(at, "${OpTable.NAMES[op]} on a type of the other shape")
      when {
        op == Op.NEW -> if (a[3] != def.fieldNames.size) error(at, "NEW of ${a[3]} values for ${def.fieldNames.size} fields")
        op == Op.ENUM || op == Op.PAYLOAD -> {
          val case = def.cases.getOrNull(index) ?: return error(at, "case $index of ${def.cases.size}")
          val ok = if (op == Op.PAYLOAD) a[4] < case.fieldNames.size else a[4] == case.fieldNames.size
          if (!ok) error(at, "a payload that does not fit the case")
        }
        index >= 0 && index >= def.fieldNames.size -> error(at, "field $index of ${def.fieldNames.size}")
      }
    }

    private fun importWord(k: Int): String = when (k) { 1 -> "fn"; 2 -> "native"; 3 -> "global"; 4 -> "view"; else -> "env" }
  }
}

/** A call's destination when its result is not used. */
const val VOID = 0xFFFF

//! The Bloom VM on ART (ADR 0004 D4, Bloom Updates): what the compiler generates for it.
//!
//! The VM itself is `runtime/vm/so/oxy/bloom/vm/*.kt`, AOT Kotlin compiled into the store build
//! (never patched). Two things it reads are generated here, so they cannot drift from the IR:
//!
//! - [`ops_kotlin`]: the opcode table (`Ops.generated.kt`), from `bloom_ir::ir::OPS`, the one
//!   table the spec, the encoder, the decoder and the verifier read. `tests/vm.rs` keeps the
//!   checked-in file equal to it (`BLOOM_VM_WRITE=1` rewrites it).
//! - a build's **bindings** (`bindings`): its type tables, entry slots and the adapters through
//!   which IR calls AOT functions and natives.

use std::fmt::Write as _;

use bloom_ir::ir::{ImportKind, Kind, OPS, Opd};

/// An operand's code in the Kotlin table: its role in the low 4 bits, then a register's kind
/// (its byte + 1, 0 for any) or an import's kind in the next 4.
fn operand_code(o: Opd) -> u32 {
    let kind = |k: Option<Kind>| k.map_or(0, |k| k as u32 + 1) << 4;
    match o {
        Opd::Dst(k) => 1 | kind(k),
        Opd::DstOrVoid => 2,
        Opd::Src(k) => 3 | kind(k),
        Opd::Range => 4,
        Opd::Const => 5,
        Opd::Str => 6,
        Opd::Imp(i) => 7 | ((i as u32) << 4),
        Opd::Type => 8,
        Opd::Func => 9,
        Opd::Idx => 10,
        Opd::Label => 11,
        Opd::Imm => 12,
        Opd::Site => 13,
        Opd::Table => 14,
    }
}

/// `Ops.generated.kt`: each opcode's constant, name and operand layout.
pub fn ops_kotlin() -> String {
    let mut out = String::new();
    out.push_str(
        "// Generated from bloom_ir's opcode table (crates/ir/src/ir.rs, OPS) by crates/native/src/vm.rs.\n\
         // Do not edit: `BLOOM_VM_WRITE=1 cargo test -p bloom_native --test vm` rewrites it, and the test\n\
         // fails when it differs.\n\
         package so.oxy.bloom.vm\n\n",
    );
    let _ = writeln!(
        out,
        "/** Bloom IR {}.{}'s opcodes (docs/bloom-ir.mdx). */\nobject Op {{",
        bloom_ir::ir::MAJOR,
        bloom_ir::ir::MINOR
    );
    for o in OPS {
        let _ = writeln!(out, "  const val {} = 0x{:02X}", o.name, o.code);
    }
    out.push_str("}\n\n");
    out.push_str(
        "/** Operand roles (low 4 bits); a register's kind + 1 or an import's kind in bits 4..7. */\n\
         internal object Opd {\n  const val DST = 1\n  const val DST_OR_VOID = 2\n  const val SRC = 3\n  \
         const val RANGE = 4\n  const val CONST = 5\n  const val STR = 6\n  const val IMP = 7\n  \
         const val TYPE = 8\n  const val FUNC = 9\n  const val IDX = 10\n  const val LABEL = 11\n  \
         const val IMM = 12\n  const val SITE = 13\n  const val TABLE = 14\n}\n\n",
    );
    let _ = writeln!(
        out,
        "/** Import kinds, as the encoding writes them. */\ninternal object ImportKinds {{\n  const val FN = {}\n  const val NATIVE = {}\n  const val GLOBAL = {}\n  const val VIEW = {}\n  const val ENV = {}\n}}\n",
        ImportKind::Function as u8,
        ImportKind::Native as u8,
        ImportKind::Global as u8,
        ImportKind::View as u8,
        ImportKind::Env as u8,
    );
    let _ = writeln!(
        out,
        "/** Function flags. */\nobject Flags {{\n  const val ASYNC = {}\n  const val THROWS = {}\n  const val BUILDER = {}\n  const val VIEW = {}\n  const val LOCAL = {}\n  const val ACTOR = {}\n  const val ALL = {}\n}}\n",
        bloom_ir::ir::flags::ASYNC,
        bloom_ir::ir::flags::THROWS,
        bloom_ir::ir::flags::BUILDER,
        bloom_ir::ir::flags::VIEW,
        bloom_ir::ir::flags::LOCAL,
        bloom_ir::ir::flags::ACTOR,
        bloom_ir::ir::flags::ALL,
    );
    out.push_str("internal object OpTable {\n");
    let _ = writeln!(
        out,
        "  const val MAJOR = {}\n  const val MINOR = {}\n",
        bloom_ir::ir::MAJOR,
        bloom_ir::ir::MINOR
    );
    out.push_str("  /** Each opcode's name, `null` for a byte that is no opcode. */\n");
    out.push_str("  @JvmField val NAMES: Array<String?> = arrayOfNulls<String>(256).also {\n");
    for o in OPS {
        let _ = writeln!(out, "    it[0x{:02X}] = \"{}\"", o.code, o.name);
    }
    out.push_str("  }\n\n  /** Each opcode's operands, in order (`Opd` codes). */\n");
    out.push_str("  @JvmField val OPERANDS: Array<IntArray?> = arrayOfNulls<IntArray>(256).also {\n");
    for o in OPS {
        let codes: Vec<String> = o.operands.iter().map(|x| operand_code(*x).to_string()).collect();
        let _ = writeln!(out, "    it[0x{:02X}] = intArrayOf({})", o.code, codes.join(", "));
    }
    out.push_str("  }\n\n  /** Control does not reach the next instruction. */\n");
    out.push_str("  fun terminates(op: Int): Boolean =\n    op == Op.JMP || op == Op.RET || op == Op.RET_UNIT || op == Op.TRAP || op == Op.THROW\n}\n");
    out
}

// ---- A build's bindings ---------------------------------------------------------------------

/// How the bindings call an AOT function the backend emitted.
#[derive(Debug, Clone, PartialEq)]
pub(crate) enum CallForm {
    /// A top-level function (`bloom.app.feed.likeLabel`, a static's `Post__decode`, a lowered
    /// mutating member `Counter$bump`'s `Counter_bump`): every parameter an argument.
    Free(String),
    /// A method of the class `owner`: parameter 0 is the receiver.
    Method { owner: String, name: String },
    /// A computed property of `owner` (a getter): parameter 0 is the receiver.
    Getter { owner: String, name: String },
    /// An extension of `Self` bounded by several protocols (`where Self: Labeled, Self: Starred`):
    /// parameter 0 is the receiver, smart-cast by each `is` test to their intersection, which no
    /// single type argument names.
    Bounded { tests: Vec<String>, name: String },
}

/// A patchable function as the backend emitted it: its symbol (the IR's and the ABI's), how
/// the bindings call it, its parameters' kinds and its result's (`i f b r`, `u` for none).
#[derive(Debug, Clone, PartialEq)]
pub(crate) struct FnRecord {
    pub symbol: String,
    pub form: CallForm,
    pub kinds: String,
    pub ret: char,
    pub suspends: bool,
    /// It has an entry guard (a patch may bind over it).
    pub guard: bool,
    /// The bindings may call it (it is not `private` to its file).
    pub callable: bool,
    /// Its Kotlin type parameters: the bindings pass `Any?` for each (values are erased).
    pub type_args: usize,
    /// A bounded generic function's type arguments, as the adapter writes them (`Comparable<Any?>`);
    /// empty: `type_args` times `Any?`.
    pub bound_args: Vec<String>,
    /// Each parameter's Kotlin type, as the emitted file names it (empty: inferred), so an
    /// argument is cast to it and an overload is picked as the AOT code picks it.
    pub param_types: Vec<String>,
}

/// A module constant, a file's `private var` or a static stored property, as the backend emitted it.
#[derive(Debug, Clone, PartialEq)]
pub(crate) struct GlobalRecord {
    pub symbol: String,
    /// Its Kotlin property, qualified.
    pub path: String,
    pub mutable: bool,
}

/// A type's table as the backend emitted the type.
#[derive(Debug, Clone, PartialEq)]
pub(crate) struct TypeRecord {
    pub symbol: String,
    /// Its Kotlin class, qualified.
    pub kotlin: String,
    pub layout: [u8; 8],
    pub shape: TypeShape,
}

#[derive(Debug, Clone, PartialEq)]
pub(crate) enum TypeShape {
    /// A `data class`: its fields' Kotlin names and kinds, in declaration order.
    Struct(Vec<(String, char)>),
    /// An `enum class` of `n` cases.
    PlainEnum(usize),
    /// A `sealed interface` of cases: each one's Kotlin class, and its payload's fields.
    Enum(Vec<(String, Vec<(String, char)>)>),
    /// A `class`: its fields in the layout's order, read and set in place. With no `init`, the
    /// IR's `NEW` passes the fields' initial values: the Kotlin class is made and they are set.
    Class { fields: Vec<ClassField>, no_init: bool },
}

/// A class's field as the bindings reach it.
#[derive(Debug, Clone, PartialEq)]
pub(crate) struct ClassField {
    /// Its Kotlin property.
    pub name: String,
    pub kind: char,
    /// The bindings may read it (it is not `private`).
    pub readable: bool,
    /// The bindings may set it (a `var` without a `private set`).
    pub writable: bool,
    /// An observed field's store, which a `SET` writes (the IR runs the observers).
    pub store: Option<String>,
    /// A `lazy var`'s delegate (`bloomLazy_total`): the IR's field `lazy$total` is its value
    /// once computed, else none (`peek`), and setting it sets the delegate (`put`).
    pub lazy: Option<String>,
}

/// The placeholder a guard's slot index stands as until every slot is numbered.
pub(crate) fn slot_placeholder(symbol: &str) -> String {
    format!("\u{1}SLOT:{symbol}\u{1}")
}

/// The guard at the top of a patchable function's body. `args` are its parameters' Kotlin names
/// and kinds, the receiver (`this`) first for a method. `vmE.live()` is false only when a patch
/// bound before it loaded (`BloomPatch.bootInBackground`) did not load: the AOT body runs.
pub(crate) fn guard(
    symbol: &str,
    args: &[(String, char)],
    ret: char,
    ret_ty: &str,
    suspends: bool,
    pad: &str,
) -> String {
    let slot = slot_placeholder(symbol);
    let mut s = format!(
        "{pad}if (so.oxy.bloom.vm.BloomPatch.on) {{\n{pad}  val vmE = so.oxy.bloom.vm.BloomPatch.slots[{slot}]\n{pad}  if (vmE != null && vmE.live()) {{\n"
    );
    if suspends {
        let boxed: Vec<&str> = args.iter().map(|(n, _)| n.as_str()).collect();
        let call = format!("vmE.callAsync(arrayOf<Any?>({}))", boxed.join(", "));
        if ret == 'u' {
            let _ = writeln!(s, "{pad}    {call}\n{pad}    return");
        } else {
            let _ = writeln!(s, "{pad}    @Suppress(\"UNCHECKED_CAST\")\n{pad}    return {call} as {ret_ty}");
        }
    } else {
        let _ = writeln!(s, "{pad}    val vmS = vmE.begin()\n{pad}    val vmB = vmS.base");
        for (k, (name, kind)) in args.iter().enumerate() {
            let at = if k == 0 { "vmB".to_string() } else { format!("vmB + {k}") };
            let _ = match kind {
                'i' => writeln!(s, "{pad}    vmS.p[{at}] = {name}"),
                'f' => writeln!(s, "{pad}    vmS.p[{at}] = {name}.toRawBits()"),
                'b' => writeln!(s, "{pad}    vmS.p[{at}] = if ({name}) 1L else 0L"),
                _ => writeln!(s, "{pad}    vmS.r[{at}] = {name}"),
            };
        }
        let _ = match ret {
            'u' => writeln!(s, "{pad}    vmE.endUnit(vmS)\n{pad}    return"),
            'i' => writeln!(s, "{pad}    return vmE.endI(vmS)"),
            'f' => writeln!(s, "{pad}    return vmE.endF(vmS)"),
            'b' => writeln!(s, "{pad}    return vmE.endB(vmS)"),
            _ => writeln!(
                s,
                "{pad}    @Suppress(\"UNCHECKED_CAST\")\n{pad}    return vmE.endR(vmS) as {ret_ty}"
            ),
        };
    }
    let _ = writeln!(s, "{pad}  }}\n{pad}}}");
    s
}

/// A view's guard, after its state cells: a bound patch draws the body on the VM with the view's
/// props, its cells and its modifier (`ViewDriver.Body`), in place of the AOT body.
pub(crate) fn view_guard(symbol: &str, props: &[String], cells: &[String]) -> String {
    let slot = slot_placeholder(symbol);
    format!(
        "  if (so.oxy.bloom.vm.BloomPatch.on) {{\n    val vmE = so.oxy.bloom.vm.BloomPatch.slots[{slot}]\n    if (vmE != null && vmE.live()) {{\n      so.oxy.bloom.vm.ViewDriver.Body(vmE, arrayOf<Any?>({}), arrayOf<androidx.compose.runtime.MutableState<*>>({}), modifier)\n      return\n    }}\n  }}\n",
        props.join(", "),
        cells.join(", ")
    )
}

/// A register kind's letter for a Kotlin type as the backend writes it.
pub(crate) fn kind_of_kotlin(ty: &str) -> char {
    match ty.trim() {
        "Long" => 'i',
        "Double" => 'f',
        "Boolean" => 'b',
        _ => 'r',
    }
}

/// An argument read from the registers at `at + k`, by its kind.
fn arg(k: usize, kind: char) -> String {
    typed_arg(k, kind, "")
}

/// An argument read from the registers at `at + k`, cast to the Kotlin type `ty` when it is given.
fn typed_arg(k: usize, kind: char, ty: &str) -> String {
    let at = if k == 0 { "at".to_string() } else { format!("at + {k}") };
    match kind {
        'i' => format!("p[{at}]"),
        'f' => format!("Double.fromBits(p[{at}])"),
        'b' => format!("(p[{at}] != 0L)"),
        _ if ty.is_empty() => format!("cast(r[{at}])"),
        _ => format!("cast<{ty}>(r[{at}])"),
    }
}

fn hex8(h: [u8; 8]) -> String {
    format!("0x{}uL.toLong()", h.iter().map(|b| format!("{b:02x}")).collect::<String>())
}

fn kstr(s: &str) -> String {
    let mut out = String::from("\"");
    for c in s.chars() {
        match c {
            '"' => out.push_str("\\\""),
            '\\' => out.push_str("\\\\"),
            '$' => out.push_str("\\$"),
            '\n' => out.push_str("\\n"),
            c => out.push(c),
        }
    }
    out.push('"');
    out
}

/// A callee's body: its call through the registers, and the override for its result's kind.
fn callee_object(symbol: &str, kinds: &str, ret: char, expr: &str, suspends: bool) -> String {
    let mut s = format!("object : Callee({}, {}) {{\n", kstr(symbol), kstr(kinds));
    let sig = "(p: LongArray, r: Array<Any?>, at: Int)";
    if suspends {
        // A suspending call has no plain form, whatever its result's kind.
        let _ = writeln!(
            s,
            "      override fun call{sig}: Any? = throw VmTrap({} + \" suspends\")",
            kstr(symbol)
        );
        let _ = writeln!(s, "      override val suspends: Boolean get() = true");
        let body = if ret == 'u' { format!("{{ {expr}; return Unit }}") } else { format!("= {expr}") };
        let _ = writeln!(s, "      override suspend fun callSuspend{sig}: Any? {body}");
        s.push_str("    }");
        return s;
    }
    match ret {
        'u' => {
            let _ = writeln!(
                s,
                "      override fun call{sig}: Any? {{\n        {expr}\n        return Unit\n      }}"
            );
        }
        'i' => {
            let _ = writeln!(s, "      override fun call{sig}: Any? = callI(p, r, at)");
            let _ = writeln!(s, "      override fun callI{sig}: Long = {expr}");
        }
        'f' => {
            let _ = writeln!(s, "      override fun call{sig}: Any? = callF(p, r, at)");
            let _ = writeln!(s, "      override fun callF{sig}: Double = {expr}");
        }
        'b' => {
            let _ = writeln!(s, "      override fun call{sig}: Any? = callB(p, r, at)");
            let _ = writeln!(s, "      override fun callB{sig}: Boolean = {expr}");
        }
        _ => {
            let _ = writeln!(s, "      override fun call{sig}: Any? = {expr}");
        }
    }
    s.push_str("    }");
    s
}

fn record_type_args(f: &FnRecord) -> String {
    if f.bound_args.is_empty() { type_args(f.type_args) } else { format!("<{}>", f.bound_args.join(", ")) }
}

fn type_args(n: usize) -> String {
    if n == 0 { String::new() } else { format!("<{}>", vec!["Any?"; n].join(", ")) }
}

/// The Kotlin expression that calls a function record through the registers.
fn record_call(f: &FnRecord) -> String {
    let kinds: Vec<char> = f.kinds.chars().collect();
    let ty = |k: usize| f.param_types.get(k).map_or("", String::as_str);
    match &f.form {
        CallForm::Free(path) => {
            let args: Vec<String> = kinds.iter().enumerate().map(|(k, c)| typed_arg(k, *c, ty(k))).collect();
            format!("{path}{}({})", record_type_args(f), args.join(", "))
        }
        CallForm::Method { owner, name } => {
            let args: Vec<String> =
                kinds.iter().enumerate().skip(1).map(|(k, c)| typed_arg(k, *c, ty(k))).collect();
            format!("cast<{owner}>(r[at]).{name}({})", args.join(", "))
        }
        CallForm::Getter { owner, name } => format!("cast<{owner}>(r[at]).{name}"),
        CallForm::Bounded { tests, name } => {
            let args: Vec<String> =
                kinds.iter().enumerate().skip(1).map(|(k, c)| typed_arg(k, *c, ty(k))).collect();
            let tests: Vec<String> = tests.iter().map(|t| format!("s is {t}")).collect();
            format!(
                "run {{ val s = r[at]; if ({}) s.{name}({}) else throw VmTrap(\"{name}: the receiver is not its bounds\") }}",
                tests.join(" && "),
                args.join(", ")
            )
        }
    }
}

fn type_table(t: &TypeRecord) -> String {
    let k = &t.kotlin;
    let mut s = String::new();
    let sig = "(p: LongArray, r: Array<Any?>, at: Int)";
    match &t.shape {
        TypeShape::Struct(fields) => {
            let kinds: String = fields.iter().map(|f| f.1).collect();
            let _ = writeln!(
                s,
                "object : TypeTable({}, {}, TypeTable.STRUCT, {}) {{",
                kstr(&t.symbol),
                hex8(t.layout),
                kstr(&kinds)
            );
            let args: Vec<String> = fields.iter().enumerate().map(|(i, f)| arg(i, f.1)).collect();
            let _ = writeln!(s, "      override fun make{sig}: Any = {k}({})", args.join(", "));
            let _ = writeln!(
                s,
                "      override fun get(o: Any, i: Int): Any? {{\n        val v = o as {k}\n        return when (i) {{"
            );
            for (i, (name, _)) in fields.iter().enumerate() {
                let _ = writeln!(s, "          {i} -> v.{name}");
            }
            let _ = writeln!(s, "          else -> field(i)\n        }}\n      }}");
            // Each field's own reader: a quickened `GET` reads it with no index or kind to switch on.
            let _ = writeln!(s, "      private val readers = arrayOf<FieldRead>(");
            for (name, kind) in fields {
                let typed = match kind {
                    'i' => Some(("i", "Long")),
                    'f' => Some(("f", "Double")),
                    'b' => Some(("b", "Boolean")),
                    _ => None,
                };
                let typed = typed
                    .map(|(m, ty)| format!(" override fun {m}(o: Any): {ty} = (o as {k}).{name}"))
                    .unwrap_or_default();
                let _ = writeln!(
                    s,
                    "        object : FieldRead() {{ override fun r(o: Any): Any? = (o as {k}).{name}{} }},",
                    if typed.is_empty() { String::new() } else { format!(";{typed}") }
                );
            }
            let _ = writeln!(s, "      )");
            let _ = writeln!(s, "      override fun reader(i: Int): FieldRead? = readers.getOrNull(i)");
            for (kind, method, ty) in
                [('i', "getI", "Long"), ('f', "getF", "Double"), ('b', "getB", "Boolean")]
            {
                let of: Vec<(usize, &String)> =
                    fields.iter().enumerate().filter(|(_, f)| f.1 == kind).map(|(i, f)| (i, &f.0)).collect();
                if of.is_empty() {
                    continue;
                }
                let _ = writeln!(
                    s,
                    "      override fun {method}(o: Any, i: Int): {ty} {{\n        val v = o as {k}\n        return when (i) {{"
                );
                for (i, name) in of {
                    let _ = writeln!(s, "          {i} -> v.{name}");
                }
                let _ = writeln!(s, "          else -> super.{method}(o, i)\n        }}\n      }}");
            }
            let _ = writeln!(
                s,
                "      override fun with(o: Any, i: Int, p: LongArray, r: Array<Any?>, reg: Int): Any {{\n        val v = o as {k}\n        return when (i) {{"
            );
            for (i, (name, kind)) in fields.iter().enumerate() {
                let value = arg(0, *kind).replace("[at]", "[reg]");
                let _ = writeln!(s, "          {i} -> v.copy({name} = {value})");
            }
            let _ = writeln!(s, "          else -> field(i)\n        }}\n      }}");
        }
        TypeShape::Class { fields, no_init } => {
            let kinds: String = fields.iter().map(|f| f.kind).collect();
            let _ = writeln!(
                s,
                "object : TypeTable({}, {}, TypeTable.CLASS, {}) {{",
                kstr(&t.symbol),
                hex8(t.layout),
                kstr(&kinds)
            );
            if *no_init {
                let sets: Vec<String> = fields
                    .iter()
                    .enumerate()
                    .filter(|(_, f)| f.writable && f.lazy.is_none())
                    .map(|(i, f)| format!("v.{} = {}", f.store.as_ref().unwrap_or(&f.name), arg(i, f.kind)))
                    .collect();
                let _ = writeln!(
                    s,
                    "      override fun make{sig}: Any = {k}().also {{ v -> {} }}",
                    sets.join("; ")
                );
            }
            let readable: Vec<(usize, &ClassField)> =
                fields.iter().enumerate().filter(|(_, f)| f.readable).collect();
            if !readable.is_empty() {
                let _ = writeln!(
                    s,
                    "      override fun get(o: Any, i: Int): Any? {{\n        val v = o as {k}\n        return when (i) {{"
                );
                for (i, f) in &readable {
                    match &f.lazy {
                        Some(d) => {
                            let _ = writeln!(s, "          {i} -> v.{d}.peek()");
                        }
                        None => {
                            let _ = writeln!(s, "          {i} -> v.{}", f.name);
                        }
                    }
                }
                let _ = writeln!(s, "          else -> field(i)\n        }}\n      }}");
                let _ = writeln!(s, "      private val readers = arrayOf<FieldRead?>(");
                for f in fields {
                    if !f.readable {
                        let _ = writeln!(s, "        null,");
                        continue;
                    }
                    if let Some(d) = &f.lazy {
                        let _ = writeln!(
                            s,
                            "        object : FieldRead() {{ override fun r(o: Any): Any? = (o as {k}).{d}.peek() }},"
                        );
                        continue;
                    }
                    let typed = match f.kind {
                        'i' => format!("; override fun i(o: Any): Long = (o as {k}).{}", f.name),
                        'f' => format!("; override fun f(o: Any): Double = (o as {k}).{}", f.name),
                        'b' => format!("; override fun b(o: Any): Boolean = (o as {k}).{}", f.name),
                        _ => String::new(),
                    };
                    let _ = writeln!(
                        s,
                        "        object : FieldRead() {{ override fun r(o: Any): Any? = (o as {k}).{}{typed} }},",
                        f.name
                    );
                }
                let _ = writeln!(s, "      )");
                let _ = writeln!(s, "      override fun reader(i: Int): FieldRead? = readers.getOrNull(i)");
            }
            let writable: Vec<(usize, &ClassField)> =
                fields.iter().enumerate().filter(|(_, f)| f.writable).collect();
            if !writable.is_empty() {
                let _ = writeln!(
                    s,
                    "      override fun set(o: Any, i: Int, p: LongArray, r: Array<Any?>, reg: Int) {{\n        val v = o as {k}\n        when (i) {{"
                );
                for (i, f) in &writable {
                    let value = arg(0, f.kind).replace("[at]", "[reg]");
                    if let Some(d) = &f.lazy {
                        let _ = writeln!(s, "          {i} -> v.{d}.put({value})");
                        continue;
                    }
                    let _ =
                        writeln!(s, "          {i} -> v.{} = {value}", f.store.as_ref().unwrap_or(&f.name));
                }
                let _ = writeln!(s, "          else -> field(i)\n        }}\n      }}");
            }
        }
        TypeShape::PlainEnum(n) => {
            let _ = writeln!(
                s,
                "object : TypeTable({}, {}, TypeTable.ENUM, \"\") {{",
                kstr(&t.symbol),
                hex8(t.layout)
            );
            let _ = writeln!(s, "      private val cases = {k}.entries");
            let _ = writeln!(s, "      override val enumClass: Boolean get() = true");
            let _ = writeln!(s, "      override fun case(o: Any): Int = (o as {k}).ordinal");
            let _ =
                writeln!(s, "      override fun caseValue(c: Int): Any? = if (c < {n}) cases[c] else null");
            let _ = writeln!(
                s,
                "      override fun makeCase(c: Int, p: LongArray, r: Array<Any?>, at: Int): Any = cases[c]"
            );
        }
        TypeShape::Enum(cases) => {
            let _ = writeln!(
                s,
                "object : TypeTable({}, {}, TypeTable.ENUM, \"\") {{",
                kstr(&t.symbol),
                hex8(t.layout)
            );
            let _ = writeln!(s, "      override fun case(o: Any): Int = when (o) {{");
            for (i, (class, _)) in cases.iter().enumerate() {
                let _ = writeln!(s, "        is {k}.{class} -> {i}");
            }
            let _ = writeln!(s, "        else -> field(-1)\n      }}");
            let _ = writeln!(s, "      override fun caseValue(c: Int): Any? = when (c) {{");
            for (i, (class, payload)) in cases.iter().enumerate() {
                if payload.is_empty() {
                    let _ = writeln!(s, "        {i} -> {k}.{class}");
                }
            }
            let _ = writeln!(s, "        else -> null\n      }}");
            let _ = writeln!(
                s,
                "      override fun makeCase(c: Int, p: LongArray, r: Array<Any?>, at: Int): Any = when (c) {{"
            );
            for (i, (class, payload)) in cases.iter().enumerate() {
                if payload.is_empty() {
                    let _ = writeln!(s, "        {i} -> {k}.{class}");
                } else {
                    let args: Vec<String> = payload.iter().enumerate().map(|(j, f)| arg(j, f.1)).collect();
                    let _ = writeln!(s, "        {i} -> {k}.{class}({})", args.join(", "));
                }
            }
            let _ = writeln!(s, "        else -> field(c)\n      }}");
            let _ = writeln!(s, "      override fun caseKinds(c: Int): String = when (c) {{");
            for (i, (_, payload)) in cases.iter().enumerate() {
                let kinds: String = payload.iter().map(|f| f.1).collect();
                let _ = writeln!(s, "        {i} -> {}", kstr(&kinds));
            }
            let _ = writeln!(s, "        else -> \"\"\n      }}");
            let _ = writeln!(s, "      override fun payload(o: Any, c: Int, f: Int): Any? = when (c) {{");
            for (i, (class, payload)) in cases.iter().enumerate() {
                if payload.is_empty() {
                    continue;
                }
                let _ = writeln!(
                    s,
                    "        {i} -> {{\n          val v = o as {k}.{class}\n          when (f) {{"
                );
                for (j, (name, _)) in payload.iter().enumerate() {
                    let _ = writeln!(s, "            {j} -> v.{name}");
                }
                let _ = writeln!(s, "            else -> field(f)\n          }}\n        }}");
            }
            let _ = writeln!(s, "        else -> field(c)\n      }}");
        }
    }
    // `IS`: a typed `catch`'s test (a generic type's by its erasure).
    let is = crate::natives::erased(k).unwrap_or_else(|| k.clone());
    let _ = writeln!(s, "      override fun isInstance(o: Any?): Boolean = o is {is}");
    s.push_str("    }");
    s
}

/// What a build's bindings cover, and what they leave to the store (`bloom-native` prints it).
#[derive(Debug, Default, Clone)]
pub struct Coverage {
    pub guarded: usize,
    pub adapters: usize,
    pub types: usize,
    pub natives: usize,
    /// ABI functions with no guard (a patch to one is refused on this build), with why.
    pub unguarded: Vec<String>,
    /// ABI natives the bindings cannot call yet.
    pub unbound_natives: Vec<String>,
}

/// What the backend recorded while it emitted a patchable build.
pub(crate) struct Records<'a> {
    /// The app's functions.
    pub fns: &'a [FnRecord],
    pub types: &'a [TypeRecord],
    /// The standard library's functions, externs and inits: natives.
    pub std_fns: &'a [FnRecord],
    pub globals: &'a [GlobalRecord],
    /// The std natives bound through Bloom wrappers (`Program::vm_natives`).
    pub wrappers: &'a [(String, Vec<String>)],
}

/// The bindings file of a patchable build, and the guards' slots filled in `files`.
pub(crate) fn finish(
    app: &str,
    abi: Option<&bloom_ir::abi::Abi>,
    files: &mut [crate::Emitted],
    records: Records<'_>,
    packages: &[String],
) -> (crate::Emitted, Coverage) {
    let Records { fns, types, std_fns, globals, wrappers } = records;
    let mut cov = Coverage::default();
    let mut guarded: Vec<&str> = fns.iter().filter(|f| f.guard).map(|f| f.symbol.as_str()).collect();
    guarded.sort_unstable();
    guarded.dedup();
    let slot: std::collections::HashMap<&str, usize> =
        guarded.iter().enumerate().map(|(i, s)| (*s, i)).collect();
    for file in files.iter_mut() {
        if !file.text.contains('\u{1}') {
            continue;
        }
        let mut out = String::with_capacity(file.text.len());
        let mut rest = file.text.as_str();
        while let Some(at) = rest.find("\u{1}SLOT:") {
            out.push_str(&rest[..at]);
            let tail = &rest[at + 6..];
            let end = tail.find('\u{1}').unwrap_or(tail.len());
            let sym = &tail[..end];
            out.push_str(&slot.get(sym).map_or("-1".to_string(), |i| i.to_string()));
            rest = &tail[(end + 1).min(tail.len())..];
        }
        out.push_str(rest);
        file.text = out;
    }
    cov.guarded = guarded.len();
    let package = format!("bloom.{}.vm", app.to_lowercase());
    let mut s = String::new();
    let _ = writeln!(
        s,
        "// Generated by bloom-native --patchable (crates/native/src/vm.rs): the Bloom VM's bindings of this\n\
         // store build (ADR 0004 D4). Do not edit.\n\
         @file:Suppress(\"UNCHECKED_CAST\", \"UNUSED_PARAMETER\", \"unused\", \"RedundantSuppression\", \"NOTHING_TO_INLINE\", \"USELESS_CAST\")\n\n\
         package {package}\n\n\
         import so.oxy.bloom.std.*\nimport so.oxy.bloom.vm.BloomHost\nimport so.oxy.bloom.vm.Callee\nimport so.oxy.bloom.vm.FieldRead\nimport so.oxy.bloom.vm.GlobalRef\nimport so.oxy.bloom.vm.TypeTable\nimport so.oxy.bloom.vm.VmTrap\n\n\
         @Suppress(\"NOTHING_TO_INLINE\")\nprivate inline fun <T> cast(v: Any?): T = v as T\n\n\
         private fun field(i: Int): Nothing = throw VmTrap(\"no field or case $i\")\n\n\
         /** A range as the AOT code makes one: `LongRange`, a floating-point range, `ClosedRange`, `OpenEndRange`. */\n\
         private fun bloomVmRange(a: Any?, b: Any?, closed: Boolean): Any = when (a) {{\n\
           is Long -> if (closed) a..(b as Long) else a until (b as Long)\n\
           is Double -> if (closed) a..(b as Double) else a..<(b as Double)\n\
           else -> if (closed) cast<Comparable<Any?>>(a)..cast<Comparable<Any?>>(b) else cast<Comparable<Any?>>(a)..<cast<Comparable<Any?>>(b)\n\
         }}\n\n\
         /** A dictionary's copy (a value): a `[Double: V]` stays a `DoubleKeyMap` (Swift's `-0.0` is `0.0`, NaN is\n\
          * found by nothing), and becomes one at its first `Double` key. */\n\
         private fun bloomVmCopy(m: Any?, key: Any? = null): MutableMap<Any?, Any?> {{\n\
           val src = cast<Map<Any?, Any?>>(m)\n\
           return if (src is DoubleKeyMap<*> || key is Double) cast(DoubleKeyMap<Any?>(cast<Map<Double, Any?>>(src))) else LinkedHashMap(src)\n\
         }}\n\n\
         /** `range.contains(v)` over the ranges [bloomVmRange] makes. */\n\
         private fun bloomVmContains(range: Any?, v: Any?): Boolean = when (range) {{\n\
           is LongRange -> range.contains(v as Long)\n\
           is ClosedRange<*> -> cast<ClosedRange<Comparable<Any?>>>(range).contains(cast<Comparable<Any?>>(v))\n\
           is OpenEndRange<*> -> cast<OpenEndRange<Comparable<Any?>>>(range).contains(cast<Comparable<Any?>>(v))\n\
           else -> throw VmTrap(\"no range: $range\")\n\
         }}\n\n\
         /** `xs[i]` or `xs[range]`, as the AOT code's `xs[i]` and `bloomSlice`; a partial range's open
          * end (`bloomVmEnd`) is the array's start or end. */\n\
         private fun bloomVmSubscript(xs: Any?, i: Any?): Any? {{\n\
           val list = cast<List<Any?>>(xs)\n\
           return when (i) {{\n\
             is Long -> list[i.toInt()]\n\
             is LongRange -> {{\n\
               val lo = if (i.first == Long.MIN_VALUE) 0L else i.first\n\
               val hi = if (i.last == Long.MAX_VALUE) list.size.toLong() - 1 else i.last\n\
               list.bloomSlice(lo..hi)\n\
             }}\n\
             else -> throw VmTrap(\"no index: $i\")\n\
           }}\n\
         }}\n\n\
         /** The end of a partial range's type: its other bound's type's lowest (`low`) or highest value. */\n\
         private fun bloomVmEnd(other: Any?, low: Boolean): Any = when (other) {{\n\
           is Double -> if (low) Double.NEGATIVE_INFINITY else Double.POSITIVE_INFINITY\n\
           else -> if (low) Long.MIN_VALUE else Long.MAX_VALUE\n\
         }}\n"
    );
    // The app's packages, as its emitted files import each other's: a parameter's type is named as they name it.
    let imports: String = packages.iter().map(|p| format!("import {p}.*\n")).collect();
    s = s.replacen(
        "import so.oxy.bloom.std.*\n",
        &format!("{imports}import so.oxy.bloom.std.*\nimport so.oxy.bloom.ui.*\n"),
        1,
    );
    let _ = writeln!(s, "object BloomVmBindings : BloomHost {{");
    if let Some(abi) = abi {
        let _ = writeln!(
            s,
            "  /** The store build's ID: its ABI record's SHA-256, which a patch's manifest names. */"
        );
        let _ = writeln!(s, "  const val STORE_BUILD = {}\n", kstr(&abi.id));
    }
    let _ = writeln!(s, "  override val slots: Int = {}\n", guarded.len());
    s.push_str("  private val slotIndex: HashMap<String, Int> = HashMap<String, Int>().apply {\n");
    for (i, sym) in guarded.iter().enumerate() {
        let _ = writeln!(s, "    put({}, {i})", kstr(sym));
    }
    s.push_str("  }\n\n  override fun slot(symbol: String): Int = slotIndex[symbol] ?: -1\n\n");
    s.push_str(
        "  private val functions: HashMap<String, Callee> by lazy {\n    HashMap<String, Callee>().apply {\n",
    );
    let mut seen = std::collections::HashSet::new();
    for f in fns.iter().filter(|f| f.callable) {
        if !seen.insert(f.symbol.clone()) {
            continue;
        }
        cov.adapters += 1;
        let _ = writeln!(
            s,
            "    put({}, {})",
            kstr(&f.symbol),
            callee_object(&f.symbol, &f.kinds, f.ret, &record_call(f), f.suspends)
        );
    }
    s.push_str("    }\n  }\n\n  override fun function(symbol: String): Callee? = functions[symbol]\n\n");
    s.push_str("  private val types: HashMap<String, TypeTable> by lazy {\n    HashMap<String, TypeTable>().apply {\n");
    for t in types {
        cov.types += 1;
        let _ = writeln!(s, "    put({}, {})", kstr(&t.symbol), type_table(t));
    }
    s.push_str("    }\n  }\n\n  override fun type(symbol: String): TypeTable? = types[symbol]\n\n");
    // Natives: the standard library's Bloom functions and externs as the backend emitted them,
    // then its built-in members, by the symbols the IR's lowering names them.
    let needed: Vec<&String> = abi
        .map(|a| a.natives.iter().filter(|(k, v)| v.kind == "std" && !k.is_empty()).map(|(k, _)| k).collect())
        .unwrap_or_default();
    let std_by_symbol: std::collections::HashMap<&str, &FnRecord> =
        std_fns.iter().map(|f| (f.symbol.as_str(), f)).collect();
    s.push_str(
        "  private val natives: HashMap<String, Callee> by lazy {\n    HashMap<String, Callee>().apply {\n",
    );
    for sym in &needed {
        if let Some(f) = std_by_symbol.get(sym.as_str()) {
            cov.natives += 1;
            let _ = writeln!(
                s,
                "    put({}, {})",
                kstr(sym),
                callee_object(sym, &f.kinds, f.ret, &record_call(f), f.suspends)
            );
        } else if let Some(base) =
            std_by_symbol.values().find(|f| f.symbol.split('(').next() == Some(sym.as_str()))
        {
            // `std.String$$decode` with no labels: the function as a value (`NATIVE_REF`).
            cov.natives += 1;
            let _ = writeln!(s, "    put({}, {})", kstr(sym), value_object(sym, base));
        } else if let Some(text) = record_init(sym, types) {
            cov.natives += 1;
            let _ = writeln!(s, "    put({}, {text})", kstr(sym));
        } else if let Some(text) = builtin(sym) {
            cov.natives += 1;
            let _ = writeln!(s, "    put({}, {text})", kstr(sym));
        } else if let Some(text) = wrapped(sym, wrappers, fns) {
            cov.natives += 1;
            let _ = writeln!(s, "    put({}, {text})", kstr(sym));
        } else {
            cov.unbound_natives.push(sym.to_string());
        }
    }
    s.push_str("    }\n  }\n\n  override fun native(symbol: String): Callee? = natives[symbol]\n\n");
    s.push_str("  private val globals: HashMap<String, GlobalRef> by lazy {\n    HashMap<String, GlobalRef>().apply {\n");
    for g in globals {
        let set = if g.mutable {
            format!("\n      override fun set(v: Any?) {{\n        {} = cast(v)\n      }}", g.path)
        } else {
            String::new()
        };
        let _ = writeln!(
            s,
            "    put({}, object : GlobalRef({}) {{\n      override fun get(): Any? = {}{set}\n    }})",
            kstr(&g.symbol),
            kstr(&g.symbol),
            g.path
        );
    }
    s.push_str("    }\n  }\n\n  override fun global(symbol: String): GlobalRef? = globals[symbol]\n\n");
    // The loader's check (`Abi::check_module`): a std native's signature hash; everything else exists.
    s.push_str("  private val nativeSigs: HashMap<String, Long> = HashMap<String, Long>().apply {\n");
    if let Some(abi) = abi {
        for (k, n) in &abi.natives {
            if n.kind == "std" {
                let _ = writeln!(s, "    put({}, {})", kstr(k), hex8(bloom_ir::builder::hash8(&n.sig)));
            }
        }
    }
    s.push_str("  }\n\n");
    s.push_str("  override fun signature(kind: Int, symbol: String): Long? = when (kind) {\n");
    s.push_str("    1 -> if (functions.containsKey(symbol) || slotIndex.containsKey(symbol)) 0L else null\n");
    s.push_str("    2 -> nativeSigs[symbol] ?: if (natives.containsKey(symbol)) 0L else null\n");
    s.push_str("    3 -> if (global(symbol) != null) 0L else null\n");
    s.push_str("    else -> null\n  }\n}\n");
    if let Some(abi) = abi {
        for (sym, f) in &abi.functions {
            if f.kind == bloom_ir::lower::UnitKind::Function && !slot.contains_key(sym.as_str()) {
                cov.unguarded.push(sym.clone());
            }
        }
    }
    let path: std::path::PathBuf =
        package.split('.').collect::<std::path::PathBuf>().join("BloomVmBindings.kt");
    (crate::Emitted { path, text: s }, cov)
}

/// Whether a native has a hand-written adapter ([`builtin`]): it needs no Bloom wrapper, and a
/// patch may call it at any signature (`bloom_ir::abi::KOTLIN_VM_BY_HAND`, P012).
pub fn bound_by_hand(symbol: &str) -> bool {
    builtin(symbol).is_some()
}

/// A std native's adapter over its Bloom wrappers (`crate::natives`), one per signature the build
/// calls it with. Kotlin erases a wrapper's type arguments, so wrappers that differ only inside
/// them are one; wrappers whose parameters differ at the top (a `Range` and an `Array` receiver)
/// are told apart by an `is` test on the arguments. Wrappers of different register kinds cannot
/// share a callee: the native stays unbound.
fn wrapped(symbol: &str, wrappers: &[(String, Vec<String>)], fns: &[FnRecord]) -> Option<String> {
    let (_, names) = wrappers.iter().find(|(n, _)| n == symbol)?;
    let records: Vec<&FnRecord> =
        names.iter().filter_map(|n| fns.iter().find(|f| f.symbol == *n && f.callable)).collect();
    let first = records.first()?;
    if records.iter().any(|f| f.kinds != first.kinds || f.ret != first.ret || f.suspends != first.suspends) {
        return None;
    }
    // One wrapper per distinct parameter types; each told from the others by its arguments: an
    // `is` test of a parameter whose erasure differs (a `Range` or an `Array` receiver), or of a
    // collection's first element where only the element type does (`[Int].max()` is Kotlin's
    // `Long` overload, `[SemVersion].max()` the `Comparable` one). A wrapper over type parameters
    // only is the fallback, last.
    let mut distinct: Vec<&FnRecord> = Vec::new();
    for f in &records {
        if !distinct.iter().any(|d| d.param_types == f.param_types) {
            distinct.push(f);
        }
    }
    let kinds: Vec<char> = first.kinds.chars().collect();
    let generic = |t: &str| {
        let t = t.trim().trim_end_matches('?');
        t.len() > 1 && t.starts_with('T') && t[1..].chars().all(|c| c.is_ascii_digit())
    };
    let element = |t: &str| -> Option<String> {
        let t = t.trim();
        let (head, rest) = t.split_once('<')?;
        if !matches!(head, "List" | "Set" | "Collection" | "Iterable" | "MutableList") {
            return None;
        }
        Some(rest.strip_suffix('>')?.trim().to_string())
    };
    let mut tested: Vec<(Vec<String>, &FnRecord)> = Vec::new();
    for f in &distinct {
        let mut tests = Vec::new();
        for (k, kind) in kinds.iter().enumerate() {
            if *kind != 'r' {
                continue;
            }
            let mine = f.param_types.get(k).map_or("", String::as_str);
            if distinct.iter().all(|o| o.param_types.get(k).map_or("", String::as_str) == mine) {
                continue;
            }
            let at = if k == 0 { "at".to_string() } else { format!("at + {k}") };
            let erasure = crate::natives::erased(mine);
            let same_erasure = distinct
                .iter()
                .all(|o| crate::natives::erased(o.param_types.get(k).map_or("", String::as_str)) == erasure);
            if !same_erasure {
                tests.push(format!("r[{at}] is {}", erasure?));
            } else if let Some(x) = element(mine)
                && !generic(&x)
                && let Some(e) = crate::natives::erased(&x)
            {
                tests.push(format!(
                    "(cast<Iterable<*>>(r[{at}]).firstOrNull().let {{ it == null || it is {e} }})"
                ));
            }
        }
        tested.push((tests, f));
    }
    // Concrete wrappers first; at most one with no test, the fallback.
    tested.sort_by_key(|(t, _)| t.is_empty());
    if tested.iter().filter(|(t, _)| t.is_empty()).count() > 1 {
        return None;
    }
    let (last_tests, last) = tested.pop()?;
    let mut expr = record_call(last);
    if !last_tests.is_empty() {
        // No fallback: the last wrapper is tested too, and an argument of none of them traps.
        // The trap names the arguments' classes: which call site's types the build lacks.
        let classes: Vec<String> = kinds
            .iter()
            .enumerate()
            .filter(|(_, k)| **k == 'r')
            .map(|(k, _)| {
                let at = if k == 0 { "at".to_string() } else { format!("at + {k}") };
                format!("${{r[{at}]?.javaClass?.name}}")
            })
            .collect();
        expr = format!(
            "if ({}) {expr} else throw VmTrap(\"{}: no wrapper for these arguments ({})\")",
            last_tests.join(" && "),
            symbol.replace('$', "\\$"),
            classes.join(", ")
        );
    }
    for (tests, f) in tested.iter().rev() {
        expr = format!("if ({}) {} else {expr}", tests.join(" && "), record_call(f));
    }
    Some(callee_object(symbol, &first.kinds, first.ret, &expr, first.suspends))
}

/// A standard library function as a value: the AOT function itself, called with boxed arguments.
fn value_object(symbol: &str, f: &FnRecord) -> String {
    let CallForm::Free(path) = &f.form else {
        return format!(
            "object : Callee({}, \"\") {{ override fun call(p: LongArray, r: Array<Any?>, at: Int): Any? = throw VmTrap(\"no value\") }}",
            kstr(symbol)
        );
    };
    let n = f.kinds.len();
    let params: Vec<String> = (0..n).map(|k| format!("a{k}: Any?")).collect();
    let args: Vec<String> = (0..n).map(|k| format!("cast(a{k})")).collect();
    let path = format!("{path}{}", record_type_args(f));
    format!(
        "object : Callee({}, \"\") {{\n      private val fn = {{ {} -> {path}({}) }}\n      override fun call(p: LongArray, r: Array<Any?>, at: Int): Any? = fn\n      override val value: Any? get() = fn\n    }}",
        kstr(symbol),
        params.join(", "),
        args.join(", ")
    )
}

/// A record shape's `init(<labels>)` (`std.{ x: Int, y: Int }.init(x:y:)`): its class, the fields
/// the call gives by name, the others their defaults (an optional field's `null`).
fn record_init(symbol: &str, types: &[TypeRecord]) -> Option<String> {
    let (ty, labels) = symbol.rsplit_once(".init(")?;
    let t = types.iter().find(|t| t.symbol == ty)?;
    let TypeShape::Struct(fields) = &t.shape else { return None };
    let labels: Vec<&str> = labels.trim_end_matches(')').split(':').filter(|l| !l.is_empty()).collect();
    let mut kinds = String::new();
    let mut args = Vec::new();
    for (k, l) in labels.iter().enumerate() {
        let (name, kind) = fields.iter().find(|f| f.0.trim_matches('`') == *l)?;
        kinds.push(*kind);
        args.push(format!("{name} = {}", arg(k, *kind)));
    }
    Some(callee_object(symbol, &kinds, 'r', &format!("{}({})", t.kotlin, args.join(", ")), false))
}

/// The standard library's built-in members (Kotlin's own types, the runtime's extensions), by
/// the IR's symbols for them: what the Kotlin backend writes for each. A mutating member
/// (`$mutating`) gives the receiver's new value (or the pair of it and its result): the VM works
/// on a copy with the runtime's own in-place helper, so the two behave alike; a copy is always
/// right, as the IR does not say yet which arrays nothing else holds.
fn builtin(symbol: &str) -> Option<String> {
    // The patch compiler lets a patch call these at any signature (P012): bind by hand only what
    // it lists, and the test below checks that it lists nothing unbound.
    if !bloom_ir::abi::KOTLIN_VM_BY_HAND.contains(&symbol) {
        return None;
    }
    let call = |kinds: &str, ret: char, expr: &str| Some(callee_object(symbol, kinds, ret, expr, false));
    let list = "ArrayList(cast<List<Any?>>(r[at]))";
    let map = "bloomVmCopy(r[at])";
    let mutate = |kinds: &str, body: &str| call(kinds, 'r', &format!("{list}.also {{ v -> {body} }}"));
    let mutate_result = |kinds: &str, body: &str| {
        call(kinds, 'r', &format!("{list}.let {{ v -> val out = {body}; Pair(v, out) }}"))
    };
    match symbol {
        "std.String.count" => call("r", 'i', "cast<String>(r[at]).count"),
        "std.Array.count" => call("r", 'i', "cast<Collection<Any?>>(r[at]).count"),
        "std.Dictionary.count" => call("r", 'i', "cast<Map<Any?, Any?>>(r[at]).count"),
        "std.Array.isEmpty" => call("r", 'b', "cast<Collection<Any?>>(r[at]).isEmpty()"),
        "std.Dictionary.isEmpty" => call("r", 'b', "cast<Map<Any?, Any?>>(r[at]).isEmpty()"),
        "std.String.isEmpty" => call("r", 'b', "cast<String>(r[at]).isEmpty()"),
        "std.Array.append$mutating(_:)" => mutate("rr", "v.bloomAppend(r[at + 1])"),
        "std.Array.appendContentsOf$mutating(contentsOf:)" => {
            mutate("rr", "v.bloomAppendContentsOf(cast<Collection<Any?>>(r[at + 1]))")
        }
        "std.Array.insert$mutating(_:at:)" => mutate("rri", "v.bloomInsert(r[at + 1], p[at + 2])"),
        "std.Array.removeAll$mutating()" => mutate("r", "v.bloomRemoveAll()"),
        "std.Array.removeAllWhere$mutating(_:)" => {
            mutate("rr", "v.bloomRemoveAllWhere(cast<(Any?) -> Boolean>(r[at + 1]))")
        }
        "std.Array.removeLastN$mutating(_:)" => mutate("ri", "v.bloomRemoveLastN(p[at + 1])"),
        "std.Array.removeFirstN$mutating(_:)" => mutate("ri", "v.bloomRemoveFirstN(p[at + 1])"),
        "std.Array.reverse$mutating()" => mutate("r", "v.bloomReverse()"),
        "std.Array.swapAt$mutating(_:_:)" => mutate("rii", "v.bloomSwapAt(p[at + 1], p[at + 2])"),
        "std.Array.sortBy$mutating(_:)" => {
            mutate("rr", "v.bloomSortBy(cast<(Any?, Any?) -> Boolean>(r[at + 1]))")
        }
        "std.Array.sort$mutating()" => mutate("r", "(v as MutableList<Comparable<Any?>>).bloomSort()"),
        "std.Array.popLast$mutating()" => mutate_result("r", "v.bloomPopLast()"),
        "std.Array.removeAt$mutating(at:)" => mutate_result("ri", "v.bloomRemoveAt(p[at + 1])"),
        "std.Array.removeFirst$mutating()" => mutate_result("r", "v.bloomRemoveFirst()"),
        "std.Array.removeLast$mutating()" => mutate_result("r", "v.bloomRemoveLast()"),
        "std.Dictionary.removeValue$mutating(forKey:)" => call(
            "rr",
            'r',
            &format!("{map}.let {{ v -> val out = v.bloomRemoveValue(r[at + 1]); Pair(v, out) }}"),
        ),
        "std.Dictionary.updateValue$mutating(_:forKey:)" => call(
            "rrr",
            'r',
            &format!("{map}.let {{ v -> val out = v.bloomUpdateValue(r[at + 1], r[at + 2]); Pair(v, out) }}"),
        ),
        "std.Dictionary.removeAll$mutating()" => {
            call("r", 'r', &format!("{map}.also {{ v -> v.bloomRemoveAll() }}"))
        }
        // `d[k] = v` on a value: its copy with the key set, removed when `v` is none.
        // `xs.reduce(into: acc) { a, x in … }`: the closure's `inout` accumulator is a cell (`InOut`).
        "std.Array.reduceInto(into:_:)" => call(
            "rrr",
            'r',
            "InOut<Any?>(r[at + 1]).also { acc -> val f = cast<(Any?, Any?) -> Any?>(r[at + 2]); for (x in cast<Iterable<Any?>>(r[at])) f(acc, x) }.value",
        ),
        "std.Dictionary.replacing(_:forKey:)" => call(
            "rrr",
            'r',
            "bloomVmCopy(r[at], r[at + 2]).also { v -> val x = r[at + 1]; if (x == null) v.remove(r[at + 2]) else v[r[at + 2]] = x }",
        ),
        "std.Dictionary.subscript(_:)" => call("rr", 'r', "cast<Map<Any?, Any?>>(r[at])[r[at + 1]]"),
        // `xs[i]`, and `xs[a..<b]`, `xs[a...]`, `xs[..<b]` (a slice: a partial range's open end is
        // the array's own).
        "std.Array.subscript(_:)" => call("rr", 'r', "bloomVmSubscript(r[at], r[at + 1])"),
        // `xs[i] = v` on a value: its copy with the element changed (the IR's `[container, new, index]`).
        "std.Array.replacing(_:at:)" => call(
            "rri",
            'r',
            "ArrayList(cast<List<Any?>>(r[at])).also { v -> val i = p[at + 2]; if (i < 0 || i >= v.size) throw VmTrap(\"index $i out of range\"); v[i.toInt()] = r[at + 1] }",
        ),
        "std.Array.joined(_:_:)" => call("rr", 'r', "cast<List<Any?>>(r[at]) + cast<List<Any?>>(r[at + 1])"),
        "std.Array.init(repeating:count:)" => call("ri", 'r', "arrayRepeating(r[at], p[at + 1])"),
        "std.KeyPath.init(path:get:)" => call("rr", 'r', "KeyPath<Any?, Any?>(cast(r[at]), cast(r[at + 1]))"),
        "std.WritableKeyPath.init(path:get:set:)" => {
            call("rrr", 'r', "WritableKeyPath<Any?, Any?>(cast(r[at]), cast(r[at + 1]), cast(r[at + 2]))")
        }
        // `a..<b`, `a...b`: an Int range is a `LongRange`, a Double one a floating-point range, any
        // other bound's a `ClosedRange` or an `OpenEndRange`, as the AOT code makes them.
        // Whether a range holds a value, whichever range type its bounds made it.
        "std.Range.contains(_:)" => call("rr", 'b', "bloomVmContains(r[at], r[at + 1])"),
        "std.Range.init(_:_:closed:)" => call("rrb", 'r', "bloomVmRange(r[at], r[at + 1], p[at + 2] != 0L)"),
        // `..<0`, `90...`: the missing bound is the type's end.
        "std.Range.partial" => call(
            "rrb",
            'r',
            "bloomVmRange(r[at] ?: bloomVmEnd(r[at + 1], true), r[at + 1] ?: bloomVmEnd(r[at], false), r[at + 1] == null || p[at + 2] != 0L)",
        ),
        // `for x in s` over a sequence that is no array: its elements, in order.
        "std.Sequence.elements" => call(
            "r",
            'r',
            "when (val v = r[at]) { is Iterable<*> -> v.toList(); is String -> v.map { it.toString() }; else -> throw VmTrap(\"no elements of $v\") }",
        ),
        "std.Set.init(_:)" => call("r", 'r', "LinkedHashSet(cast<Iterable<Any?>>(r[at]).toList())"),
        "std.Set.insert$mutating(_:)" => {
            call("rr", 'r', "LinkedHashSet(cast<Set<Any?>>(r[at])).also { v -> v.bloomInsert(r[at + 1]) }")
        }
        "std.Set.remove$mutating(_:)" => call(
            "rr",
            'r',
            "LinkedHashSet(cast<Set<Any?>>(r[at])).let { v -> val out = v.bloomRemove(r[at + 1]); Pair(v, out) }",
        ),
        "std.Comparable.lessThan(_:_:)" => call("rr", 'b', "cast<Comparable<Any?>>(r[at]) < r[at + 1]"),
        _ => None,
    }
}

#[cfg(test)]
mod by_hand {
    /// Every native the patch compiler lets a patch call at any signature has a hand-written
    /// adapter here: else the device would trap where `bloom patch` said it would not.
    #[test]
    fn every_native_the_patch_compiler_takes_at_any_signature_is_bound_by_hand() {
        for s in bloom_ir::abi::KOTLIN_VM_BY_HAND {
            assert!(super::builtin(s).is_some(), "{s} has no hand-written adapter");
            assert!(super::bound_by_hand(s));
        }
        assert!(!super::bound_by_hand("std.Array.sorted()"));
    }
}

#[cfg(test)]
mod draws {
    /// The patch compiler lets a view body through when the VM's driver draws every node and
    /// modifier it uses (P043): the driver's arms are exactly `bloom_ir::abi`'s lists.
    #[test]
    fn the_view_driver_draws_exactly_what_the_patch_compiler_lets_through() {
        let driver = include_str!("../runtime/vm/so/oxy/bloom/vm/ViewDriver.kt");
        let arms = |prefix: &str| -> Vec<String> {
            let mut v: Vec<String> = driver
                .lines()
                .filter_map(|l| {
                    let t = l.trim_start();
                    let rest = t.strip_prefix('"')?;
                    let (sym, after) = rest.split_once('"')?;
                    (sym.starts_with(prefix) && after.trim_start().starts_with("->")).then(|| sym.to_string())
                })
                .collect();
            v.sort();
            v
        };
        let sorted = |xs: &[&str]| {
            let mut v: Vec<String> = xs.iter().map(|s| s.to_string()).collect();
            v.sort();
            v
        };
        assert_eq!(arms("ui.node."), sorted(bloom_ir::abi::KOTLIN_VM_NODES));
        assert_eq!(arms("ui.mod."), sorted(bloom_ir::abi::KOTLIN_VM_MODIFIERS));
    }
}

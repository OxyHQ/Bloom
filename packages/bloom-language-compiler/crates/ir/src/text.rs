//! The IR as text (`bloom ir --text`): what a review, a golden test and a VM author read.
//!
//! ```text
//! ; Bloom IR 1.0
//! module Feed
//! import fn @Feed.likeLabel #8f1c0d2a9b3e4f50
//! type :Feed.Post #0a1b2c3d4e5f6071
//! fn Feed.isOn(params 2) [r r b] throws
//!     0  GET %2, %0, :Feed.Post, 1
//!     1  RET %2
//! ```
//!
//! Registers are `%n`, imports `@symbol`, types `:symbol`, this module's functions `&symbol`,
//! constants their value, labels `Ln` (an instruction index), sites `site n`.

use std::fmt::Write;

use crate::ir::*;
use crate::sha256::hex;

pub fn disassemble(m: &Module) -> String {
    let mut out = format!("; Bloom IR {MAJOR}.{MINOR}\nmodule {}\n", m.name);
    for i in &m.imports {
        let _ = writeln!(out, "import {} @{} #{}", i.kind.word(), m.string(i.symbol), hex(&i.sig));
    }
    for t in &m.types {
        let _ = write!(out, "type :{} #{}", m.string(t.symbol), hex(&t.layout));
        if let Some(d) = &t.def {
            let fields = |fs: &[(u32, Kind)]| {
                fs.iter().map(|(n, k)| format!("{}: {k}", m.string(*n))).collect::<Vec<_>>().join(", ")
            };
            match d.shape {
                TypeShape::Enum => {
                    let cases: Vec<String> = d
                        .cases
                        .iter()
                        .map(|(n, p)| {
                            if p.is_empty() {
                                m.string(*n).to_string()
                            } else {
                                format!("{}({})", m.string(*n), fields(p))
                            }
                        })
                        .collect();
                    let _ = write!(out, " enum {{ {} }}", cases.join(", "));
                }
                shape => {
                    let word = if shape == TypeShape::Class { "class" } else { "struct" };
                    let _ = write!(out, " {word} {{ {} }}", fields(&d.fields));
                }
            }
        }
        out.push('\n');
    }
    for f in &m.functions {
        out.push_str(&function(m, f));
    }
    out
}

fn function(m: &Module, f: &Function) -> String {
    let kinds: Vec<String> = f.registers.iter().map(|k| k.letter().to_string()).collect();
    let mut head = format!("fn {}(params {}", m.string(f.symbol), f.params);
    if f.captures > 0 {
        let _ = write!(head, ", captures {}", f.captures);
    }
    let _ = write!(head, ") [{}]", kinds.join(" "));
    for (flag, name) in flags::NAMES {
        if f.flags & flag != 0 {
            head.push(' ');
            head.push_str(name);
        }
    }
    let mut out = head + "\n";
    let width = f.code.len().to_string().len();
    let mut lines = f.lines.iter().peekable();
    for (at, i) in f.code.iter().enumerate() {
        let line = match lines.peek() {
            Some((pc, line)) if *pc as usize == at => {
                lines.next();
                format!("  ; line {line}")
            }
            _ => String::new(),
        };
        let _ = writeln!(out, "  {at:>width$}  {}{line}", instr(m, i));
    }
    for h in &f.handlers {
        let _ = writeln!(out, "  handler L{}..L{} -> L{} %{}", h.start, h.end, h.target, h.reg);
    }
    out
}

/// One instruction as text.
pub fn instr(m: &Module, i: &Instr) -> String {
    let info = i.info();
    let mut parts: Vec<String> = Vec::new();
    let mut args = i.args.iter().copied();
    for o in info.operands {
        let v = args.next().unwrap_or(0);
        parts.push(match o {
            Opd::DstOrVoid if v == VOID => "_".into(),
            Opd::Dst(_) | Opd::DstOrVoid | Opd::Src(_) => format!("%{v}"),
            Opd::Range => {
                let n = args.next().unwrap_or(0);
                if n == 0 { "()".into() } else { format!("(%{v}..%{})", v + n - 1) }
            }
            Opd::Const => match m.consts.get(v as usize) {
                Some(Const::Int(n)) => n.to_string(),
                Some(Const::Double(bits)) => format!("{:?}", f64::from_bits(*bits)),
                Some(Const::Str(s)) => format!("{:?}", m.string(*s)),
                None => format!("#{v}?"),
            },
            Opd::Str => format!("{:?}", m.string(v)),
            Opd::Imp(_) => match m.imports.get(v as usize) {
                Some(imp) => format!("@{}", m.string(imp.symbol)),
                None => format!("@{v}?"),
            },
            Opd::Type => match m.types.get(v as usize) {
                Some(t) => format!(":{}", m.string(t.symbol)),
                None => format!(":{v}?"),
            },
            Opd::Func => match m.functions.get(v as usize) {
                Some(f) => format!("&{}", m.string(f.symbol)),
                None => format!("&{v}?"),
            },
            Opd::Idx => v.to_string(),
            Opd::Label => format!("L{v}"),
            Opd::Imm => (v as i32).to_string(),
            Opd::Site => format!("site {v}"),
            Opd::Table => {
                let labels: Vec<String> = (0..v).map(|_| format!("L{}", args.next().unwrap_or(0))).collect();
                format!("[{}]", labels.join(" "))
            }
        });
    }
    if parts.is_empty() { info.name.to_string() } else { format!("{} {}", info.name, parts.join(", ")) }
}

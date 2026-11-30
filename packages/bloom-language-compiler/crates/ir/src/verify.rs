//! The verifier: what a VM checks of a module before it runs any of it (docs/bloom-ir.mdx,
//! "Verification"). A module that passes cannot read a register out of range or of the wrong
//! kind, jump outside its function, fall off its end, or name an import, type, constant or
//! function that is not there. Whether its imports exist in the store build is the loader's
//! check against the ABI ([`crate::abi::Abi::check_module`]).

use crate::ir::*;

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct VerifyError {
    pub function: String,
    pub at: Option<usize>,
    pub message: String,
}

impl std::fmt::Display for VerifyError {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        match self.at {
            Some(at) => write!(f, "{} @{at}: {}", self.function, self.message),
            None => write!(f, "{}: {}", self.function, self.message),
        }
    }
}

/// Every problem of `m`; empty when it verifies.
pub fn verify(m: &Module) -> Vec<VerifyError> {
    let mut out = Vec::new();
    let module_error = |message: String| VerifyError { function: m.name.clone(), at: None, message };
    for (i, c) in m.consts.iter().enumerate() {
        if let Const::Str(s) = c
            && *s as usize >= m.strings.len()
        {
            out.push(module_error(format!("constant {i} names string {s}")));
        }
    }
    for t in &m.types {
        if t.symbol as usize >= m.strings.len() {
            out.push(module_error(format!("a type names string {}", t.symbol)));
        }
        if let Some(d) = &t.def {
            let names = d
                .fields
                .iter()
                .map(|f| f.0)
                .chain(d.cases.iter().flat_map(|c| std::iter::once(c.0).chain(c.1.iter().map(|f| f.0))));
            for n in names {
                if n as usize >= m.strings.len() {
                    out.push(module_error(format!("a type's field names string {n}")));
                }
            }
        }
    }
    for i in &m.imports {
        if i.symbol as usize >= m.strings.len() {
            out.push(module_error(format!("an import names string {}", i.symbol)));
        }
    }
    let mut seen = std::collections::HashSet::new();
    for f in &m.functions {
        if !seen.insert(f.symbol) {
            out.push(module_error(format!("two functions bind `{}`", m.string(f.symbol))));
        }
        Checker { m, f, out: &mut out }.check();
    }
    out
}

struct Checker<'a> {
    m: &'a Module,
    f: &'a Function,
    out: &'a mut Vec<VerifyError>,
}

impl Checker<'_> {
    fn error(&mut self, at: Option<usize>, message: String) {
        self.out.push(VerifyError { function: self.m.string(self.f.symbol).to_string(), at, message });
    }

    fn check(&mut self) {
        let f = self.f;
        if f.symbol as usize >= self.m.strings.len() {
            self.error(None, format!("its symbol names string {}", f.symbol));
            return;
        }
        if f.flags & !flags::ALL != 0 {
            self.error(None, format!("unknown flags {:#x}", f.flags & !flags::ALL));
        }
        if (f.params + f.captures) as usize > f.registers.len() {
            self.error(None, "fewer registers than parameters and captures".into());
        }
        if f.has(flags::VIEW) && f.registers.first() != Some(&Kind::R) {
            self.error(None, "a view's body takes its view frame in an `r` register 0".into());
        }
        match f.code.last() {
            None => self.error(None, "no code".into()),
            Some(last) if !last.info().terminates() => {
                self.error(Some(f.code.len() - 1), "the code falls off its end".into())
            }
            _ => {}
        }
        for h in &f.handlers {
            let n = f.code.len() as u32;
            if h.start >= h.end || h.end > n || h.target >= n {
                self.error(None, format!("a handler {}..{} → {} outside the code", h.start, h.end, h.target));
            }
            self.reg(None, h.reg, Some(Kind::R), "a handler's error");
        }
        let mut last = None;
        for (pc, _) in &f.lines {
            if *pc as usize >= f.code.len() || last.is_some_and(|l| l >= *pc) {
                self.error(None, format!("a line entry at {pc} out of order"));
            }
            last = Some(*pc);
        }
        for (at, instr) in f.code.iter().enumerate() {
            self.instr(at, instr);
        }
    }

    fn reg(&mut self, at: Option<usize>, r: u32, want: Option<Kind>, what: &str) -> Option<Kind> {
        match self.f.registers.get(r as usize) {
            None => {
                self.error(at, format!("{what} names register {r} of {}", self.f.registers.len()));
                None
            }
            Some(k) => {
                if let Some(w) = want
                    && *k != w
                {
                    self.error(at, format!("{what} is register {r} of kind {k}, not {w}"));
                }
                Some(*k)
            }
        }
    }

    fn instr(&mut self, at: usize, i: &Instr) {
        let Some(info) = info(i.op) else {
            return self.error(Some(at), format!("opcode 0x{:02X}", i.op));
        };
        let m = self.m;
        let n_code = self.f.code.len() as u32;
        let mut args = i.args.iter().copied();
        let mut kinds: Vec<Option<Kind>> = Vec::new();
        let mut next = |me: &mut Self| match args.next() {
            Some(v) => Some(v),
            None => {
                me.error(Some(at), format!("{} is missing operands", info.name));
                None
            }
        };
        for o in info.operands {
            let Some(v) = next(self) else { return };
            match o {
                Opd::Dst(k) => kinds.push(self.reg(Some(at), v, *k, info.name)),
                Opd::DstOrVoid => {
                    if v != VOID {
                        kinds.push(self.reg(Some(at), v, None, info.name));
                    }
                }
                Opd::Src(k) => kinds.push(self.reg(Some(at), v, *k, info.name)),
                Opd::Range => {
                    let Some(count) = next(self) else { return };
                    if (v + count) as usize > self.f.registers.len() {
                        self.error(Some(at), format!("{} names registers {v}..{}", info.name, v + count));
                    }
                    if info.code == op::CONCAT {
                        for r in v..v + count {
                            self.reg(Some(at), r, Some(Kind::R), "a string to join");
                        }
                    }
                    self.range_count(at, i, count);
                }
                Opd::Const => match m.consts.get(v as usize) {
                    None => self.error(Some(at), format!("constant {v} of {}", m.consts.len())),
                    Some(c) => kinds.push(Some(c.kind())),
                },
                Opd::Str => {
                    if v as usize >= m.strings.len() {
                        self.error(Some(at), format!("string {v} of {}", m.strings.len()));
                    }
                }
                Opd::Imp(kind) => match m.imports.get(v as usize) {
                    None => self.error(Some(at), format!("import {v} of {}", m.imports.len())),
                    Some(imp) if imp.kind != *kind => self.error(
                        Some(at),
                        format!(
                            "{} takes a {} import, not `{}` ({})",
                            info.name,
                            kind.word(),
                            m.string(imp.symbol),
                            imp.kind.word()
                        ),
                    ),
                    _ => {}
                },
                Opd::Type => {
                    if v as usize >= m.types.len() {
                        self.error(Some(at), format!("type {v} of {}", m.types.len()));
                    }
                }
                Opd::Func => {
                    if v as usize >= m.functions.len() {
                        self.error(Some(at), format!("function {v} of {}", m.functions.len()));
                    }
                }
                Opd::Label => {
                    if v >= n_code {
                        self.error(Some(at), format!("a jump to {v} of {n_code}"));
                    }
                }
                Opd::Table => {
                    for _ in 0..v {
                        let Some(l) = next(self) else { return };
                        if l >= n_code {
                            self.error(Some(at), format!("a jump to {l} of {n_code}"));
                        }
                    }
                }
                Opd::Idx | Opd::Imm | Opd::Site => {}
            }
        }
        if args.next().is_some() {
            self.error(Some(at), format!("{} has extra operands", info.name));
        }
        match info.code {
            // One kind across the move, and a constant into a register of its kind.
            op::MOV | op::CONST => {
                if let [Some(d), Some(a)] = kinds[..]
                    && d != a
                {
                    self.error(Some(at), format!("{} from a {a} into a {d} register", info.name));
                }
            }
            op::BOOL if i.args[1] > 1 => self.error(Some(at), "BOOL takes 0 or 1".into()),
            op::AWAIT | op::SPAWN_LET if !self.f.has(flags::ASYNC) => {
                self.error(Some(at), format!("{} outside an async function", info.name))
            }
            op::NODE | op::VIEW | op::EMIT | op::HOOK
                if !(self.f.has(flags::VIEW) || self.f.has(flags::BUILDER)) =>
            {
                self.error(Some(at), format!("{} outside a view's body or a builder", info.name))
            }
            op::GET | op::SET | op::WITH | op::NEW | op::ENUM | op::CASE | op::PAYLOAD => self.layout(at, i),
            _ => {}
        }
    }

    /// A local call or closure gives its callee's parameters or captures exactly.
    fn range_count(&mut self, at: usize, i: &Instr, count: u32) {
        let callee = match i.op {
            op::CALL_LOCAL | op::CLOSURE => self.m.functions.get(i.args[1] as usize),
            _ => None,
        };
        if let Some(callee) = callee {
            let want = if i.op == op::CLOSURE { callee.captures } else { callee.params } as u32;
            if count != want {
                let what = if i.op == op::CLOSURE { "captures" } else { "parameters" };
                self.error(Some(at), format!("{count} values for a function of {want} {what}"));
            }
        }
    }

    /// Against a layout the module defines: the field or case index exists.
    fn layout(&mut self, at: usize, i: &Instr) {
        let (ty, index, payload) = match i.op {
            op::GET => (i.args[2], Some(i.args[3]), None),
            op::SET => (i.args[1], Some(i.args[2]), None),
            op::WITH => (i.args[2], Some(i.args[3]), None),
            op::NEW => (i.args[1], None, None),
            op::ENUM => (i.args[1], Some(i.args[2]), None),
            op::PAYLOAD => (i.args[2], Some(i.args[3]), Some(i.args[4])),
            _ => (i.args[2], None, None),
        };
        let Some(def) = self.m.types.get(ty as usize).and_then(|t| t.def.as_ref()) else { return };
        let enum_op = matches!(i.op, op::ENUM | op::CASE | op::PAYLOAD);
        if enum_op != (def.shape == TypeShape::Enum) {
            return self.error(Some(at), format!("{} on a type of the other shape", i.info().name));
        }
        match (i.op, index) {
            (op::NEW, _) => {
                if i.args[3] as usize != def.fields.len() {
                    self.error(
                        Some(at),
                        format!("NEW of {} values for {} fields", i.args[3], def.fields.len()),
                    );
                }
            }
            (op::ENUM, Some(c)) | (op::PAYLOAD, Some(c)) => match def.cases.get(c as usize) {
                None => self.error(Some(at), format!("case {c} of {}", def.cases.len())),
                Some((_, fields)) => {
                    let ok = match payload {
                        Some(p) => (p as usize) < fields.len(),
                        None => i.args[4] as usize == fields.len(),
                    };
                    if !ok {
                        self.error(Some(at), "a payload that does not fit the case".into());
                    }
                }
            },
            (_, Some(x)) if x as usize >= def.fields.len() => {
                self.error(Some(at), format!("field {x} of {}", def.fields.len()));
            }
            _ => {}
        }
    }
}

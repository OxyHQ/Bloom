//! Building modules: interned pools, and functions with registers and jumps to patch.

use std::collections::HashMap;

use crate::ir::*;
use crate::sha256;

/// The first 8 bytes of the SHA-256 of `text`: an import's signature, a type's layout.
pub fn hash8(text: &str) -> [u8; 8] {
    let d = sha256::digest(text.as_bytes());
    let mut out = [0u8; 8];
    out.copy_from_slice(&d[..8]);
    out
}

#[derive(Default)]
pub struct Builder {
    pub m: Module,
    strings: HashMap<String, u32>,
    ints: HashMap<i64, u32>,
    doubles: HashMap<u64, u32>,
    strs: HashMap<u32, u32>,
    imports: HashMap<(ImportKind, String), u32>,
    types: HashMap<String, u32>,
    functions: HashMap<String, u32>,
}

impl Builder {
    pub fn new(name: &str) -> Builder {
        Builder { m: Module { name: name.to_string(), ..Default::default() }, ..Default::default() }
    }

    pub fn string(&mut self, s: &str) -> u32 {
        if let Some(i) = self.strings.get(s) {
            return *i;
        }
        let i = self.m.strings.len() as u32;
        self.m.strings.push(s.to_string());
        self.strings.insert(s.to_string(), i);
        i
    }

    pub fn int(&mut self, v: i64) -> u32 {
        if let Some(i) = self.ints.get(&v) {
            return *i;
        }
        let i = self.m.consts.len() as u32;
        self.m.consts.push(Const::Int(v));
        self.ints.insert(v, i);
        i
    }

    pub fn double(&mut self, v: f64) -> u32 {
        let bits = v.to_bits();
        if let Some(i) = self.doubles.get(&bits) {
            return *i;
        }
        let i = self.m.consts.len() as u32;
        self.m.consts.push(Const::Double(bits));
        self.doubles.insert(bits, i);
        i
    }

    pub fn str_const(&mut self, s: &str) -> u32 {
        let si = self.string(s);
        if let Some(i) = self.strs.get(&si) {
            return *i;
        }
        let i = self.m.consts.len() as u32;
        self.m.consts.push(Const::Str(si));
        self.strs.insert(si, i);
        i
    }

    /// The import of `symbol` (one per kind and symbol; the first signature given stands).
    pub fn import(&mut self, kind: ImportKind, symbol: &str, sig: [u8; 8]) -> u32 {
        if let Some(i) = self.imports.get(&(kind, symbol.to_string())) {
            return *i;
        }
        let s = self.string(symbol);
        let i = self.m.imports.len() as u32;
        self.m.imports.push(Import { kind, symbol: s, sig });
        self.imports.insert((kind, symbol.to_string()), i);
        i
    }

    pub fn type_ref(&mut self, symbol: &str, layout: [u8; 8], def: Option<TypeDef>) -> u32 {
        if let Some(i) = self.types.get(symbol) {
            return *i;
        }
        let s = self.string(symbol);
        let i = self.m.types.len() as u32;
        self.m.types.push(TypeRef { symbol: s, layout, def });
        self.types.insert(symbol.to_string(), i);
        i
    }

    /// Reserves this module's function `symbol`, to call or capture before its body is built.
    pub fn declare(&mut self, symbol: &str, flags: u16, params: u16, captures: u16) -> u32 {
        if let Some(i) = self.functions.get(symbol) {
            return *i;
        }
        let s = self.string(symbol);
        let i = self.m.functions.len() as u32;
        self.m.functions.push(Function {
            symbol: s,
            flags,
            params,
            captures,
            registers: Vec::new(),
            code: Vec::new(),
            handlers: Vec::new(),
            lines: Vec::new(),
        });
        self.functions.insert(symbol.to_string(), i);
        i
    }

    pub fn function_index(&self, symbol: &str) -> Option<u32> {
        self.functions.get(symbol).copied()
    }

    /// Fills the declared function `index` with `body`.
    pub fn define(&mut self, index: u32, body: FnBuilder) {
        let f = &mut self.m.functions[index as usize];
        f.registers = body.registers;
        f.code = body.code;
        f.handlers = body.handlers;
        f.lines = body.lines;
    }

    pub fn finish(self) -> Module {
        self.m
    }
}

/// A function's body as it is built.
#[derive(Default)]
pub struct FnBuilder {
    pub registers: Vec<Kind>,
    pub code: Vec<Instr>,
    pub handlers: Vec<Handler>,
    pub lines: Vec<(u32, u32)>,
}

impl FnBuilder {
    pub fn reg(&mut self, k: Kind) -> u32 {
        self.registers.push(k);
        (self.registers.len() - 1) as u32
    }

    /// `kinds.len()` consecutive registers: a call's arguments, a list's elements.
    pub fn regs(&mut self, kinds: &[Kind]) -> u32 {
        let first = self.registers.len() as u32;
        self.registers.extend_from_slice(kinds);
        first
    }

    pub fn kind(&self, r: u32) -> Kind {
        self.registers[r as usize]
    }

    pub fn emit(&mut self, op: u8, args: &[u32]) -> usize {
        self.code.push(Instr::new(op, args));
        self.code.len() - 1
    }

    /// The next instruction's index: a label.
    pub fn here(&self) -> u32 {
        self.code.len() as u32
    }

    /// A jump whose label is set later with [`FnBuilder::land`].
    pub fn jump(&mut self, op: u8, cond: Option<u32>) -> usize {
        match cond {
            Some(c) => self.emit(op, &[c, u32::MAX]),
            None => self.emit(op, &[u32::MAX]),
        }
    }

    /// Points the jump at `at` here.
    pub fn land(&mut self, at: usize) {
        let here = self.here();
        self.land_at(at, here);
    }

    pub fn land_at(&mut self, at: usize, target: u32) {
        let i = &mut self.code[at];
        if let Some(slot) = i.args.iter_mut().rev().find(|a| **a == u32::MAX) {
            *slot = target;
        }
    }

    /// Records that the code from here on is `line`'s.
    pub fn line(&mut self, line: u32) {
        let here = self.here();
        match self.lines.last_mut() {
            Some((_, l)) if *l == line => {}
            Some((pc, l)) if *pc == here => *l = line,
            _ => self.lines.push((here, line)),
        }
    }

    /// Whether the last instruction ends control (nothing more is needed after it).
    pub fn terminated(&self) -> bool {
        self.code.last().is_some_and(|i| i.info().terminates())
    }
}

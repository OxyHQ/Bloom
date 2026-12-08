//! The binary encoding of a module (`.blir`), little-endian (docs/bloom-ir.mdx, "Encoding").
//!
//! ```text
//! "BLIR"  u16 major  u16 minor  u32 flags (0)
//! name     u32 length, UTF-8
//! strings  u32 count; each u32 length, UTF-8
//! consts   u32 count; each u8 tag (0 Int i64, 1 Double u64 bits, 2 String u32)
//! types    u32 count; each u32 symbol, 8 bytes layout, u8 defined;
//!          defined: u8 shape, u16 fields (u32 name, u8 kind)…, u16 cases (u32 name, u16 n, (u32, u8)…)…
//! imports  u32 count; each u8 kind, u32 symbol, 8 bytes signature
//! functions u32 count; each u32 symbol, u16 flags, u16 params, u16 captures,
//!          u16 registers, a u8 kind each, u32 code length, the code,
//!          u16 handlers (u32 start, u32 end, u32 target: byte offsets; u16 register)…,
//!          u32 lines (u32 offset, u32 line)…
//! ```
//!
//! An instruction is its opcode byte, then its operands at the widths [`Opd`] gives. In memory a
//! label names an instruction by index; in the encoding, by its byte offset, which the decoder
//! checks lands on an instruction.

use crate::ir::*;

pub const MAGIC: &[u8; 4] = b"BLIR";

/// Why bytes are not a module.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct DecodeError(pub String);

impl std::fmt::Display for DecodeError {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        write!(f, "not a Bloom IR module: {}", self.0)
    }
}

/// An operand's width in bytes (a table's is its count's; its labels follow).
fn width(o: Opd) -> usize {
    match o {
        Opd::Dst(_) | Opd::DstOrVoid | Opd::Src(_) | Opd::Idx | Opd::Table => 2,
        Opd::Range => 4,
        Opd::Const | Opd::Str | Opd::Imp(_) | Opd::Type | Opd::Func | Opd::Label | Opd::Imm | Opd::Site => 4,
    }
}

/// An instruction's size in bytes.
pub fn size(i: &Instr) -> usize {
    let info = i.info();
    let mut n = 1;
    for o in info.operands {
        n += width(*o);
        if *o == Opd::Table {
            let count = i.args.get(operand_start(info, Opd::Table)).copied().unwrap_or(0) as usize;
            n += 4 * count;
        }
    }
    n
}

/// Where operand `which`'s values start in `args` (a range takes two).
fn operand_start(info: &OpInfo, which: Opd) -> usize {
    let mut at = 0;
    for o in info.operands {
        if *o == which {
            return at;
        }
        at += if *o == Opd::Range { 2 } else { 1 };
    }
    at
}

/// The byte offset of each instruction, and of the end.
pub fn offsets(code: &[Instr]) -> Vec<u32> {
    let mut out = Vec::with_capacity(code.len() + 1);
    let mut at = 0u32;
    for i in code {
        out.push(at);
        at += size(i) as u32;
    }
    out.push(at);
    out
}

struct W(Vec<u8>);

impl W {
    fn u8(&mut self, v: u8) {
        self.0.push(v);
    }
    fn u16(&mut self, v: u32) {
        self.0.extend_from_slice(&(v as u16).to_le_bytes());
    }
    fn u32(&mut self, v: u32) {
        self.0.extend_from_slice(&v.to_le_bytes());
    }
    fn u64(&mut self, v: u64) {
        self.0.extend_from_slice(&v.to_le_bytes());
    }
    fn str(&mut self, s: &str) {
        self.u32(s.len() as u32);
        self.0.extend_from_slice(s.as_bytes());
    }
}

/// The module's bytes.
pub fn encode(m: &Module) -> Vec<u8> {
    let mut w = W(MAGIC.to_vec());
    w.u16(MAJOR as u32);
    w.u16(MINOR as u32);
    w.u32(0);
    w.str(&m.name);
    w.u32(m.strings.len() as u32);
    for s in &m.strings {
        w.str(s);
    }
    w.u32(m.consts.len() as u32);
    for c in &m.consts {
        match c {
            Const::Int(v) => {
                w.u8(0);
                w.u64(*v as u64);
            }
            Const::Double(bits) => {
                w.u8(1);
                w.u64(*bits);
            }
            Const::Str(s) => {
                w.u8(2);
                w.u32(*s);
            }
        }
    }
    w.u32(m.types.len() as u32);
    for t in &m.types {
        w.u32(t.symbol);
        w.0.extend_from_slice(&t.layout);
        match &t.def {
            None => w.u8(0),
            Some(d) => {
                w.u8(1);
                w.u8(d.shape as u8);
                w.u16(d.fields.len() as u32);
                for (name, kind) in &d.fields {
                    w.u32(*name);
                    w.u8(*kind as u8);
                }
                w.u16(d.cases.len() as u32);
                for (name, payload) in &d.cases {
                    w.u32(*name);
                    w.u16(payload.len() as u32);
                    for (field, kind) in payload {
                        w.u32(*field);
                        w.u8(*kind as u8);
                    }
                }
            }
        }
    }
    w.u32(m.imports.len() as u32);
    for i in &m.imports {
        w.u8(i.kind as u8);
        w.u32(i.symbol);
        w.0.extend_from_slice(&i.sig);
    }
    w.u32(m.functions.len() as u32);
    for f in &m.functions {
        w.u32(f.symbol);
        w.u16(f.flags as u32);
        w.u16(f.params as u32);
        w.u16(f.captures as u32);
        w.u16(f.registers.len() as u32);
        for k in &f.registers {
            w.u8(*k as u8);
        }
        let at = offsets(&f.code);
        let label = |index: u32| at.get(index as usize).copied().unwrap_or(u32::MAX);
        let code = encode_code(&f.code, &at);
        w.u32(code.len() as u32);
        w.0.extend_from_slice(&code);
        w.u16(f.handlers.len() as u32);
        for h in &f.handlers {
            w.u32(label(h.start));
            w.u32(label(h.end));
            w.u32(label(h.target));
            w.u16(h.reg);
        }
        w.u32(f.lines.len() as u32);
        for (pc, line) in &f.lines {
            w.u32(label(*pc));
            w.u32(*line);
        }
    }
    w.0
}

fn encode_code(code: &[Instr], at: &[u32]) -> Vec<u8> {
    let mut w = W(Vec::new());
    let label = |index: u32| at.get(index as usize).copied().unwrap_or(u32::MAX);
    for i in code {
        w.u8(i.op);
        let mut args = i.args.iter().copied();
        let mut next = || args.next().unwrap_or(0);
        for o in i.info().operands {
            match o {
                Opd::Dst(_) | Opd::DstOrVoid | Opd::Src(_) | Opd::Idx => w.u16(next()),
                Opd::Range => {
                    w.u16(next());
                    w.u16(next());
                }
                Opd::Label => w.u32(label(next())),
                Opd::Table => {
                    let n = next();
                    w.u16(n);
                    for _ in 0..n {
                        w.u32(label(next()));
                    }
                }
                _ => w.u32(next()),
            }
        }
    }
    w.0
}

struct R<'a> {
    b: &'a [u8],
    i: usize,
}

impl R<'_> {
    fn take(&mut self, n: usize) -> Result<&[u8], DecodeError> {
        let end = self.i.checked_add(n).filter(|e| *e <= self.b.len());
        let Some(end) = end else {
            return Err(DecodeError(format!("truncated at byte {}", self.i)));
        };
        let s = &self.b[self.i..end];
        self.i = end;
        Ok(s)
    }
    fn u8(&mut self) -> Result<u8, DecodeError> {
        Ok(self.take(1)?[0])
    }
    fn u16(&mut self) -> Result<u32, DecodeError> {
        let s = self.take(2)?;
        Ok(u16::from_le_bytes([s[0], s[1]]) as u32)
    }
    fn u32(&mut self) -> Result<u32, DecodeError> {
        let s = self.take(4)?;
        Ok(u32::from_le_bytes([s[0], s[1], s[2], s[3]]))
    }
    fn u64(&mut self) -> Result<u64, DecodeError> {
        let s = self.take(8)?;
        let mut a = [0u8; 8];
        a.copy_from_slice(s);
        Ok(u64::from_le_bytes(a))
    }
    fn hash8(&mut self) -> Result<[u8; 8], DecodeError> {
        let mut a = [0u8; 8];
        a.copy_from_slice(self.take(8)?);
        Ok(a)
    }
    fn str(&mut self) -> Result<String, DecodeError> {
        let n = self.u32()? as usize;
        let bytes = self.take(n)?.to_vec();
        String::from_utf8(bytes).map_err(|_| DecodeError("a string that is not UTF-8".into()))
    }
    fn kind(&mut self) -> Result<Kind, DecodeError> {
        let b = self.u8()?;
        Kind::from_byte(b).ok_or_else(|| DecodeError(format!("register kind {b}")))
    }
    /// A count, bounded by the bytes left (each item at least `min` bytes): a corrupt count fails
    /// here instead of reserving gigabytes.
    fn count(&mut self, min: usize) -> Result<usize, DecodeError> {
        let n = self.u32()? as usize;
        if n.saturating_mul(min.max(1)) > self.b.len() - self.i {
            return Err(DecodeError(format!("a count of {n} past the end")));
        }
        Ok(n)
    }
}

/// The module in `bytes`. Structure only: [`crate::verify::verify`] checks what it says.
pub fn decode(bytes: &[u8]) -> Result<Module, DecodeError> {
    let mut r = R { b: bytes, i: 0 };
    if r.take(4)? != MAGIC {
        return Err(DecodeError("no BLIR magic".into()));
    }
    let major = r.u16()? as u16;
    let minor = r.u16()? as u16;
    if major != MAJOR || minor > MINOR {
        return Err(DecodeError(format!("version {major}.{minor}; this reads {MAJOR}.{MINOR}")));
    }
    if r.u32()? != 0 {
        return Err(DecodeError("unknown flags".into()));
    }
    let mut m = Module { name: r.str()?, ..Default::default() };
    for _ in 0..r.count(4)? {
        m.strings.push(r.str()?);
    }
    for _ in 0..r.count(5)? {
        m.consts.push(match r.u8()? {
            0 => Const::Int(r.u64()? as i64),
            1 => Const::Double(r.u64()?),
            2 => Const::Str(r.u32()?),
            t => return Err(DecodeError(format!("constant tag {t}"))),
        });
    }
    for _ in 0..r.count(13)? {
        let symbol = r.u32()?;
        let layout = r.hash8()?;
        let def = match r.u8()? {
            0 => None,
            1 => {
                let shape = match r.u8()? {
                    0 => TypeShape::Struct,
                    1 => TypeShape::Enum,
                    2 => TypeShape::Class,
                    s => return Err(DecodeError(format!("type shape {s}"))),
                };
                let mut fields = Vec::new();
                for _ in 0..r.u16()? {
                    fields.push((r.u32()?, r.kind()?));
                }
                let mut cases = Vec::new();
                for _ in 0..r.u16()? {
                    let name = r.u32()?;
                    let mut payload = Vec::new();
                    for _ in 0..r.u16()? {
                        payload.push((r.u32()?, r.kind()?));
                    }
                    cases.push((name, payload));
                }
                Some(TypeDef { shape, fields, cases })
            }
            d => return Err(DecodeError(format!("type flag {d}"))),
        };
        m.types.push(TypeRef { symbol, layout, def });
    }
    for _ in 0..r.count(13)? {
        let k = r.u8()?;
        let kind = ImportKind::from_byte(k).ok_or_else(|| DecodeError(format!("import kind {k}")))?;
        m.imports.push(Import { kind, symbol: r.u32()?, sig: r.hash8()? });
    }
    for _ in 0..r.count(20)? {
        let symbol = r.u32()?;
        let flags = r.u16()? as u16;
        let params = r.u16()? as u16;
        let captures = r.u16()? as u16;
        let mut registers = Vec::new();
        for _ in 0..r.u16()? {
            registers.push(r.kind()?);
        }
        let len = r.u32()? as usize;
        let code_bytes = r.take(len)?;
        let (code, at) = decode_code(code_bytes)?;
        let index = |off: u32, what: &str| -> Result<u32, DecodeError> {
            at.binary_search(&off)
                .map(|i| i as u32)
                .map_err(|_| DecodeError(format!("{what} offset {off} is not an instruction")))
        };
        let mut handlers = Vec::new();
        for _ in 0..r.u16()? {
            let (s, e, t) = (r.u32()?, r.u32()?, r.u32()?);
            handlers.push(Handler {
                start: index(s, "a handler's start")?,
                end: index(e, "a handler's end")?,
                target: index(t, "a handler's target")?,
                reg: r.u16()?,
            });
        }
        let mut lines = Vec::new();
        for _ in 0..r.count(8)? {
            let pc = index(r.u32()?, "a line's")?;
            lines.push((pc, r.u32()?));
        }
        m.functions.push(Function { symbol, flags, params, captures, registers, code, handlers, lines });
    }
    if r.i != bytes.len() {
        return Err(DecodeError(format!("{} bytes after the module", bytes.len() - r.i)));
    }
    Ok(m)
}

/// The instructions, with labels as instruction indices, and each one's offset (and the end's).
fn decode_code(bytes: &[u8]) -> Result<(Vec<Instr>, Vec<u32>), DecodeError> {
    let mut r = R { b: bytes, i: 0 };
    let mut code = Vec::new();
    let mut at = Vec::new();
    // Labels hold byte offsets until every instruction's offset is known.
    let mut labels: Vec<(usize, usize)> = Vec::new();
    while r.i < bytes.len() {
        at.push(r.i as u32);
        let code_byte = r.u8()?;
        let info = info(code_byte).ok_or_else(|| DecodeError(format!("opcode 0x{code_byte:02X}")))?;
        let mut args = Vec::new();
        for o in info.operands {
            match o {
                Opd::Dst(_) | Opd::DstOrVoid | Opd::Src(_) | Opd::Idx => args.push(r.u16()?),
                Opd::Range => {
                    args.push(r.u16()?);
                    args.push(r.u16()?);
                }
                Opd::Label => {
                    labels.push((code.len(), args.len()));
                    args.push(r.u32()?);
                }
                Opd::Table => {
                    let n = r.u16()?;
                    args.push(n);
                    for _ in 0..n {
                        labels.push((code.len(), args.len()));
                        args.push(r.u32()?);
                    }
                }
                _ => args.push(r.u32()?),
            }
        }
        code.push(Instr { op: code_byte, args });
    }
    at.push(bytes.len() as u32);
    for (i, a) in labels {
        let off = code[i].args[a];
        let index = at[..at.len() - 1]
            .binary_search(&off)
            .map_err(|_| DecodeError(format!("a jump to offset {off}, which is not an instruction")))?;
        code[i].args[a] = index as u32;
    }
    Ok((code, at))
}

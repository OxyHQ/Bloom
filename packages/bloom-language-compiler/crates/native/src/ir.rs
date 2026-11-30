//! Bloom IR (ADR 0004, Bloom Updates, prototype): `.bloom` compiled to a compact bytecode that
//! the Bloom VM interprets, so a module can be replaced over the air on iOS and Android (the
//! stores allow downloaded *interpreted* code). The runtime, BloomUI and the standard library
//! stay ahead-of-time compiled: the IR calls them as natives.
//!
//! The format (little-endian):
//!
//! - `BLIR`, `u16` version;
//! - strings: `u32` count, each `u32` length and UTF-8;
//! - structs: `u32` count, each its name (string index) and `u16` field count, then the fields'
//!   names (a struct value is its fields, in this order);
//! - natives: `u32` count, each its name (the VM binds them by name when it loads the module);
//! - functions: `u32` count, each its name, `u16` parameters, `u16` locals, `u32` constants
//!   (tag `0` Int `i64`, `1` Double `f64`, `2` String index, `3` Bool `u8`, `4` none), `u32`
//!   code length and the code.
//!
//! Instructions are one byte and `u16` operands; jumps are absolute `u32` offsets. It covers the
//! subset the bench's screen code needs (`tests/jvm/vm-bench`); anything else is a [`Problem`].

use std::collections::HashMap;
use std::path::PathBuf;

use bloom_lang::ast::*;
use bloom_lang::backend::{CallRes, DefKind, FieldRes, LocalKind, NameRes, Recv, Ty};

use crate::{Problem, Program, SourceFile};

/// The opcodes, shared with the VM (`runtime/vm/so/oxy/bloom/vm/BloomVM.kt`).
pub mod op {
    pub const CONST: u8 = 1; // k
    pub const LOAD: u8 = 2; // slot
    pub const STORE: u8 = 3; // slot
    pub const POP: u8 = 4;
    pub const FIELD: u8 = 5; // index
    pub const NEW: u8 = 6; // struct
    pub const CALL: u8 = 7; // function, argc
    pub const NATIVE: u8 = 8; // native, argc
    pub const FN_REF: u8 = 9; // function
    pub const RET: u8 = 10;
    pub const JUMP: u8 = 11; // u32
    pub const JUMP_FALSE: u8 = 12; // u32
    pub const ADD_I: u8 = 13;
    pub const SUB_I: u8 = 14;
    pub const MUL_I: u8 = 15;
    pub const DIV_I: u8 = 16;
    pub const REM_I: u8 = 17;
    pub const LT_I: u8 = 18;
    pub const LE_I: u8 = 19;
    pub const GT_I: u8 = 20;
    pub const GE_I: u8 = 21;
    pub const ADD_F: u8 = 22;
    pub const SUB_F: u8 = 23;
    pub const MUL_F: u8 = 24;
    pub const DIV_F: u8 = 25;
    pub const LT_F: u8 = 26;
    pub const GT_F: u8 = 27;
    pub const EQ: u8 = 28;
    pub const NE: u8 = 29;
    pub const NOT: u8 = 30;
    pub const NEG_I: u8 = 31;
    pub const CONCAT: u8 = 32; // n
    pub const LIST: u8 = 33; // n
    pub const INDEX: u8 = 34;
    pub const LEN: u8 = 35;
    pub const COALESCE: u8 = 36; // u32: jump past the default when the value is not none
}

/// The standard library functions the IR calls as natives (ahead-of-time compiled).
const NATIVES: &[&str] = &[
    "String$$decode",
    "Int$$decode",
    "Double$$decode",
    "Bool$$decode",
    "Optional$$decode",
    "Array$$decode",
    "jsonField",
    "JSON$$decode",
    "List.append",
    "String.count",
];

struct Layout {
    index: u16,
    fields: Vec<String>,
    defaults: Vec<Option<(usize, Expr)>>,
}

#[derive(Default)]
struct Module {
    strings: Vec<String>,
    string_index: HashMap<String, u16>,
    structs: Vec<(String, Layout)>,
    functions: Vec<(String, Vec<u8>)>,
    function_index: HashMap<String, u16>,
    enums: HashMap<String, Vec<String>>,
}

impl Module {
    fn string(&mut self, s: &str) -> u16 {
        if let Some(i) = self.string_index.get(s) {
            return *i;
        }
        let i = self.strings.len() as u16;
        self.strings.push(s.to_string());
        self.string_index.insert(s.to_string(), i);
        i
    }

    fn layout(&self, name: &str) -> Option<&Layout> {
        self.structs.iter().find(|(n, _)| n == name).map(|(_, l)| l)
    }
}

enum Const {
    Int(i64),
    Double(f64),
    Str(u16),
    Bool(bool),
    None,
}

struct Func<'a> {
    file: &'a SourceFile,
    code: Vec<u8>,
    consts: Vec<Const>,
    slots: HashMap<usize, u16>,
    nlocals: u16,
    /// The checker's locals by the span that declares them.
    decls: HashMap<Span, usize>,
    /// Each declared name's slot (an assignment's place is resolved by name).
    by_name: HashMap<String, u16>,
}

impl Func<'_> {
    fn byte(&mut self, b: u8) {
        self.code.push(b);
    }
    fn u16(&mut self, v: u16) {
        self.code.extend_from_slice(&v.to_le_bytes());
    }
    fn op16(&mut self, o: u8, v: u16) {
        self.byte(o);
        self.u16(v);
    }
    fn konst(&mut self, c: Const) {
        let k = self.consts.len() as u16;
        self.consts.push(c);
        self.op16(op::CONST, k);
    }
    /// A jump to patch: its operand's offset.
    fn jump(&mut self, o: u8) -> usize {
        self.byte(o);
        let at = self.code.len();
        self.code.extend_from_slice(&0u32.to_le_bytes());
        at
    }
    fn land(&mut self, at: usize) {
        let here = self.code.len() as u32;
        self.code[at..at + 4].copy_from_slice(&here.to_le_bytes());
    }
    fn jump_to(&mut self, o: u8, target: usize) {
        self.byte(o);
        self.code.extend_from_slice(&(target as u32).to_le_bytes());
    }
    fn slot_for(&mut self, local: usize) -> u16 {
        if let Some(s) = self.slots.get(&local) {
            return *s;
        }
        let s = self.nlocals;
        self.nlocals += 1;
        self.slots.insert(local, s);
        s
    }
    fn temp(&mut self) -> u16 {
        let s = self.nlocals;
        self.nlocals += 1;
        s
    }
    /// The slot of the local an identifier declares.
    fn declare(&mut self, ident: &Ident) -> u16 {
        let slot = match self.decls.get(&ident.span).copied() {
            Some(local) => self.slot_for(local),
            None => self.temp(),
        };
        self.by_name.insert(ident.name.clone(), slot);
        slot
    }
}

struct Compiler<'a> {
    module: Module,
    problems: Vec<Problem>,
    program: &'a Program,
}

/// Compiles the program's non-view code to one IR module.
pub fn compile(program: &Program) -> Result<Vec<u8>, Vec<Problem>> {
    let mut c = Compiler { module: Module::default(), problems: Vec::new(), program };
    for name in NATIVES {
        c.module.string(name);
    }
    // Declarations first: every struct's layout, enum's cases and function's index.
    let files: Vec<&SourceFile> =
        program.modules.iter().filter(|m| !m.std).flat_map(|m| m.files.iter()).collect();
    for (fi, file) in files.iter().enumerate() {
        for item in &file.lowered.items {
            match &item.kind {
                ItemKind::Struct(s) => {
                    let index = c.module.structs.len() as u16;
                    let layout = Layout {
                        index,
                        fields: s.fields.iter().map(|f| f.name.name.clone()).collect(),
                        defaults: s.fields.iter().map(|f| f.default.clone().map(|d| (fi, d))).collect(),
                    };
                    c.module.string(&s.name.name);
                    c.module.structs.push((s.name.name.clone(), layout));
                }
                ItemKind::Enum(e) => {
                    c.module.enums.insert(
                        e.name.name.clone(),
                        e.variants.iter().map(|v| v.name.name.clone()).collect(),
                    );
                }
                ItemKind::Fn(f) => {
                    let i = c.module.function_index.len() as u16;
                    c.module.function_index.insert(f.name.name.clone(), i);
                }
                _ => {}
            }
        }
    }
    let mut bodies: Vec<(String, Vec<u8>)> = Vec::new();
    for (fi, file) in files.iter().enumerate() {
        for item in &file.lowered.items {
            if let ItemKind::Fn(f) = &item.kind {
                // Encoders are not on the bench's path (they build JSON objects): a stub that returns none.
                if f.name.name.ends_with("$$encode") {
                    bodies.push((f.name.name.clone(), c.stub(f)));
                    continue;
                }
                let bytes = c.function(fi, file, f);
                bodies.push((f.name.name.clone(), bytes));
            }
        }
    }
    let _ = &c.program;
    c.module.functions = bodies;
    if !c.problems.is_empty() {
        return Err(c.problems);
    }
    Ok(c.write())
}

impl<'a> Compiler<'a> {
    fn unsupported(&mut self, file: &SourceFile, span: Span, what: impl Into<String>) {
        self.problems.push(Problem {
            file: file.path.clone(),
            span,
            message: format!("Bloom IR does not cover {} yet", what.into()),
        });
    }

    fn stub(&mut self, f: &FnDecl) -> Vec<u8> {
        let mut out = Vec::new();
        out.extend_from_slice(&self.module.string(&f.name.name).to_le_bytes());
        out.extend_from_slice(&(f.params.len() as u16).to_le_bytes());
        out.extend_from_slice(&(f.params.len() as u16).to_le_bytes());
        out.extend_from_slice(&1u32.to_le_bytes());
        out.push(4);
        out.extend_from_slice(&4u32.to_le_bytes());
        out.extend_from_slice(&[op::CONST, 0, 0, op::RET]);
        out
    }

    fn function(&mut self, _fi: usize, file: &'a SourceFile, f: &FnDecl) -> Vec<u8> {
        let decls: HashMap<Span, usize> =
            file.checked.locals.iter().enumerate().map(|(i, l)| (l.span, i)).collect();
        let mut fx = Func {
            file,
            code: Vec::new(),
            consts: Vec::new(),
            slots: HashMap::new(),
            nlocals: 0,
            decls,
            by_name: HashMap::new(),
        };
        for p in &f.params {
            fx.declare(&p.name);
        }
        let value = f.ret.is_some();
        self.block(&mut fx, &f.body.stmts, value);
        fx.konst(Const::None);
        fx.byte(op::RET);
        // The function's record.
        let mut out = Vec::new();
        let name = self.module.string(&f.name.name);
        out.extend_from_slice(&name.to_le_bytes());
        out.extend_from_slice(&(f.params.len() as u16).to_le_bytes());
        out.extend_from_slice(&fx.nlocals.max(f.params.len() as u16).to_le_bytes());
        out.extend_from_slice(&(fx.consts.len() as u32).to_le_bytes());
        for k in &fx.consts {
            match k {
                Const::Int(v) => {
                    out.push(0);
                    out.extend_from_slice(&v.to_le_bytes());
                }
                Const::Double(v) => {
                    out.push(1);
                    out.extend_from_slice(&v.to_le_bytes());
                }
                Const::Str(i) => {
                    out.push(2);
                    out.extend_from_slice(&i.to_le_bytes());
                }
                Const::Bool(b) => {
                    out.push(3);
                    out.push(*b as u8);
                }
                Const::None => out.push(4),
            }
        }
        out.extend_from_slice(&(fx.code.len() as u32).to_le_bytes());
        out.extend_from_slice(&fx.code);
        out
    }

    fn block(&mut self, fx: &mut Func<'a>, stmts: &[Stmt], value: bool) {
        let n = stmts.len();
        for (i, s) in stmts.iter().enumerate() {
            self.stmt(fx, s, value && i + 1 == n);
        }
    }

    fn stmt(&mut self, fx: &mut Func<'a>, s: &Stmt, value: bool) {
        match &s.kind {
            StmtKind::Let(l) => {
                let PatternKind::Bind(name) = &l.pattern.kind else {
                    return self.unsupported(fx.file, l.span, "this pattern");
                };
                self.expr(fx, &l.value);
                let slot = fx.declare(name);
                fx.op16(op::STORE, slot);
            }
            StmtKind::Var(v) => {
                self.expr(fx, &v.value);
                let slot = fx.declare(&v.name);
                fx.op16(op::STORE, slot);
            }
            StmtKind::Assign(a) => {
                let Some(slot) = self.local_slot(fx, &a.target) else {
                    return self.unsupported(fx.file, a.span, "this assignment's place");
                };
                match a.op.binary() {
                    None => self.expr(fx, &a.value),
                    Some(bop) => {
                        fx.op16(op::LOAD, slot);
                        self.expr(fx, &a.value);
                        let float = matches!(self.ty(fx, &a.target), Some(Ty::Float));
                        self.binop(fx, bop, float, a.span);
                    }
                }
                fx.op16(op::STORE, slot);
            }
            StmtKind::Return(Some(e)) => {
                self.expr(fx, e);
                fx.byte(op::RET);
            }
            StmtKind::Return(None) => {
                fx.konst(Const::None);
                fx.byte(op::RET);
            }
            StmtKind::While(w) => {
                let Cond::Expr(c) = &w.cond else {
                    return self.unsupported(fx.file, s.span, "`while let`");
                };
                let top = fx.code.len();
                self.expr(fx, c);
                let out = fx.jump(op::JUMP_FALSE);
                self.block(fx, &w.body.stmts, false);
                fx.jump_to(op::JUMP, top);
                fx.land(out);
            }
            StmtKind::For(f) => {
                let PatternKind::Bind(name) = &f.pattern.kind else {
                    return self.unsupported(fx.file, s.span, "this loop pattern");
                };
                let list = fx.temp();
                let index = fx.temp();
                self.expr(fx, &f.iter);
                fx.op16(op::STORE, list);
                fx.konst(Const::Int(0));
                fx.op16(op::STORE, index);
                let top = fx.code.len();
                fx.op16(op::LOAD, index);
                fx.op16(op::LOAD, list);
                fx.byte(op::LEN);
                fx.byte(op::LT_I);
                let out = fx.jump(op::JUMP_FALSE);
                fx.op16(op::LOAD, list);
                fx.op16(op::LOAD, index);
                fx.byte(op::INDEX);
                let slot = fx.declare(name);
                fx.op16(op::STORE, slot);
                self.block(fx, &f.body.stmts, false);
                fx.op16(op::LOAD, index);
                fx.konst(Const::Int(1));
                fx.byte(op::ADD_I);
                fx.op16(op::STORE, index);
                fx.jump_to(op::JUMP, top);
                fx.land(out);
            }
            StmtKind::Expr(e) => match &e.kind {
                ExprKind::Match(m) => self.switch(fx, m, value),
                ExprKind::If(i) => self.if_stmt(fx, i, value),
                _ => {
                    self.expr(fx, e);
                    if value {
                        fx.byte(op::RET);
                    } else {
                        fx.byte(op::POP);
                    }
                }
            },
            _ => self.unsupported(fx.file, s.span, "this statement"),
        }
    }

    fn if_stmt(&mut self, fx: &mut Func<'a>, i: &IfExpr, value: bool) {
        let Cond::Expr(c) = &i.cond else {
            return self.unsupported(fx.file, Span::default(), "`if let`");
        };
        self.expr(fx, c);
        let otherwise = fx.jump(op::JUMP_FALSE);
        self.block(fx, &i.then.stmts, value);
        let end = fx.jump(op::JUMP);
        fx.land(otherwise);
        match i.otherwise.as_deref() {
            None => {}
            Some(Else::Block(b)) => self.block(fx, &b.stmts, value),
            Some(Else::If(e)) => {
                self.stmt(fx, &Stmt { kind: StmtKind::Expr(e.clone()), span: e.span }, value)
            }
        }
        fx.land(end);
    }

    /// `switch` over a fieldless enum: each arm compares the subject's case.
    fn switch(&mut self, fx: &mut Func<'a>, m: &MatchExpr, value: bool) {
        let cases = match self.ty(fx, &m.scrutinee) {
            Some(Ty::Adt(id, _)) => {
                fx.file.checked.defs.get(*id).and_then(|d| self.module.enums.get(&d.name).cloned())
            }
            _ => None,
        };
        let Some(cases) = cases else {
            return self.unsupported(fx.file, m.scrutinee.span, "a `switch` on this type");
        };
        let subject = fx.temp();
        self.expr(fx, &m.scrutinee);
        fx.op16(op::STORE, subject);
        let mut ends = Vec::new();
        for arm in &m.arms {
            let next = match &arm.pattern.kind {
                PatternKind::Case { name, args: None, .. } => {
                    let Some(ord) = cases.iter().position(|c| *c == name.name) else {
                        self.unsupported(fx.file, arm.span, "this case");
                        continue;
                    };
                    fx.op16(op::LOAD, subject);
                    fx.konst(Const::Int(ord as i64));
                    fx.byte(op::EQ);
                    Some(fx.jump(op::JUMP_FALSE))
                }
                PatternKind::Wildcard => None,
                _ => {
                    self.unsupported(fx.file, arm.span, "this pattern");
                    continue;
                }
            };
            match &arm.body {
                ArmBody::Expr(e) => {
                    self.stmt(fx, &Stmt { kind: StmtKind::Expr(e.clone()), span: e.span }, value)
                }
                ArmBody::Block(b) => self.block(fx, &b.stmts, value),
            }
            ends.push(fx.jump(op::JUMP));
            if let Some(n) = next {
                fx.land(n);
            }
        }
        for e in ends {
            fx.land(e);
        }
    }

    fn ty<'f>(&self, fx: &Func<'f>, e: &Expr) -> Option<&'f Ty> {
        fx.file.checked.types.get(&e.id)
    }

    fn def_name(&self, fx: &Func<'a>, e: &Expr) -> Option<String> {
        match self.ty(fx, e)? {
            Ty::Adt(id, _) => fx.file.checked.defs.get(*id).map(|d| d.name.clone()),
            _ => None,
        }
    }

    fn local_slot(&mut self, fx: &mut Func<'a>, e: &Expr) -> Option<u16> {
        // A function's own binding (a parameter, a `let`, a `var`); module functions and
        // constants are locals to the checker, values here.
        match fx.file.checked.names.get(&e.id) {
            Some(NameRes::Local(l))
                if matches!(
                    fx.file.checked.locals.get(*l).map(|x| &x.kind),
                    Some(LocalKind::Let | LocalKind::Var | LocalKind::Param)
                ) =>
            {
                Some(fx.slot_for(*l))
            }
            _ => match &e.kind {
                ExprKind::Name(n) => fx.by_name.get(n).copied(),
                _ => None,
            },
        }
    }

    fn binop(&mut self, fx: &mut Func<'a>, op: BinaryOp, float: bool, span: Span) {
        let code = match (op, float) {
            (BinaryOp::Add, false) => op::ADD_I,
            (BinaryOp::Sub, false) => op::SUB_I,
            (BinaryOp::Mul, false) => op::MUL_I,
            (BinaryOp::Div, false) => op::DIV_I,
            (BinaryOp::Rem, false) => op::REM_I,
            (BinaryOp::Lt, false) => op::LT_I,
            (BinaryOp::Le, false) => op::LE_I,
            (BinaryOp::Gt, false) => op::GT_I,
            (BinaryOp::Ge, false) => op::GE_I,
            (BinaryOp::Add, true) => op::ADD_F,
            (BinaryOp::Sub, true) => op::SUB_F,
            (BinaryOp::Mul, true) => op::MUL_F,
            (BinaryOp::Div, true) => op::DIV_F,
            (BinaryOp::Lt, true) => op::LT_F,
            (BinaryOp::Gt, true) => op::GT_F,
            (BinaryOp::Eq, _) => op::EQ,
            (BinaryOp::Ne, _) => op::NE,
            _ => return self.unsupported(fx.file, span, format!("`{}`", op.text())),
        };
        fx.byte(code);
    }

    fn native(&mut self, name: &str) -> Option<u16> {
        NATIVES.iter().position(|n| *n == name).map(|i| i as u16)
    }

    fn call_native(&mut self, fx: &mut Func<'a>, name: &str, argc: usize) {
        let n = self.native(name).expect("a native the table lists");
        fx.op16(op::NATIVE, n);
        fx.byte(argc as u8);
    }

    /// A function as a value: an IR function, or `T.self` (a codec) as `T$$decode`.
    fn fn_ref(&mut self, fx: &mut Func<'a>, name: &str, span: Span) {
        let target =
            name.strip_suffix("$$self").map(|t| format!("{t}$$decode")).unwrap_or_else(|| name.to_string());
        match self.module.function_index.get(&target).copied() {
            Some(i) => fx.op16(op::FN_REF, i),
            None => match self.native(&target) {
                Some(n) => {
                    // A native as a value: the VM wraps it (`NATIVE` with argc 255 pushes the reference).
                    fx.op16(op::NATIVE, n);
                    fx.byte(255);
                }
                None => self.unsupported(fx.file, span, format!("`{target}` as a value")),
            },
        }
    }

    fn expr(&mut self, fx: &mut Func<'a>, e: &Expr) {
        match &e.kind {
            ExprKind::Int(n) => fx.konst(Const::Int(*n)),
            ExprKind::Float(f) => fx.konst(Const::Double(*f)),
            ExprKind::Bool(b) => fx.konst(Const::Bool(*b)),
            ExprKind::None => fx.konst(Const::None),
            ExprKind::Paren(x) | ExprKind::Throwing(_, x) | ExprKind::Await(x) => self.expr(fx, x),
            ExprKind::Str { parts, .. } => {
                for p in parts {
                    match p {
                        StrPart::Text(t) => {
                            let s = self.module.string(t);
                            fx.konst(Const::Str(s));
                        }
                        StrPart::Interp(x) => self.expr(fx, x),
                    }
                }
                if parts.len() != 1 || !matches!(parts[0], StrPart::Text(_)) {
                    fx.op16(op::CONCAT, parts.len() as u16);
                }
            }
            ExprKind::Name(n) => match self.local_slot(fx, e) {
                Some(slot) => fx.op16(op::LOAD, slot),
                None => self.fn_ref(fx, n, e.span),
            },
            ExprKind::ImplicitMember(id) => self.enum_case(fx, e, &id.name),
            ExprKind::Unary(UnaryOp::Not, x) => {
                self.expr(fx, x);
                fx.byte(op::NOT);
            }
            ExprKind::Unary(UnaryOp::Neg, x) => {
                self.expr(fx, x);
                fx.byte(op::NEG_I);
            }
            ExprKind::Binary(BinaryOp::Default, a, b) => {
                self.expr(fx, a);
                let done = fx.jump(op::COALESCE);
                self.expr(fx, b);
                fx.land(done);
            }
            ExprKind::Binary(bop, a, b) => {
                let float = matches!(self.ty(fx, a), Some(Ty::Float));
                self.expr(fx, a);
                self.expr(fx, b);
                self.binop(fx, *bop, float, e.span);
            }
            ExprKind::Ternary(c, a, b) => {
                self.expr(fx, c);
                let otherwise = fx.jump(op::JUMP_FALSE);
                self.expr(fx, a);
                let end = fx.jump(op::JUMP);
                fx.land(otherwise);
                self.expr(fx, b);
                fx.land(end);
            }
            ExprKind::List(items) => {
                for x in items {
                    self.expr(fx, x);
                }
                fx.op16(op::LIST, items.len() as u16);
            }
            ExprKind::Index(base, index) => {
                self.expr(fx, base);
                self.expr(fx, index);
                fx.byte(op::INDEX);
            }
            ExprKind::Field(base, field) => self.field(fx, e, base, field),
            ExprKind::Record(entries) => {
                let fields: Vec<(String, &Expr)> = entries
                    .iter()
                    .filter_map(|en| match en {
                        RecordEntry::Field { key, value } => Some((key.name.clone(), value)),
                        RecordEntry::Spread(_) => None,
                    })
                    .collect();
                match self.def_name(fx, e) {
                    Some(t) => self.construct(fx, &t, &fields, e.span),
                    None => self.unsupported(fx.file, e.span, "a record of this type"),
                }
            }
            ExprKind::Call(call) => self.call(fx, e, call),
            _ => self.unsupported(fx.file, e.span, "this expression"),
        }
    }

    fn enum_case(&mut self, fx: &mut Func<'a>, e: &Expr, name: &str) {
        let ord = match self.ty(fx, e) {
            Some(Ty::Adt(id, _)) => match fx.file.checked.defs.get(*id).map(|d| &d.kind) {
                Some(DefKind::Enum(vs)) => vs.iter().position(|v| v.name == name),
                _ => None,
            },
            _ => None,
        };
        match ord {
            Some(o) => fx.konst(Const::Int(o as i64)),
            None => self.unsupported(fx.file, e.span, "this member"),
        }
    }

    fn field(&mut self, fx: &mut Func<'a>, e: &Expr, base: &Expr, field: &Ident) {
        match fx.file.checked.fields.get(&e.id).cloned() {
            Some(FieldRes::Field) => {
                let Some(t) = self.def_name(fx, base) else {
                    return self.unsupported(fx.file, e.span, "a field of this type");
                };
                let index =
                    self.module.layout(&t).and_then(|l| l.fields.iter().position(|f| *f == field.name));
                let Some(i) = index else {
                    return self.unsupported(fx.file, e.span, format!("`{t}.{}`", field.name));
                };
                self.expr(fx, base);
                fx.op16(op::FIELD, i as u16);
            }
            Some(FieldRes::EnumCase(..)) => self.enum_case(fx, e, &field.name),
            Some(FieldRes::Extension(func)) => {
                self.expr(fx, base);
                match self.module.function_index.get(func.as_ref()).copied() {
                    Some(i) => {
                        fx.op16(op::CALL, i);
                        fx.byte(1);
                    }
                    None => self.unsupported(fx.file, e.span, format!("`{func}`")),
                }
            }
            Some(FieldRes::Static(name)) => self.fn_ref(fx, &name, e.span),
            Some(FieldRes::Prop { recv: Recv::List, name: "count" }) => {
                self.expr(fx, base);
                fx.byte(op::LEN);
            }
            Some(FieldRes::Prop { recv: Recv::Str, name: "count" }) => {
                self.expr(fx, base);
                self.call_native(fx, "String.count", 1);
            }
            other => self.unsupported(fx.file, e.span, format!("the field `.{}` ({other:?})", field.name)),
        }
    }

    /// A struct made from labelled values, the rest its defaults.
    fn construct(&mut self, fx: &mut Func<'a>, t: &str, given: &[(String, &Expr)], span: Span) {
        let Some((index, fields, defaults)) =
            self.module.layout(t).map(|l| (l.index, l.fields.clone(), l.defaults.clone()))
        else {
            return self.unsupported(fx.file, span, format!("making `{t}`"));
        };
        for (i, f) in fields.iter().enumerate() {
            match given.iter().find(|(n, _)| n == f) {
                Some((_, v)) => self.expr(fx, v),
                None => match &defaults[i] {
                    // A default is a literal (the subset): compiled where it is used.
                    Some((_, d)) => self.literal(fx, d),
                    None => self.unsupported(fx.file, span, format!("`{t}` without `{f}`")),
                },
            }
        }
        fx.op16(op::NEW, index);
    }

    fn literal(&mut self, fx: &mut Func<'a>, e: &Expr) {
        match &e.kind {
            ExprKind::Int(n) => fx.konst(Const::Int(*n)),
            ExprKind::Float(f) => fx.konst(Const::Double(*f)),
            ExprKind::Bool(b) => fx.konst(Const::Bool(*b)),
            ExprKind::None => fx.konst(Const::None),
            ExprKind::Unary(UnaryOp::Neg, x) if matches!(x.kind, ExprKind::Int(_)) => {
                if let ExprKind::Int(n) = x.kind {
                    fx.konst(Const::Int(-n))
                }
            }
            ExprKind::Str { parts, .. } if parts.iter().all(|p| matches!(p, StrPart::Text(_))) => {
                let text: String =
                    parts.iter().map(|p| if let StrPart::Text(t) = p { t.as_str() } else { "" }).collect();
                let s = self.module.string(&text);
                fx.konst(Const::Str(s));
            }
            ExprKind::List(xs) if xs.is_empty() => fx.op16(op::LIST, 0),
            _ => self.unsupported(fx.file, e.span, "a default that is not a literal"),
        }
    }

    fn args_in_order(
        &mut self,
        fx: &mut Func<'a>,
        call: &Call,
        order: &[Option<usize>],
        span: Span,
    ) -> usize {
        for slot in order {
            match slot {
                Some(i) => self.expr(fx, &call.args[*i].value),
                None => self.unsupported(fx.file, span, "a call that leaves a parameter to its default"),
            }
        }
        order.len()
    }

    fn call(&mut self, fx: &mut Func<'a>, e: &Expr, call: &Call) {
        match fx.file.checked.calls.get(&e.id).cloned() {
            Some(CallRes::Struct(id)) => {
                let t = fx.file.checked.defs.get(id).map(|d| d.name.clone()).unwrap_or_default();
                let given: Vec<(String, &Expr)> = call
                    .args
                    .iter()
                    .filter_map(|a| a.label.as_ref().map(|l| (l.name.clone(), &a.value)))
                    .collect();
                self.construct(fx, &t, &given, e.span);
            }
            Some(CallRes::Extension { func, order, .. }) => {
                let ExprKind::Field(recv, _) = &call.callee.kind else {
                    return self.unsupported(fx.file, e.span, "this method call");
                };
                self.expr(fx, recv);
                let n = self.args_in_order(fx, call, &order, e.span);
                match self.module.function_index.get(func.as_ref()).copied() {
                    Some(i) => {
                        fx.op16(op::CALL, i);
                        fx.byte((n + 1) as u8);
                    }
                    None => self.unsupported(fx.file, e.span, format!("`{func}`")),
                }
            }
            Some(CallRes::Bloom { order, .. }) => {
                let name = match &call.callee.kind {
                    ExprKind::Name(n) => n.clone(),
                    ExprKind::Field(base, m) => match &base.kind {
                        ExprKind::Name(t) => bloom_lang::backend::mangle(t, &m.name, true),
                        _ => return self.unsupported(fx.file, e.span, "this call"),
                    },
                    _ => return self.unsupported(fx.file, e.span, "this call"),
                };
                let n = self.args_in_order(fx, call, &order, e.span);
                if let Some(i) = self.module.function_index.get(&name).copied() {
                    fx.op16(op::CALL, i);
                    fx.byte(n as u8);
                } else if self.native(&name).is_some() {
                    self.call_native(fx, &name, n);
                } else {
                    self.unsupported(fx.file, e.span, format!("calling `{name}`"));
                }
            }
            Some(CallRes::Mutating { recv: Recv::List, name: "append" }) => {
                let ExprKind::Field(recv, _) = &call.callee.kind else {
                    return self.unsupported(fx.file, e.span, "this append");
                };
                self.expr(fx, recv);
                self.expr(fx, &call.args[0].value);
                self.call_native(fx, "List.append", 2);
            }
            other => self.unsupported(fx.file, e.span, format!("this call ({other:?})")),
        }
    }

    fn write(&mut self) -> Vec<u8> {
        let mut out = b"BLIR".to_vec();
        out.extend_from_slice(&1u16.to_le_bytes());
        out.extend_from_slice(&(self.module.strings.len() as u32).to_le_bytes());
        for s in &self.module.strings {
            out.extend_from_slice(&(s.len() as u32).to_le_bytes());
            out.extend_from_slice(s.as_bytes());
        }
        let structs: Vec<(u16, Vec<u16>)> = {
            let list: Vec<(String, Vec<String>)> =
                self.module.structs.iter().map(|(n, l)| (n.clone(), l.fields.clone())).collect();
            list.iter()
                .map(|(n, fs)| (self.module.string(n), fs.iter().map(|f| self.module.string(f)).collect()))
                .collect()
        };
        // Field names may have added strings: the table is rewritten in full below.
        let mut head = b"BLIR".to_vec();
        head.extend_from_slice(&1u16.to_le_bytes());
        head.extend_from_slice(&(self.module.strings.len() as u32).to_le_bytes());
        for s in &self.module.strings {
            head.extend_from_slice(&(s.len() as u32).to_le_bytes());
            head.extend_from_slice(s.as_bytes());
        }
        out = head;
        out.extend_from_slice(&(structs.len() as u32).to_le_bytes());
        for (name, fields) in &structs {
            out.extend_from_slice(&name.to_le_bytes());
            out.extend_from_slice(&(fields.len() as u16).to_le_bytes());
            for f in fields {
                out.extend_from_slice(&f.to_le_bytes());
            }
        }
        out.extend_from_slice(&(NATIVES.len() as u32).to_le_bytes());
        for n in NATIVES {
            out.extend_from_slice(&self.module.string_index[*n].to_le_bytes());
        }
        // Functions in index order.
        let mut ordered: Vec<(u16, &Vec<u8>)> =
            self.module.functions.iter().map(|(n, b)| (self.module.function_index[n], b)).collect();
        ordered.sort_by_key(|(i, _)| *i);
        out.extend_from_slice(&(ordered.len() as u32).to_le_bytes());
        for (_, b) in ordered {
            out.extend_from_slice(b);
        }
        out
    }
}

/// Where `bloom-native emit --target ir` writes the module.
pub fn module_path(program: &Program) -> PathBuf {
    PathBuf::from(format!("{}.blir", program.name))
}

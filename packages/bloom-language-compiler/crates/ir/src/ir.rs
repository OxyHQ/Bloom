//! Bloom IR v1: the in-memory module, and the instruction set as one table ([`OPS`]).
//!
//! The specification is docs/bloom-ir.mdx. Its opcode reference is generated from [`OPS`]
//! ([`opcode_reference`]), and a test fails when the two differ, so the table is the one source
//! the encoder ([`crate::binary`]), the decoder, the disassembler ([`crate::text`]), the verifier
//! ([`crate::verify`]) and the VMs read.
//!
//! A module is the patched code of one Bloom module (`Sources/Feed/` is `Feed`): its functions,
//! and the names they reach in the store build (imports: Bloom functions, natives, globals, views,
//! environment keys; types), bound by symbol when the VM loads it.
//!
//! The machine is a register machine. Each function declares its registers, each of one
//! [`Kind`] for the function's whole life, so a VM keeps `i`, `f` and `b` registers unboxed (a
//! `LongArray` beside an `Array<Any?>` on ART). Operands are fixed-width; jumps name instructions
//! (byte offsets in the encoding).

use std::fmt;

/// The IR's version. A VM runs a module of its own major version and a minor at most its own.
pub const MAJOR: u16 = 1;
pub const MINOR: u16 = 1;

/// A register's kind.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, PartialOrd, Ord)]
pub enum Kind {
    /// `Int`: a 64-bit two's-complement integer.
    I = 0,
    /// `Double` (`Float`): an IEEE 754 binary64.
    F = 1,
    /// `Bool`.
    B = 2,
    /// Every other value, as the AOT code holds it (a `String`, a struct, an `Int?`, a closure).
    R = 3,
}

impl Kind {
    pub fn from_byte(b: u8) -> Option<Kind> {
        Some(match b {
            0 => Kind::I,
            1 => Kind::F,
            2 => Kind::B,
            3 => Kind::R,
            _ => return None,
        })
    }

    pub fn letter(self) -> char {
        match self {
            Kind::I => 'i',
            Kind::F => 'f',
            Kind::B => 'b',
            Kind::R => 'r',
        }
    }

    pub fn from_letter(c: char) -> Option<Kind> {
        Some(match c {
            'i' => Kind::I,
            'f' => Kind::F,
            'b' => Kind::B,
            'r' => Kind::R,
            _ => return None,
        })
    }
}

/// The register a call's result goes to when it is not used.
pub const VOID: u32 = 0xFFFF;

/// An entry of the module's constant pool.
#[derive(Debug, Clone, PartialEq)]
pub enum Const {
    Int(i64),
    /// By its bits: `-0.0` and each NaN are themselves, and equality is exact.
    Double(u64),
    /// A string-table index.
    Str(u32),
}

impl Const {
    pub fn kind(&self) -> Kind {
        match self {
            Const::Int(_) => Kind::I,
            Const::Double(_) => Kind::F,
            Const::Str(_) => Kind::R,
        }
    }
}

/// What an import names in the store build.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, PartialOrd, Ord)]
pub enum ImportKind {
    /// A Bloom function of the app (a function, method, `init`, getter, setter, default): AOT, or
    /// patched (this module's or another's), whichever the binding table holds.
    Function = 1,
    /// A native: the runtime's, the standard library's or BloomUI's (`std.*`, `ui.node.*`,
    /// `ui.mod.*`), or an `extern native` module's (`native.*`). Never patched.
    Native = 2,
    /// A module's constant or its file's `private var`.
    Global = 3,
    /// A Bloom view, embedded with [`op::VIEW`].
    View = 4,
    /// An environment key (`EnvironmentKey`), read with [`op::ENV`].
    Env = 5,
}

impl ImportKind {
    pub fn from_byte(b: u8) -> Option<ImportKind> {
        Some(match b {
            1 => ImportKind::Function,
            2 => ImportKind::Native,
            3 => ImportKind::Global,
            4 => ImportKind::View,
            5 => ImportKind::Env,
            _ => return None,
        })
    }

    pub fn word(self) -> &'static str {
        match self {
            ImportKind::Function => "fn",
            ImportKind::Native => "native",
            ImportKind::Global => "global",
            ImportKind::View => "view",
            ImportKind::Env => "env",
        }
    }

    pub fn from_word(w: &str) -> Option<ImportKind> {
        Some(match w {
            "fn" => ImportKind::Function,
            "native" => ImportKind::Native,
            "global" => ImportKind::Global,
            "view" => ImportKind::View,
            "env" => ImportKind::Env,
            _ => return None,
        })
    }
}

/// A name of the store build the module reaches, checked against its ABI when the VM loads it.
#[derive(Debug, Clone, PartialEq)]
pub struct Import {
    pub kind: ImportKind,
    /// A string-table index: the ABI symbol (`Feed.likeLabel`, `std.String.count`).
    pub symbol: u32,
    /// The first 8 bytes of the SHA-256 of the symbol's signature, as the ABI records it.
    pub sig: [u8; 8],
}

/// A type the module's instructions name: the store build's (by symbol and layout), or one the
/// module defines (a type the store build lacks, or a new layout applied at a cold start).
#[derive(Debug, Clone, PartialEq)]
pub struct TypeRef {
    /// A string-table index: the ABI symbol (`Feed.Post`, `std.Optional`).
    pub symbol: u32,
    /// The first 8 bytes of the SHA-256 of its layout, as the ABI records it.
    pub layout: [u8; 8],
    pub def: Option<TypeDef>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum TypeShape {
    Struct = 0,
    Enum = 1,
    Class = 2,
}

/// A layout the module defines: fields by index, an enum's cases and their payloads by index.
#[derive(Debug, Clone, PartialEq)]
pub struct TypeDef {
    pub shape: TypeShape,
    /// Each stored field (a struct's or a class's): its name (string index) and kind.
    pub fields: Vec<(u32, Kind)>,
    /// Each case: its name and its payload's fields.
    pub cases: Vec<(u32, Vec<(u32, Kind)>)>,
}

/// A function's flags.
pub mod flags {
    /// `async`: it may suspend (a call of an `async` callee, `AWAIT`).
    pub const ASYNC: u16 = 1;
    /// `throws`.
    pub const THROWS: u16 = 2;
    /// A builder (a view's body or a content closure): its `EMIT`s are its children.
    pub const BUILDER: u16 = 4;
    /// A view's body: register 0 is its view frame (props and state cells).
    pub const VIEW: u16 = 8;
    /// Local to the module (a closure's body, a nested function): not a binding of the ABI.
    pub const LOCAL: u16 = 16;
    /// Runs on its class's actor: the VM enters the actor before its first instruction.
    pub const ACTOR: u16 = 32;
    pub const ALL: u16 = ASYNC | THROWS | BUILDER | VIEW | LOCAL | ACTOR;

    pub const NAMES: &[(u16, &str)] = &[
        (ASYNC, "async"),
        (THROWS, "throws"),
        (BUILDER, "builder"),
        (VIEW, "view"),
        (LOCAL, "local"),
        (ACTOR, "actor"),
    ];
}

/// Where a `throw` in `start..end` (instruction indices) lands: `target`, with the error in `reg`.
#[derive(Debug, Clone, PartialEq)]
pub struct Handler {
    pub start: u32,
    pub end: u32,
    pub target: u32,
    pub reg: u32,
}

#[derive(Debug, Clone, PartialEq)]
pub struct Function {
    /// A string-table index: the ABI symbol it binds over (or, [`flags::LOCAL`], its own name).
    pub symbol: u32,
    pub flags: u16,
    /// Its parameters arrive in registers `0..params`, then its captures (a closure's).
    pub params: u16,
    pub captures: u16,
    pub registers: Vec<Kind>,
    pub code: Vec<Instr>,
    pub handlers: Vec<Handler>,
    /// `(instruction, line)`, increasing: the source line from that instruction on.
    pub lines: Vec<(u32, u32)>,
}

impl Function {
    pub fn has(&self, flag: u16) -> bool {
        self.flags & flag != 0
    }
}

/// One instruction: its opcode, and its operands as [`OPS`] lays them out (a range is two, a
/// table its count then its labels).
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Instr {
    pub op: u8,
    pub args: Vec<u32>,
}

impl Instr {
    pub fn new(op: u8, args: &[u32]) -> Instr {
        Instr { op, args: args.to_vec() }
    }

    pub fn info(&self) -> &'static OpInfo {
        info(self.op).expect("an opcode of the table")
    }
}

#[derive(Debug, Clone, Default, PartialEq)]
pub struct Module {
    /// The Bloom module it patches (`Feed`).
    pub name: String,
    pub strings: Vec<String>,
    pub consts: Vec<Const>,
    pub types: Vec<TypeRef>,
    pub imports: Vec<Import>,
    pub functions: Vec<Function>,
}

impl Module {
    pub fn string(&self, index: u32) -> &str {
        self.strings.get(index as usize).map_or("<bad string>", String::as_str)
    }

    pub fn function_named(&self, symbol: &str) -> Option<&Function> {
        self.functions.iter().find(|f| self.string(f.symbol) == symbol)
    }
}

/// An operand's role, and so its width in the encoding and what the verifier checks of it.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Opd {
    /// A register written (`u16`), of the kind given (`None`: any).
    Dst(Option<Kind>),
    /// A register written, or [`VOID`] when the result is unused (`u16`).
    DstOrVoid,
    /// A register read (`u16`).
    Src(Option<Kind>),
    /// Registers `first..first + count` (`u16`, `u16`): arguments, captures, elements.
    Range,
    /// A constant-pool index (`u32`).
    Const,
    /// A string-table index (`u32`).
    Str,
    /// An import index (`u32`), of the import kind given.
    Imp(ImportKind),
    /// A type index (`u32`).
    Type,
    /// A function of this module (`u32`).
    Func,
    /// A field, case or element index (`u16`).
    Idx,
    /// An instruction to jump to (`u32`: its byte offset in the encoding).
    Label,
    /// A signed immediate (`i32`).
    Imm,
    /// A call site, unique within its function (`u32`): the VM's key for the UI group it opens.
    Site,
    /// A jump table: a count (`u16`), then that many labels (`u32` each).
    Table,
}

impl Opd {
    pub fn text(self) -> &'static str {
        match self {
            Opd::Dst(None) => "d",
            Opd::Dst(Some(Kind::I)) => "d:i",
            Opd::Dst(Some(Kind::F)) => "d:f",
            Opd::Dst(Some(Kind::B)) => "d:b",
            Opd::Dst(Some(Kind::R)) => "d:r",
            Opd::DstOrVoid => "d?",
            Opd::Src(None) => "a",
            Opd::Src(Some(Kind::I)) => "a:i",
            Opd::Src(Some(Kind::F)) => "a:f",
            Opd::Src(Some(Kind::B)) => "a:b",
            Opd::Src(Some(Kind::R)) => "a:r",
            Opd::Range => "first count",
            Opd::Const => "k",
            Opd::Str => "s",
            Opd::Imp(ImportKind::Function) => "fn",
            Opd::Imp(ImportKind::Native) => "native",
            Opd::Imp(ImportKind::Global) => "global",
            Opd::Imp(ImportKind::View) => "view",
            Opd::Imp(ImportKind::Env) => "env",
            Opd::Type => "type",
            Opd::Func => "local",
            Opd::Idx => "index",
            Opd::Label => "label",
            Opd::Imm => "imm",
            Opd::Site => "site",
            Opd::Table => "n labels…",
        }
    }
}

#[derive(Debug)]
pub struct OpInfo {
    pub code: u8,
    pub name: &'static str,
    pub operands: &'static [Opd],
    /// What it does, one sentence (the spec's reference).
    pub doc: &'static str,
    /// Its family, the spec's heading.
    pub group: &'static str,
}

impl OpInfo {
    /// Control does not reach the next instruction.
    pub fn terminates(&self) -> bool {
        matches!(self.code, op::JMP | op::RET | op::RET_UNIT | op::TRAP | op::THROW)
    }
}

const DI: Opd = Opd::Dst(Some(Kind::I));
const DF: Opd = Opd::Dst(Some(Kind::F));
const DB: Opd = Opd::Dst(Some(Kind::B));
const DR: Opd = Opd::Dst(Some(Kind::R));
const D: Opd = Opd::Dst(None);
const DV: Opd = Opd::DstOrVoid;
const AI: Opd = Opd::Src(Some(Kind::I));
const AF: Opd = Opd::Src(Some(Kind::F));
const AB: Opd = Opd::Src(Some(Kind::B));
const AR: Opd = Opd::Src(Some(Kind::R));
const A: Opd = Opd::Src(None);
const RANGE: Opd = Opd::Range;
const FN: Opd = Opd::Imp(ImportKind::Function);
const NATIVE: Opd = Opd::Imp(ImportKind::Native);

macro_rules! ops {
    ($( $group:literal { $( $code:literal $name:ident [$($o:expr),*] $doc:literal; )* } )*) => {
        /// The opcodes.
        pub mod op {
            $( $( pub const $name: u8 = $code; )* )*
        }
        /// The instruction set, in opcode order.
        pub static OPS: &[OpInfo] = &[
            $( $( OpInfo { code: $code, name: stringify!($name), operands: &[$($o),*], doc: $doc, group: $group }, )* )*
        ];
    };
}

ops! {
    "Moves and constants" {
        0x00 NOP [] "Does nothing.";
        0x01 MOV [D, A] "`d = a`; both registers are of one kind.";
        0x02 CONST [D, Opd::Const] "`d` = the constant `k` (an `Int` into an `i`, a `Double` into an `f`, a string into an `r` register).";
        0x03 INT [DI, Opd::Imm] "`d` = the 32-bit immediate, sign-extended.";
        0x04 BOOL [DB, Opd::Idx] "`d` = `false` (0) or `true` (1).";
        0x05 NONE [DR] "`d` = `none`.";
        0x06 UNIT [DR] "`d` = `()`.";
        0x07 BOX_I [DR, AI] "`d` = the `Int` in `a` as the AOT code boxes it (an `Int?`, a generic's or a list's element).";
        0x08 BOX_F [DR, AF] "`d` = the `Double` in `a`, boxed.";
        0x09 BOX_B [DR, AB] "`d` = the `Bool` in `a`, boxed.";
        0x0A UNBOX_I [DI, AR] "`d` = the boxed `Int` in `a`; `none` traps.";
        0x0B UNBOX_F [DF, AR] "`d` = the boxed `Double` in `a`; `none` traps.";
        0x0C UNBOX_B [DB, AR] "`d` = the boxed `Bool` in `a`; `none` traps.";
    }
    "Integers" {
        0x10 ADD_I [DI, AI, AI] "`d = a + b`; overflow traps (Swift's `+`).";
        0x11 SUB_I [DI, AI, AI] "`d = a - b`; overflow traps.";
        0x12 MUL_I [DI, AI, AI] "`d = a * b`; overflow traps.";
        0x13 DIV_I [DI, AI, AI] "`d = a / b`, truncated toward zero; a zero divisor or overflow traps.";
        0x14 REM_I [DI, AI, AI] "`d = a % b`, the sign of `a`; a zero divisor traps.";
        0x15 NEG_I [DI, AI] "`d = -a`; overflow traps.";
        0x16 WADD_I [DI, AI, AI] "`d = a &+ b`, wrapping.";
        0x17 WSUB_I [DI, AI, AI] "`d = a &- b`, wrapping.";
        0x18 WMUL_I [DI, AI, AI] "`d = a &* b`, wrapping.";
        0x19 AND_I [DI, AI, AI] "`d = a & b`.";
        0x1A OR_I [DI, AI, AI] "`d = a | b`.";
        0x1B XOR_I [DI, AI, AI] "`d = a ^ b`.";
        0x1C SHL_I [DI, AI, AI] "`d = a << b`, Swift's smart shift (a negative `b` shifts right; 64 or more gives 0).";
        0x1D SHR_I [DI, AI, AI] "`d = a >> b`, arithmetic, Swift's smart shift.";
        0x1E BNOT_I [DI, AI] "`d = ~a`.";
    }
    "Doubles" {
        0x20 ADD_F [DF, AF, AF] "`d = a + b`.";
        0x21 SUB_F [DF, AF, AF] "`d = a - b`.";
        0x22 MUL_F [DF, AF, AF] "`d = a * b`.";
        0x23 DIV_F [DF, AF, AF] "`d = a / b` (IEEE: a zero divisor gives an infinity or NaN).";
        0x24 REM_F [DF, AF, AF] "`d` = `a.truncatingRemainder(dividingBy: b)`.";
        0x25 NEG_F [DF, AF] "`d = -a`.";
        0x26 I2F [DF, AI] "`d = Double(a)`.";
        0x27 F2I [DI, AF] "`d = Int(a)`, truncated toward zero; NaN or out of range traps.";
    }
    "Comparisons and logic" {
        0x30 EQ_I [DB, AI, AI] "`d = a == b`.";
        0x31 NE_I [DB, AI, AI] "`d = a != b`.";
        0x32 LT_I [DB, AI, AI] "`d = a < b`.";
        0x33 LE_I [DB, AI, AI] "`d = a <= b`.";
        0x34 GT_I [DB, AI, AI] "`d = a > b`.";
        0x35 GE_I [DB, AI, AI] "`d = a >= b`.";
        0x36 EQ_F [DB, AF, AF] "`d = a == b` (IEEE: NaN is unequal to itself).";
        0x37 NE_F [DB, AF, AF] "`d = a != b`.";
        0x38 LT_F [DB, AF, AF] "`d = a < b`.";
        0x39 LE_F [DB, AF, AF] "`d = a <= b`.";
        0x3A GT_F [DB, AF, AF] "`d = a > b`.";
        0x3B GE_F [DB, AF, AF] "`d = a >= b`.";
        0x3C EQ_B [DB, AB, AB] "`d = a == b`.";
        0x3D EQ_R [DB, AR, AR] "`d = a == b`: the values' own equality, as the AOT code's `==` (structural for structs and enums, `none` equal to `none`).";
        0x3E NE_R [DB, AR, AR] "`d = a != b`.";
        0x3F ID_R [DB, AR, AR] "`d = a === b`: the same object.";
        0x40 NOT [DB, AB] "`d = !a`.";
    }
    "Strings" {
        0x48 STR_I [DR, AI] "`d` = the `Int` written in decimal, as `\"\\(a)\"` writes it.";
        0x49 STR_F [DR, AF] "`d` = the `Double` written as `\"\\(a)\"` writes it on every backend: JS's `Number#toString` (`1.0` is `\"1\"`, `1e21` is `\"1e+21\"`).";
        0x4A STR_B [DR, AB] "`d` = `\"true\"` or `\"false\"`.";
        0x4B CONCAT [DR, RANGE] "`d` = the strings in the range, joined.";
    }
    "Control" {
        0x50 JMP [Opd::Label] "Continues at the label.";
        0x51 JT [AB, Opd::Label] "Continues at the label when `a` is `true`.";
        0x52 JF [AB, Opd::Label] "Continues at the label when `a` is `false`.";
        0x53 JNONE [AR, Opd::Label] "Continues at the label when `a` is `none`.";
        0x54 JSOME [AR, Opd::Label] "Continues at the label when `a` is not `none`.";
        0x55 SWITCH [AI, Opd::Label, Opd::Table] "Continues at the table's `a`th label, or at the first label when `a` is outside the table.";
        0x56 RET [A] "Returns `a`.";
        0x57 RET_UNIT [] "Returns `()`.";
        0x58 TRAP [Opd::Str] "Stops the program with the message (a failed `!`, `as!`, `try!`, an unreachable case).";
        0x59 THROW [AR] "Throws the error `a`: to the innermost handler covering this instruction, else to the caller.";
    }
    "Calls" {
        0x60 CALL [DV, FN, RANGE] "Calls the app's Bloom function with the range as its arguments, every parameter given (a default is evaluated by the caller); its result in `d`.";
        0x61 CALL_LOCAL [DV, Opd::Func, RANGE] "Calls a function of this module.";
        0x62 NATIVE [DV, NATIVE, RANGE] "Calls the native.";
        0x63 CALL_VALUE [DV, AR, RANGE] "Calls the function value `a` (a closure, a function, a native as a value).";
        0x64 FUNC [DR, FN] "`d` = the Bloom function as a value.";
        0x65 FUNC_LOCAL [DR, Opd::Func] "`d` = this module's function as a value.";
        0x66 NATIVE_REF [DR, NATIVE] "`d` = the native as a value.";
        0x67 CLOSURE [DR, Opd::Func, RANGE] "`d` = a closure of this module's function over the range's values (its captures).";
        0x68 SPAWN [DR, AR] "Starts the function value `a` (no arguments) as a task of its own, on the platform's default executor, and goes on; `d` = its handle (`Task { … }`).";
        0x69 AWAIT [D, AR] "Suspends until the task `a` ends; `d` = its result (its error is thrown).";
        0x6A SPAWN_LET [DR, AR] "Starts the function value `a` (no arguments) as a child task, on the running task's executor, so children started in a row start in that order, and goes on; `d` = its handle (`async let`; only in an `async` function).";
    }
    "Values" {
        0x70 NEW [DR, Opd::Type, RANGE] "`d` = a value of the struct or class, its stored fields the range's values in declaration order.";
        0x71 GET [D, AR, Opd::Type, Opd::Idx] "`d` = the field (by index) of `a`, a value of the type.";
        0x72 SET [AR, Opd::Type, Opd::Idx, A] "Sets the field of the class instance `a` to `b`, in place (through its store when observable).";
        0x73 WITH [DR, AR, Opd::Type, Opd::Idx, A] "`d` = a copy of the struct `a` with the field set to `b`.";
        0x74 ENUM [DR, Opd::Type, Opd::Idx, RANGE] "`d` = the enum's case (by index), its payload the range's values.";
        0x75 CASE [DI, AR, Opd::Type] "`d` = the index of `a`'s case.";
        0x76 PAYLOAD [D, AR, Opd::Type, Opd::Idx, Opd::Idx] "`d` = the payload field (second index) of `a`, which is of the case (first index).";
        0x77 TUPLE [DR, RANGE] "`d` = a tuple of the range's values.";
        0x78 ELEM [D, AR, Opd::Idx] "`d` = the tuple's element.";
        0x79 LIST [DR, RANGE] "`d` = an array of the range's values.";
        0x7A DICT [DR, RANGE] "`d` = a dictionary of the range's key, value pairs.";
        0x7B INDEX [D, AR, AI] "`d = a[b]`; out of range traps.";
        0x7C LEN [DI, AR] "`d` = the count of the array or string `a`.";
        0x7D TOKEN [DR, Opd::Str] "`d` = the design token named (`\"2xl\"`, `\"primary/10\"`), as the runtime's typed token.";
        0x7E IS [DB, AR, Opd::Type] "`d` = whether `a` is a value of the type (a `catch` pattern's test of the error's type).";
    }
    "Cells and globals" {
        0x80 CELL [DR, A] "`d` = a new cell holding `a`: a `var` that a closure captures, shared by both.";
        0x81 CELL_GET [D, AR] "`d` = the value in the cell `a`.";
        0x82 CELL_SET [AR, A] "Puts `b` in the cell `a`.";
        0x83 GLOBAL [D, Opd::Imp(ImportKind::Global)] "`d` = the module's constant or `private var`.";
        0x84 GLOBAL_SET [Opd::Imp(ImportKind::Global), A] "Sets the file's `private var`.";
    }
    "Views" {
        0x90 STATE [D, AR, Opd::Idx] "`d` = the value of the state (by index) of the view frame `a`.";
        0x91 STATE_SET [AR, Opd::Idx, A] "Sets the state of the view frame `a` (its views redraw).";
        0x92 BINDING [DR, AR, Opd::Idx] "`d` = the state's binding (`$x`).";
        0x93 PROP [D, AR, Opd::Idx] "`d` = the prop (by index) of the view frame `a`.";
        0x94 ENV [D, Opd::Imp(ImportKind::Env)] "`d` = the environment's value for the key.";
        0x95 MODS [DR] "`d` = an empty modifier chain.";
        0x96 MOD [DR, AR, Opd::Site, NATIVE, RANGE] "`d` = the chain `a` with the modifier, its arguments the range (an effect's site keys its state).";
        0x97 NODE [DV, Opd::Site, NATIVE, AR, RANGE] "Draws the BloomUI node with the chain `a` and the range as its arguments, in a UI group of the site; `d` = it, where the platform's nodes are values.";
        0x98 VIEW [DV, Opd::Site, Opd::Imp(ImportKind::View), AR, RANGE] "Draws the Bloom view, its props the range, with the chain `a`, in a UI group of the site.";
        0x99 EMIT [AR] "In a builder: `a` is its next child (a no-op where nodes draw as they are called).";
        0x9A HOOK [DV, Opd::Site, NATIVE, RANGE] "Calls a native that keeps UI state across renders (a hook: `std.useQuery`), in a UI group of the site, so what it remembers keeps its place.";
    }
}

/// The instruction `code`.
pub fn info(code: u8) -> Option<&'static OpInfo> {
    static TABLE: std::sync::OnceLock<[Option<u16>; 256]> = std::sync::OnceLock::new();
    let table = TABLE.get_or_init(|| {
        let mut t = [None; 256];
        for (i, o) in OPS.iter().enumerate() {
            t[o.code as usize] = Some(i as u16);
        }
        t
    });
    table[code as usize].map(|i| &OPS[i as usize])
}

/// The instruction named `name` (`ADD_I`).
pub fn by_name(name: &str) -> Option<&'static OpInfo> {
    OPS.iter().find(|o| o.name == name)
}

/// The spec's opcode reference (docs/bloom-ir.mdx, between its `opcodes` markers).
pub fn opcode_reference() -> String {
    let mut out = String::new();
    let mut group = "";
    for o in OPS {
        if o.group != group {
            group = o.group;
            out.push_str(&format!(
                "\n#### {group}\n\n| Code | Instruction | Operands | Does |\n|---|---|---|---|\n"
            ));
        }
        let operands: Vec<&str> = o.operands.iter().map(|p| p.text()).collect();
        out.push_str(&format!(
            "| `0x{:02X}` | `{}` | {} | {} |\n",
            o.code,
            o.name,
            if operands.is_empty() { "—".to_string() } else { format!("`{}`", operands.join(" ")) },
            o.doc
        ));
    }
    out
}

impl fmt::Display for Kind {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        write!(f, "{}", self.letter())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn opcodes_are_unique_and_ascending() {
        for w in OPS.windows(2) {
            assert!(w[0].code < w[1].code, "{} then {}", w[0].name, w[1].name);
        }
        for o in OPS {
            assert_eq!(info(o.code).map(|i| i.name), Some(o.name));
            assert_eq!(by_name(o.name).map(|i| i.code), Some(o.code));
        }
        assert!(info(0xFF).is_none());
    }
}

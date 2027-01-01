//! Expressions, as Swift writes them.

use std::fmt::Write as _;

use bloom_lang::ast::*;

use super::{Emitter, Mode, kw, label, labelled, pad, renamed_member, renamed_type, value_rename};

/// The options of BloomUI's `toast` and its members, in the order `Toast.swift` declares them: Swift reads labelled arguments in that
/// order, and Bloom takes them in any (`toast.error(m, action:, onAction:, id:)`).
const TOAST_OPTIONS: &[&str] = &[
    "type",
    "description",
    "duration",
    "id",
    "dismissible",
    "persistent",
    "action",
    "onAction",
    "secondaryAction",
    "onSecondaryAction",
];

/// Swift's precedence of a binary operator (higher binds tighter), and whether it groups
/// to the right. Bloom's table differs: `??` is Bloom's loosest and binds tighter than a
/// comparison in Swift, so a tree Bloom parsed is parenthesised by Swift's table.
fn swift_precedence(op: BinaryOp) -> (u8, bool) {
    match op {
        BinaryOp::Shl | BinaryOp::Shr => (9, false),
        BinaryOp::Mul | BinaryOp::Div | BinaryOp::Rem | BinaryOp::BitAnd | BinaryOp::WrapMul => (8, false),
        BinaryOp::Add
        | BinaryOp::Sub
        | BinaryOp::BitOr
        | BinaryOp::BitXor
        | BinaryOp::WrapAdd
        | BinaryOp::WrapSub => (7, false),
        BinaryOp::Default => (5, true),
        // `RangeFormationPrecedence`: below `+`, above `??`.
        BinaryOp::HalfOpen | BinaryOp::Closed => (6, false),
        BinaryOp::Lt
        | BinaryOp::Le
        | BinaryOp::Gt
        | BinaryOp::Ge
        | BinaryOp::Eq
        | BinaryOp::Ne
        | BinaryOp::Identical
        | BinaryOp::NotIdentical => (4, false),
        BinaryOp::And => (3, false),
        BinaryOp::Or => (2, false),
    }
}

fn is_comparison(op: BinaryOp) -> bool {
    matches!(
        op,
        BinaryOp::Lt
            | BinaryOp::Le
            | BinaryOp::Gt
            | BinaryOp::Ge
            | BinaryOp::Eq
            | BinaryOp::Ne
            | BinaryOp::Identical
            | BinaryOp::NotIdentical
    )
}

/// The members of a list or a string that Swift answers with a slice (`ArraySlice`,
/// `Substring`), where Bloom's answer is the list or string itself.
const SLICING: &[&str] = &["prefix", "suffix", "dropFirst", "dropLast"];

/// The result type of a function type as the checker writes it (`(Post) -> Void`).
fn fn_result(ty: &str) -> Option<&str> {
    let bytes = ty.as_bytes();
    let mut depth = 0i32;
    let mut at = None;
    for i in 0..bytes.len() {
        match bytes[i] {
            b'(' | b'[' | b'<' => depth += 1,
            b')' | b']' => depth -= 1,
            b'>' if i > 0 && bytes[i - 1] == b'-' && depth == 0 => at = Some(i + 1),
            b'>' if !(i > 0 && bytes[i - 1] == b'-') => depth -= 1,
            _ => {}
        }
    }
    at.map(|i| ty[i..].trim())
}

/// Whether the call is not a struct's memberwise `init` (a struct with its own `init`, or not a construction at all).
fn own_init_or_none(em: &Emitter<'_>, e: &Expr) -> bool {
    let ExprKind::Call(call) = &e.kind else { return true };
    let ExprKind::Name(n) = &call.callee.kind else { return true };
    match em.file.checked.types.get(&e.id) {
        Some(bloom_lang::backend::Ty::Adt(def, _)) => {
            em.file.checked.defs.get(*def).is_none_or(|d| d.own_init || d.class.is_some() || d.name != *n)
        }
        _ => true,
    }
}

impl Emitter<'_> {
    /// An expression in a place that takes Swift's `if`/`switch` expressions (a `let`'s
    /// value, a `return`, an assignment): written as one when each branch is a single
    /// expression, else as a closure called at once.
    pub(crate) fn expr_value(&mut self, e: &Expr, indent: usize) -> String {
        match &e.kind {
            ExprKind::If(i) if matches!(i.cond, Cond::Expr(_)) && self.simple_if(i) => self.expr(e),
            ExprKind::If(_) | ExprKind::Match(_) => self.immediate(e, indent),
            _ => self.expr(e),
        }
    }

    fn simple_if(&self, i: &IfExpr) -> bool {
        let single = |b: &Block| matches!(b.stmts.as_slice(), [Stmt { kind: StmtKind::Expr(x), .. }] if !matches!(x.kind, ExprKind::If(_) | ExprKind::Match(_)));
        single(&i.then)
            && match i.otherwise.as_deref() {
                Some(Else::Block(b)) => single(b),
                Some(Else::If(x)) => {
                    matches!(&x.kind, ExprKind::If(inner) if matches!(inner.cond, Cond::Expr(_)) && self.simple_if(inner))
                }
                None => false,
            }
    }

    /// `{ () -> T in switch x { case .a: return 1 … } }()`: a branching value anywhere.
    fn immediate(&mut self, e: &Expr, indent: usize) -> String {
        let ret = self.type_at(e.span).map(|t| self.swift_type_text(t));
        let stmt = Stmt { kind: StmtKind::Expr(e.clone()), span: e.span };
        let body = self.stmt(&stmt, indent + 1, Mode::Value);
        let head = ret.map(|t| format!(" () -> {t} in")).unwrap_or_default();
        format!("{{{head}\n{body}{}}}()", pad(indent))
    }

    /// A type as the checker writes it, in Swift.
    pub(crate) fn swift_type_text(&self, t: &str) -> String {
        let text = t.strip_prefix("async ").unwrap_or(t);
        // The checker writes `JSONValue` (`typealias JSONValue = Foreign<"unknown">`) as what it aliases: Swift's is the runtime's.
        let text = text.replace("Foreign(unknown)", "JSONValue");
        super::LANGUAGE_RENAMES.iter().fold(text, |out, (from, to)| crate::replace_ident(&out, from, to))
    }

    pub(crate) fn expr(&mut self, e: &Expr) -> String {
        match &e.kind {
            ExprKind::Int(n) => n.to_string(),
            ExprKind::Float(f) => {
                let s = f.to_string();
                if s.contains('.') || s.contains('e') || s.contains("inf") || s.contains("NaN") {
                    s
                } else {
                    format!("{s}.0")
                }
            }
            ExprKind::Bool(b) => b.to_string(),
            ExprKind::None => "nil".into(),
            ExprKind::Unit => "()".into(),
            ExprKind::Str { parts, .. } => self.string(parts),
            ExprKind::Name(n) => {
                let text = match value_rename(n) {
                    Some(s) => s,
                    None if n.starts_with('$') => n.clone(),
                    None => kw(n),
                };
                // A class's own member named alone (`client()` in a closure of one of its methods): Swift wants `self.` written
                // in a closure that may outlive the call, and it says the same everywhere.
                let text = if self.class_members.contains(n.as_str())
                    && !self.file.checked.names.contains_key(&e.id)
                {
                    format!("self.{text}")
                } else {
                    text
                };
                if self.narrowed(e) { format!("{text}!") } else { text }
            }
            ExprKind::ImplicitMember(name) => format!(".{}", kw(&name.name)),
            ExprKind::Binding(path) => {
                let mut projected = String::from("$");
                for (index, part) in path.iter().enumerate() {
                    if index == 0 {
                        projected.push_str(&part.name);
                    } else {
                        projected.push('.');
                        projected.push_str(&kw(&part.name));
                    }
                }
                projected
            }
            ExprKind::KeyPath { root, path, chained } => {
                let root = root.as_ref().map(|r| r.name.clone()).unwrap_or_default();
                let path: String = path
                    .iter()
                    .enumerate()
                    .map(|(index, i)| {
                        format!(
                            "{}.{}",
                            if chained.get(index) == Some(&true) { "?" } else { "" },
                            kw(&i.name)
                        )
                    })
                    .collect();
                format!("\\{root}{path}")
            }
            // The parser stores the full collection type in the single argument of `[T]()` and `[K: V]()`.
            ExprKind::TypeApply { name, args } if name.name == "[]" && args.len() == 1 => self.ty(&args[0]),
            ExprKind::TypeApply { name, args } => {
                let args: Vec<String> = args.iter().map(|a| self.ty(a)).collect();
                renamed_type(&name.name, &args)
                    .unwrap_or_else(|| format!("{}<{}>", kw(&name.name), args.join(", ")))
            }
            ExprKind::Paren(inner) => format!("({})", self.expr(inner)),
            ExprKind::Tuple(items, labels) => {
                let items: Vec<String> = items
                    .iter()
                    .enumerate()
                    .map(|(i, item)| labelled(labels.get(i), self.expr(item)))
                    .collect();
                format!("({})", items.join(", "))
            }
            ExprKind::KeyPathIndex(base, key) => {
                format!("{}[keyPath: {}]", self.postfix_base(base), self.expr(key))
            }
            ExprKind::InOut(place) => format!("&{}", self.expr(place)),
            ExprKind::PartialRange { lo, hi, closed } => self.range(lo.as_deref(), hi.as_deref(), *closed),
            ExprKind::List(items) => {
                // A list passed where options go (`.buttons([{ label, color }])`): each record in it is one.
                let options = self.options_at == Some(e.span);
                self.list(items, options)
            }
            ExprKind::Spread(inner) => self.expr(inner),
            ExprKind::Map(entries) if entries.is_empty() => "[:]".into(),
            ExprKind::Map(entries) => {
                // Bloom's maps keep insertion order: an `OrderedDictionary`, whatever the context.
                let items: Vec<String> =
                    entries.iter().map(|(k, v)| format!("{}: {}", self.expr(k), self.expr(v))).collect();
                format!("([{}] as OrderedDictionary)", items.join(", "))
            }
            ExprKind::Is(inner, t) => format!("{} is {}", self.operand(inner), self.ty(t)),
            ExprKind::CastAs(inner, t, forced) => {
                let word = if *forced { "as!" } else { "as?" };
                format!("({} {word} {})", self.operand(inner), self.ty(t))
            }
            ExprKind::Record(entries) => self.record(e, entries),
            ExprKind::Unary(op, inner) => {
                let inner = self.operand(inner);
                match op {
                    UnaryOp::Not => format!("!{inner}"),
                    UnaryOp::BitNot => format!("~{inner}"),
                    UnaryOp::Neg => format!("-{inner}"),
                }
            }
            // `header ?? VStack { }`: an optional view (a generic slot) or another view, both erased (their types differ).
            ExprKind::Binary(BinaryOp::Default, a, b)
                if matches!(self.file.checked.types.get(&a.id), Some(bloom_lang::backend::Ty::Option(inner)) if matches!(**inner, bloom_lang::backend::Ty::View(_)))
                    && matches!(
                        self.file.checked.types.get(&b.id),
                        Some(bloom_lang::backend::Ty::View(_))
                    ) =>
            {
                let left = self.expr(a);
                let right = self.view_expr(b, self.indent);
                format!("({left}.map {{ AnyView($0) }} ?? AnyView({right}))")
            }
            ExprKind::Binary(op, a, b) => self.binary(*op, a, b),
            ExprKind::Ternary(c, a, b) => {
                // Two views (`on ? Avatar(…) : Avatar(…).onPress { … }`) are two types in Swift: each erased.
                // Two texts stay texts (a `Text`'s own modifiers keep it one: `[Text]` of runs reads them).
                fn text_of(this: &Emitter, x: &Expr) -> bool {
                    match &x.kind {
                        ExprKind::Paren(inner) => text_of(this, inner),
                        ExprKind::Ternary(_, a, b) => text_of(this, a) && text_of(this, b),
                        _ => {
                            let chain = this.view_chain(x);
                            super::view::constructor(chain.base)
                                .is_some_and(|c| c == "Text" || c == "RawText")
                        }
                    }
                }
                let is_view = |x: &Expr| {
                    matches!(self.file.checked.types.get(&x.id), Some(bloom_lang::backend::Ty::View(_)))
                };
                let views = (is_view(e) || is_view(a) || is_view(b))
                    && !matches!(a.kind, ExprKind::None)
                    && !matches!(b.kind, ExprKind::None)
                    && !(text_of(self, a) && text_of(self, b));
                let c = self.ternary_part(c);
                let (a, b) = if views {
                    let a = self.view_expr(a, self.indent);
                    let b = self.view_expr(b, self.indent);
                    (format!("AnyView({a})"), format!("AnyView({b})"))
                } else {
                    (self.ternary_part(a), self.ternary_part(b))
                };
                format!("{c} ? {a} : {b}")
            }
            ExprKind::Await(inner) => match &inner.kind {
                // Swift writes `try await`, never `await try`.
                ExprKind::Throwing(kind, call) => format!("{} await {}", try_word(*kind), self.expr(call)),
                _ => format!("await {}", self.expr(inner)),
            },
            ExprKind::Try(inner) => {
                self.unsupported(e.span, "`expr?` (0.x early return; write `try`)");
                self.expr(inner)
            }
            ExprKind::Force(inner) => {
                // A name the checker already narrowed present is written forced (`editing!`): one `!` is enough.
                let text = self.postfix_base(inner);
                if text.ends_with('!') { text } else { format!("{text}!") }
            }
            ExprKind::Throwing(kind, inner) => format!("{} {}", try_word(*kind), self.expr(inner)),
            ExprKind::Field(base, field) => {
                let text = self.field(base, field);
                // A member chain read where the checker narrowed it present (`u.name!`).
                if self.file.checked.narrowed_paths.contains(&e.id) { format!("{text}!") } else { text }
            }
            ExprKind::OptField(base, field) if self.chain_is_present(base) => {
                format!("{}.{}", self.postfix_base(base), kw(&field.name))
            }
            ExprKind::OptField(base, field) => format!("{}?.{}", self.postfix_base(base), kw(&field.name)),
            // A `JSONValue`'s member or element, `none` where it has none (a lenient read).
            ExprKind::Index(base, index) | ExprKind::OptIndex(base, index)
                if self.file.checked.json_reads.contains(&e.id) =>
            {
                let chain = self.subscript_chain(e, base);
                format!("{}{chain}.read({})", self.postfix_base(base), self.expr(index))
            }
            ExprKind::Index(base, index) | ExprKind::OptIndex(base, index)
                if self.is_string_slice(e, base) =>
            {
                let receiver = self.postfix_base(base);
                let chain = self.subscript_chain(e, base);
                let args = self.string_slice_args(index);
                format!("{receiver}{chain}.slice({args})")
            }
            ExprKind::Index(base, index) | ExprKind::OptIndex(base, index) => {
                let chain = self.subscript_chain(e, base);
                format!("{}{chain}[{}]", self.postfix_base(base), self.expr(index))
            }
            // `Array.encode(items, codec)` or `Array.encode(items) { item in … }`: the array's type written out (`[String].encode(…)`),
            // so Swift never infers `Element` (it cannot: "generic parameter 'Element' could not be inferred"). The trailing closure is
            // the codec, handed as the second argument.
            ExprKind::Call(call)
                if matches!(&call.callee.kind, ExprKind::Field(base, f) if f.name == "encode"
                    && matches!(&base.kind, ExprKind::Name(n) if n == "Array"))
                    && (call.args.len() == 2 || (call.args.len() == 1 && call.trailing.is_some()))
                    && self
                        .type_at(call.args[0].value.span)
                        .is_some_and(|t| t.starts_with('[') && t.ends_with(']') && !t.contains(':')) =>
            {
                let t = self.swift_type_text(self.type_at(call.args[0].value.span).unwrap_or_default());
                let args = self.args(call);
                match &call.trailing {
                    Some(codec) => {
                        let codec = self.closure(codec, e.span, self.indent);
                        format!("{t}.encode({args}, {codec})")
                    }
                    None => format!("{t}.encode({args})"),
                }
            }
            // `T.encode(v)` (a derived codec): Swift also sees the curried `encode(to:)` of `T`; the result's type picks the static one.
            // Only a codec's (its result a `JSONValue`): `QRCode.encode(text)` is a QR code's own, of another type.
            ExprKind::Call(call)
                if matches!(&call.callee.kind, ExprKind::Field(base, f) if f.name == "encode"
                    && matches!(&base.kind, ExprKind::Name(n) if n.chars().next().is_some_and(char::is_uppercase)))
                    && call.args.len() == 1
                    && matches!(self.file.checked.types.get(&e.id), Some(bloom_lang::backend::Ty::Foreign(t)) if &**t == "unknown") =>
            {
                format!("({} as JSONValue)", self.call(e, call))
            }
            // `.frame(height: .window(0.75))`: that share of the window's height (`Tokens.Length.window`).
            ExprKind::Call(call) if self.file.checked.window_lengths.contains(&e.id) => {
                format!("Tokens.Length.window(Double({}))", self.expr(&call.args[0].value))
            }
            ExprKind::Call(call) => self.call(e, call),
            ExprKind::Closure(c) => self.closure(c, e.span, self.indent),
            ExprKind::If(i) => {
                if self.simple_if(i) && matches!(i.cond, Cond::Expr(_)) {
                    // `c ? a : b`, which every position takes.
                    let cond = self.cond(&i.cond);
                    let then = self.branch_value(&i.then);
                    let otherwise = match i.otherwise.as_deref() {
                        Some(Else::Block(b)) => self.branch_value(b),
                        Some(Else::If(x)) => format!("({})", self.expr(x)),
                        None => "()".into(),
                    };
                    format!("({cond} ? {then} : {otherwise})")
                } else {
                    self.immediate(e, self.indent)
                }
            }
            ExprKind::Match(_) => self.immediate(e, self.indent),
            ExprKind::Task(block) => {
                let at = self.indent;
                let was = std::mem::replace(&mut self.in_task, true);
                let body = self.block(&block.stmts, at + 1, Mode::Unit);
                self.in_task = was;
                format!("Task {{\n{body}{}}}", pad(at))
            }
            ExprKind::Error => self.unsupported(e.span, "an unreadable expression"),
        }
    }

    // Bloom still accepts optional chaining where the checker has proved
    // presence. Swift receives an unwrapped value here (e.g. tool.result!).
    fn chain_is_present(&self, base: &Expr) -> bool {
        use bloom_lang::backend::Ty;
        self.file.checked.narrowed_paths.contains(&base.id)
            || (matches!(base.kind, ExprKind::Name(_))
                && self
                    .file
                    .checked
                    .types
                    .get(&base.id)
                    .is_some_and(|t| !matches!(t, Ty::Option(_) | Ty::Unknown)))
    }

    fn subscript_chain(&self, e: &Expr, base: &Expr) -> &'static str {
        if matches!(e.kind, ExprKind::OptIndex(..)) && !self.chain_is_present(base) { "?" } else { "" }
    }

    /// Whether `e` reads a local of an optional type where Bloom's flow narrowing made it present
    /// (after `x != none`, in `x == none ? … : x`, past `guard x != none`): Swift narrows only
    /// through `if let`, so the read is `x!`, which the checker proved holds.
    fn narrowed(&self, e: &Expr) -> bool {
        use bloom_lang::backend::{NameRes, Ty};
        let ck = &self.file.checked;
        if ck.assign_targets.contains(&e.id) {
            return false;
        }
        let Some(NameRes::Local(id)) = ck.names.get(&e.id) else { return false };
        let Some(local) = ck.locals.get(*id) else { return false };
        if matches!(local.ty, Ty::Option(_)) {
            return ck
                .types
                .get(&e.id)
                .is_some_and(|t| !matches!(t, Ty::Option(_) | Ty::Unknown | Ty::Var(_) | Ty::Never));
        }
        // The checker narrows by a local of its own: the same name and declaration, present.
        ck.locals[..*id]
            .iter()
            .any(|o| o.name == local.name && o.span == local.span && matches!(o.ty, Ty::Option(_)))
    }

    fn branch_value(&mut self, b: &Block) -> String {
        match b.stmts.as_slice() {
            [Stmt { kind: StmtKind::Expr(x), .. }] => self.ternary_part(x),
            _ => "()".into(),
        }
    }

    fn ternary_part(&mut self, e: &Expr) -> String {
        let text = self.expr(e);
        match &e.kind {
            ExprKind::Ternary(..) | ExprKind::Closure(_) => format!("({text})"),
            ExprKind::Binary(BinaryOp::Default, ..) => format!("({text})"),
            _ => text,
        }
    }

    fn is_string_slice(&self, e: &Expr, base: &Expr) -> bool {
        use bloom_lang::backend::Ty;
        self.file.checked.slices.contains(&e.id)
            && match self.file.checked.types.get(&base.id) {
                Some(Ty::Str | Ty::Strings(_)) => true,
                Some(Ty::Option(inner)) => matches!(inner.as_ref(), Ty::Str | Ty::Strings(_)),
                _ => false,
            }
    }

    /// Bloom's offsets count characters. Pass inline bounds separately so a reversed slice
    /// can return an empty string without first constructing an invalid Swift Range.
    fn string_slice_args(&mut self, index: &Expr) -> String {
        match &index.kind {
            ExprKind::Paren(inner) => self.string_slice_args(inner),
            ExprKind::PartialRange { lo: Some(start), .. } => self.expr(start),
            ExprKind::PartialRange { hi: Some(end), closed, .. } => {
                let end = self.expr(end);
                if *closed { format!("0, through: {end}") } else { format!("0, {end}") }
            }
            ExprKind::Binary(op, start, end) if op.is_range() => {
                let start = self.expr(start);
                let end = self.expr(end);
                if *op == BinaryOp::Closed {
                    format!("{start}, through: {end}")
                } else {
                    format!("{start}, {end}")
                }
            }
            _ => self.expr(index),
        }
    }

    pub(crate) fn range(&mut self, lo: Option<&Expr>, hi: Option<&Expr>, closed: bool) -> String {
        let lower = lo.map(|e| self.operand(e)).unwrap_or_default();
        let upper = hi.map(|e| self.operand(e)).unwrap_or_default();
        format!("{lower}{}{upper}", if closed { "..." } else { "..<" })
    }

    /// An operand of a prefix operator: parenthesised unless it is atomic.
    pub(crate) fn operand(&mut self, e: &Expr) -> String {
        let text = self.expr(e);
        match &e.kind {
            ExprKind::Binary(..)
            | ExprKind::Ternary(..)
            | ExprKind::Await(_)
            | ExprKind::Throwing(..)
            | ExprKind::Is(..) => {
                format!("({text})")
            }
            _ => text,
        }
    }

    /// The base of `.field`, `[i]`, `!`: parenthesised unless it is postfix-safe.
    pub(crate) fn postfix_base(&mut self, e: &Expr) -> String {
        let text = self.expr(e);
        match &e.kind {
            ExprKind::Binary(..)
            | ExprKind::Ternary(..)
            | ExprKind::Unary(..)
            | ExprKind::Await(_)
            | ExprKind::Throwing(..)
            | ExprKind::Is(..)
            | ExprKind::Closure(_) => format!("({text})"),
            ExprKind::Int(n) if *n < 0 => format!("({text})"),
            _ => text,
        }
    }

    fn binary(&mut self, op: BinaryOp, a: &Expr, b: &Expr) -> String {
        // `a || b` of an optional that is not a `Bool`: JS's value `||` (spec 4.7), `a` when it
        // is present and truthy, else `b` (`Bloom.bloomOr`).
        if op == BinaryOp::Or
            && let Some(bloom_lang::backend::Ty::Option(inner)) = self.file.checked.types.get(&a.id)
            && !matches!(**inner, bloom_lang::backend::Ty::Bool)
        {
            return format!("bloomOr({}, {})", self.expr(a), self.expr(b));
        }
        // A nil-coalescing fallback, like a boolean's right side, can suspend. A conditional
        // would need the left side twice, so use the runtime's lazy, single-read overloads.
        if op == BinaryOp::Default && contains_await(b) {
            let prefix = if expression_effect(b, |kind| matches!(kind, ExprKind::Throwing(TryKind::Plain, _)))
            {
                "try "
            } else {
                ""
            };
            return format!("({prefix}await bloomCoalesce({}) {{ {} }})", self.expr(a), self.expr(b));
        }
        // `a || await b`: Swift's `||` and `&&` take their right side as an autoclosure, which cannot await; the same choice as a
        // conditional, which can.
        if matches!(op, BinaryOp::Or | BinaryOp::And) && contains_await(b) {
            let left = self.operand(a);
            let right = self.operand(b);
            return if op == BinaryOp::Or {
                format!("({left} ? true : {right})")
            } else {
                format!("({left} ? {right} : false)")
            };
        }
        let (prec, right) = swift_precedence(op);
        let side = |this: &mut Self, child: &Expr, is_right: bool| -> String {
            let text = this.expr(child);
            let wrap = match &child.kind {
                ExprKind::Binary(cop, ..) => {
                    let (cprec, _) = swift_precedence(*cop);
                    cprec < prec || (cprec == prec && (is_comparison(op) || is_right != right))
                }
                ExprKind::Ternary(..) | ExprKind::Is(..) | ExprKind::CastAs(..) => true,
                ExprKind::Await(_) | ExprKind::Throwing(..) => !is_right || matches!(op, BinaryOp::Default),
                _ => false,
            };
            if wrap { format!("({text})") } else { text }
        };
        let a = side(self, a, false);
        let b = side(self, b, true);
        format!("{a} {} {b}", op.text())
    }

    fn list(&mut self, items: &[Expr], options: bool) -> String {
        if !items.iter().any(|i| matches!(i.kind, ExprKind::Spread(_))) {
            let items: Vec<String> = items
                .iter()
                .map(|i| {
                    if options {
                        self.options_at = Some(i.span);
                    }
                    self.expr(i)
                })
                .collect();
            return format!("[{}]", items.join(", "));
        }
        // `[..a, b, ..c]` → `a + [b] + c`.
        let mut parts: Vec<String> = Vec::new();
        let mut run: Vec<String> = Vec::new();
        for item in items {
            match &item.kind {
                ExprKind::Spread(inner) => {
                    if !run.is_empty() {
                        parts.push(format!("[{}]", run.join(", ")));
                        run.clear();
                    }
                    parts.push(self.postfix_base(inner));
                }
                _ => run.push(self.expr(item)),
            }
        }
        if !run.is_empty() {
            parts.push(format!("[{}]", run.join(", ")));
        }
        format!("({})", parts.join(" + "))
    }

    /// `{ id: "1", likes: 0 }` typed by a struct: its construction.
    fn record(&mut self, e: &Expr, entries: &[RecordEntry]) -> String {
        let ty = self.type_at(e.span).map(|t| t.trim_end_matches('?').to_string());
        match ty {
            Some(t)
                if self.decls.structs.contains_key(&t)
                    && entries.iter().all(|x| matches!(x, RecordEntry::Field { .. })) =>
            {
                let order = self.decls.structs.get(&t).cloned().unwrap_or_default();
                let mut args: Vec<(usize, String)> = entries
                    .iter()
                    .filter_map(|x| match x {
                        RecordEntry::Field { key, value } => {
                            let at = order.iter().position(|p| p.name == key.name).unwrap_or(usize::MAX);
                            Some((at, format!("{}: {}", kw(&key.name), self.expr(value))))
                        }
                        RecordEntry::Spread(_) => None,
                    })
                    .collect();
                args.sort_by_key(|(at, _)| *at);
                format!("{t}({})", args.into_iter().map(|(_, a)| a).collect::<Vec<_>>().join(", "))
            }
            // A choice of a select (`SettingsSelect(title, binding, [{ value, label }, …])`): the runtime's `SettingsChoice`.
            // (any value: an enum's cases, a string)
            Some(t) if is_choice_record(&t) => {
                let mut value = None;
                let mut label = None;
                for entry in entries {
                    if let RecordEntry::Field { key, value: v } = entry {
                        match key.name.as_str() {
                            "value" => value = Some(self.expr(v)),
                            "label" => label = Some(self.expr(v)),
                            _ => {}
                        }
                    }
                }
                match (value, label) {
                    (Some(value), Some(label)) => format!("SettingsChoice(value: {value}, label: {label})"),
                    _ => self.unsupported(e.span, "a spread select choice"),
                }
            }
            // An options record of no declared struct (`AmbientField({ intensity: 1.0 })`, `{ label, onPress }` inside one): the
            // value of the parameter's own options type, built field by field (`.with { o in o.intensity = 1.0 }`), so a field
            // left out keeps its default and the order is the source's. The type is the context's (a BloomUI node's parameter,
            // a `BloomOptions` struct).
            _ => self.options_record(e, entries),
        }
    }

    /// A record literal of no declared struct, as its context's `BloomOptions` value (runtime/ios BloomUI's `Options.swift`):
    /// `.with { o in o.field = value }`. A view in a field is type-erased (`AnyView`), as is the view a closure field returns;
    /// a spread is the starting value (`.with(base) { … }`).
    fn options_record(&mut self, e: &Expr, entries: &[RecordEntry]) -> String {
        let named = entries.iter().all(|x| match x {
            RecordEntry::Field { key, .. } => {
                key.name.chars().next().is_some_and(|c| c.is_ascii_alphabetic() || c == '_')
                    && key.name.chars().all(|c| c.is_ascii_alphanumeric() || c == '_')
            }
            RecordEntry::Spread(_) => true,
        });
        if self.options_at != Some(e.span) || !named {
            return self.unsupported(e.span, "a record literal not typed by a struct");
        }
        self.options_at = None;
        // The node is this record's, not a record nested in it.
        let node = self.options_node.take();
        self.options_depth += 1;
        let o = format!("o{}", self.options_depth);
        let mut base = None;
        let mut sets = Vec::new();
        for entry in entries {
            match entry {
                RecordEntry::Spread(v) => base = Some(self.expr(v)),
                RecordEntry::Field { key, value } => {
                    self.options_at = Some(value.span);
                    let v = match self.text_slot(node.as_deref(), &key.name, value) {
                        Some(text) => text,
                        None => self.options_value(value),
                    };
                    sets.push(format!("{o}.{} = {v}", kw(&key.name)));
                }
            }
        }
        self.options_depth -= 1;
        let start = base.map(|b| format!("({b})")).unwrap_or_default();
        if sets.is_empty() {
            return match start.as_str() {
                "" => ".with { _ in }".into(),
                _ => format!(".with{start} {{ _ in }}"),
            };
        }
        format!(".with{start} {{ {o} in {} }}", sets.join("; "))
    }

    /// Text given to an options field that holds a view (`SubscriptionPlans`' `terms`, a `Child`: text or a view, as the web and
    /// Android take it): drawn as a `Text`, which takes the slot's type style as a view of the app's does.
    fn text_slot(&mut self, node: Option<&str>, key: &str, value: &Expr) -> Option<String> {
        use bloom_lang::backend::Ty;
        if !matches!((node, key), (Some("SubscriptionPlans"), "terms")) {
            return None;
        }
        match self.file.checked.types.get(&value.id) {
            Some(Ty::Str) => Some(format!("AnyView(Text({}))", self.expr(value))),
            Some(Ty::Option(inner)) if matches!(inner.as_ref(), Ty::Str) => {
                Some(format!("({}).map {{ AnyView(Text($0)) }}", self.expr(value)))
            }
            _ => None,
        }
    }

    /// A field's value in an options record: a view erased to `AnyView`, a closure that returns a view returning one.
    fn options_value(&mut self, value: &Expr) -> String {
        use bloom_lang::backend::Ty;
        // A generic slot (`Content?`) must keep its absence when passed to a node's `AnyView?` field.
        if !matches!(value.kind, ExprKind::None)
            && matches!(self.file.checked.types.get(&value.id), Some(Ty::Option(inner)) if matches!(**inner, Ty::View(_)))
        {
            return format!("({}).map {{ AnyView($0) }}", self.expr(value));
        }
        let is_view =
            |t: Option<&str>| t.is_some_and(|t| t == "View" || t.starts_with("View<") || t == "some View");
        if is_view(self.type_at(value.span)) {
            let v = self.expr(value);
            return format!("AnyView({v})");
        }
        if let ExprKind::Closure(c) = &value.kind
            && let Some(Stmt { kind: StmtKind::Expr(last), .. }) = c.body.last()
            && is_view(self.type_at(last.span))
            && !matches!(last.kind, ExprKind::If(_) | ExprKind::Match(_))
        {
            let head: Vec<String> = c.params.iter().map(|q| kw(&q.name.name)).collect();
            let head = if head.is_empty() { String::new() } else { format!(" {} in", head.join(", ")) };
            let mut lines = Vec::new();
            for stmt in &c.body[..c.body.len() - 1] {
                lines.push(self.block(std::slice::from_ref(stmt), 0, Mode::Unit).trim().to_string());
            }
            let v = self.expr(last);
            lines.push(format!("return AnyView({v})"));
            return format!("{{{head} {} }}", lines.join("; "));
        }
        self.expr(value)
    }

    pub(crate) fn string(&mut self, parts: &[StrPart]) -> String {
        let mut out = String::from("\"");
        for part in parts {
            match part {
                StrPart::Text(t) => {
                    for ch in t.chars() {
                        match ch {
                            '"' => out.push_str("\\\""),
                            '\\' => out.push_str("\\\\"),
                            '\n' => out.push_str("\\n"),
                            '\r' => out.push_str("\\r"),
                            '\t' => out.push_str("\\t"),
                            '\0' => out.push_str("\\0"),
                            c if (c as u32) < 0x20 || c as u32 == 0x7f => {
                                let _ = write!(out, "\\u{{{:X}}}", c as u32);
                            }
                            c => out.push(c),
                        }
                    }
                }
                StrPart::Interp(e) => {
                    let _ = write!(out, "\\({})", self.expr(e));
                }
            }
        }
        out.push('"');
        out
    }

    pub(crate) fn receiver_type(&self, e: &Expr) -> Option<String> {
        self.type_at(e.span).map(|t| t.to_string())
    }

    /// `x.field`. A string's `count` is Swift's own: grapheme clusters, as Bloom defines it on
    /// every backend (ADR 0003).
    fn field(&mut self, base: &Expr, field: &Ident) -> String {
        if field.name == "Stop" && matches!(&base.kind, ExprKind::Name(n) if n == "Gradient") {
            return "BloomGradientStop".into();
        }
        let b = self.postfix_base(base);
        format!("{b}.{}", self.member_name(base, &field.name))
    }

    /// A member's Swift name: the standard library's rename (`Calendar.timeZone` is
    /// `deviceTimeZone`) on a value of the type, or on the type itself, else its own.
    fn member_name(&self, base: &Expr, member: &str) -> String {
        let ty = match &base.kind {
            ExprKind::Name(n) if n.chars().next().is_some_and(char::is_uppercase) => Some(n.clone()),
            _ => self.receiver_type(base),
        };
        ty.as_deref()
            .and_then(|t| renamed_member(t, member))
            .map(str::to_string)
            .unwrap_or_else(|| kw(member))
    }

    // A QueryKey is [JSONValue]. Swift converts literals through its literal
    // protocols, but a view's dynamic id or numeric page needs an explicit tag.
    pub(crate) fn query_key(&mut self, value: &Expr) -> String {
        use bloom_lang::backend::Ty;
        let ExprKind::List(parts) = &value.kind else { return self.arg_value(value) };
        let items: Vec<_> = parts
            .iter()
            .map(|part| {
                let text = self.expr(part);
                match self.file.checked.types.get(&part.id) {
                    Some(Ty::Str) => format!(".string({text})"),
                    Some(Ty::Int) => format!(".number(Double({text}))"),
                    Some(Ty::Float) => format!(".number({text})"),
                    Some(Ty::Bool) => format!(".bool({text})"),
                    _ => text,
                }
            })
            .collect();
        format!("[{}]", items.join(", "))
    }

    /// The arguments of a call, labels as written: Bloom's labels are Swift's.
    pub(crate) fn args(&mut self, call: &Call) -> String {
        let doubles = self.double_params(call);
        let items: Vec<String> = call
            .args
            .iter()
            .enumerate()
            .map(|(k, a)| {
                if a.spread {
                    self.unsupported(a.span, "a struct spread argument (`..value`)");
                }
                let key = match &call.callee.kind {
                    ExprKind::Field(base, _) if k == 0 => {
                        self.receiver_type(base).as_deref() == Some("QueryCache")
                    }
                    ExprKind::Name(n) if n == "QuerySpec" => {
                        a.label.as_ref().is_some_and(|l| l.name == "key")
                    }
                    _ => false,
                };
                let value = if key { self.query_key(&a.value) } else { self.arg_value(&a.value) };
                // An `Int` where the parameter is a `Double` (spec 4.2: it widens): Swift converts none but a literal itself.
                let value = if doubles[k]
                    && !matches!(a.value.kind, ExprKind::Int(_))
                    && matches!(self.file.checked.types.get(&a.value.id), Some(bloom_lang::backend::Ty::Int))
                {
                    format!("Double({value})")
                } else {
                    value
                };
                match &a.label {
                    Some(l) => format!("{}: {value}", label(&l.name)),
                    None => value,
                }
            })
            .collect();
        items.join(", ")
    }

    /// For each argument of `call`, whether the parameter it fills is a `Double` (or an optional one): by its label, else the
    /// next parameter by position.
    fn double_params(&self, call: &Call) -> Vec<bool> {
        use bloom_lang::backend::Ty;
        let Some(Ty::Fn(f)) = self.file.checked.types.get(&call.callee.id) else {
            return vec![false; call.args.len()];
        };
        let mut at = 0usize;
        call.args
            .iter()
            .map(|a| {
                let found = match &a.label {
                    Some(l) => {
                        f.params.iter().enumerate().skip(at).find(|(_, p)| p.name.as_deref() == Some(&l.name))
                    }
                    None => f.params.iter().enumerate().skip(at).find(|(_, p)| !p.labelled),
                };
                let Some((i, p)) = found else { return false };
                if !p.rest {
                    at = i + 1;
                }
                match &p.ty {
                    Ty::Float => true,
                    Ty::Option(inner) => matches!(inner.as_ref(), Ty::Float),
                    _ => false,
                }
            })
            .collect()
    }

    /// Whether `e` is a function by name, or a ternary with one (what `fn_reference` makes a closure of).
    pub(crate) fn fn_valued(&self, e: &Expr) -> bool {
        let is_fn = |x: &Expr| {
            matches!(x.kind, ExprKind::Name(_))
                && matches!(self.file.checked.types.get(&x.id), Some(bloom_lang::backend::Ty::Fn(f)) if !f.is_async && !f.throws)
        };
        match &e.kind {
            ExprKind::Ternary(_, a, b) => is_fn(a) || is_fn(b),
            _ => is_fn(e),
        }
    }

    pub(crate) fn arg_value(&mut self, e: &Expr) -> String {
        self.options_at = Some(e.span);
        match &e.kind {
            ExprKind::Closure(c) => self.closure(c, e.span, self.indent),
            ExprKind::Name(_) => self.fn_reference(e).unwrap_or_else(|| self.expr(e)),
            // A type's codec handed on (`Array.encode(languages, String.encode)`): Swift also sees the curried `encode(to:)` of `T`,
            // and with it Xcode 26's checker could not infer the array's `Element` ("generic parameter 'Element' could not be
            // inferred", OxyCore's sign-up in Gemies' iOS build). Its type names the static one.
            ExprKind::Field(base, f)
                if f.name == "encode"
                    && matches!(&base.kind, ExprKind::Name(n) if n.chars().next().is_some_and(char::is_uppercase)
                        && !matches!(n.as_str(), "Array" | "Optional" | "Dictionary" | "Set")) =>
            {
                // A container's codec takes its element's codec too: it stays as written.
                let ExprKind::Name(n) = &base.kind else { unreachable!() };
                let t = self.swift_type_text(n);
                format!("({} as ({t}) -> JSONValue)", self.expr(e))
            }
            // `cond ? loadMore : nil`: the method as a closure too.
            ExprKind::Ternary(c, a, b)
                if matches!(a.kind, ExprKind::Name(_)) || matches!(b.kind, ExprKind::Name(_)) =>
            {
                let branch = |em: &mut Self, x: &Expr| em.fn_reference(x).unwrap_or_else(|| em.expr(x));
                let (c, a, b) = (self.expr(c), branch(self, a), branch(self, b));
                format!("{c} ? {a} : {b}")
            }
            // A view with its modifiers handed to a function (`page(title, FormSkeleton().padding(.lg))`): its modifiers are BloomUI's,
            // as where it is drawn.
            ExprKind::Call(_)
                if matches!(self.file.checked.types.get(&e.id), Some(bloom_lang::backend::Ty::View(_)))
                    && !self.view_chain(e).mods.is_empty() =>
            {
                self.view_expr(e, self.indent)
            }
            _ => self.expr(e),
        }
    }

    /// A main-actor function passed by name (`Telemetry(reader: sessionReader)`, a view's `onMore: loadMore`): a closure calling
    /// it, which takes the caller's isolation, where the bare reference would lose the main actor's.
    fn fn_reference(&mut self, e: &Expr) -> Option<String> {
        let ExprKind::Name(n) = &e.kind else { return None };
        let _ = n;
        match self.file.checked.types.get(&e.id) {
            Some(bloom_lang::backend::Ty::Fn(f)) if !f.is_async && !f.throws => {
                // Its parameters with no default (`openURL`'s completion has one): what a function type it is passed as takes.
                let arity = f.params.iter().filter(|p| !p.optional).count();
                let params: Vec<String> = (0..arity).map(|i| format!("${i}")).collect();
                Some(format!("{{ {}({}) }}", self.expr(e), params.join(", ")))
            }
            _ => None,
        }
    }

    pub(crate) fn trailing(&mut self, call: &Call, span: Span) -> String {
        match call.trailing.as_deref() {
            Some(c) => format!(" {}", self.closure(c, c.span.to(span), self.indent)),
            None => String::new(),
        }
    }

    /// `s.with(field: v)`: Bloom's copy-and-change, the memberwise `init` with the other fields
    /// read from `s` (evaluated once).
    fn with_call(&mut self, call: &Call, def: bloom_lang::backend::DefId) -> Option<String> {
        let ExprKind::Field(base, _) = &call.callee.kind else { return None };
        let name = self.file.checked.defs.get(def)?.name.to_string();
        let fields = self.decls.structs.get(&name)?.clone();
        let path = is_path(base);
        let b = if path { self.postfix_base(base) } else { "base".to_string() };
        let mut args = Vec::new();
        for f in &fields {
            let given = call.args.iter().find(|a| a.label.as_ref().is_some_and(|l| l.name == f.name));
            let value = match given {
                Some(a) => self.arg_value(&a.value),
                None => format!("{b}.{}", kw(&f.name)),
            };
            args.push(format!("{}: {value}", label(&f.name)));
        }
        let made = format!("{}({})", kw(&name), args.join(", "));
        if path {
            Some(made)
        } else {
            let value = self.expr(base);
            Some(format!("{{ let base = {value}; return {made} }}()"))
        }
    }

    fn call(&mut self, e: &Expr, call: &Call) -> String {
        // A node and its modifiers anywhere (`words.map { Text(w).foregroundStyle(.primary) }`):
        // a view, drawn as one (its universal modifiers BloomUI's).
        if matches!(&call.callee.kind, ExprKind::Field(..)) {
            let chain = self.view_chain(e);
            // A view a value holds (`content.glassID(id, scope).onPress { … }` of a `(View) -> View` closure's parameter) is
            // drawn as one too: its modifiers are BloomUI's.
            let held_view = matches!(chain.base.kind, ExprKind::Name(_))
                && matches!(
                    self.file.checked.types.get(&chain.base.id),
                    Some(bloom_lang::backend::Ty::View(_))
                );
            if !chain.mods.is_empty()
                && (super::view::constructor(chain.base).is_some_and(super::nodes::is_node) || held_view)
            {
                return self.view_expr(e, self.indent);
            }
        }
        // A view of the program made where a value goes (`.environment(\.leading, { ShellMain(main: screen) })`): drawn as a view, so
        // its slots are its builders.
        if let ExprKind::Name(n) = &call.callee.kind
            && ((self.decls.views.contains_key(n.as_str()) && self.program_witnesses_slots(n))
                || (call.trailing.is_some()
                    && super::nodes::takes_children(n)
                    && !self.decls.funcs.contains_key(n.as_str())))
        {
            return self.view_expr(e, self.indent);
        }
        if let Some(bloom_lang::backend::CallRes::With(def)) = self.file.checked.calls.get(&e.id)
            && let Some(text) = self.with_call(call, *def)
        {
            return text;
        }
        // `Binding(get: v, set: f)`: SwiftUI's getter is a closure.
        if let ExprKind::Name(n) = &call.callee.kind
            && n == "Binding"
            && call.args.iter().any(|a| a.label.as_ref().is_some_and(|l| l.name == "get"))
        {
            let mut items = Vec::new();
            for a in &call.args {
                let label = a.label.as_ref().map(|l| l.name.as_str()).unwrap_or("");
                let value = self.arg_value(&a.value);
                items.push(if label == "get" {
                    format!("get: {{ {value} }}")
                } else if label == "set" && !matches!(a.value.kind, ExprKind::Closure(_)) {
                    // SwiftUI stores an isolated setter; constructing it in the view keeps
                    // the callback on that actor instead of converting a function reference.
                    format!("set: {{ {value}($0) }}")
                } else {
                    format!("{label}: {value}")
                });
            }
            // Its value's type written out (`Binding<String>(…)`): the setter's parameter is known before the closure is read, which a
            // menu's long builder needs to type-check in time.
            let value_type = call
                .args
                .iter()
                .find(|a| a.label.as_ref().is_some_and(|l| l.name == "get"))
                .and_then(|a| self.type_at(a.value.span))
                .map(|t| self.swift_type_text(t))
                .filter(|t| !t.is_empty() && !t.ends_with('?') && !t.contains('_') && !t.contains("Unknown"));
            return match value_type {
                Some(t) => format!("Binding<{t}>({})", items.join(", ")),
                None => format!("Binding({})", items.join(", ")),
            };
        }
        // `all(a, b)`, `race(a, b)` and `fail(e)`: not lowered on iOS yet, so reported here (`bloom check --platform ios`), never
        // written for swiftc to meet with no function behind it. Concurrent `async let`s do `all`'s work, and a `Result` returned with
        // `err(e)` does `fail`'s.
        if let Some(
            res @ (bloom_lang::backend::CallRes::All
            | bloom_lang::backend::CallRes::Race
            | bloom_lang::backend::CallRes::Fail),
        ) = self.file.checked.calls.get(&e.id)
        {
            let what = match res {
                bloom_lang::backend::CallRes::All => "`all(…)` (wait for `async let`s together)",
                bloom_lang::backend::CallRes::Race => "`race(…)`",
                _ => "`fail(e)` (return `err(e)` from a function that returns a `Result`)",
            };
            return self.unsupported(call.callee.span, what);
        }
        // `navigate("/p/[id]", id: post.id, replace: true)`: a press that goes to the place (the DOM's `$navigate`): BloomUI's
        // `navigateAddress`, the path's `[name]` segments filled from the labelled arguments and the rest the query (`routeHref`), read
        // when it is pressed.
        if let Some(bloom_lang::backend::CallRes::Navigate) = self.file.checked.calls.get(&e.id) {
            let href = call
                .args
                .iter()
                .find(|a| a.label.is_none())
                .map_or_else(|| "\"/\"".to_string(), |a| self.expr(&a.value));
            let mut params = Vec::new();
            let mut replacing = String::new();
            for a in &call.args {
                let Some(label) = &a.label else { continue };
                let value = self.expr(&a.value);
                if label.name == "replace" {
                    replacing = format!(", replacing: {value}");
                } else {
                    params.push(format!("({:?}, {value})", label.name));
                }
            }
            let params = if params.is_empty() { String::new() } else { format!(", [{}]", params.join(", ")) };
            return format!("{{ BloomUI.navigateAddress({href}{params}{replacing}) }}");
        }
        // The standard library's dialogs (`alert(title:)`, `confirm(…)`, `choose(…)`): BloomUI's, by its name, since inside a view
        // SwiftUI's `alert` modifier is the name's first meaning.
        if let ExprKind::Name(n) = &call.callee.kind
            && matches!(n.as_str(), "alert" | "confirm" | "choose")
            && !self.decls.funcs.contains_key(n.as_str())
            && call.args.iter().any(|a| a.label.as_ref().is_some_and(|l| l.name == "title"))
        {
            return format!("BloomUI.{n}({})", self.args(call));
        }
        // `a.compare(b)`: the standard library's `compare(_:locale:)` at its default locale (the device's), written out, as without
        // `locale:` Swift takes Foundation's `compare(_:)`, which answers a `ComparisonResult`, not Bloom's `-1`, `0` or `1`.
        if let ExprKind::Field(base, method) = &call.callee.kind
            && method.name == "compare"
            && !call.optional
            && let [arg] = call.args.as_slice()
            && arg.label.is_none()
            && matches!(
                self.file.checked.types.get(&base.id),
                Some(bloom_lang::backend::Ty::Str | bloom_lang::backend::Ty::Strings(_))
            )
        {
            let b = self.postfix_base(base);
            return format!("{b}.compare({}, locale: \"\")", self.expr(&arg.value));
        }
        let renamed = if call.args.is_empty() && call.trailing.is_none() {
            match &call.callee.kind {
                ExprKind::Name(n) => self.method_renames.get(n.as_str()).cloned(),
                ExprKind::Field(base, method) if matches!(&base.kind, ExprKind::Name(s) if s == "self") => {
                    self.method_renames.get(&method.name).map(|r| format!("self.{r}"))
                }
                _ => None,
            }
        } else {
            None
        };
        let callee = match &call.callee.kind {
            _ if renamed.is_some() => renamed.unwrap_or_default(),
            ExprKind::Field(base, method) => self.field(base, method),
            _ => self.postfix_base(&call.callee),
        };
        let q = if call.optional { "?" } else { "" };
        // Labelled arguments in the order the function or memberwise `init` declares them (Bloom takes them in any order).
        let reordered = match self.file.checked.calls.get(&e.id) {
            Some(bloom_lang::backend::CallRes::Bloom { order, rest })
                if rest.is_empty()
                    && order.iter().flatten().count() == call.args.len()
                    && call.args.iter().all(|a| a.label.is_some() && !a.spread) =>
            {
                let args: Vec<Arg> =
                    order.iter().flatten().filter_map(|i| call.args.get(*i).cloned()).collect();
                Some(Call { args, ..call.clone() })
            }
            // Bloom's `toast(m, …)` and `toast.error(m, …)`: its options in the order BloomUI's `toast` declares them (`Toast.swift`).
            Some(bloom_lang::backend::CallRes::Toast | bloom_lang::backend::CallRes::ToastKind(_))
                if call.args.iter().all(|a| !a.spread) =>
            {
                let mut args = call.args.clone();
                args.sort_by_key(|a| match &a.label {
                    None => 0,
                    Some(label) => {
                        1 + TOAST_OPTIONS.iter().position(|o| *o == label.name).unwrap_or(TOAST_OPTIONS.len())
                    }
                });
                Some(Call { args, ..call.clone() })
            }
            // A struct's memberwise `init`: its fields' order, from the struct the checker resolved.
            _ if !own_init_or_none(self, e) && call.args.iter().all(|a| a.label.is_some() && !a.spread) => {
                match self.file.checked.types.get(&e.id) {
                    Some(bloom_lang::backend::Ty::Adt(def, _)) => {
                        match self.file.checked.defs.get(*def).map(|d| &d.kind) {
                            Some(bloom_lang::backend::DefKind::Struct(fields)) => {
                                let mut args = call.args.clone();
                                args.sort_by_key(|a| {
                                    fields
                                        .iter()
                                        .position(|f| a.label.as_ref().is_some_and(|l| l.name == f.name))
                                        .unwrap_or(usize::MAX)
                                });
                                Some(Call { args, ..call.clone() })
                            }
                            _ => None,
                        }
                    }
                    _ => None,
                }
            }
            _ => None,
        };
        // A view of the program drawn where a value goes (`renderNestedPost: { quote in PostItem(post: …, nested: true, now: now) }`):
        // its props' order, as `view.rs` draws a view's call.
        let reordered = reordered.or_else(|| {
            let ExprKind::Name(name) = &call.callee.kind else { return None };
            let props = self.decls.views.get(name.as_str())?;
            // Every label one of its props (two modules' views may share a name: another's props are not this one's).
            if !call.args.iter().all(|a| {
                !a.spread && a.label.as_ref().is_some_and(|l| props.iter().any(|p| p.name == l.name))
            }) {
                return None;
            }
            let mut args = call.args.clone();
            args.sort_by_key(|a| {
                props
                    .iter()
                    .position(|p| a.label.as_ref().is_some_and(|l| l.name == p.name))
                    .unwrap_or(usize::MAX)
            });
            Some(Call { args, ..call.clone() })
        });
        let args = self.args(reordered.as_ref().unwrap_or(call));
        let trailing = self.trailing(call, e.span);
        let text = if call.parens || call.trailing.is_none() {
            format!("{callee}{q}({args}){trailing}")
        } else if !call.args.is_empty()
            && call.args.iter().all(|a| a.label.is_some() && matches!(a.value.kind, ExprKind::Closure(_)))
        {
            // `row { } label: { "Go" }`: Swift's labelled trailing closures, as written.
            let rest: Vec<String> = call
                .args
                .iter()
                .map(|a| {
                    let value = self.arg_value(&a.value);
                    format!(
                        "{}: {value}",
                        label(&a.label.as_ref().map(|l| l.name.clone()).unwrap_or_default())
                    )
                })
                .collect();
            format!("{callee}{q}{trailing} {}", rest.join(" "))
        } else if call.args.is_empty() {
            format!("{callee}{q}{trailing}")
        } else {
            format!("{callee}{q}({args}){trailing}")
        };
        // `xs.enumerated()` is Bloom's list of pairs, `[(offset: Int, element: T)]` (read `.0` or `.offset`); Swift's is a
        // sequence of them.
        if let ExprKind::Field(base, method) = &call.callee.kind
            && method.name == "enumerated"
            && call.args.is_empty()
            && self.receiver_type(base).is_some_and(|t| t.starts_with('[') && !t.contains(':'))
        {
            return format!("{text}.map {{ (offset: $0.offset, element: $0.element) }}");
        }
        // `xs.prefix(2)` is an `ArraySlice` in Swift, `[T]` in Bloom.
        if let ExprKind::Field(base, method) = &call.callee.kind
            && SLICING.contains(&method.name.as_str())
        {
            let ty = self.receiver_type(base).unwrap_or_default();
            if ty.starts_with('[') && !ty.contains(':') {
                return format!("Array({text})");
            }
            if ty == "String" {
                return format!("String({text})");
            }
        }
        text
    }

    /// A closure. Its body returns its last expression when the checker types the closure
    /// as returning a value; one expression is Swift's implicit return already.
    pub(crate) fn closure(&mut self, c: &Closure, span: Span, indent: usize) -> String {
        let shorthand = !c.has_in && c.params.iter().all(|p| p.name.name.starts_with('$'));
        let params: Vec<String> = c
            .params
            .iter()
            .map(|q| match &q.ty {
                Some(t) => format!("{}: {}", kw(&q.name.name), self.ty(t)),
                None => kw(&q.name.name),
            })
            .collect();
        let typed = c.params.iter().any(|q| q.ty.is_some());
        let head = if shorthand || params.is_empty() {
            String::new()
        } else if c.tuple || typed {
            format!(" ({}) in", params.join(", "))
        } else {
            format!(" {} in", params.join(", "))
        };
        let returns = self
            .type_at(c.span)
            .or_else(|| self.type_at(span))
            .and_then(fn_result)
            .map(|r| !matches!(r, "Unit" | "Void" | "()" | "Never"));
        if let [Stmt { kind: StmtKind::Expr(x), .. }] = c.body.as_slice()
            && !matches!(x.kind, ExprKind::If(_) | ExprKind::Match(_) | ExprKind::Task(_))
        {
            return format!("{{{head} {} }}", self.expr(x));
        }
        // A closure whose type the checker left open (`ids.map { id in let user = …; Face(id: id, …) }`): its value is its last
        // expression when that makes a value (a type's construction, a literal), as Bloom reads it.
        let returns = returns.or_else(|| match c.body.last().map(|st| &st.kind) {
            Some(StmtKind::Expr(x)) => {
                let valued = !matches!(
                    self.file.checked.types.get(&x.id),
                    None | Some(bloom_lang::backend::Ty::Unit | bloom_lang::backend::Ty::Never | bloom_lang::backend::Ty::Unknown)
                );
                let constructs = match &x.kind {
                    ExprKind::Call(call) => {
                        matches!(&call.callee.kind, ExprKind::Name(n) if n.starts_with(|ch: char| ch.is_ascii_uppercase()))
                    }
                    ExprKind::Int(_) | ExprKind::Float(_) | ExprKind::Str { .. } | ExprKind::Bool(_) | ExprKind::Name(_) => true,
                    _ => false,
                };
                Some(valued && constructs)
            }
            _ => None,
        });
        let mode = if returns == Some(true) { Mode::Value } else { Mode::Unit };
        let body = self.block(&c.body, indent + 1, mode);
        format!("{{{head}\n{body}{}}}", pad(indent))
    }
}

/// A name or a chain of fields of one (`a.handle`): read again without effects.
fn is_path(e: &Expr) -> bool {
    match &e.kind {
        ExprKind::Name(_) => true,
        ExprKind::Field(b, _) => is_path(b),
        _ => false,
    }
}

fn try_word(kind: TryKind) -> &'static str {
    match kind {
        TryKind::Plain => "try",
        TryKind::Optional => "try?",
        TryKind::Force => "try!",
    }
}

/// Whether a record type is a select's choice: exactly a `value` (of any type) and a `label: String`.
fn is_choice_record(t: &str) -> bool {
    let Some(inner) = t.strip_prefix("{ ").and_then(|t| t.strip_suffix(" }")) else { return false };
    let fields: Vec<&str> = inner.split(", ").collect();
    fields.len() == 2 && fields.iter().any(|f| f.starts_with("value: ")) && fields.contains(&"label: String")
}

/// Whether `e` awaits somewhere outside a closure of its own.
pub(crate) fn contains_await(e: &Expr) -> bool {
    expression_effect(e, |kind| matches!(kind, ExprKind::Await(_)))
}

fn expression_effect(e: &Expr, has: fn(&ExprKind) -> bool) -> bool {
    if has(&e.kind) {
        return true;
    }
    let visit = |child: &Expr| expression_effect(child, has);
    match &e.kind {
        ExprKind::Closure(_) => false,
        ExprKind::Paren(inner)
        | ExprKind::Await(inner)
        | ExprKind::Unary(_, inner)
        | ExprKind::Force(inner)
        | ExprKind::Throwing(_, inner)
        | ExprKind::Field(inner, _)
        | ExprKind::OptField(inner, _) => visit(inner),
        ExprKind::Binary(_, a, b) | ExprKind::Index(a, b) | ExprKind::OptIndex(a, b) => visit(a) || visit(b),
        ExprKind::Ternary(c, a, b) => visit(c) || visit(a) || visit(b),
        ExprKind::Call(call) => visit(&call.callee) || call.args.iter().any(|a| visit(&a.value)),
        ExprKind::List(values) | ExprKind::Tuple(values, _) => values.iter().any(visit),
        _ => false,
    }
}

/// Whether a closure's statements await at their own level (not in a closure or a task of theirs).
pub(crate) fn block_awaits(stmts: &[Stmt]) -> bool {
    stmts.iter().any(|st| match &st.kind {
        StmtKind::Expr(e) => match &e.kind {
            ExprKind::If(i) => {
                block_awaits(&i.then.stmts)
                    || i.otherwise.as_deref().is_some_and(|o| match o {
                        bloom_lang::ast::Else::Block(b) => block_awaits(&b.stmts),
                        bloom_lang::ast::Else::If(e) => {
                            block_awaits(&[Stmt { kind: StmtKind::Expr(e.clone()), ..st.clone() }])
                        }
                    })
            }
            _ => contains_await(e),
        },
        StmtKind::Let(l) => contains_await(&l.value),
        StmtKind::Var(v) => contains_await(&v.value),
        StmtKind::Assign(a) => contains_await(&a.value),
        StmtKind::Return(Some(e)) => contains_await(e),
        _ => false,
    })
}

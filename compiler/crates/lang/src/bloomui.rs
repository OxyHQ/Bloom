//! BloomUI's SwiftUI names (ADR 0002, section 3: `BloomUI`, re-exported by `Bloom`),
//! lowered before checking onto the language's own nodes and modifiers:
//!
//! | Written | Lowered to |
//! |---|---|
//! | `ForEach(xs) { x in … }` (in a builder) | `for x in xs { … }` |
//! | `List(xs) { x in … }` | `ScrollView { VStack { for x in xs { … } } }` |
//! | `Button(action: f) { Label("12", icon: .heart) }` | `Button { Icon(.heart); Text("12") }.style("plain").size("sm").onPress(f)` |
//! | `Button { f() } label: { Label(…) }` | the same |
//! | `Button("Save", action: f)`, `Button("Save") { f() }` | `Button(Text("Save")).onPress(f)` |
//! | `Button(icon: .close, label: "Close")`, `Button(icon: .close)` | `Button(Icon(.close)).iconOnly().tint(.neutral).style(.plain).shape(.circle).size(.compact).label("Close")` (with no label, the glyph's word: `String.common(.close)`) |
//! | `TopToolbar(t)` with no `.backLabel` | `TopToolbar(t).backLabel(String.common(.back))` |
//! | `Label("Likes", icon: .heart)` | `HStack { Icon(.heart); Text("Likes") }.spacing(.xs)` |
//! | `Toggle("Likes", isOn: $on)` | `HStack { Text("Likes"); Spacer(); Toggle($on).label("Likes") }` |
//! | `Toggle("Likes", isOn: $on).description(d)` | the same, its title `VStack { Text("Likes"); Text(d).foreground(.muted).font(.body2) }.align(.leading)` |
//! | `Text(date, format: .relative)` | `Text(date.formatted(.relative))` |
//! | `ProgressView()` | `Loading()` |
//! | `VStack(spacing: .sm) { … }`, `HStack(alignment: .center, spacing: .xs) { … }` | `VStack { … }.spacing(.sm)`, `HStack { … }.align(.center).spacing(.xs)` |
//! | `.foregroundStyle(x)`, `.lineLimit(n)` | `.foreground(x)`, `.lines(n)` |
//! | `.rotationEffect(.degrees(a), anchor: .top)`, `.radians(r)` | `.rotation(a).anchor(.top)` (degrees; a token when written out as one) |
//! | `.rotation3DEffect(.degrees(a), axis: (x: 0, y: 1, z: 0), anchor: .top, perspective: p)` | `.rotation3DEffect(a, (x: 0, y: 1, z: 0), p).anchor(.top)` (degrees) |
//! | `Toast.show("Saved")` | `toast("Saved")` |
//! | `.refreshable { await f() }` | `.refreshable(refreshAction($__refreshing0) { await f() })`, with `@State private var __refreshing0 = false` |
//!
//! Only package files (2.0) are lowered; a name the file declares itself is left alone.

use std::collections::BTreeSet;
use std::sync::atomic::{AtomicU32, Ordering};

use crate::ast::*;
use crate::diagnostic::Diagnostic;

static NEXT_ID: AtomicU32 = AtomicU32::new(3_900_000_000);

/// A SwiftUI form as written, which the lowering rewrote onto the language's own (the table
/// above): keyed by the written call's id in the parser's tree (`backend::native_tree`'s
/// `file`), so a native backend draws the form itself. The arguments and closures it took are
/// the checker's still (the rewrite keeps their ids), so each is typed.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct UiForm {
    /// The written name: a node (`List`, `ForEach`, `Label`, `Toggle`, `Button`, `VStack`,
    /// `Text`, `ProgressView`, `Toast`), a modifier (`.lineLimit`, `.foregroundStyle`,
    /// `.refreshable`), or `icon` for an icon member (`.heart`).
    pub written: String,
    /// An icon's glyph component (`GlyphMetaHeartpano`), a renamed modifier's name (`lines`), a
    /// `.refreshable`'s added state (`__refreshing0`, a state no source declares).
    pub detail: Option<String>,
}

fn fresh(span: Span) -> Span {
    crate::codable::synthetic(span)
}

fn expr(kind: ExprKind, span: Span) -> Expr {
    Expr { id: ExprId(NEXT_ID.fetch_add(1, Ordering::Relaxed)), kind, span: fresh(span) }
}

fn ident(name: &str, span: Span) -> Ident {
    Ident { name: name.into(), span: fresh(span) }
}

fn arg(value: Expr) -> Arg {
    let span = value.span;
    Arg { label: None, spread: false, value, span }
}

fn str_lit(text: &str, span: Span) -> Expr {
    expr(ExprKind::Str { parts: vec![StrPart::Text(text.into())], raw: false }, span)
}

fn call(callee: Expr, args: Vec<Arg>, trailing: Option<Closure>, span: Span) -> Expr {
    let parens = !args.is_empty() || trailing.is_none();
    expr(
        ExprKind::Call(Call {
            callee: Box::new(callee),
            args,
            parens,
            trailing: trailing.map(Box::new),
            optional: false,
        }),
        span,
    )
}

fn node(name: &str, args: Vec<Arg>, children: Option<Vec<Stmt>>, span: Span) -> Expr {
    let trailing = children.map(|body| Closure {
        ret: None,
        params: Vec::new(),
        has_in: false,
        tuple: false,
        operator: None,
        body,
        span: fresh(span),
    });
    call(expr(ExprKind::Name(name.into()), span), args, trailing, span)
}

/// `object.name(args…)` (a modifier), or with `trailing` as its closure.
fn modifier(object: Expr, name: &str, args: Vec<Arg>, trailing: Option<Closure>) -> Expr {
    let span = object.span;
    let callee = expr(ExprKind::Field(Box::new(object), ident(name, span)), span);
    call(callee, args, trailing, span)
}

/// The rotation tokens by their degrees (`spec.scales.rotation`): a turn written out that is one is
/// the token, as `.rotation(.quarter)` writes it.
const ROTATION_TOKENS: &[(f64, &str)] = &[(0.0, "none"), (45.0, "45"), (90.0, "quarter"), (180.0, "half")];

/// An `Angle` as written (`.degrees(x)`, `.radians(x)` or `.zero`, with or without `Angle.`) in
/// degrees: radians are degrees times 180/π. With `tokens`, degrees written out that are a rotation
/// token are the token (`.degrees(45)` is `"45"`, `.zero` is `"none"`), as `.rotation` takes them;
/// without, they stay the number. `None` when it is not one of SwiftUI's angles.
fn angle_degrees(angle: &Expr, tokens: bool) -> Option<Expr> {
    let span = angle.span;
    let unit = |callee: &Expr| -> Option<String> {
        match &callee.kind {
            ExprKind::ImplicitMember(m) => Some(m.name.clone()),
            ExprKind::Field(object, m) if matches!(&object.kind, ExprKind::Name(n) if n == "Angle") => {
                Some(m.name.clone())
            }
            _ => None,
        }
    };
    Some(match &angle.kind {
        ExprKind::Call(call)
            if call.trailing.is_none()
                && let [value] = call.args.as_slice()
                && value.label.is_none()
                && let Some(unit) = unit(&call.callee)
                && (unit == "degrees" || unit == "radians") =>
        {
            let value = value.value.clone();
            let written = match &value.kind {
                ExprKind::Int(n) => Some(*n as f64),
                ExprKind::Float(f) => Some(*f),
                _ => None,
            };
            match (unit.as_str(), written) {
                ("degrees", Some(d)) if tokens => match ROTATION_TOKENS.iter().find(|(at, _)| *at == d) {
                    Some((_, token)) => str_lit(token, span),
                    None => value,
                },
                ("degrees", _) => value,
                _ => {
                    let factor = expr(ExprKind::Float(180.0 / std::f64::consts::PI), span);
                    expr(ExprKind::Binary(BinaryOp::Mul, Box::new(value), Box::new(factor)), span)
                }
            }
        }
        _ if unit(angle).as_deref() == Some("zero") => {
            if tokens {
                str_lit("none", span)
            } else {
                expr(ExprKind::Int(0), span)
            }
        }
        _ => return None,
    })
}

/// `.rotationEffect(angle)` / `.rotationEffect(angle, anchor: a)` rewritten in place as
/// `.rotation(degrees)`: `Some(anchor)` when it is SwiftUI's form, `None` (left as written, so the
/// checker names it) when it is not. The angle is [`angle_degrees`]'s, a token when it is one.
fn rotation_effect(c: &mut Call) -> Option<Option<Expr>> {
    if c.trailing.is_some() || c.args.is_empty() || c.args.len() > 2 || c.args[0].label.is_some() {
        return None;
    }
    if c.args.get(1).is_some_and(|a| !a.label.as_ref().is_some_and(|l| l.name == "anchor")) {
        return None;
    }
    let degrees = angle_degrees(&c.args[0].value, true)?;
    let anchor = (c.args.len() == 2).then(|| c.args.pop().expect("two").value);
    c.args[0].value = degrees;
    if let ExprKind::Field(_, member) = &mut c.callee.kind {
        member.name = "rotation".into();
    }
    Some(anchor)
}

/// `.rotation3DEffect(angle, axis: (x: 0, y: 1, z: 0), anchor: a, perspective: p)` (SwiftUI's, `anchor:` and
/// `perspective:` each optional, in that order) rewritten in place as the spec's `.rotation3DEffect(degrees, axis,
/// perspective)`: `Some(anchor)` when it is that form, `None` (left as written, so the checker names it) when it is not.
/// The angle is [`angle_degrees`]'s, in degrees (no token: a turn in depth has none); the axis is the labelled tuple as
/// written; the perspective, the eye's distance from the view in points, is left out when it is.
fn rotation_3d_effect(c: &mut Call) -> Option<Option<Expr>> {
    let labelled = |a: &Arg, name: &str| a.label.as_ref().is_some_and(|l| l.name == name);
    if c.trailing.is_some() || c.args.len() < 2 || c.args[0].label.is_some() || !labelled(&c.args[1], "axis")
    {
        return None;
    }
    let rest = &c.args[2..];
    let (anchor_at, perspective_at) = match rest {
        [] => (None, None),
        [a] if labelled(a, "anchor") => (Some(2), None),
        [p] if labelled(p, "perspective") => (None, Some(2)),
        [a, p] if labelled(a, "anchor") && labelled(p, "perspective") => (Some(2), Some(3)),
        _ => return None,
    };
    let axis = &c.args[1].value;
    if !matches!(&axis.kind, ExprKind::Tuple(values, labels)
        if values.len() == 3 && labels.iter().map(|l| l.name.as_str()).eq(["x", "y", "z"]))
    {
        return None;
    }
    let degrees = angle_degrees(&c.args[0].value, false)?;
    let perspective = perspective_at.map(|at| c.args[at].value.clone());
    let anchor = anchor_at.map(|at| c.args[at].value.clone());
    c.args.truncate(2);
    c.args[0].value = degrees;
    c.args[1].label = None;
    if let Some(p) = perspective {
        c.args.push(arg(p));
    }
    Some(anchor)
}

fn stmt(e: Expr) -> Stmt {
    let span = e.span;
    Stmt { kind: StmtKind::Expr(e), span }
}

fn take_label(args: &mut Vec<Arg>, labels: &[&str]) -> Option<Expr> {
    let at = args.iter().position(|a| a.label.as_ref().is_some_and(|l| labels.contains(&l.name.as_str())))?;
    Some(args.remove(at).value)
}

fn name_of(e: &Expr) -> Option<&str> {
    match &e.kind {
        ExprKind::Name(n) => Some(n),
        _ => None,
    }
}

/// The call a modifier chain starts from (`TopToolbar(t)` of `TopToolbar(t).inPage()`), or `e` itself.
fn chain_root(e: &mut Expr) -> &mut Expr {
    if !matches!(&e.kind, ExprKind::Call(c) if matches!(c.callee.kind, ExprKind::Field(..))) {
        return e;
    }
    let ExprKind::Call(c) = &mut e.kind else { unreachable!("a call, just matched") };
    let ExprKind::Field(object, _) = &mut c.callee.kind else {
        unreachable!("a modifier's callee, just matched")
    };
    chain_root(object)
}

/// The glyphs whose name is one of Bloom's words (`CommonString`): an icon button of one needs no label of its own.
pub fn icon_word(glyph: &str) -> Option<&'static str> {
    Some(match glyph {
        "close" => "close",
        "more" | "more2" | "moreVertical" => "more",
        "share" | "shareForward" | "shareBox" => "share",
        "edit" | "pencil" => "edit",
        "deleteBin" => "delete",
        "add" => "add",
        "search" => "search",
        "fileCopy" => "copy",
        "arrowLeft" => "back",
        "send" | "sendPlane" => "send",
        _ => return None,
    })
}

/// `Button(icon: .close, label: "Close")` or `Button(icon: .close)` as written: the icon, the label, and (with no label) the word
/// of Bloom's that names the glyph. The one Button configured as Bloom's own icon buttons are (ADR 0015); every backend draws it
/// so (the web through this lowering, Kotlin and Swift from the written tree).
pub struct IconButton<'a> {
    pub icon: &'a Expr,
    pub label: Option<&'a Expr>,
    pub word: Option<&'static str>,
}

/// The modifiers an icon button is configured with, each replaced by the same modifier written after it.
pub const ICON_BUTTON_DEFAULTS: [(&str, &str); 4] =
    [("tint", "neutral"), ("style", "plain"), ("shape", "circle"), ("size", "compact")];

/// `call` as an icon button ([`IconButton`]), when it is one: `Button` with a labelled `icon:`, an optional `label:` and nothing else;
/// with no label, a glyph that is one of Bloom's words.
pub fn icon_button(call: &Call) -> Option<IconButton<'_>> {
    if name_of(&call.callee) != Some("Button") || call.trailing.is_some() {
        return None;
    }
    let labelled = |name: &str| {
        call.args.iter().find(|a| a.label.as_ref().is_some_and(|l| l.name == name)).map(|a| &a.value)
    };
    let icon = labelled("icon")?;
    let label = labelled("label");
    if call.args.len() != 1 + usize::from(label.is_some()) {
        return None;
    }
    let word = match &icon.kind {
        ExprKind::ImplicitMember(m) => icon_word(&m.name),
        _ => None,
    };
    if label.is_none() && word.is_none() {
        return None;
    }
    Some(IconButton { icon, label, word })
}

/// The `TopToolbar(…)` a modifier chain starts from, and whether the chain names a `.backLabel`.
pub fn top_toolbar_chain(e: &Expr) -> Option<(&Expr, bool)> {
    let mut named = false;
    let mut at = e;
    while let ExprKind::Call(c) = &at.kind {
        match &c.callee.kind {
            ExprKind::Field(object, member) => {
                named |= member.name == "backLabel";
                at = object;
            }
            _ => break,
        }
    }
    let ExprKind::Call(root) = &at.kind else { return None };
    (name_of(&root.callee) == Some("TopToolbar")).then_some((at, named))
}

/// `Label("12", icon: .heart)`: its text and icon.
/// Whether a `Button`'s one argument is its title (a string, or a value that may be one: a name,
/// a field, a ternary of them), not a node it draws (`Text(t)`, `Icon(.x)`).
fn is_title(e: &Expr) -> bool {
    match &e.kind {
        ExprKind::Str { .. } | ExprKind::Name(_) | ExprKind::Field(..) | ExprKind::OptField(..) => true,
        ExprKind::Paren(inner) => is_title(inner),
        ExprKind::Ternary(_, a, b) => is_title(a) && is_title(b),
        ExprKind::Binary(BinaryOp::Default, a, b) => is_title(a) && is_title(b),
        _ => false,
    }
}

fn label_parts(e: &Expr) -> Option<(Expr, Expr)> {
    let ExprKind::Call(c) = &e.kind else { return None };
    if name_of(&c.callee) != Some("Label") || c.trailing.is_some() {
        return None;
    }
    let mut args = c.args.clone();
    let icon = take_label(&mut args, &["icon", "systemImage"])?;
    let [text] = args.as_slice() else { return None };
    if text.label.is_some() {
        return None;
    }
    Some((text.value.clone(), icon))
}

fn icon_and_text(text: Expr, icon: Expr) -> Vec<Stmt> {
    // (an `Icon(.name)` made here is lowered when the walk reaches it, or by `Label`'s rewrite)
    let span = text.span;
    vec![stmt(node("Icon", vec![arg(icon)], None, span)), stmt(node("Text", vec![arg(text)], None, span))]
}

/// The nodes whose first parameter is an icon component, which take a glyph by name.
pub const ICON_NODES: &[&str] = &["Icon", "IconCircle", "Action", "GroupedSectionIcon"];

/// The modifiers whose first value is an icon component (`.icon(.robot2)`, spec `IconComponent`): the
/// glyph by name, as the nodes of `ICON_NODES` take it.
pub const ICON_MODIFIERS: &[&str] = &["icon", "activeIcon", "trailingIcon", "primaryAction"];

/// Whether `component` (`GlyphMetaHeartpano`) is a glyph of Bloom's icon set (`runtime/icons`).
pub fn icon_exists(component: &str) -> bool {
    crate::icons::ICONS.binary_search(&component).is_ok()
}

/// A glyph's filled form (`GlyphMetaHeartpano` → `GlyphMetaHeartpanoFill`), when the set pairs it with one
/// (`runtime/icons/glyphs.txt`): what a selected tab and an action that is on draw.
pub fn filled_glyph(component: &str) -> Option<String> {
    let fills = crate::icons::FILLS;
    fills.binary_search_by(|(outline, _)| (*outline).cmp(component)).ok().map(|at| fills[at].1.to_string())
}

/// The glyph a name gives, from the set's own table (`runtime/icons/glyphs.txt`): `.heart` → `GlyphMetaHeartpano`, `.heartFill` →
/// `GlyphMetaHeartpanoFill`, `.like` → `GlyphMetaHeartpano` too. A name the set does not have is `Glyph<Name>`, which `icon_exists` refuses.
pub fn icon_component(name: &str) -> String {
    match crate::icons::NAMES.binary_search_by(|(known, _)| (*known).cmp(name)) {
        Ok(at) => crate::icons::NAMES[at].1.to_string(),
        Err(_) => {
            let mut pascal = name.to_string();
            if let Some(first) = pascal.get_mut(0..1) {
                first.make_ascii_uppercase();
            }
            format!("Glyph{pascal}")
        }
    }
}

/// A closure value as a modifier's trailing closure, else its argument.
fn closure_or_arg(value: Expr) -> (Vec<Arg>, Option<Closure>) {
    match value.kind {
        ExprKind::Closure(c) => (Vec::new(), Some(c)),
        _ => (vec![arg(value)], None),
    }
}

/// What `.refreshable { … }` lowers onto (the standard library's).
const REFRESH_ACTION: &str = "refreshAction";

/// The label `Toggle(_:isOn:)` takes its `.description(…)` under while it is lowered.
const DESCRIPTION: &str = "description";

struct Lowering<'a> {
    own: &'a BTreeSet<String>,
    /// Standard library names the lowering introduced (to import).
    names: BTreeSet<String>,
    /// The buttons whose content is a `Label`: an icon and a count, drawn quiet.
    quiet: BTreeSet<ExprId>,
    /// The glyph components `Icon(.name)` named (imported from Bloom's icon set).
    icons: BTreeSet<String>,
    diagnostics: Vec<Diagnostic>,
    /// The states the lowering added to the view being lowered (`.refreshable { … }`'s).
    states: Vec<StateDecl>,
    /// The forms it rewrote, by their written ids.
    forms: Vec<(ExprId, UiForm)>,
    /// The `TopToolbar` calls whose chain was read for its back button's name (`toolbar_back_label`).
    toolbars: BTreeSet<ExprId>,
}

impl Lowering<'_> {
    fn ours(&self, name: &str) -> bool {
        !self.own.contains(name)
    }

    /// `.heart` (or `on ? .likeFill : .like`) as the icon set's glyphs.
    fn glyph(&mut self, value: &Expr) -> Option<Expr> {
        match &value.kind {
            // `.whatsapp.brand` anywhere but `Icon`'s glyph: a control's glyph takes the control's ink.
            ExprKind::Field(base, member)
                if member.name == "brand" && matches!(base.kind, ExprKind::ImplicitMember(_)) =>
            {
                self.diagnostics.push(
                    Diagnostic::error(
                        "B0502",
                        member.span,
                        "a brand's mark in its colour is drawn by `Icon(.whatsapp.brand)`; here the glyph takes the control's ink",
                    )
                    .help(crate::brand_marks::HELP),
                );
                None
            }
            ExprKind::ImplicitMember(name) => {
                let component = icon_component(&name.name);
                if !icon_exists(&component) {
                    self.diagnostics.push(Diagnostic::error(
                        "B0502",
                        name.span,
                        format!("`.{}` is not an icon of Bloom's set (runtime/icons/glyphs.txt)", name.name),
                    ));
                    return None;
                }
                self.icons.insert(component.clone());
                // Each icon member is a form of its own, a ternary's arms too.
                if !self.forms.iter().any(|(id, _)| *id == value.id) {
                    let form = UiForm { written: "icon".into(), detail: Some(component.clone()) };
                    self.forms.push((value.id, form));
                }
                Some(expr(ExprKind::Name(component), value.span))
            }
            ExprKind::Ternary(cond, a, b) => {
                let (a, b) = (self.glyph(a)?, self.glyph(b)?);
                Some(expr(ExprKind::Ternary(cond.clone(), Box::new(a), Box::new(b)), value.span))
            }
            ExprKind::Paren(inner) => self.glyph(inner),
            _ => None,
        }
    }

    /// The name a call is written with: its node's (`List`) or its modifier's (`.lineLimit`).
    fn written_name(e: &Expr) -> Option<String> {
        let ExprKind::Call(c) = &e.kind else { return None };
        match &c.callee.kind {
            ExprKind::Field(_, member) => Some(format!(".{}", member.name)),
            _ => name_of(&c.callee).map(str::to_string),
        }
    }

    /// Rewrites one form, recording it (`forms`) when it changed.
    fn rewrite(&mut self, e: &mut Expr) {
        let id = e.id;
        let written = Self::written_name(e);
        let states = self.states.len();
        self.rewrite_form(e);
        let Some(written) = written else { return };
        let now = Self::written_name(e);
        if e.id != id || now.as_deref() != Some(written.as_str()) || self.states.len() > states {
            let detail = match (self.states.get(states), &now) {
                (Some(state), _) => Some(state.name.name.clone()),
                (None, Some(now)) if now.starts_with('.') && *now != written => {
                    Some(now.trim_start_matches('.').to_string())
                }
                _ => None,
            };
            self.forms.push((id, UiForm { written, detail }));
        }
    }

    fn rewrite_form(&mut self, e: &mut Expr) {
        let span = e.span;
        let ExprKind::Call(c) = &mut e.kind else { return };
        // `Icon(.heart)`, `Action(.close, "Close")`: the icon set's glyph, in the nodes whose
        // first parameter is an icon (R1).
        if let Some(node) = name_of(&c.callee)
            && ICON_NODES.contains(&node)
            && self.ours(node)
            && let Some(first) = c.args.first_mut().filter(|a| a.label.is_none())
            && let Some(glyph) = self.glyph(&first.value)
        {
            // (`glyph` recorded each icon member it read)
            first.value = glyph;
            return;
        }
        // `.icon(.robot2)`, `.trailingIcon(.arrowRight)`: the glyph a modifier takes by its name.
        if matches!(&c.callee.kind, ExprKind::Field(_, member) if ICON_MODIFIERS.contains(&member.name.as_str()))
            && let Some(first) = c.args.first_mut().filter(|a| a.label.is_none())
            && let Some(glyph) = self.glyph(&first.value)
        {
            first.value = glyph;
            return;
        }
        // `.rotationEffect(.degrees(a))`, `.rotationEffect(.radians(r), anchor: .top)` (SwiftUI's):
        // the language's `.rotation` in degrees, and the point it turns about its `.anchor`.
        if matches!(&c.callee.kind, ExprKind::Field(_, member) if member.name == "rotationEffect")
            && let Some(anchor) = rotation_effect(c)
        {
            if let Some(anchor) = anchor {
                let turned = std::mem::replace(e, expr(ExprKind::Unit, span));
                *e = modifier(turned, "anchor", vec![arg(anchor)], None);
            }
            return;
        }
        // `.rotation3DEffect(.degrees(a), axis: (x: 0, y: 1, z: 0), anchor: .leading, perspective: 850)` (SwiftUI's): the
        // spec's `.rotation3DEffect(degrees, axis, perspective)`, and the point it turns about its `.anchor`.
        if matches!(&c.callee.kind, ExprKind::Field(_, member) if member.name == "rotation3DEffect")
            && let Some(anchor) = rotation_3d_effect(c)
        {
            if let Some(anchor) = anchor {
                let turned = std::mem::replace(e, expr(ExprKind::Unit, span));
                *e = modifier(turned, "anchor", vec![arg(anchor)], None);
            }
            return;
        }
        // `.foregroundStyle(x)` / `.lineLimit(n)`: renamed modifiers.
        if let ExprKind::Field(_, member) = &mut c.callee.kind {
            match member.name.as_str() {
                "foregroundStyle" => member.name = "foreground".into(),
                "lineLimit" => member.name = "lines".into(),
                _ => {}
            }
            // `.refreshable { await model.refresh() }`: a refreshing state the pull sets, and the
            // action, which clears it when it ends (`refreshAction`).
            if member.name == "refreshable" {
                let action = match (c.trailing.take(), c.args.as_slice()) {
                    (Some(closure), []) => Some(*closure),
                    (None, [only])
                        if only.label.is_none() && matches!(only.value.kind, ExprKind::Closure(_)) =>
                    {
                        match c.args.remove(0).value.kind {
                            ExprKind::Closure(closure) => Some(closure),
                            _ => None,
                        }
                    }
                    (trailing, _) => {
                        c.trailing = trailing;
                        None
                    }
                };
                if let Some(action) = action {
                    let name = format!("refreshing{}", self.states.len());
                    let name = format!("__{name}");
                    self.states.push(StateDecl {
                        attr: StateAttr::State,
                        attr_span: fresh(span),
                        name: ident(&name, span),
                        ty: None,
                        value: expr(ExprKind::Bool(false), span),
                        span: fresh(span),
                    });
                    let state = expr(ExprKind::Binding(vec![ident(&name, span)]), span);
                    let run = call(
                        expr(ExprKind::Name(REFRESH_ACTION.into()), span),
                        vec![arg(state), arg(expr(ExprKind::Closure(action), span))],
                        None,
                        span,
                    );
                    c.args = vec![arg(run)];
                    c.parens = true;
                    self.names.insert(REFRESH_ACTION.into());
                }
                return;
            }
            // `Toast.show("Saved")`.
            if member.name == "show"
                && let ExprKind::Field(object, _) = &c.callee.kind
                && name_of(object) == Some("Toast")
                && self.ours("Toast")
            {
                let first = c.args.iter().find(|a| a.label.is_none()).cloned();
                if let Some(first) = first {
                    *e = call(expr(ExprKind::Name("toast".into()), span), vec![first], None, span);
                }
            }
            return;
        }
        let Some(name) = name_of(&c.callee).map(str::to_string) else { return };
        if !self.ours(&name) {
            return;
        }
        match name.as_str() {
            "ProgressView" if c.args.is_empty() => *c.callee = expr(ExprKind::Name("Loading".into()), span),
            "Label" => {
                if let Some((text, icon)) = label_parts(e) {
                    let mut stmts = icon_and_text(text, icon);
                    if let StmtKind::Expr(glyph) = &mut stmts[0].kind {
                        self.rewrite(glyph);
                    }
                    let hstack = node("HStack", Vec::new(), Some(stmts), span);
                    *e = modifier(
                        hstack,
                        "spacing",
                        vec![arg(expr(ExprKind::ImplicitMember(ident("xs", span)), span))],
                        None,
                    );
                }
            }
            "Toggle" => {
                // `Toggle(title, isOn: b)` (and its `description:`, from `.description(d)`).
                let labelled = |a: &Arg, name: &str| a.label.as_ref().is_some_and(|l| l.name == name);
                let rest: Vec<&Arg> =
                    c.args.iter().filter(|a| !labelled(a, "isOn") && !labelled(a, DESCRIPTION)).collect();
                if !c.args.iter().any(|a| labelled(a, "isOn")) || rest.len() != 1 || rest[0].label.is_some() {
                    return;
                }
                let (Some(binding), description) =
                    (take_label(&mut c.args, &["isOn"]), take_label(&mut c.args, &[DESCRIPTION]))
                else {
                    return;
                };
                // A settings row: the title, then the switch (labelled with it for assistive tech).
                let title = c.args[0].value.clone();
                let toggle = modifier(
                    node("Toggle", vec![arg(binding)], None, span),
                    "label",
                    vec![arg(title.clone())],
                    None,
                );
                let mut text = node("Text", vec![arg(title)], None, span);
                // `.description(d)`: a quieter line under the title.
                if let Some(detail) = description {
                    let token = |name: &str| arg(expr(ExprKind::ImplicitMember(ident(name, span)), span));
                    let detail = node("Text", vec![arg(detail)], None, span);
                    let detail = modifier(detail, "foreground", vec![token("muted")], None);
                    let detail = modifier(detail, "font", vec![token("body2")], None);
                    let column = node("VStack", Vec::new(), Some(vec![stmt(text), stmt(detail)]), span);
                    text = modifier(column, "align", vec![token("start")], None);
                }
                let spacer = node("Spacer", Vec::new(), None, span);
                *e = node("HStack", Vec::new(), Some(vec![stmt(text), stmt(spacer), stmt(toggle)]), span);
            }
            "Text" => {
                if let Some(format) = take_label(&mut c.args, &["format"])
                    && let [value] = c.args.as_mut_slice()
                {
                    let inner = std::mem::replace(&mut value.value, expr(ExprKind::Unit, span));
                    value.value = modifier(inner, "formatted", vec![arg(format)], None);
                    self.names.insert("Date$formatted".into());
                }
            }
            "VStack" | "HStack" => {
                let alignment = take_label(&mut c.args, &["alignment"]);
                let spacing = take_label(&mut c.args, &["spacing"]);
                if alignment.is_none() && spacing.is_none() {
                    return;
                }
                let mut out = std::mem::replace(e, expr(ExprKind::Unit, span));
                if let Some(a) = alignment {
                    out = modifier(out, "align", vec![arg(a)], None);
                }
                if let Some(s) = spacing {
                    out = modifier(out, "spacing", vec![arg(s)], None);
                }
                *e = out;
            }
            "Button" => {
                // `Button { action } label: { content }`: the first closure acts, `label:` is drawn.
                if let Some(content) = take_label(&mut c.args, &["label"]) {
                    let Some(action) = c.trailing.take() else { return };
                    let ExprKind::Closure(content) = content.kind else { return };
                    c.trailing = Some(Box::new(content));
                    c.args.push(Arg {
                        label: Some(ident("action", span)),
                        spread: false,
                        span,
                        value: expr(ExprKind::Closure(*action), span),
                    });
                    c.parens = true;
                }
                // `Button("Save") { save() }`, `Button(title) { save() }`: a title, the trailing
                // closure its action (SwiftUI's `Button(_:action:)`). A node call first
                // (`Button(Text(t)) { … }`) keeps Bloom's form, the closure its content.
                if c.trailing.is_some()
                    && let [title] = c.args.as_slice()
                    && title.label.is_none()
                    && is_title(&title.value)
                    && let Some(action) = c.trailing.take()
                {
                    c.args.push(Arg {
                        label: Some(ident("action", span)),
                        spread: false,
                        span,
                        value: expr(ExprKind::Closure(*action), span),
                    });
                }
                let Some(action) = take_label(&mut c.args, &["action"]) else { return };
                let quiet = self.quiet.contains(&e.id);
                // `Button("Save", action: f)`: a text label.
                if let [title] = c.args.as_mut_slice()
                    && title.label.is_none()
                    && matches!(title.value.kind, ExprKind::Str { .. })
                {
                    let text = std::mem::replace(&mut title.value, expr(ExprKind::Unit, span));
                    title.value = node("Text", vec![arg(text)], None, span);
                }
                let mut out = std::mem::replace(e, expr(ExprKind::Unit, span));
                if quiet {
                    out = modifier(out, "style", vec![arg(str_lit("plain", span))], None);
                    out = modifier(out, "size", vec![arg(str_lit("sm", span))], None);
                }
                let (args, trailing) = closure_or_arg(action);
                *e = modifier(out, "onPress", args, trailing);
            }
            "List" => {
                // `List(xs) { x in … }`: rows over `xs`, scrolling.
                let Some(closure) = c.trailing.as_deref() else { return };
                if closure.params.len() > 1 || c.args.len() != 1 || c.args[0].label.is_some() {
                    return;
                }
                let items = c.args[0].value.clone();
                let rows = for_each(items, closure.clone(), span);
                let stack = node("VStack", Vec::new(), Some(vec![rows]), span);
                *e = node("ScrollView", Vec::new(), Some(vec![stmt(stack)]), span);
            }
            _ => {}
        }
    }

    /// `Button(…) { Label("12", icon: .heart) }` (or `label: { … }`): its content becomes the
    /// icon and the text, before the `Label` is lowered on its own.
    fn button_content(&mut self, e: &mut Expr) {
        let id = e.id;
        let ExprKind::Call(c) = &mut e.kind else { return };
        if name_of(&c.callee) != Some("Button") || !self.ours("Button") {
            return;
        }
        let bodies =
            c.trailing.iter_mut().map(|t| &mut t.body).chain(c.args.iter_mut().filter_map(|a| {
                match (&a.label, &mut a.value.kind) {
                    (Some(l), ExprKind::Closure(closure)) if l.name == "label" => Some(&mut closure.body),
                    _ => None,
                }
            }));
        for body in bodies {
            if let [Stmt { kind: StmtKind::Expr(only), .. }] = body.as_slice()
                && let Some((text, icon)) = label_parts(only)
            {
                // The written `Label` is taken apart here, before the walk would record it.
                self.forms.push((only.id, UiForm { written: "Label".into(), detail: None }));
                *body = icon_and_text(text, icon);
                self.quiet.insert(id);
            }
        }
    }

    /// `Toggle(title, isOn: b).description(d)`: the description joins the `Toggle` call (as
    /// `description:`), before the walk lowers the `Toggle` into its row.
    fn toggle_description(&mut self, e: &mut Expr) {
        let ExprKind::Call(outer) = &mut e.kind else { return };
        let ExprKind::Field(object, member) = &mut outer.callee.kind else { return };
        if member.name != DESCRIPTION
            || outer.trailing.is_some()
            || outer.args.len() != 1
            || outer.args[0].label.is_some()
        {
            return;
        }
        let ExprKind::Call(toggle) = &mut object.kind else { return };
        if name_of(&toggle.callee) != Some("Toggle")
            || !self.ours("Toggle")
            || !toggle.args.iter().any(|a| a.label.as_ref().is_some_and(|l| l.name == "isOn"))
        {
            return;
        }
        // The written `.description(d)` call folds into the `Toggle`'s `description:`.
        self.forms.push((e.id, UiForm { written: format!(".{DESCRIPTION}"), detail: None }));
        let mut detail = outer.args.remove(0);
        detail.label = Some(ident(DESCRIPTION, detail.span));
        toggle.args.push(detail);
        let inner = std::mem::replace(object.as_mut(), expr(ExprKind::Unit, e.span));
        *e = inner;
    }

    /// `Button(icon: .close, label: "Close")` ([`icon_button`]): the one Button, configured as Bloom's own icon buttons are (ADR 0015:
    /// a text field's clear, a code block's copy): icon-only, neutral, plain, a circle, compact, named by its label, or with none by the
    /// glyph's word in the person's language (`String.common(.close)`). A modifier after it replaces the default it names. Rewritten
    /// before the walk, so the `Icon(.close)` it makes is lowered as a written one is.
    fn icon_button(&mut self, e: &mut Expr) {
        let ExprKind::Call(c) = &mut e.kind else { return };
        if !self.ours("Button") {
            return;
        }
        let Some(form) = icon_button(c) else { return };
        let word = form.word;
        let named = form.label.is_some();
        let span = e.span;
        let Some(icon) = take_label(&mut c.args, &["icon"]) else { return };
        let label = match take_label(&mut c.args, &["label"]) {
            Some(label) if named => label,
            _ => self.common_string(word.unwrap_or("more"), span),
        };
        let mut out = node("Button", vec![arg(node("Icon", vec![arg(icon)], None, span))], None, span);
        out = modifier(out, "iconOnly", Vec::new(), None);
        for (name, value) in ICON_BUTTON_DEFAULTS {
            out = modifier(out, name, vec![arg(str_lit(value, span))], None);
        }
        *e = modifier(out, "label", vec![arg(label)], None);
    }

    /// `String.common(.word)`: one of Bloom's own words (`CommonString`), in the person's language.
    fn common_string(&mut self, word: &str, span: Span) -> Expr {
        self.names.insert("String$$common".into());
        let string = expr(ExprKind::Name("String".into()), span);
        let callee = expr(ExprKind::Field(Box::new(string), ident("common", span)), span);
        call(callee, vec![arg(expr(ExprKind::ImplicitMember(ident(word, span)), span))], None, span)
    }

    /// A `TopToolbar` that names no `.backLabel` gets Bloom's word for it (`String.common(.back)`), so its back button is named in the
    /// person's language on every host without the app writing it. Read at the chain's outermost call (the walk goes outside in).
    fn toolbar_back_label(&mut self, e: &mut Expr) {
        if !self.ours("TopToolbar") {
            return;
        }
        let Some((root, named)) = top_toolbar_chain(e).map(|(root, named)| (root.id, named)) else { return };
        if !self.toolbars.insert(root) || named {
            return;
        }
        // The root, found again mutably, takes the modifier first in its chain.
        let slot = chain_root(e);
        let span = slot.span;
        let label = self.common_string("back", span);
        let root = std::mem::replace(slot, expr(ExprKind::Unit, span));
        *slot = modifier(root, "backLabel", vec![arg(label)], None);
    }

    fn expr(&mut self, e: &mut Expr) {
        self.toolbar_back_label(e);
        self.icon_button(e);
        self.toggle_description(e);
        self.button_content(e);
        match &mut e.kind {
            ExprKind::Call(c) => {
                self.expr(&mut c.callee);
                for a in &mut c.args {
                    self.expr(&mut a.value);
                }
                if let Some(closure) = &mut c.trailing {
                    self.stmts(&mut closure.body);
                }
            }
            ExprKind::Closure(closure) => self.stmts(&mut closure.body),
            ExprKind::Await(x)
            | ExprKind::Try(x)
            | ExprKind::Paren(x)
            | ExprKind::Spread(x)
            | ExprKind::Unary(_, x)
            | ExprKind::Throwing(_, x)
            | ExprKind::Field(x, _)
            | ExprKind::OptField(x, _)
            | ExprKind::Is(x, _)
            | ExprKind::CastAs(x, ..) => self.expr(x),
            ExprKind::PartialRange { lo, hi, .. } => {
                [lo, hi].into_iter().flatten().for_each(|e| self.expr(e))
            }
            ExprKind::Binary(_, a, b) | ExprKind::Index(a, b) | ExprKind::OptIndex(a, b) => {
                self.expr(a);
                self.expr(b);
            }
            ExprKind::Ternary(a, b, c) => {
                self.expr(a);
                self.expr(b);
                self.expr(c);
            }
            ExprKind::List(xs) | ExprKind::Tuple(xs, _) => xs.iter_mut().for_each(|x| self.expr(x)),
            ExprKind::If(i) => {
                for clause in i.cond.clauses_mut() {
                    match clause {
                        Cond::Expr(x) | Cond::Let(_, x) | Cond::Case(_, x) => self.expr(x),
                        Cond::List(_) => {}
                    }
                }
                self.stmts(&mut i.then.stmts);
                match i.otherwise.as_deref_mut() {
                    Some(Else::If(x)) => self.expr(x),
                    Some(Else::Block(b)) => self.stmts(&mut b.stmts),
                    None => {}
                }
            }
            ExprKind::Match(m) => {
                self.expr(&mut m.scrutinee);
                for arm in &mut m.arms {
                    match &mut arm.body {
                        ArmBody::Expr(x) => self.expr(x),
                        ArmBody::Block(b) => self.stmts(&mut b.stmts),
                    }
                }
            }
            ExprKind::Task(b) => self.stmts(&mut b.stmts),
            _ => {}
        }
        self.rewrite(e);
    }

    fn stmts(&mut self, stmts: &mut [Stmt]) {
        for s in stmts {
            // `ForEach(xs) { x in … }` in a builder: a `for`.
            if let StmtKind::Expr(e) = &s.kind
                && let ExprKind::Call(c) = &e.kind
                && name_of(&c.callee) == Some("ForEach")
                && self.ours("ForEach")
                && let Some(closure) = c.trailing.as_deref()
                && let Some(items) = c.args.iter().find(|a| a.label.is_none())
            {
                self.forms.push((e.id, UiForm { written: "ForEach".into(), detail: None }));
                *s = for_each(items.value.clone(), closure.clone(), e.span);
            }
            match &mut s.kind {
                StmtKind::Let(x) => self.expr(&mut x.value),
                StmtKind::Deferred(_) => {}
                StmtKind::Var(x) => self.expr(&mut x.value),
                StmtKind::Assign(x) => self.expr(&mut x.value),
                StmtKind::Return(Some(x)) | StmtKind::Expr(x) | StmtKind::Throw(x) => self.expr(x),
                StmtKind::Return(None) => {}
                StmtKind::Break(_) | StmtKind::Continue(_) | StmtKind::Fallthrough => {}
                StmtKind::Func(func) => self.stmts(&mut func.body.stmts),
                StmtKind::Defer(b) => self.stmts(&mut b.stmts),
                StmtKind::While(w) => {
                    w.cond.exprs_mut().for_each(|e| self.expr(e));
                    self.stmts(&mut w.body.stmts);
                }
                StmtKind::For(f) => {
                    self.expr(&mut f.iter);
                    self.stmts(&mut f.body.stmts);
                }
                StmtKind::Guard(g) => self.stmts(&mut g.otherwise.stmts),
                StmtKind::Do(d) => {
                    self.stmts(&mut d.body.stmts);
                    for catch in &mut d.catches {
                        self.stmts(&mut catch.body.stmts);
                    }
                }
            }
        }
    }
}

/// `for x in items { closure's body }` (`_` when the closure names no parameter): what a builder's
/// `ForEach(items) { x in … }` is, for a backend that reads the tree as it was written.
pub fn for_each(items: Expr, closure: Closure, span: Span) -> Stmt {
    let pattern = match closure.params.first() {
        Some(p) => Pattern { kind: PatternKind::Bind(p.name.clone()), span: p.name.span },
        None => Pattern { kind: PatternKind::Wildcard, span: fresh(span) },
    };
    let body = Block { stmts: closure.body, span: closure.span };
    Stmt {
        kind: StmtKind::For(ForStmt { pattern, case: false, filter: None, iter: items, body, label: None }),
        span,
    }
}

/// Lowers `file`'s BloomUI names in place; returns the standard library names it introduced,
/// and the forms it rewrote by their written ids ([`UiForm`]). An icon not in Bloom's set is
/// reported in `diagnostics`.
pub fn lower(
    file: &mut File,
    diagnostics: &mut Vec<Diagnostic>,
) -> (BTreeSet<String>, Vec<(ExprId, UiForm)>) {
    let own: BTreeSet<String> = file.items.iter().map(|i| i.kind.name().name.clone()).collect();
    let mut lowering = Lowering {
        own: &own,
        names: BTreeSet::new(),
        quiet: BTreeSet::new(),
        icons: BTreeSet::new(),
        diagnostics: Vec::new(),
        states: Vec::new(),
        forms: Vec::new(),
        toolbars: BTreeSet::new(),
    };
    for item in &mut file.items {
        match &mut item.kind {
            ItemKind::Fn(f) => lowering.stmts(&mut f.body.stmts),
            ItemKind::Const(c) => lowering.expr(&mut c.value),
            ItemKind::View(v) => {
                for member in &mut v.members {
                    match member {
                        Member::State(s) => lowering.expr(&mut s.value),
                        Member::Let(l) => lowering.expr(&mut l.value),
                        Member::Fn(f) => lowering.stmts(&mut f.body.stmts),
                        Member::Effect(e) => lowering.stmts(&mut e.body.stmts),
                        Member::Equal(e) => lowering.stmts(&mut e.body.stmts),
                    }
                }
                lowering.stmts(&mut v.body.stmts);
                v.members.extend(lowering.states.drain(..).map(Member::State));
            }
            _ => {}
        }
    }
    for icon in &lowering.icons {
        // A glyph the file already imports from the icon set (`import { GlyphMetaFbCross } from
        // "@oxy.so/bloom/icons/GlyphMetaFbCross"` beside `Icon(.close)`) is that import.
        let source = format!("@oxy.so/bloom/icons/{icon}");
        let written = file.imports.iter().any(|i| {
            i.source == source
                && matches!(&i.kind, ImportKind::Named(specs) if specs.iter().any(|s| s.local().name == *icon))
        });
        if written {
            continue;
        }
        let span = fresh(Span::new(0, 0));
        file.imports.push(Import {
            kind: ImportKind::Named(vec![ImportSpec {
                type_only: false,
                name: ident(icon, span),
                alias: None,
                span,
            }]),
            lazy: false,
            source,
            source_span: span,
            span,
            public: false,
        });
    }
    diagnostics.append(&mut lowering.diagnostics);
    (lowering.names, lowering.forms)
}

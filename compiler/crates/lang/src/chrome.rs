//! B0520–B0529: a screen's chrome is Bloom's toolbar, never one made by hand.
//!
//! A screen declares its top toolbar (`.topToolbar(TopToolbar(title).toolbar { … })`, or `.title(…)`): its title, its items, its
//! presentation and its edge. Bloom draws the rest: Back where the stack has a screen under it, the close of a sheet or a dialog after
//! the toolbar's items, the grabber above it ([the toolbar contract](../../../../docs/toolbar-contract.md), ADR 0018). Each rule here
//! is a shape apps wrote before they moved to that toolbar, which `bloom check` reads in every package's own files (a dependency's are
//! its own check's):
//!
//! - B0520, a Back made by hand: a button whose glyph is a left arrow, a `.onBack` that only does what the router does
//!   (`dismiss()`, `back()`) or hands on a callback, and a view that takes `onBack` from its caller to hand to its toolbar. A left
//!   arrow with its right arrow beside it (a button of the same stack whose glyph is the same arrow turned right) is a step through
//!   a sequence, Previous beside Next (a reel's stories, a table's pages), not Back: Back has no Next.
//! - B0521, a second menu button: the menu glyph (`Icon(.menuLine)`) on a button in more than one view. The app's menu button is one
//!   view, which every toolbar that leads with it uses.
//! - B0522, the menu button on a screen pushed over another: Back and the menu together are two ways out. The menu belongs to the
//!   stack's roots: the tabs of `NavigationStack(root:tabs:)` (or a `_tabs` folder), `app/index`, and a screen that hides its Back
//!   (`.navigationBarBackButtonHidden()`, a destination of the menu). Every other screen of `app/` is pushed, and so is whatever it draws.
//! - B0523, an edge away from its toolbar: `.scrollEdge(…)` on a chain that declares no toolbar (`.topToolbar`, `.title`, or the
//!   `TopToolbar`/`BottomToolbar` node itself). The runtime makes a second, empty toolbar for it and the visible one keeps its default edge.
//! - B0524, a top bar made by hand: a row (`HStack`) holding a close, back or menu glyph button beside a title-sized `Text`.
//! - B0525, a close made by hand: a close glyph button named Close outside a toolbar's items. A sheet's or a dialog's close is the
//!   last control of the toolbar drawn in it.
//! - B0526, a sheet or a dialog that opens with a title row: the first view of what a `BottomSheet`, a `Dialog` or a `.sheet` shows
//!   (through the stacks it opens with and the views it names) is a title `Text`. The title is the toolbar's.
//! - B0527, a spacer box: an empty `ZStack {}` given a size (`.frame`, `.grow`) and nothing to paint or press. Room is the flow's (gap,
//!   padding, Bloom's placement under an overlaid toolbar), never a box's.
//! - B0529, a second line under a tab strip: a box that holds an underline `Tabs` (the default style) and rules its own foot
//!   (`.border(…, .bottom)`), or the view right under the strip ruling its top (`.border(…, .top)`). The strip's baseline is the one line
//!   under a toolbar and its tabs, docked or not (a floating toolbar draws none, joined to a pinned strip or not); a row that draws the rule itself
//!   edge to edge sets `.separator(.none)` on its strip.
//! - B0528, an allow that no longer holds: a file keeps an exception on a line of its own, `// bloom:allow B0527 <why>` (a camera's
//!   controls over its viewfinder, a sidebar slot that is no screen), and the line fails once nothing in the file needs it, or when it
//!   says no why.

use std::collections::{BTreeMap, BTreeSet, HashMap, HashSet, VecDeque};

use crate::analysis::{Node, walk_expr, walk_item, walk_stmt};
use crate::ast::*;
use crate::diagnostic::Diagnostic;

/// The line that keeps an exception in a file: `// bloom:allow B0524 <why>`.
pub const ALLOW_PRAGMA: &str = "// bloom:allow";

/// The rules a file may allow.
const CODES: [&str; 9] = ["B0520", "B0521", "B0522", "B0523", "B0524", "B0525", "B0526", "B0527", "B0529"];

const DOCS: &str = "https://github.com/OxyHQ/Bloom/blob/main/docs/toolbar-contract.md";

/// One of the package's own files.
pub struct Source<'a> {
    /// The path relative to the package's root, `/`-separated (`app/c/[id].bloom`): what says which files are routes.
    pub path: &'a str,
    /// The path as diagnostics show it.
    pub shown: &'a str,
    pub source: &'a str,
}

/// The rules' errors over the package's own files: for each file (by index into `files`) with any, its errors, rendered.
pub fn check(files: &[Source]) -> Vec<(usize, Vec<Diagnostic>)> {
    let parsed: Vec<Option<File>> = files
        .iter()
        .map(|file| {
            let (ast, _, errors) = crate::parser::parse(file.source);
            // A file that does not parse is the checker's to report.
            errors.iter().all(|e| e.severity != crate::diagnostic::Severity::Error).then_some(ast)
        })
        .collect();
    let mut found: Vec<Vec<Diagnostic>> = files.iter().map(|_| Vec::new()).collect();
    for (index, ast) in parsed.iter().enumerate() {
        if let Some(ast) = ast {
            found[index].extend(file_rules(ast));
        }
    }
    let package = PackageView::new(files, &parsed);
    for (index, diagnostic) in package.menus().into_iter().chain(package.sheets()).chain(package.backs()) {
        found[index].push(diagnostic);
    }
    let mut out = Vec::new();
    for (index, mut diagnostics) in found.into_iter().enumerate() {
        diagnostics.extend(allowed(files[index].source));
        let mut stale = Vec::new();
        let kept = filter_allowed(files[index].source, diagnostics, &mut stale);
        let mut all: Vec<Diagnostic> = kept.into_iter().chain(stale).collect();
        if all.is_empty() {
            continue;
        }
        all.sort_by_key(|d| (d.span.start, d.code));
        all.dedup_by(|a, b| a.code == b.code && a.span == b.span && a.message == b.message);
        crate::render_all(&mut all, &mut [], files[index].source, files[index].shown);
        out.push((index, all));
    }
    out
}

// ---- the allow lines -------------------------------------------------------------------------

/// A file's allow lines: each one's span, the codes it names and whether it says why.
fn allow_lines(source: &str) -> Vec<(Span, Vec<&str>, bool)> {
    let mut out = Vec::new();
    let mut offset = 0;
    for line in source.split_inclusive('\n') {
        let trimmed = line.trim_start();
        if let Some(rest) = trimmed.strip_prefix(ALLOW_PRAGMA) {
            let start = offset + (line.len() - trimmed.len());
            let span = Span::new(start as u32, (start + trimmed.trim_end().len()) as u32);
            let mut codes = Vec::new();
            let mut words = rest.split_whitespace().peekable();
            while let Some(word) = words.peek() {
                let word = word.trim_end_matches(',');
                if word.len() == 5 && word.starts_with('B') && word[1..].bytes().all(|b| b.is_ascii_digit()) {
                    codes.push(word);
                    words.next();
                } else {
                    break;
                }
            }
            let why: Vec<&str> = words.collect();
            let says_why = why.join(" ").chars().filter(|c| c.is_alphanumeric()).count() >= 3;
            out.push((span, codes, says_why));
        }
        offset += line.len();
    }
    out
}

/// The allow lines' own errors: a line that names no rule of these or says no why.
fn allowed(source: &str) -> Vec<Diagnostic> {
    let mut out = Vec::new();
    for (span, codes, says_why) in allow_lines(source) {
        let unknown: Vec<&&str> = codes.iter().filter(|c| !CODES.contains(c)).collect();
        if codes.is_empty() || !unknown.is_empty() {
            out.push(
                Diagnostic::error("B0528", span, "this allow names no chrome rule")
                    .label("an allow line names the rules it keeps, B0520 to B0527 and B0529")
                    .help("write `// bloom:allow B0524 <why>`, or remove the line"),
            );
        } else if !says_why {
            out.push(
                Diagnostic::error("B0528", span, "this allow does not say why")
                    .label("an exception says why it stays")
                    .help("write the reason after the codes: `// bloom:allow B0527 the camera's controls over its viewfinder`"),
            );
        }
    }
    out
}

/// `diagnostics` without those an allow line of the file keeps (one that says why); each allow line that keeps nothing goes into
/// `stale`.
fn filter_allowed(
    source: &str,
    diagnostics: Vec<Diagnostic>,
    stale: &mut Vec<Diagnostic>,
) -> Vec<Diagnostic> {
    let lines = allow_lines(source);
    let mut used: HashSet<(u32, &str)> = HashSet::new();
    let kept = diagnostics
        .into_iter()
        .filter(|d| {
            if d.code == "B0528" {
                return true;
            }
            let by = lines.iter().find(|(_, codes, why)| *why && codes.contains(&d.code));
            if let Some((span, _, _)) = by {
                used.insert((span.start, d.code));
                false
            } else {
                true
            }
        })
        .collect();
    for (span, codes, why) in &lines {
        if !why {
            continue;
        }
        for code in codes.iter().filter(|c| CODES.contains(c)) {
            if !used.contains(&(span.start, *code)) {
                stale.push(
                    Diagnostic::error("B0528", *span, format!("nothing in this file is {code} any more"))
                        .label("an allow that keeps nothing")
                        .help(format!(
                            "remove {code} from this line (the line itself once it names no rule)"
                        )),
                );
            }
        }
    }
    kept
}

// ---- reading chains --------------------------------------------------------------------------

/// A chain's base and its modifiers in source order (each its name, its call and the span from its name to its end).
fn peel(e: &Expr) -> (&Expr, Vec<(&Ident, &Call, Span)>) {
    let mut modifiers = Vec::new();
    let mut current = e;
    while let ExprKind::Call(call) = &current.kind {
        let ExprKind::Field(receiver, name) = &call.callee.kind else { break };
        modifiers.push((name, call, Span::new(name.span.start, current.span.end)));
        current = receiver;
    }
    modifiers.reverse();
    (current, modifiers)
}

/// The constructor a chain starts from (`HStack`, `Button`, a view of the app), with its call.
fn base_call(e: &Expr) -> Option<(&str, &Call, &Expr)> {
    let (base, _) = peel(e);
    match &base.kind {
        ExprKind::Call(call) => match &call.callee.kind {
            ExprKind::Name(name) => Some((name.as_str(), call, base)),
            _ => None,
        },
        _ => None,
    }
}

fn has_modifier(e: &Expr, names: &[&str]) -> bool {
    peel(e).1.iter().any(|(name, ..)| names.contains(&name.name.as_str()))
}

fn modifier<'a>(e: &'a Expr, name: &str) -> Option<&'a Call> {
    peel(e).1.into_iter().find(|(n, ..)| n.name == name).map(|(_, call, _)| call)
}

/// The expressions a call holds as its content: its arguments and its trailing closure's statements.
fn contents(call: &Call) -> Vec<&Expr> {
    let mut out: Vec<&Expr> = call.args.iter().map(|a| &a.value).collect();
    if let Some(trailing) = &call.trailing {
        out.extend(trailing.body.iter().filter_map(stmt_expr));
    }
    out
}

fn stmt_expr(stmt: &Stmt) -> Option<&Expr> {
    match &stmt.kind {
        StmtKind::Expr(e) => Some(e),
        _ => None,
    }
}

/// The implicit members an expression names (`.close`, both of `on ? .arrowLeft : .close`).
fn members(e: &Expr) -> Vec<&Ident> {
    let mut out = Vec::new();
    walk_expr(e, &mut |node| {
        if let Node::Expr(Expr { kind: ExprKind::ImplicitMember(id), .. }) = node {
            out.push(id);
        }
    });
    out
}

/// The glyphs of a button whose label is an icon (`Button(Icon(.close))`, `Button { Icon(.close) }`), with their spans.
fn button_glyphs(e: &Expr) -> Vec<&Ident> {
    let Some(("Button", call, _)) = base_call(e) else { return Vec::new() };
    let label = call
        .args
        .iter()
        .find(|a| a.label.is_none())
        .map(|a| &a.value)
        .or_else(|| call.trailing.as_ref().and_then(|t| t.body.first()).and_then(stmt_expr));
    match label.and_then(base_call) {
        Some(("Icon", icon, _)) => icon.args.first().map(|a| members(&a.value)).unwrap_or_default(),
        _ => Vec::new(),
    }
}

fn is_back_glyph(name: &str) -> bool {
    name.starts_with("arrowLeft") && !["Right", "Up", "Down"].iter().any(|w| name.contains(w))
}

/// Every glyph a button draws among its views (`Button(Icon(.arrowLeft), Text("Previous"))`, `Button(Text("Next"), Icon(.arrowRight))`).
fn button_icons(e: &Expr) -> Vec<&Ident> {
    let Some(("Button", call, _)) = base_call(e) else { return Vec::new() };
    let mut out = Vec::new();
    for view in contents(call) {
        if let Some(("Icon", icon, _)) = base_call(view) {
            out.extend(icon.args.first().map(|a| members(&a.value)).unwrap_or_default());
        }
    }
    out
}

/// The buttons that step back through a sequence: each one whose glyph is a left arrow with a button beside it, in the same stack,
/// whose glyph is that arrow turned right (Previous and Next). Their spans.
fn previous_beside_next(file: &File) -> HashSet<(u32, u32)> {
    let mut out = HashSet::new();
    for item in &file.items {
        each_expr(item, &mut |e| {
            let ExprKind::Call(call) = &e.kind else { return };
            let views = contents(call);
            let rights: Vec<String> = views
                .iter()
                .flat_map(|v| button_icons(v))
                .map(|g| g.name.clone())
                .filter(|g| g.starts_with("arrowRight"))
                .collect();
            if rights.is_empty() {
                return;
            }
            for view in views {
                let pairs = button_icons(view).iter().any(|g| {
                    is_back_glyph(&g.name) && rights.contains(&g.name.replacen("arrowLeft", "arrowRight", 1))
                });
                if pairs {
                    out.insert((view.span.start, view.span.end));
                }
            }
        });
    }
    out
}

fn is_menu_glyph(name: &str) -> bool {
    matches!(name, "menuLine" | "menuFill")
}

fn is_close_glyph(name: &str) -> bool {
    matches!(name, "close" | "closeLine" | "closeFill")
}

/// Whether a `Text` chain is set at a title's size (`.font(.headline)`, `.font(.title2)`, `.font(.lg)` and up).
fn title_font(e: &Expr) -> bool {
    let Some(("Text", ..)) = base_call(e) else { return false };
    modifier(e, "font").and_then(|font| font.args.first()).is_some_and(|arg| match &arg.value.kind {
        ExprKind::ImplicitMember(id) => title_size(&id.name),
        ExprKind::Str { parts, .. } => match parts.as_slice() {
            [StrPart::Text(text)] => {
                title_size(text) || text.parse::<u32>().is_ok_and(|n| (18..=40).contains(&n))
            }
            _ => false,
        },
        _ => false,
    })
}

fn title_size(token: &str) -> bool {
    matches!(
        token,
        "headline"
            | "title"
            | "title1"
            | "title2"
            | "title3"
            | "largeTitle"
            | "lg"
            | "xl"
            | "xxl"
            | "2xl"
            | "xxxl"
            | "3xl"
    )
}

/// Whether a title-sized `Text` is set as a heading: bold or semibold, or a heading's role or level. A section's heading at the
/// text's own size is the content's.
fn heading(e: &Expr) -> bool {
    if !title_font(e) {
        return false;
    }
    let weight = modifier(e, "weight").and_then(|w| w.args.first()).is_some_and(|arg| {
        matches!(&arg.value.kind, ExprKind::ImplicitMember(id) if matches!(id.name.as_str(), "bold" | "semibold"))
    });
    let role = modifier(e, "role")
        .and_then(|r| r.args.first())
        .is_some_and(|arg| matches!(&arg.value.kind, ExprKind::ImplicitMember(id) if id.name == "header"));
    weight || role || has_modifier(e, &["headingLevel"])
}

/// Whether an expression names Close: the text `"Close"`, a key ending in `.close`, or a value named `close` (`text.close`).
fn names_close(e: &Expr) -> bool {
    let mut found = false;
    walk_expr(e, &mut |node| {
        let Node::Expr(expr) = node else { return };
        match &expr.kind {
            ExprKind::Str { parts, .. } => {
                for part in parts {
                    if let StrPart::Text(text) = part {
                        let lower = text.trim().to_ascii_lowercase();
                        if lower == "close" || lower.ends_with(".close") {
                            found = true;
                        }
                    }
                }
            }
            ExprKind::Field(_, id) | ExprKind::OptField(_, id) if id.name == "close" => found = true,
            ExprKind::Name(name) if name == "close" => found = true,
            _ => {}
        }
    });
    found
}

/// Every expression of an item, outermost first.
fn each_expr<'a>(item: &'a Item, f: &mut dyn FnMut(&'a Expr)) {
    let mut visit = |node: Node<'a>| {
        if let Node::Expr(e) = node {
            f(e);
        }
    };
    walk_item(item, &mut visit);
    // A 2.0 struct's or class's methods (a view built by a helper of a model).
    if let ItemKind::Struct(StructDecl { surface: Some(surface), .. }) = &item.kind {
        for member in &surface.members {
            if let TypeMemberKind::Func(func) = &member.kind {
                func.body.stmts.iter().for_each(|s| walk_stmt(s, &mut visit));
            }
        }
    }
}

/// The spans of a file's toolbar items: the arguments of `.toolbar`, `.toolbarLeading`, `.toolbarTrailing` and `.bottomToolbar`,
/// and every `TopToolbar(…)`, `BottomToolbar(…)` and `ToolbarGroup(…)`. What sits there is the toolbar's.
fn toolbar_spans(file: &File) -> Vec<Span> {
    let mut spans = Vec::new();
    for item in &file.items {
        each_expr(item, &mut |e| {
            let ExprKind::Call(call) = &e.kind else { return };
            match &call.callee.kind {
                ExprKind::Field(_, name)
                    if matches!(
                        name.name.as_str(),
                        "toolbar" | "toolbarLeading" | "toolbarTrailing" | "bottomToolbar"
                    ) =>
                {
                    spans.extend(call.args.iter().map(|a| a.value.span));
                    spans.extend(call.trailing.as_ref().map(|t| t.span));
                }
                ExprKind::Name(name)
                    if matches!(name.as_str(), "TopToolbar" | "BottomToolbar" | "ToolbarGroup") =>
                {
                    spans.push(e.span)
                }
                _ => {}
            }
        });
    }
    spans
}

fn inside(spans: &[Span], span: Span) -> bool {
    spans.iter().any(|s| s.start <= span.start && span.end <= s.end)
}

/// The contract's section on these checks.
fn docs() -> String {
    format!("{DOCS}#9-what-bloom-check-holds")
}

/// Whether a chain is a `Tabs` strip that draws its own baseline: the underline style (the default, or `.style(.underline)`) without
/// `.separator(.none)`. A style the source does not name (a value) is not counted.
fn baselined_tabs(e: &Expr) -> bool {
    let Some(("Tabs", ..)) = base_call(e) else { return false };
    let named = |call: Option<&Call>, member: &str| {
        call.and_then(|c| c.args.first())
            .is_some_and(|a| matches!(&a.value.kind, ExprKind::ImplicitMember(id) if id.name == member))
    };
    let style = modifier(e, "style");
    (style.is_none() || named(style, "underline")) && !named(modifier(e, "separator"), "none")
}

/// The `.border(…)` of a chain that names `edge` (`.border(.border, .thin, .bottom)`), with its span.
fn border_on(e: &Expr, edge: &str) -> Option<Span> {
    peel(e).1.into_iter().find_map(|(name, call, span)| {
        (name.name == "border"
            && call
                .args
                .iter()
                .any(|a| matches!(&a.value.kind, ExprKind::ImplicitMember(id) if id.name == edge)))
        .then_some(span)
    })
}

/// Whether a call's content (its arguments and its trailing closure, through its `if`s, `for`s and nested stacks) holds a strip that
/// draws its baseline.
fn holds_baselined_tabs(call: &Call) -> bool {
    let mut found = false;
    // A chain is read from its outermost call only: `Tabs(…).style(.underline)` inside `….separator(.none)` is the same strip.
    let mut seen: HashSet<*const Expr> = HashSet::new();
    let mut visit = |node: Node| {
        if let Node::Expr(inner @ Expr { kind: ExprKind::Call(_), .. }) = node
            && seen.insert(peel(inner).0 as *const Expr)
        {
            found |= baselined_tabs(inner);
        }
    };
    for arg in &call.args {
        walk_expr(&arg.value, &mut visit);
    }
    if let Some(trailing) = &call.trailing {
        trailing.body.iter().for_each(|s| walk_stmt(s, &mut visit));
    }
    found
}

fn second_line(span: Span, label: &str) -> Diagnostic {
    Diagnostic::error("B0529", span, "a second line under a tab strip")
        .label(label.to_string())
        .help(
            "remove this border: the strip's baseline is the one line under a toolbar and its tabs, docked or not, and what is around or \
             under the strip draws none. A row that draws the rule itself edge to edge (a card's header) sets `.separator(.none)` on \
             the strip",
        )
        .docs(docs())
}

// ---- one file's rules ------------------------------------------------------------------------

/// B0520's glyph, B0523, B0524, B0525, B0527 and B0529 over one file.
fn file_rules(file: &File) -> Vec<Diagnostic> {
    let mut out = Vec::new();
    let toolbars = toolbar_spans(file);
    let steps = previous_beside_next(file);
    let mut seen: HashSet<*const Expr> = HashSet::new();
    let mut bars: Vec<Span> = Vec::new();
    for item in &file.items {
        each_expr(item, &mut |e| {
            let ExprKind::Call(_) = &e.kind else { return };
            let (base, modifiers) = peel(e);
            // A chain is read once, from its outermost call.
            if !seen.insert(base as *const Expr) {
                return;
            }
            let base_name = base_call(e).map(|(name, ..)| name);
            for (name, _, span) in &modifiers {
                if name.name == "scrollEdge" {
                    let own = matches!(base_name, Some("TopToolbar" | "BottomToolbar"))
                        || modifiers.iter().any(|(n, ..)| {
                            matches!(n.name.as_str(), "topToolbar" | "title" | "navigationTitle")
                        });
                    if !own {
                        out.push(
                            Diagnostic::error("B0523", *span, "this edge is away from its toolbar")
                                .label("no toolbar is declared on this chain")
                                .help(
                                    "move `.scrollEdge(…)` to the chain that declares the toolbar (`.topToolbar(…)`, `.title(…)`) or \
                                     onto the `TopToolbar` itself: on a view with no toolbar the runtime makes a second, empty one, \
                                     and the visible toolbar keeps its default edge",
                                )
                                .docs(docs()),
                        );
                    }
                }
            }
            // B0529: the strip's baseline is the only line under it. A box around the strip that rules its own foot draws a second one
            // (Mention's search band, its tabs and filters, drew the strip's and its own), and so does the view under the strip that
            // rules its top.
            if let Some((_, call, _)) = base_call(e) {
                if let Some(span) = border_on(e, "bottom")
                    && holds_baselined_tabs(call)
                {
                    out.push(second_line(span, "this box holds a tab strip, which draws the line under it"));
                }
                if let Some(trailing) = &call.trailing {
                    let views: Vec<&Expr> = trailing.body.iter().filter_map(stmt_expr).collect();
                    for pair in views.windows(2) {
                        if baselined_tabs(pair[0])
                            && let Some(span) = border_on(pair[1], "top")
                        {
                            out.push(second_line(span, "the tab strip above draws the line between them"));
                        }
                    }
                }
            }
            match base_name {
                Some("Button") => {
                    for glyph in button_glyphs(e) {
                        if is_back_glyph(&glyph.name) && !steps.contains(&(e.span.start, e.span.end)) {
                            out.push(
                                Diagnostic::error("B0520", glyph.span, "a Back made by hand")
                                    .label("a left arrow on a button is Back")
                                    .help(
                                        "remove it: Bloom draws Back where the stack has a screen under this one (`.onBack(action)` says \
                                         what it does); a step inside a sheet or a dialog sets `.onBack` on its toolbar",
                                    )
                                    .docs(docs()),
                            );
                        }
                        if is_close_glyph(&glyph.name)
                            && !inside(&toolbars, e.span)
                            && modifier(e, "label")
                                .is_some_and(|label| label.args.iter().any(|a| names_close(&a.value)))
                        {
                            out.push(
                                Diagnostic::error("B0525", glyph.span, "a close made by hand")
                                    .label("a close named Close outside a toolbar's items")
                                    .help(
                                        "declare the content's toolbar, `.topToolbar(TopToolbar(title))`: in a sheet or a dialog it ends \
                                         with the close Bloom draws; a × that removes something is named for what it removes",
                                    )
                                    .docs(docs()),
                            );
                        }
                    }
                }
                Some("HStack") if !inside(&toolbars, e.span) => {
                    if let Some(("HStack", call, _)) = base_call(e) {
                        let (mut glyph, mut title) = (false, false);
                        for content in contents(call) {
                            walk_expr(content, &mut |node| {
                                let Node::Expr(inner) = node else { return };
                                glyph |= button_glyphs(inner).iter().any(|g| {
                                    is_close_glyph(&g.name)
                                        || is_back_glyph(&g.name)
                                        || is_menu_glyph(&g.name)
                                });
                                title |= title_font(inner);
                            });
                        }
                        if glyph && title {
                            bars.push(base.span);
                        }
                    }
                }
                Some("ZStack") => {
                    if let Some(("ZStack", call, _)) = base_call(e) {
                        let empty =
                            call.args.is_empty() && call.trailing.as_ref().is_none_or(|t| t.body.is_empty());
                        let sized =
                            modifiers.iter().any(|(n, ..)| matches!(n.name.as_str(), "frame" | "grow"));
                        let paints = modifiers.iter().any(|(n, ..)| {
                            matches!(
                                n.name.as_str(),
                                "background"
                                    | "border"
                                    | "corner"
                                    | "glass"
                                    | "ring"
                                    | "fill"
                                    | "overlay"
                                    | "underlay"
                                    | "stroke"
                                    | "shadow"
                                    | "mask"
                                    | "screenBackground"
                            )
                        });
                        // A box a finger uses (a surface to draw on, a press off the words) is a control, not room.
                        let used = modifiers.iter().any(|(n, ..)| {
                            matches!(
                                n.name.as_str(),
                                "onPress"
                                    | "onLongPress"
                                    | "onTap"
                                    | "onDoubleTap"
                                    | "drag"
                                    | "swipe"
                                    | "pinch"
                                    | "onHover"
                                    | "label"
                            )
                        });
                        if empty && sized && !paints && !used {
                            out.push(
                                Diagnostic::error("B0527", base.span, "a box that only holds room")
                                    .label("an empty `ZStack {}` given a size and nothing to paint")
                                    .help(
                                        "remove it and let the flow place the content (a stack's gap, its padding); content clears an \
                                         overlaid toolbar through Bloom's placement, which keeps it under the toolbar",
                                    )
                                    .docs(docs()),
                            );
                        }
                    }
                }
                _ => {}
            }
        });
    }
    // A row that holds another such row is that row's: only the innermost is the bar.
    for bar in &bars {
        if bars.iter().any(|other| other != bar && bar.start <= other.start && other.end <= bar.end) {
            continue;
        }
        out.push(
            Diagnostic::error("B0524", Span::new(bar.start, bar.start + "HStack".len() as u32), "a top bar made by hand")
                .label("a row of a close, back or menu button beside a title")
                .help(
                    "declare the toolbar: `.topToolbar(TopToolbar(title).toolbar { … })` with the row's actions as its items; Bloom \
                     draws Back, a sheet's close and the menu's place",
                )
                .docs(docs()),
        );
    }
    out
}

/// Whether `.onBack(…)` only does what the router does: its closure only dismisses or goes back, or it hands on a callback
/// (`.onBack(onBack)`, `.onBack(dismiss)`). `.onBack(none)` hides Back and is not this.
fn routers_back(call: &Call) -> bool {
    let value = call.args.first().map(|a| &a.value);
    let closure = match value.map(|v| &v.kind) {
        Some(ExprKind::Closure(c)) => Some(c),
        None => call.trailing.as_deref(),
        _ => None,
    };
    let router = |name: &str| matches!(name, "dismiss" | "back" | "goBack" | "pop" | "onBack");
    if let Some(closure) = closure {
        return !closure.body.is_empty()
            && closure.body.iter().all(|stmt| match stmt_expr(stmt).map(|e| &e.kind) {
                Some(ExprKind::Call(inner)) => match &inner.callee.kind {
                    ExprKind::Name(name) => router(name),
                    ExprKind::Field(_, name) => router(&name.name),
                    _ => false,
                },
                _ => false,
            });
    }
    match value.map(|v| &v.kind) {
        Some(ExprKind::Name(name)) => router(name),
        Some(ExprKind::Field(_, name)) => router(&name.name),
        _ => false,
    }
}

// ---- the package's rules ---------------------------------------------------------------------

/// A declaration the package's views are drawn from: a view or a function, and where.
struct Unit<'a> {
    file: usize,
    item: &'a Item,
}

struct PackageView<'a> {
    files: &'a [Source<'a>],
    /// Each view and function of the package by name (platform files give one name several).
    units: BTreeMap<&'a str, Vec<Unit<'a>>>,
    /// The view of each route file of `app/`: its case name (`conversation` for `ConversationScreen`) and its own name.
    routes: Vec<(usize, &'a str, String)>,
}

impl<'a> PackageView<'a> {
    fn new(files: &'a [Source<'a>], parsed: &'a [Option<File>]) -> Self {
        let mut units: BTreeMap<&str, Vec<Unit>> = BTreeMap::new();
        let mut routes = Vec::new();
        for (index, ast) in parsed.iter().enumerate() {
            let Some(ast) = ast else { continue };
            let route = route_file(files[index].path);
            for item in &ast.items {
                let name = match &item.kind {
                    ItemKind::View(view) => {
                        if route && item.visibility != Visibility::Private && view.kind == ViewKind::View {
                            let case = view.name.name.strip_suffix("Screen").unwrap_or(&view.name.name);
                            let mut chars = case.chars();
                            let case: String = chars
                                .next()
                                .map(|c| c.to_ascii_lowercase().to_string() + chars.as_str())
                                .unwrap_or_default();
                            routes.push((index, view.name.name.as_str(), case));
                        }
                        view.name.name.as_str()
                    }
                    ItemKind::Fn(func) => func.name.name.as_str(),
                    _ => continue,
                };
                units.entry(name).or_default().push(Unit { file: index, item });
            }
        }
        PackageView { files, units, routes }
    }

    /// The names a unit draws or calls that are the package's own, each with the spans of its calls; not what it presents (a
    /// sheet, a dialog, a popover is no part of the screen).
    fn calls(&self, unit: &Unit<'a>) -> Vec<(&'a str, Span)> {
        let presented = presented(unit.item);
        let mut out = Vec::new();
        each_expr(unit.item, &mut |e| {
            if let ExprKind::Call(call) = &e.kind
                && let ExprKind::Name(name) = &call.callee.kind
                && let Some((key, _)) = self.units.get_key_value(name.as_str())
                && !inside(&presented, e.span)
            {
                out.push((*key, call.callee.span));
            }
        });
        out
    }

    /// B0520's wiring: in what the routes draw (a stack's screens, outside the sheets and dialogs they present), a view that takes
    /// `onBack` from its caller, and a `.onBack` that only does what the router does. A sheet's or a dialog's own steps keep their
    /// `.onBack`: there it is the only Back there is.
    fn backs(&self) -> Vec<(usize, Diagnostic)> {
        let mut drawn: BTreeSet<&str> = self.routes.iter().map(|(_, screen, _)| *screen).collect();
        let mut queue: VecDeque<&str> = drawn.iter().copied().collect();
        while let Some(name) = queue.pop_front() {
            for unit in self.units.get(name).into_iter().flatten() {
                for (callee, _) in self.calls(unit) {
                    if drawn.insert(callee) {
                        queue.push_back(callee);
                    }
                }
            }
        }
        let mut out = Vec::new();
        for name in drawn {
            for unit in self.units.get(name).into_iter().flatten() {
                if let ItemKind::View(view) = &unit.item.kind {
                    for param in view.params.iter().flatten() {
                        let callback = match &param.ty.kind {
                            TypeKind::Fn { .. } => true,
                            TypeKind::Optional(inner) => matches!(inner.kind, TypeKind::Fn { .. }),
                            _ => false,
                        };
                        if param.name.name == "onBack" && callback && only_handed_on(unit.item) {
                            out.push((
                                unit.file,
                                Diagnostic::error("B0520", param.span, format!("`{}` takes `onBack` to hand on", view.name.name))
                                    .label("Back is the router's: Bloom draws it where the stack has a screen under this one")
                                    .help(
                                        "remove the parameter and what hands it on; content that must leave by itself calls \
                                         `dismiss()`, which goes where the drawn Back goes",
                                    )
                                    .docs(docs()),
                            ));
                        }
                    }
                }
                let presented = presented(unit.item);
                each_expr(unit.item, &mut |e| {
                    if let ExprKind::Call(call) = &e.kind
                        && let ExprKind::Field(_, name) = &call.callee.kind
                        && name.name == "onBack"
                        && routers_back(call)
                        && !inside(&presented, e.span)
                    {
                        out.push((
                            unit.file,
                            Diagnostic::error("B0520", Span::new(name.span.start, e.span.end), "this Back does what the router does")
                                .label("`.onBack` here only dismisses, or hands on a callback")
                                .help(
                                    "remove it: Bloom draws Back where the stack has a screen under this one and pressing it \
                                     dismisses; `.onBack` intercepts Back (a draft to keep, a step inside the screen)",
                                )
                                .docs(docs()),
                        ));
                    }
                });
            }
        }
        out
    }

    /// Whether a unit hides its Back (`.navigationBarBackButtonHidden()`, `.onBack(none)`): a root of its own.
    fn hides_back(unit: &Unit) -> bool {
        let mut hides = false;
        each_expr(unit.item, &mut |e| {
            if let ExprKind::Call(call) = &e.kind
                && let ExprKind::Field(_, name) = &call.callee.kind
            {
                let first = call.args.first().map(|a| &a.value.kind);
                hides |= match name.name.as_str() {
                    "navigationBarBackButtonHidden" => !matches!(first, Some(ExprKind::Bool(false))),
                    "onBack" => matches!(first, Some(ExprKind::None)),
                    _ => false,
                };
            }
        });
        hides
    }

    /// The menu glyph buttons of a unit.
    fn menu_glyphs(unit: &Unit<'a>) -> Vec<Span> {
        let mut out = Vec::new();
        each_expr(unit.item, &mut |e| {
            if matches!(base_call(e), Some(("Button", _, base)) if std::ptr::eq(base, e)) {
                out.extend(button_glyphs(e).into_iter().filter(|g| is_menu_glyph(&g.name)).map(|g| g.span));
            }
        });
        out
    }

    /// The route cases the stack's roots are: `NavigationStack(root:tabs:)`'s, `app/index`'s and a `_tabs` folder's.
    fn root_cases(&self) -> BTreeSet<String> {
        let mut cases = BTreeSet::new();
        for (index, _, case) in &self.routes {
            let path = self.files[*index].path;
            let dir = path.rsplit_once('/').map_or("", |(dir, _)| dir);
            let file = path.rsplit_once('/').map_or(path, |(_, file)| file);
            let stem = file.split('.').next().unwrap_or("");
            let tabs = self.files.iter().any(|f| {
                f.path
                    .rsplit_once('/')
                    .is_some_and(|(d, name)| d == dir && name.split('.').next() == Some("_tabs"))
            });
            if (dir == "app" && stem == "index") || tabs {
                cases.insert(case.clone());
            }
        }
        for units in self.units.values() {
            for unit in units {
                each_expr(unit.item, &mut |e| {
                    if let Some(("NavigationStack", call, _)) = base_call(e) {
                        for arg in &call.args {
                            if matches!(arg.label.as_ref().map(|l| l.name.as_str()), Some("root" | "tabs")) {
                                self.route_cases(&arg.value, &mut cases, 0);
                            }
                        }
                    }
                });
            }
        }
        cases
    }

    /// The `Route.case` an expression names, through the package's functions it calls (`profileTab()`).
    fn route_cases(&self, e: &Expr, cases: &mut BTreeSet<String>, depth: u8) {
        walk_expr(e, &mut |node| {
            let Node::Expr(expr) = node else { return };
            match &expr.kind {
                ExprKind::Field(receiver, case) if matches!(&receiver.kind, ExprKind::Name(n) if n == "Route") =>
                {
                    cases.insert(case.name.clone());
                }
                ExprKind::Call(call) if depth < 3 => {
                    if let ExprKind::Name(name) = &call.callee.kind
                        && let Some(units) = self.units.get(name.as_str())
                    {
                        for unit in units {
                            if let ItemKind::Fn(func) = &unit.item.kind {
                                for stmt in &func.body.stmts {
                                    walk_stmt(stmt, &mut |node| {
                                        if let Node::Expr(inner) = node {
                                            self.route_cases_shallow(inner, cases);
                                        }
                                    });
                                }
                            }
                        }
                    }
                }
                _ => {}
            }
        });
    }

    fn route_cases_shallow(&self, e: &Expr, cases: &mut BTreeSet<String>) {
        if let ExprKind::Field(receiver, case) = &e.kind
            && matches!(&receiver.kind, ExprKind::Name(n) if n == "Route")
        {
            cases.insert(case.name.clone());
        }
    }

    /// B0521 and B0522.
    fn menus(&self) -> Vec<(usize, Diagnostic)> {
        let mut out = Vec::new();
        let menu_views: BTreeMap<&str, Vec<(usize, Span)>> = self
            .units
            .iter()
            .filter_map(|(name, units)| {
                let glyphs: Vec<(usize, Span)> = units
                    .iter()
                    .flat_map(|u| Self::menu_glyphs(u).into_iter().map(move |s| (u.file, s)))
                    .collect();
                (!glyphs.is_empty()).then_some((*name, glyphs))
            })
            .collect();
        if menu_views.len() > 1 {
            let names: Vec<&str> = menu_views.keys().copied().collect();
            for (name, glyphs) in &menu_views {
                let others: Vec<String> =
                    names.iter().filter(|n| *n != name).map(|n| format!("`{n}`")).collect();
                for (file, span) in glyphs {
                    out.push((
                        *file,
                        Diagnostic::error("B0521", *span, format!("a second menu button: `{name}` draws one too"))
                            .label(format!("the menu glyph is also on a button of {}", others.join(", ")))
                            .help(
                                "keep one view for the app's menu button and use it in every toolbar that leads with it; the \
                                 shell opens the menu",
                            )
                            .docs(docs()),
                    ));
                }
            }
        }
        if menu_views.is_empty() || self.routes.is_empty() {
            return out;
        }
        let roots = self.root_cases();
        let mut reported: HashSet<(usize, u32)> = HashSet::new();
        for (file, screen, case) in &self.routes {
            if roots.contains(case) {
                continue;
            }
            let Some(units) = self.units.get(screen) else { continue };
            if units.iter().any(Self::hides_back) {
                continue;
            }
            // Breadth first from the pushed screen: each unit reached, and the name it was reached from.
            let mut from: HashMap<&str, &str> = HashMap::new();
            let mut queue = VecDeque::from([*screen]);
            let mut visited: HashSet<&str> = HashSet::from([*screen]);
            while let Some(name) = queue.pop_front() {
                for unit in self.units.get(name).into_iter().flatten() {
                    if name == *screen
                        && let Some(glyphs) = menu_views.get(name)
                    {
                        for (glyph_file, span) in glyphs {
                            if reported.insert((*glyph_file, span.start)) {
                                out.push((*glyph_file, pushed_menu(*span, self.files[*file].path, &[name])));
                            }
                        }
                    }
                    for (callee, span) in self.calls(unit) {
                        if menu_views.contains_key(callee) {
                            if reported.insert((unit.file, span.start)) {
                                let mut path = vec![name];
                                let mut at = name;
                                while let Some(prev) = from.get(at) {
                                    path.push(prev);
                                    at = prev;
                                }
                                path.reverse();
                                out.push((unit.file, pushed_menu(span, self.files[*file].path, &path)));
                            }
                            continue;
                        }
                        if visited.insert(callee) {
                            let hidden =
                                self.units.get(callee).is_some_and(|us| us.iter().any(Self::hides_back));
                            if !hidden {
                                from.insert(callee, name);
                                queue.push_back(callee);
                            }
                        }
                    }
                }
            }
        }
        out
    }

    /// The first view `e` draws, through the stacks it opens with and the package's views it names: the title `Text` it is, with
    /// its file.
    fn first_title(&self, file: usize, e: &'a Expr, depth: u8) -> Option<(usize, Span)> {
        // A view that declares its toolbar has its title there: what opens its content is the content's (a section's heading).
        if depth > 4 || has_modifier(e, &["topToolbar", "title", "navigationTitle"]) {
            return None;
        }
        let (name, call, _) = base_call(e)?;
        match name {
            "Text" => heading(e).then_some((file, e.span)),
            "VStack" | "HStack" | "ZStack" | "Group" | "ScrollView" | "LazyVStack" => {
                let first = call
                    .trailing
                    .as_ref()?
                    .body
                    .iter()
                    .find(|s| !matches!(s.kind, StmtKind::Let(_) | StmtKind::Var(_)))?;
                self.first_title(file, stmt_expr(first)?, depth + 1)
            }
            _ => {
                let units = self.units.get(name)?;
                units.iter().find_map(|unit| {
                    let ItemKind::View(view) = &unit.item.kind else { return None };
                    let first = view
                        .body
                        .stmts
                        .iter()
                        .find(|s| !matches!(s.kind, StmtKind::Let(_) | StmtKind::Var(_)))?;
                    self.first_title(unit.file, stmt_expr(first)?, depth + 1)
                })
            }
        }
    }

    /// B0526: what each sheet and dialog of the package shows opens with its title.
    fn sheets(&self) -> Vec<(usize, Diagnostic)> {
        let mut out = Vec::new();
        let mut reported: HashSet<(usize, u32)> = HashSet::new();
        for units in self.units.values() {
            for unit in units {
                let mut shown: Vec<&Expr> = Vec::new();
                each_expr(unit.item, &mut |e| {
                    let ExprKind::Call(call) = &e.kind else { return };
                    match &call.callee.kind {
                        ExprKind::Name(name) if matches!(name.as_str(), "BottomSheet" | "Dialog") => {
                            shown.extend(contents(call).into_iter().take(1));
                        }
                        ExprKind::Field(_, name) if name.name == "sheet" => {
                            for arg in &call.args {
                                if let ExprKind::Closure(c) = &arg.value.kind {
                                    shown.extend(c.body.first().and_then(stmt_expr));
                                }
                            }
                            shown.extend(
                                call.trailing.as_ref().and_then(|t| t.body.first()).and_then(stmt_expr),
                            );
                        }
                        _ => {}
                    }
                });
                for content in shown {
                    // `.sheet { BottomSheet(…) }` is the sheet's own: read once, from the `BottomSheet`.
                    if matches!(base_call(content), Some(("BottomSheet" | "Dialog", ..))) {
                        continue;
                    }
                    if let Some((file, span)) = self.first_title(unit.file, content, 0)
                        && reported.insert((file, span.start))
                    {
                        out.push((
                            file,
                            Diagnostic::error("B0526", span, "a sheet that opens with a title row")
                                .label("the first row of what a sheet or a dialog shows is a title")
                                .help(
                                    "declare the title as the content's toolbar, `.topToolbar(TopToolbar(title))`: the grabber is its \
                                     first row and the close its last control",
                                )
                                .docs(docs()),
                        ));
                    }
                }
            }
        }
        out
    }
}

/// Whether a view's `onBack` only goes on to another view or to its toolbar (`Child(onBack: onBack)`, `.onBack(onBack)`,
/// `.onBack { onBack() }`), or nowhere: the wiring the router replaces. One the content calls itself (an empty state's Go Back) is
/// the content's.
fn only_handed_on(item: &Item) -> bool {
    let mut handed: Vec<Span> = Vec::new();
    let mut uses: Vec<Span> = Vec::new();
    each_expr(item, &mut |e| match &e.kind {
        ExprKind::Call(call) => {
            if let ExprKind::Field(_, name) = &call.callee.kind
                && name.name == "onBack"
            {
                handed.push(e.span);
            }
            for arg in &call.args {
                if matches!(&arg.value.kind, ExprKind::Name(n) if n == "onBack") {
                    handed.push(arg.value.span);
                }
            }
        }
        ExprKind::Name(name) if name == "onBack" => uses.push(e.span),
        _ => {}
    });
    uses.iter().all(|span| inside(&handed, *span))
}

/// The spans of what an item presents: a `BottomSheet(…)`, a `Dialog(…)`, and the content of `.sheet`, `.dialog`, `.alert`,
/// `.confirmationDialog`, `.popover` and `.fullScreenCover`.
fn presented(item: &Item) -> Vec<Span> {
    let mut spans = Vec::new();
    each_expr(item, &mut |e| {
        let ExprKind::Call(call) = &e.kind else { return };
        match &call.callee.kind {
            ExprKind::Name(name) if matches!(name.as_str(), "BottomSheet" | "Dialog") => spans.push(e.span),
            ExprKind::Field(_, name)
                if matches!(
                    name.name.as_str(),
                    "sheet" | "dialog" | "alert" | "confirmationDialog" | "popover" | "fullScreenCover"
                ) =>
            {
                spans.extend(call.args.iter().map(|a| a.value.span));
                spans.extend(call.trailing.as_ref().map(|t| t.span));
            }
            _ => {}
        }
    });
    spans
}

/// Whether a file is a route of `app/`: a screen file, not a layout (`_layout`, `_tabs`).
fn route_file(path: &str) -> bool {
    let Some(rest) = path.strip_prefix("app/") else { return false };
    let file = rest.rsplit('/').next().unwrap_or(rest);
    !file.starts_with('_') && !file.ends_with(".test.bloom")
}

fn pushed_menu(span: Span, route: &str, path: &[&str]) -> Diagnostic {
    Diagnostic::error("B0522", span, "the menu button on a screen pushed over another")
        .label(format!("drawn on `{route}` ({}), which has Back", path.join(" → ")))
        .help(
            "remove it: Back and the menu are two ways out, and a pushed screen has Back. The menu leads the stack's roots: a tab, \
             `app/index`, or a screen that hides its Back (`.navigationBarBackButtonHidden()`, a destination of the menu)",
        )
        .docs(docs())
}

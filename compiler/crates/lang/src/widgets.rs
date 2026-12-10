//! Home-screen widgets (docs/home-screen-widgets.mdx): what a view of the `Widgets` module may draw.
//!
//! A widget is not an app screen. The launcher draws it in its own process from a description the
//! app sent ahead (Android's `RemoteViews`, iOS's WidgetKit timeline), long after the app's code
//! has stopped running: nothing is pressed into code, nothing scrolls, nothing animates and nothing
//! is measured. So a widget's view is a subset of BloomUI that every platform's widget surface can
//! draw: stacks, text, images and buttons, laid out by flow (`spacing`, `padding`, `frame`, `grow`),
//! coloured by the theme's roles, and tapped only to open one of the app's links.
//!
//! [`check_file`] holds a file of the module to that subset, each construct outside it a diagnostic
//! that names what it is and what a widget draws instead. The declaration side (`bloom.json`'s
//! `app.widgets`, [`crate::package::WidgetSettings`]) is checked where the program is loaded, since
//! it needs the module's views and functions.

use std::collections::BTreeSet;

use crate::ast::*;
use crate::{Ast, Diagnostic};

/// The module whose views are widgets: the package's `widgets/` folder (ADR 0012).
pub const MODULE: &str = "Widgets";

/// Where the diagnostics send the reader.
pub const DOCS: &str = "https://github.com/OxyHQ/Bloom/blob/main/docs/home-screen-widgets.mdx";

/// The nodes a widget draws, with the modifiers each takes beyond [`UNIVERSAL`].
pub const NODES: &[(&str, &[&str])] = &[
    ("VStack", &["spacing", "align", "justify"]),
    ("HStack", &["spacing", "align", "justify"]),
    ("ZStack", &["alignment"]),
    ("Text", &["font", "weight", "foreground", "lines", "textAlign"]),
    ("Image", &["foreground", "contentFit"]),
    ("Button", &[]),
];

/// The modifiers every widget node takes: layout by flow, a fill, a corner, a name for a screen
/// reader and a link.
pub const UNIVERSAL: &[&str] = &["padding", "frame", "grow", "background", "corner", "label", "link"];

/// The props a widget's view may take (`entry` and the size it is drawn at); any other needs a default.
pub const PROPS: &[&str] = &["entry", "width", "height", "tick", "fontScale"];

/// The view members a widget cannot have: it holds no state and runs nothing.
fn member_word(member: &Member) -> Option<&'static str> {
    match member {
        Member::State(s) => Some(match s.attr {
            StateAttr::Env => "an `@Environment` value",
            _ => "state",
        }),
        Member::Effect(_) => Some("an effect"),
        _ => None,
    }
}

fn error(code: &'static str, span: Span, message: impl Into<String>) -> Diagnostic {
    let mut d = Diagnostic::error(code, span, message);
    d.docs = Some(DOCS.to_string());
    d
}

/// Each construct of `file`'s views outside the widget subset. `views` are the module's own views
/// (any file's), which a widget's body draws as it draws a node.
pub fn check_file(file: &Ast, views: &BTreeSet<String>) -> Vec<Diagnostic> {
    let mut checker = Checker { views, out: Vec::new() };
    for item in &file.items {
        if let ItemKind::View(v) = &item.kind {
            checker.view(v);
        }
    }
    checker.out
}

/// The views a module's files declare.
pub fn module_views<'a>(files: impl IntoIterator<Item = &'a Ast>) -> BTreeSet<String> {
    files
        .into_iter()
        .flat_map(|f| &f.items)
        .filter_map(|i| match &i.kind {
            ItemKind::View(v) => Some(v.name.name.clone()),
            _ => None,
        })
        .collect()
}

/// Whether `view`'s props fit a widget: each is one of [`PROPS`] or has a default. The props that do
/// not, with their spans.
pub fn unfit_props(view: &ViewDecl) -> Vec<(String, Span)> {
    view.params
        .iter()
        .flatten()
        .filter(|p| p.default.is_none() && !PROPS.contains(&p.name.name.as_str()))
        .map(|p| (p.name.name.clone(), p.name.span))
        .collect()
}

struct Checker<'a> {
    views: &'a BTreeSet<String>,
    out: Vec<Diagnostic>,
}

impl Checker<'_> {
    fn view(&mut self, v: &ViewDecl) {
        for member in &v.members {
            if let Some(word) = member_word(member) {
                let span = match member {
                    Member::State(s) => s.span,
                    Member::Effect(e) => e.span,
                    _ => v.name.span,
                };
                self.out.push(
                    error("B0862", span, format!("a widget's view holds no {word}"))
                        .label(format!("`{}` is a view of `widgets/`, which the launcher draws ahead of time", v.name.name))
                        .help("a widget draws what its data function returned: read it there and pass it in its entry"),
                );
            }
        }
        self.stmts(&v.body.stmts);
    }

    /// Statements in a view builder: each expression is drawn.
    fn stmts(&mut self, stmts: &[Stmt]) {
        for stmt in stmts {
            match &stmt.kind {
                StmtKind::Expr(e) => self.drawn(e),
                StmtKind::For(f) => self.stmts(&f.body.stmts),
                // A value the body reads (`let compact = width < 180`): any expression but a view held aside.
                StmtKind::Let(l) => {
                    if let Some(name) = Self::callee(&l.value)
                        && self.is_view(name)
                    {
                        self.drawn(&l.value);
                    }
                }
                _ => {}
            }
        }
    }

    /// The name a call (or a modifier chain) is a call of.
    fn callee(e: &Expr) -> Option<&str> {
        let mut at = e;
        loop {
            let ExprKind::Call(call) = &at.kind else { return None };
            match &call.callee.kind {
                ExprKind::Field(inner, _) => at = inner,
                ExprKind::Name(name) => return Some(name),
                _ => return None,
            }
        }
    }

    fn is_view(&self, name: &str) -> bool {
        NODES.iter().any(|(n, _)| *n == name) || self.views.contains(name)
    }

    /// A drawn expression.
    fn drawn(&mut self, e: &Expr) {
        match &e.kind {
            ExprKind::Paren(inner) => self.drawn(inner),
            ExprKind::Ternary(_, a, b) => {
                self.drawn(a);
                self.drawn(b);
            }
            ExprKind::If(i) => self.if_expr(i),
            ExprKind::Match(m) => {
                for arm in &m.arms {
                    match &arm.body {
                        ArmBody::Expr(e) => self.drawn(e),
                        ArmBody::Block(b) => self.stmts(&b.stmts),
                    }
                }
            }
            ExprKind::Call(_) => self.chain(e),
            _ => {}
        }
    }

    fn if_expr(&mut self, i: &IfExpr) {
        self.stmts(&i.then.stmts);
        match i.otherwise.as_deref() {
            Some(Else::Block(b)) => self.stmts(&b.stmts),
            Some(Else::If(e)) => self.drawn(e),
            None => {}
        }
    }

    /// A node or a view with its modifiers.
    fn chain(&mut self, e: &Expr) {
        let mut mods: Vec<(&Ident, &Call)> = Vec::new();
        let mut at = e;
        let (name, call) = loop {
            let ExprKind::Call(call) = &at.kind else { return };
            match &call.callee.kind {
                ExprKind::Field(inner, m) => {
                    mods.push((m, call));
                    at = inner;
                }
                ExprKind::Name(name) => break (name.as_str(), call),
                _ => return,
            }
        };
        let node = NODES.iter().find(|(n, _)| *n == name);
        if node.is_none() && !self.views.contains(name) {
            let span = call.callee.span;
            let what = if name == "ForEach" {
                "`ForEach`".to_string()
            } else if name == "Spacer" {
                "`Spacer`".to_string()
            } else {
                format!("`{name}`")
            };
            let help = match name {
                "ForEach" => "draw a list with `for item in items { … }` inside a stack".to_string(),
                "Spacer" => {
                    "lay the widget out by flow: give the child that takes the slack `.grow()`, and the stack its `.spacing`".to_string()
                }
                _ => format!(
                    "a widget draws {}, and the views of `widgets/`",
                    NODES.iter().map(|(n, _)| format!("`{n}`")).collect::<Vec<_>>().join(", ")
                ),
            };
            self.out.push(
                error("B0860", span, format!("{what} is not drawn on a home-screen widget"))
                    .label("the launcher draws a widget ahead of time, from a subset of BloomUI")
                    .help(help),
            );
            return;
        }
        // A node's own arguments.
        match name {
            "Text" => {
                let text = call.args.first().map(|a| &a.value);
                if call.args.len() != 1 || call.args[0].label.is_some() || call.trailing.is_some() {
                    self.out.push(
                        error("B0860", call.callee.span, "a widget's `Text` draws one string")
                            .label(
                                "styled runs, markdown and a text built of views are not drawn on a widget",
                            )
                            .help("pass it a string: `Text(trend.name)`"),
                    );
                } else if let Some(ExprKind::Call(inner)) = text.map(|t| &t.kind)
                    && matches!(&inner.callee.kind, ExprKind::Name(n) if n == "Text")
                {
                    self.out.push(error("B0860", inner.callee.span, "a widget's `Text` draws one string"));
                }
            }
            "Image" => {
                if call.args.len() != 1 || call.args[0].label.is_some() {
                    self.out.push(
                        error(
                            "B0860",
                            call.callee.span,
                            "a widget's `Image` draws one picture by its name or address",
                        )
                        .label("an icon or a symbol is not drawn on a widget")
                        .help("pass it a resource's name (`Image(\"brand\")`) or an image's https address"),
                    );
                }
            }
            "Button" => {
                if call.trailing.is_some() || call.args.len() != 1 || call.args[0].label.is_some() {
                    self.out.push(
                        error("B0861", call.callee.span, "a widget's `Button` runs no code: it opens a link")
                            .label("a widget's tap opens the app; it cannot call back into it")
                            .help("write `Button(title).link(\"https://…\")`: the app opens that route"),
                    );
                }
                if !mods.iter().any(|(m, _)| m.name == "link") {
                    self.out.push(
                        error("B0861", call.callee.span, "this widget's `Button` opens nothing")
                            .label("a widget's button opens one of the app's links")
                            .help("add `.link(\"https://…\")`"),
                    );
                }
            }
            "VStack" | "HStack" | "ZStack" => {
                if let Some(c) = &call.trailing {
                    self.stmts(&c.body);
                }
                if let Some(arg) = call.args.first() {
                    self.out.push(
                        error(
                            "B0861",
                            arg.value.span,
                            format!("a widget's `{name}` takes its layout as modifiers"),
                        )
                        .help(format!("write `{name} {{ … }}.spacing(.sm).align(.center)`")),
                    );
                }
            }
            _ => {
                // A view of the module: its arguments are values; a closure is code the launcher cannot run.
                for arg in &call.args {
                    if matches!(arg.value.kind, ExprKind::Closure(_)) {
                        self.out.push(
                            error("B0861", arg.value.span, "a widget runs no code when it is tapped")
                                .help("pass a link (`String`) the view opens with `.link(…)`"),
                        );
                    }
                }
                if let Some(c) = &call.trailing {
                    self.stmts(&c.body);
                }
            }
        }
        let own: &[&str] = node.map_or(&[], |(_, m)| m);
        for (m, mcall) in mods {
            let allowed =
                UNIVERSAL.contains(&m.name.as_str()) || (node.is_some() && own.contains(&m.name.as_str()));
            if !allowed {
                let help = match m.name.as_str() {
                    "onPress" | "onLongPress" | "onTapGesture" => "a widget's tap opens a link: `.link(\"https://…\")`".to_string(),
                    "opacity" | "shadow" | "blur" | "glass" | "motion" | "animation" | "transition" => {
                        "the launcher draws a widget flat and still: use a role's colour (`.background(.primarySubtle)`)".to_string()
                    }
                    "tint" => "colour a picture with `.foreground(.primary)`".to_string(),
                    _ => {
                        let mut list: Vec<&str> = UNIVERSAL.to_vec();
                        list.extend_from_slice(own);
                        format!(
                            "`{name}` takes {} on a widget",
                            list.iter().map(|n| format!("`.{n}`")).collect::<Vec<_>>().join(", ")
                        )
                    }
                };
                self.out.push(
                    error("B0861", m.span, format!("`.{}` is not drawn on a home-screen widget", m.name))
                        .label(format!("a modifier of `{name}` the widget subset does not have"))
                        .help(help),
                );
                continue;
            }
            self.modifier(name, m, mcall);
        }
    }

    /// A modifier of the subset, its arguments held to what the widget surface draws.
    fn modifier(&mut self, node: &str, m: &Ident, call: &Call) {
        let first = call.args.first();
        match m.name.as_str() {
            "justify" => {
                if let Some(arg) = first
                    && let ExprKind::ImplicitMember(token) = &arg.value.kind
                    && !matches!(token.name.as_str(), "start" | "center" | "end")
                {
                    self.out.push(
                        error(
                            "B0861",
                            arg.value.span,
                            format!("a widget's stack cannot spread its children (`.{}`)", token.name),
                        )
                        .label("the launcher lays a widget's row or column from its start, centre or end")
                        .help("give the child that takes the slack `.grow()`"),
                    );
                }
            }
            "frame" => {
                for arg in &call.args {
                    let label = arg.label.as_ref().map(|l| l.name.as_str());
                    if !matches!(label, Some("width" | "height")) {
                        self.out.push(
                            error("B0861", arg.value.span, "a widget's `.frame` takes `width:` and `height:`")
                                .label("a widget has no minimum or maximum lengths")
                                .help("write a length (`.frame(width: \"48\")`), `.full`, or give the child `.grow()`"),
                        );
                    }
                }
            }
            "foreground" | "background" => {
                if let Some(arg) = first
                    && let ExprKind::Str { parts, .. } = &arg.value.kind
                    && parts.iter().any(|p| matches!(p, StrPart::Text(t) if t.starts_with('#')))
                {
                    self.out.push(
                        error("B0861", arg.value.span, format!("a widget's `.{}` is one of the theme's roles", m.name))
                            .label("a widget follows the wallpaper's colours and the dark scheme, which a fixed colour breaks")
                            .help("write a role (`.primary`, `.primarySubtle`, `.muted`), or a role at an opacity (`\"black/55\"`)"),
                    );
                }
            }
            "link" => {
                if node == "ZStack" {
                    // A link on a layer stack is the whole widget's tap: fine.
                }
            }
            _ => {}
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn check(source: &str) -> Vec<String> {
        let (ast, _, errors) = crate::parse(source, "Widgets.bloom");
        assert!(errors.is_empty(), "{errors:?}");
        let views = module_views([&ast]);
        check_file(&ast, &views).into_iter().map(|d| format!("{}: {}", d.code, d.message)).collect()
    }

    #[test]
    fn the_subset_draws_without_a_diagnostic() {
        let found = check(
            r#"
struct Row: View {
  let name: String
  let url: String
  var body: some View {
    HStack {
      Text(name).font("16").weight(.medium).lines(1).grow()
      Image("brand").frame(width: "24", height: "24").foreground(.primary)
    }.align(.center).frame(height: "48").link(url).label(name)
  }
}
struct TrendsWidget: View {
  let entry: [String]?
  let width: Double
  var body: some View {
    let compact = width < 180
    VStack {
      if let names = entry {
        for name in names {
          Row(name: name, url: "https://mention.org/\(name)")
        }
      } else {
        Text("Nothing yet").foreground(.muted)
        Button("Open").link("https://mention.org/explore")
      }
      Text(compact ? "a" : "b")
    }.spacing(.sm).padding(.md).background(.primarySubtle).corner(.lg)
  }
}
"#,
        );
        assert!(found.is_empty(), "{found:?}");
    }

    #[test]
    fn what_a_widget_cannot_draw_is_named() {
        let found = check(
            r##"
struct Bad: View {
  let entry: Int?
  @State var count = 0
  var body: some View {
    VStack {
      Spacer()
      Avatar(name: "x")
      Text("a").opacity(0.5).onPress { }
      Button("b") { }
      HStack { Text("c") }.justify(.between)
      Text("d").background("#ff0000").frame(maxWidth: .full)
    }
  }
}
"##,
        );
        let has = |text: &str| found.iter().any(|f| f.contains(text));
        assert!(has("B0862: a widget's view holds no state"), "{found:?}");
        assert!(has("B0860: `Spacer` is not drawn on a home-screen widget"), "{found:?}");
        assert!(has("B0860: `Avatar` is not drawn on a home-screen widget"), "{found:?}");
        assert!(has("B0861: `.opacity` is not drawn on a home-screen widget"), "{found:?}");
        assert!(has("B0861: `.onPress` is not drawn on a home-screen widget"), "{found:?}");
        assert!(has("B0861: a widget's `Button` runs no code: it opens a link"), "{found:?}");
        assert!(has("B0861: this widget's `Button` opens nothing"), "{found:?}");
        assert!(has("B0861: a widget's stack cannot spread its children (`.between`)"), "{found:?}");
        assert!(has("B0861: a widget's `.background` is one of the theme's roles"), "{found:?}");
        assert!(has("B0861: a widget's `.frame` takes `width:` and `height:`"), "{found:?}");
    }

    #[test]
    fn a_widget_view_takes_its_entry_and_its_size() {
        let (ast, _, _) = crate::parse(
            "struct W: View {\n  let entry: Int?\n  let width: Double\n  let title: String\n  var subtitle: String = \"\"\n  var body: some View { Text(title) }\n}\n",
            "W.bloom",
        );
        let ItemKind::View(v) = &ast.items[0].kind else { panic!() };
        let unfit: Vec<String> = unfit_props(v).into_iter().map(|(n, _)| n).collect();
        assert_eq!(unfit, ["title"]);
    }
}

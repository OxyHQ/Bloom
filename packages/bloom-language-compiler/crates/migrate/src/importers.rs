//! A TS module that draws a migrated view as JSX (`<PostItem post={p} />`): a view is a node
//! factory, not a React component, so `--write` draws it through a component of the module's own,
//! `const PostItemView = (props) => toElement(PostItem(props))`, as `<PostItemView post={p} />`,
//! importing `toElement` when the module does not. Never an inline `toElement(PostItem({ … }))`
//! in a component's render: the React Compiler reads that call as one that may mutate what it is
//! given, gives up on a component whose manual memo reads the same value (PreserveManualMemo),
//! and skips the whole component, so every hook in it runs again (Mention's PostItem, +36 hooks a
//! feed row). An inline call an earlier `--write` left is drawn the same way.

use oxc_allocator::Allocator;
use oxc_ast::ast::{
    JSXAttributeItem, JSXAttributeName, JSXAttributeValue, JSXChild, JSXElement, JSXElementName,
};
use oxc_ast_visit::Visit;
use oxc_parser::Parser;
use oxc_span::{GetSpan, SourceType, Span};

const LANGUAGE: &str = "@oxy.so/bloom-language";

/// `source` with each childless `<Name …/>` of `names` drawn as a node, or `None` when it
/// draws none (or one it cannot: children, a namespaced attribute).
pub fn draw_views_as_nodes(source: &str, filename: &str, names: &[String]) -> Option<String> {
    // A view drawn inside another's children is drawn first; the outer one on the next pass.
    let mut out = draw_pass(source, filename, names)?;
    for _ in 0..4 {
        match draw_pass(&out, filename, names) {
            Some(next) if next != out => out = next,
            _ => break,
        }
    }
    Some(out)
}

fn draw_pass(source: &str, filename: &str, names: &[String]) -> Option<String> {
    let allocator = Allocator::default();
    let source_type = SourceType::from_path(filename).unwrap_or_else(|_| SourceType::tsx());
    let parsed = Parser::new(&allocator, source, source_type).parse();
    if parsed.diagnostics.has_errors() {
        return None;
    }
    struct Finder<'s, 'n> {
        source: &'s str,
        names: &'n [String],
        /// (span, replacement), outermost first.
        edits: Vec<(Span, String)>,
        /// The module may hold JSX (`.tsx`, `.jsx`): an inline call is redrawn as an element.
        jsx: bool,
        /// A value was written as `Embed(…)`: the module imports `Embed` too.
        embeds: bool,
        /// The views drawn through a component of the module's own, with its name
        /// (`PostItem`, `PostItemView`).
        drawn: Vec<(String, String)>,
        /// The names the module binds at its top (imports, declarations): a view's component is
        /// declared there, so only a view bound there is drawn through one.
        module_names: Vec<String>,
    }
    /// A prop a view is given: `{...x}`, or `name={value}`.
    enum Prop {
        Spread(String),
        Named(String, String),
    }
    impl Finder<'_, '_> {
        /// Whether a migrated view is drawn among `children`, at any depth.
        fn has_view(&self, children: &[JSXChild]) -> bool {
            struct Any<'n>(&'n [String], bool);
            impl<'a> Visit<'a> for Any<'_> {
                fn visit_jsx_element(&mut self, e: &JSXElement<'a>) {
                    if let JSXElementName::IdentifierReference(id) = &e.opening_element.name
                        && self.0.iter().any(|n| n == id.name.as_str())
                    {
                        self.1 = true;
                    }
                    oxc_ast_visit::walk::walk_jsx_element(self, e);
                }
            }
            let mut any = Any(self.names, false);
            for child in children {
                any.visit_jsx_child(child);
            }
            any.1
        }
        fn text(&self, span: Span) -> &str {
            &self.source[span.start as usize..span.end as usize]
        }
        /// A value handed to a view's node slot (its children, a node prop): TS's element is a
        /// React element, the view takes a node. `toElement(x)` is `x`; JSX is `Embed(<…/>)`.
        fn slot(&mut self, e: &oxc_ast::ast::Expression) -> String {
            match e.without_parentheses() {
                oxc_ast::ast::Expression::CallExpression(call)
                    if matches!(&call.callee, oxc_ast::ast::Expression::Identifier(id) if id.name == "toElement")
                        && call.arguments.len() == 1
                        && call.arguments[0].as_expression().is_some() =>
                {
                    self.text(call.arguments[0].span()).to_string()
                }
                oxc_ast::ast::Expression::JSXElement(_) | oxc_ast::ast::Expression::JSXFragment(_) => {
                    self.embeds = true;
                    format!("Embed({})", self.text(e.span()))
                }
                _ => self.text(e.span()).to_string(),
            }
        }
        fn node(&mut self, e: &JSXElement) -> Option<String> {
            let JSXElementName::IdentifierReference(id) = &e.opening_element.name else { return None };
            if !self.names.iter().any(|n| n == id.name.as_str()) {
                return None;
            }
            let mut fields = Vec::new();
            // Children are the view's `children` prop (one as itself, several as a fragment), once
            // no migrated view is left among them (an inner one is drawn first, a pass before).
            let drawn: Vec<&JSXChild> = e
                .children
                .iter()
                .filter(|c| !matches!(c, JSXChild::Text(t) if t.value.trim().is_empty()))
                .collect();
            if !drawn.is_empty() {
                if self.has_view(&e.children) {
                    return None;
                }
                let children = match drawn.as_slice() {
                    [JSXChild::ExpressionContainer(c)] => self.slot(c.expression.as_expression()?),
                    [JSXChild::Element(child)] => {
                        self.embeds = true;
                        format!("Embed({})", self.text(child.span))
                    }
                    _ => {
                        let inner = &self.source[e.opening_element.span.end as usize
                            ..e.closing_element.as_ref()?.span.start as usize];
                        self.embeds = true;
                        format!("Embed(<>{inner}</>)")
                    }
                };
                fields.push(Prop::Named("children".into(), children));
            }
            let mut key = None;
            for attribute in &e.opening_element.attributes {
                match attribute {
                    JSXAttributeItem::SpreadAttribute(s) => {
                        fields.push(Prop::Spread(self.text(s.argument.span()).to_string()))
                    }
                    JSXAttributeItem::Attribute(a) => {
                        let JSXAttributeName::Identifier(name) = &a.name else { return None };
                        let value = match &a.value {
                            None => "true".to_string(),
                            Some(JSXAttributeValue::StringLiteral(s)) => self.text(s.span).to_string(),
                            Some(JSXAttributeValue::ExpressionContainer(c)) => {
                                let e = c.expression.as_expression()?;
                                self.slot(e)
                            }
                            Some(_) => return None,
                        };
                        if name.name == "key" {
                            key = Some(value);
                        } else {
                            fields.push(Prop::Named(name.name.to_string(), value));
                        }
                    }
                }
            }
            Some(self.element(id.name.as_str(), fields, key))
        }
        /// `<XView a={b} key={k} />`: the view drawn through the module's component for it.
        fn element(&mut self, view: &str, props: Vec<Prop>, key: Option<String>) -> String {
            if !self.module_names.iter().any(|n| n == view) {
                // A view bound in a function (a test's `const { Card } = jest.requireActual(…)`)
                // has no module component to draw it: called where it is.
                let fields: Vec<String> = props
                    .iter()
                    .map(|p| match p {
                        Prop::Spread(x) => format!("...{x}"),
                        Prop::Named(n, v) if n == v => v.clone(),
                        Prop::Named(n, v) => format!("{n}: {v}"),
                    })
                    .collect();
                let object =
                    if fields.is_empty() { String::new() } else { format!("{{ {} }}", fields.join(", ")) };
                let key = key.map(|k| format!(", {k}")).unwrap_or_default();
                return format!("toElement({view}({object}){key})");
            }
            let mut attributes: Vec<String> = props
                .iter()
                .map(|p| match p {
                    Prop::Spread(x) => format!("{{...{x}}}"),
                    Prop::Named(n, v) => format!("{n}={{{v}}}"),
                })
                .collect();
            let component = match self.drawn.iter().find(|(v, _)| v == view) {
                Some((_, c)) => c.clone(),
                None => {
                    let c = component_name(self.source, view);
                    self.drawn.push((view.to_string(), c.clone()));
                    c
                }
            };
            if let Some(key) = key {
                attributes.push(format!("key={{{key}}}"));
            }
            if attributes.is_empty() {
                format!("<{component} />")
            } else {
                format!("<{component} {} />", attributes.join(" "))
            }
        }
        /// `toElement(X({ a: b }), k)` an earlier `--write` left in a render: `<XView a={b} key={k} />`.
        fn inline_call(&mut self, call: &oxc_ast::ast::CallExpression) -> Option<String> {
            use oxc_ast::ast::{Expression, ObjectPropertyKind, PropertyKey, PropertyKind};
            let Expression::Identifier(callee) = &call.callee else { return None };
            if callee.name != "toElement" || call.arguments.is_empty() || call.arguments.len() > 2 {
                return None;
            }
            let Expression::CallExpression(inner) = call.arguments[0].as_expression()?.without_parentheses()
            else {
                return None;
            };
            let Expression::Identifier(view) = &inner.callee else { return None };
            if !self.names.iter().any(|n| n == view.name.as_str()) || inner.arguments.len() > 1 {
                return None;
            }
            if !self.module_names.iter().any(|n| n == view.name.as_str()) {
                return None;
            }
            let mut attributes = Vec::new();
            if let Some(props) = inner.arguments.first() {
                let Expression::ObjectExpression(object) = props.as_expression()?.without_parentheses()
                else {
                    return None;
                };
                for property in &object.properties {
                    match property {
                        ObjectPropertyKind::SpreadProperty(s) => {
                            attributes.push(Prop::Spread(self.text(s.argument.span()).to_string()))
                        }
                        ObjectPropertyKind::ObjectProperty(p) => {
                            if p.kind != PropertyKind::Init || p.method || p.computed {
                                return None;
                            }
                            let PropertyKey::StaticIdentifier(name) = &p.key else { return None };
                            if name.name == "key" {
                                return None;
                            }
                            attributes.push(Prop::Named(
                                name.name.to_string(),
                                self.text(p.value.span()).to_string(),
                            ));
                        }
                    }
                }
            }
            let key = match call.arguments.get(1) {
                Some(k) => Some(self.text(k.as_expression()?.span()).to_string()),
                None => None,
            };
            Some(self.element(view.name.as_str(), attributes, key))
        }
    }
    impl<'a> Visit<'a> for Finder<'_, '_> {
        fn visit_jsx_element(&mut self, e: &JSXElement<'a>) {
            if let Some(node) = self.node(e) {
                self.edits.push((e.span, node));
                return;
            }
            self.visit_jsx_opening_element(&e.opening_element);
            for child in &e.children {
                self.visit_jsx_child(child);
            }
        }
        fn visit_jsx_child(&mut self, child: &JSXChild<'a>) {
            // `{toElement(X({ … }))}` among children: the element itself, out of its braces.
            if self.jsx
                && let JSXChild::ExpressionContainer(c) = child
                && let Some(oxc_ast::ast::Expression::CallExpression(call)) =
                    c.expression.as_expression().map(|e| e.without_parentheses())
                && let Some(element) = self.inline_call(call)
            {
                self.edits.push((c.span, element));
                return;
            }
            oxc_ast_visit::walk::walk_jsx_child(self, child);
        }
        fn visit_call_expression(&mut self, call: &oxc_ast::ast::CallExpression<'a>) {
            if self.jsx
                && let Some(element) = self.inline_call(call)
            {
                self.edits.push((call.span, element));
                return;
            }
            oxc_ast_visit::walk::walk_call_expression(self, call);
        }
    }
    let jsx = source_type.is_jsx();
    let module_names = top_level_names(&parsed.program);
    let mut finder =
        Finder { source, names, edits: Vec::new(), jsx, embeds: false, drawn: Vec::new(), module_names };
    finder.visit_program(&parsed.program);
    if finder.edits.is_empty() {
        return None;
    }
    let mut out = source.to_string();
    let mut edits = finder.edits;
    edits.sort_by_key(|(span, _)| std::cmp::Reverse(span.start));
    for (span, text) in edits {
        out.replace_range(span.start as usize..span.end as usize, &text);
    }
    let out = import_to_element(&out, &parsed.program);
    let out = if finder.embeds {
        // `Embed` beside `toElement`, from the module the file reads the language from.
        let allocator = Allocator::default();
        let parsed = Parser::new(&allocator, &out, source_type).parse();
        if parsed.diagnostics.has_errors() {
            return Some(out);
        }
        import_language_name(&out, &parsed.program, "Embed")
    } else {
        out
    };
    Some(with_components(&out, source_type, &finder.drawn))
}

/// The names `program` binds at its top: its imports' locals, its declarations' names.
fn top_level_names(program: &oxc_ast::ast::Program) -> Vec<String> {
    use oxc_ast::ast::{Declaration, Statement};
    let mut out = Vec::new();
    let declaration = |d: &Declaration, out: &mut Vec<String>| match d {
        Declaration::VariableDeclaration(v) => {
            for declarator in &v.declarations {
                out.extend(declarator.id.get_binding_identifiers().iter().map(|b| b.name.to_string()));
            }
        }
        Declaration::FunctionDeclaration(f) => out.extend(f.id.as_ref().map(|i| i.name.to_string())),
        Declaration::ClassDeclaration(c) => out.extend(c.id.as_ref().map(|i| i.name.to_string())),
        _ => {}
    };
    for statement in &program.body {
        match statement {
            Statement::ImportDeclaration(i) => {
                for s in i.specifiers.iter().flatten() {
                    out.push(s.local().name.to_string());
                }
            }
            Statement::ExportDeclaration(e) => declaration(&e.declaration, &mut out),
            _ => {
                if let Some(d) = statement.as_declaration() {
                    declaration(d, &mut out);
                }
            }
        }
    }
    out
}

/// The module's component drawing `view`: `PostItemView` (`ListView` → `ListViewElement`), or
/// that with a number when the module already holds the name for something else.
fn component_name(source: &str, view: &str) -> String {
    let base = if view.ends_with("View") { format!("{view}Element") } else { format!("{view}View") };
    let mut name = base.clone();
    let mut n = 2;
    loop {
        if source.contains(&component_declaration(&name, view)) || !holds_word(source, &name) {
            return name;
        }
        name = format!("{base}{n}");
        n += 1;
    }
}

/// Whether `source` names `word` (a whole identifier).
fn holds_word(source: &str, word: &str) -> bool {
    let ident = |c: char| c.is_ascii_alphanumeric() || c == '_' || c == '$';
    source
        .match_indices(word)
        .any(|(i, _)| !source[..i].ends_with(ident) && !source[i + word.len()..].starts_with(ident))
}

/// `const PostItemView = (props) => toElement(PostItem(props));`, typed by the view's own props
/// (a view with none takes none). A component of the module's own, made once: React keeps its
/// identity, and the React Compiler compiles it and the components drawing it.
fn component_declaration(name: &str, view: &str) -> String {
    format!(
        "const {name} = (props: Parameters<typeof {view}> extends [] ? Record<string, never> : NonNullable<Parameters<typeof {view}>[number]>) => toElement(({view} as (...args: unknown[]) => ReturnType<typeof {view}>)(props));"
    )
}

/// `source` declaring the component of each of `views` it does not declare yet, after its imports.
fn with_components(source: &str, source_type: SourceType, views: &[(String, String)]) -> String {
    let declarations: Vec<String> = views
        .iter()
        .map(|(view, component)| component_declaration(component, view))
        .filter(|declaration| !source.contains(declaration.as_str()))
        .collect();
    if declarations.is_empty() {
        return source.to_string();
    }
    let allocator = Allocator::default();
    let parsed = Parser::new(&allocator, source, source_type).parse();
    let after_imports = parsed
        .program
        .body
        .iter()
        .filter_map(|s| match s {
            oxc_ast::ast::Statement::ImportDeclaration(i) => Some(i.span.end as usize),
            _ => None,
        })
        .max()
        .unwrap_or(0);
    let mut out = source.to_string();
    let block = format!(
        "\n\n// Each migrated view drawn through a component of this module's own (never an inline\n// `toElement(X({{ … }}))` in a render, which makes the React Compiler skip the component).\n{}",
        declarations.join("\n")
    );
    let block = if after_imports == 0 { format!("{}\n", block.trim_start()) } else { block };
    out.insert_str(after_imports, &block);
    out
}

/// `source` (a TS module at `filename`) importing `toElement` from the language, if it does not.
pub fn with_to_element(source: &str, filename: &str) -> Option<String> {
    let allocator = Allocator::default();
    let source_type = SourceType::from_path(filename).unwrap_or_else(|_| SourceType::tsx());
    let parsed = Parser::new(&allocator, source, source_type).parse();
    if parsed.diagnostics.has_errors() {
        return None;
    }
    Some(import_to_element(source, &parsed.program))
}

/// The language's core entry: `toElement`, `Embed` and `isNode` without the root's families. The
/// root pulls every family (overlays, AutoHideBar, motion, AlertDialog) into an app's common
/// chunk: +10.85 KiB on Mention, against +0.07 KiB from the core entry (lang-ship-4).
const CORE: &str = concat!("@oxy.so/bloom-language", "/core");
/// The names a TS importer takes from the core entry, not the root.
const CORE_NAMES: &[&str] = &["toElement", "Embed", "isNode"];

/// `source` importing `toElement` from the language (beside its other names when it already
/// imports from it). `program` is the module before the edits, whose imports come first.
fn import_to_element(source: &str, program: &oxc_ast::ast::Program) -> String {
    import_language_name(source, program, "toElement")
}

/// `source` importing the language's `name` (`toElement`, `Embed`) from its core entry, beside the
/// module's own core import when it has one; the core names a root import holds move there with
/// it (a root import of only those becomes the core import).
fn import_language_name(source: &str, program: &oxc_ast::ast::Program, name: &str) -> String {
    use oxc_ast::ast::{ImportDeclarationSpecifier as Specifier, Statement};
    let local_is = |s: &Specifier, n: &str| matches!(s, Specifier::ImportSpecifier(i) if i.local.name == n);
    // Each edit replaces a range: the core names leave a root import, or the import goes.
    let mut edits: Vec<(usize, usize, String)> = Vec::new();
    let mut moved: Vec<String> = Vec::new();
    let mut has_name = false;
    // Where a name joins the module's own core import (after its last name).
    let mut core_end: Option<usize> = None;
    // A root import that held only core names: the core import takes its place.
    let mut emptied: Option<(usize, usize)> = None;
    let mut last_import_end = 0;
    for statement in &program.body {
        let Statement::ImportDeclaration(import) = statement else { continue };
        last_import_end = import.span.end as usize;
        if import.import_kind.is_type() {
            continue;
        }
        let specifiers: &[Specifier] = match &import.specifiers {
            Some(s) => s,
            None => &[],
        };
        let from = import.source.value.as_str();
        if from == Some(CORE) {
            has_name |= specifiers.iter().any(|s| local_is(s, name));
            if let Some(last @ Specifier::ImportSpecifier(_)) = specifiers.last() {
                core_end = Some(last.span().end as usize);
            }
            continue;
        }
        if from != Some(LANGUAGE) {
            continue;
        }
        // A default or namespace import (`import * as L`) stays as it is.
        if specifiers.iter().any(|s| !matches!(s, Specifier::ImportSpecifier(_))) {
            has_name |= specifiers.iter().any(|s| local_is(s, name));
            continue;
        }
        let is_core = |s: &Specifier| {
            matches!(s, Specifier::ImportSpecifier(i)
                if !i.import_kind.is_type() && CORE_NAMES.contains(&i.imported.name().as_str()))
        };
        let (core, kept): (Vec<&Specifier>, Vec<&Specifier>) = specifiers.iter().partition(|s| is_core(s));
        // A name the core entry does not hold (none today) stays where the module has it.
        has_name |= kept.iter().any(|s| local_is(s, name));
        if core.is_empty() {
            continue;
        }
        has_name |= core.iter().any(|s| local_is(s, name));
        let text = |s: &Specifier| source[s.span().start as usize..s.span().end as usize].to_string();
        moved.extend(core.iter().map(|s| text(s)));
        let (start, end) = (import.span.start as usize, import.span.end as usize);
        if kept.is_empty() {
            match emptied {
                None => emptied = Some((start, end)),
                // A second: removed with its line.
                Some(_) => {
                    let end = if source[end..].starts_with('\n') { end + 1 } else { end };
                    edits.push((start, end, String::new()));
                }
            }
        } else {
            let first = specifiers[0].span().start as usize;
            let last = specifiers[specifiers.len() - 1].span().end as usize;
            edits.push((first, last, kept.iter().map(|s| text(s)).collect::<Vec<_>>().join(", ")));
        }
    }
    if !has_name {
        moved.push(name.to_string());
    }
    if moved.is_empty() {
        return source.to_string();
    }
    let names = moved.join(", ");
    match (core_end, emptied) {
        (Some(at), _) => {
            edits.push((at, at, format!(", {names}")));
            if let Some((start, end)) = emptied {
                let end = if source[end..].starts_with('\n') { end + 1 } else { end };
                edits.push((start, end, String::new()));
            }
        }
        (None, Some((start, end))) => {
            edits.push((start, end, format!("import {{ {names} }} from '{CORE}';")))
        }
        (None, None) => {
            edits.push((last_import_end, last_import_end, format!("\nimport {{ {names} }} from '{CORE}';")))
        }
    }
    // Back to front, so each range is still the source's.
    edits.sort_by_key(|(start, _, _)| std::cmp::Reverse(*start));
    let mut out = source.to_string();
    for (start, end, text) in edits {
        out.replace_range(start..end, &text);
    }
    out
}

/// The slot props a view module's `.d.bloom.ts` declares (`readonly children: Child | ReactElement`),
/// by the props interface that holds them: what a TS platform fork reading that interface gets
/// as a language node or a React element, never a `ReactNode`.
pub fn declared_slots(dts: &str) -> Vec<(String, Vec<String>)> {
    let mut out: Vec<(String, Vec<String>)> = Vec::new();
    let mut current: Option<(String, Vec<String>)> = None;
    for line in dts.lines() {
        let line = line.trim();
        if let Some(rest) = line.strip_prefix("export interface ") {
            let name: String = rest.chars().take_while(|c| c.is_alphanumeric() || *c == '_').collect();
            current = Some((name, Vec::new()));
        } else if line == "}" {
            if let Some((name, slots)) = current.take()
                && !slots.is_empty()
            {
                out.push((name, slots));
            }
        } else if let Some((_, slots)) = current.as_mut()
            && let Some(field) = line.strip_prefix("readonly ")
            && let Some((key, ty)) = field.split_once(':')
            && ty.trim().trim_end_matches(';').split('|').map(str::trim).any(|t| t == "Child")
            && ty.contains("ReactElement")
        {
            slots.push(key.trim_end_matches('?').trim().to_string());
        }
    }
    out
}

/// `source`, a TS platform fork of a written view module (`X.web.tsx` beside `X.bloom`), with each
/// slot prop it draws (`{children}`, `Embed(children)`, a branch of a drawn `?:`) drawn as what it
/// is: a React element as itself, a language node through `toElement`. Its props interface is the
/// `.d.bloom.ts`'s now (`slots`: interface → slot props), whose slots are `Child | ReactElement`.
/// `None` when it draws none.
pub fn draw_fork_slots(source: &str, filename: &str, slots: &[(String, Vec<String>)]) -> Option<String> {
    use oxc_ast::ast::{
        BindingPattern, CallExpression, Expression, FormalParameters, JSXExpression, JSXExpressionContainer,
        PropertyKey, TSType,
    };
    if slots.is_empty() {
        return None;
    }
    let allocator = Allocator::default();
    let source_type = SourceType::from_path(filename).unwrap_or_else(|_| SourceType::tsx());
    let parsed = Parser::new(&allocator, source, source_type).parse();
    if parsed.diagnostics.has_errors() {
        return None;
    }
    struct Finder<'s> {
        slots: &'s [(String, Vec<String>)],
        /// The slot props' local names in the function being walked.
        bound: Vec<String>,
        edits: Vec<Span>,
    }
    impl Finder<'_> {
        /// The locals a `({ children }: XProps)` parameter binds to `XProps`'s slots.
        fn slot_locals(&self, params: &FormalParameters) -> Vec<String> {
            let Some(first) = params.items.first() else { return Vec::new() };
            let BindingPattern::ObjectPattern(pattern) = &first.pattern else { return Vec::new() };
            let Some(annotation) = first.type_annotation.as_ref() else { return Vec::new() };
            let TSType::TSTypeReference(reference) = &annotation.type_annotation else { return Vec::new() };
            let oxc_ast::ast::TSTypeName::IdentifierReference(name) = &reference.type_name else {
                return Vec::new();
            };
            let Some((_, keys)) = self.slots.iter().find(|(i, _)| i == name.name.as_str()) else {
                return Vec::new();
            };
            pattern
                .properties
                .iter()
                .filter_map(|p| {
                    let PropertyKey::StaticIdentifier(key) = &p.key else { return None };
                    let BindingPattern::BindingIdentifier(local) = &p.value else { return None };
                    keys.iter().any(|k| k == key.name.as_str()).then(|| local.name.to_string())
                })
                .collect()
        }
        /// Enters a function: its parameters' names shadow the slots outside, and a slot-typed
        /// parameter binds its own. The names before, to restore.
        fn scoped(&mut self, params: &FormalParameters) -> Vec<String> {
            let saved = self.bound.clone();
            let mut own: Vec<String> = Vec::new();
            for item in &params.items {
                match &item.pattern {
                    BindingPattern::BindingIdentifier(id) => own.push(id.name.to_string()),
                    BindingPattern::ObjectPattern(o) => {
                        own.extend(o.properties.iter().filter_map(|p| match &p.value {
                            BindingPattern::BindingIdentifier(id) => Some(id.name.to_string()),
                            _ => None,
                        }))
                    }
                    _ => {}
                }
            }
            self.bound.retain(|b| !own.contains(b));
            let locals = self.slot_locals(params);
            self.bound.extend(locals);
            saved
        }
        /// An expression whose value is drawn: a slot read here is drawn as what it holds.
        fn drawn<'a>(&mut self, e: &Expression<'a>) {
            match e {
                Expression::Identifier(id) if self.bound.iter().any(|b| b == id.name.as_str()) => {
                    self.edits.push(id.span);
                }
                Expression::ParenthesizedExpression(p) => self.drawn(&p.expression),
                Expression::ConditionalExpression(c) => {
                    self.visit_expression(&c.test);
                    self.drawn(&c.consequent);
                    self.drawn(&c.alternate);
                }
                Expression::LogicalExpression(l) => {
                    self.visit_expression(&l.left);
                    self.drawn(&l.right);
                }
                _ => self.visit_expression(e),
            }
        }
    }
    impl<'a> Visit<'a> for Finder<'_> {
        fn visit_function(&mut self, f: &oxc_ast::ast::Function<'a>, flags: oxc_syntax::scope::ScopeFlags) {
            let saved = self.scoped(&f.params);
            oxc_ast_visit::walk::walk_function(self, f, flags);
            self.bound = saved;
        }
        fn visit_arrow_function_expression(&mut self, f: &oxc_ast::ast::ArrowFunctionExpression<'a>) {
            let saved = self.scoped(&f.params);
            oxc_ast_visit::walk::walk_arrow_function_expression(self, f);
            self.bound = saved;
        }
        fn visit_jsx_expression_container(&mut self, c: &JSXExpressionContainer<'a>) {
            match &c.expression {
                JSXExpression::EmptyExpression(_) => {}
                other => {
                    if let Some(e) = other.as_expression() {
                        self.drawn(e);
                    }
                }
            }
        }
        fn visit_call_expression(&mut self, call: &CallExpression<'a>) {
            if matches!(&call.callee, Expression::Identifier(id) if id.name == "Embed")
                && let [arg] = call.arguments.as_slice()
                && let Some(e) = arg.as_expression()
            {
                self.drawn(e);
                return;
            }
            oxc_ast_visit::walk::walk_call_expression(self, call);
        }
        fn visit_return_statement(&mut self, r: &oxc_ast::ast::ReturnStatement<'a>) {
            // `return playback ? <X>{children}</X> : children` in a component: what it returns is drawn.
            if let Some(e) = &r.argument {
                self.drawn(e);
            }
        }
    }
    let mut finder = Finder { slots, bound: Vec::new(), edits: Vec::new() };
    finder.visit_program(&parsed.program);
    if finder.edits.is_empty() {
        return None;
    }
    finder.edits.sort_by_key(|s| s.start);
    let mut out = source.to_string();
    for span in finder.edits.iter().rev() {
        let name = &source[span.start as usize..span.end as usize];
        out.replace_range(
            span.start as usize..span.end as usize,
            &format!("(isValidElement({name}) ? {name} : toElement({name}))"),
        );
    }
    let out = import_language_name(&out, &parsed.program, "toElement");
    let imports_it = parsed.program.body.iter().any(|s| {
        let oxc_ast::ast::Statement::ImportDeclaration(import) = s else { return false };
        import.source.value == "react"
            && import.specifiers.iter().flatten().any(|s| {
                matches!(s, oxc_ast::ast::ImportDeclarationSpecifier::ImportSpecifier(i) if i.local.name == "isValidElement" && !i.import_kind.is_type())
            })
    });
    Some(if imports_it { out } else { format!("import {{ isValidElement }} from 'react';\n{out}") })
}

#[cfg(test)]
mod tests {
    /// A TS importer takes `toElement` from the core entry, never the root (lang-ship-4: the root
    /// is +10.85 KiB in Mention's common chunk, the core entry +0.07 KiB).
    #[test]
    fn to_element_comes_from_the_core_entry() {
        let out =
            super::with_to_element("import { View } from 'react-native';\n\nexport const A = 1;\n", "a.tsx")
                .unwrap();
        assert_eq!(
            out,
            "import { View } from 'react-native';\nimport { toElement } from '@oxy.so/bloom-language/core';\n\nexport const A = 1;\n"
        );
    }

    /// The root's core names move with it: a root import of only those becomes the core import,
    /// and one with other names keeps them.
    #[test]
    fn the_roots_core_names_move_to_the_core_entry() {
        let only = super::with_to_element(
            "import { Embed } from '@oxy.so/bloom-language';\nconst x = 1;\n",
            "a.tsx",
        )
        .unwrap();
        assert_eq!(only, "import { Embed, toElement } from '@oxy.so/bloom-language/core';\nconst x = 1;\n");
        let mixed = super::with_to_element(
            "import { HStack, Embed, type Child } from '@oxy.so/bloom-language';\nconst x = 1;\n",
            "a.tsx",
        )
        .unwrap();
        assert_eq!(
            mixed,
            "import { HStack, type Child } from '@oxy.so/bloom-language';\nimport { Embed, toElement } from '@oxy.so/bloom-language/core';\nconst x = 1;\n"
        );
    }

    /// A module that imports the core entry already gets the name beside its others; one that
    /// imports `toElement` from it is left alone.
    #[test]
    fn an_existing_core_import_takes_the_names() {
        let joined = super::with_to_element(
            "import { toElement as el } from '@oxy.so/bloom-language';\nimport { isNode } from '@oxy.so/bloom-language/core';\n",
            "a.tsx",
        )
        .unwrap();
        assert_eq!(
            joined,
            "import { isNode, toElement as el, toElement } from '@oxy.so/bloom-language/core';\n"
        );
        let done = "import { toElement } from '@oxy.so/bloom-language/core';\nconst x = 1;\n";
        assert_eq!(super::with_to_element(done, "a.tsx").unwrap(), done);
    }

    use super::*;

    #[test]
    fn a_fork_draws_the_written_modules_slots_as_nodes_or_elements() {
        let dts = "export interface PanelProps {\n  readonly title: string;\n  readonly children: Child | ReactElement;\n}\n";
        let slots = declared_slots(dts);
        assert_eq!(slots, vec![("PanelProps".to_string(), vec!["children".to_string()])]);
        let fork = "import { Embed, VStack } from '@oxy.so/bloom-language';\nimport type { PanelProps } from './Panel';\n\
export function Panel({ title, children }: PanelProps) {\n  return <div title={title}>{open ? children : null}</div>;\n}\n\
export function Other({ children }: { children: ReactNode }) {\n  return <div>{children}</div>;\n}\n\
export const Rail = ({ children }: PanelProps) => VStack(Embed(children));\n";
        let out = draw_fork_slots(fork, "Panel.web.tsx", &slots).unwrap();
        assert!(out.starts_with("import { isValidElement } from 'react';\n"));
        assert!(out.contains("import { VStack } from '@oxy.so/bloom-language';"), "{out}");
        assert!(out.contains("import { Embed, toElement } from '@oxy.so/bloom-language/core';"), "{out}");
        assert!(out.contains("{open ? (isValidElement(children) ? children : toElement(children)) : null}"));
        assert!(out.contains("VStack(Embed((isValidElement(children) ? children : toElement(children))))"));
        // A component of its own whose `children` is a `ReactNode` keeps it.
        assert!(out.contains("return <div>{children}</div>;"));
    }
}

//! `Embed(…)`: the boundary to React disappears where `.bloom` has the same
//! thing. A TS component is a node with its props by name (spec 7.2), which
//! bloomc compiles back to `Embed(jsx(C, props))`; an embedded tree
//! (`Embed(<>{toElement(x)}</>)`) is the tree itself; a render-prop
//! (`Embed((render) => <Link …>{render(x)}</Link>)`) is the component with `x`
//! as its builder, compiled to the same render-prop.

use oxc_ast::ast::{
    Argument, BindingPattern, CallExpression, Expression, JSXAttributeItem, JSXAttributeName,
    JSXAttributeValue, JSXChild, JSXElement, JSXElementName, JSXExpression, JSXFragment,
    JSXMemberExpressionObject,
};
use oxc_span::GetSpan;

use crate::module::Tr;

thread_local! {
    /// Whether FlatList is written as VirtualList (`crate::migrate` retries a file without).
    static VIRTUAL_LISTS: std::cell::Cell<bool> = const { std::cell::Cell::new(true) };
    /// Whether this migration wrote one.
    static WROTE_VIRTUAL_LIST: std::cell::Cell<bool> = const { std::cell::Cell::new(false) };
}

pub fn set_virtual_lists(on: bool) {
    VIRTUAL_LISTS.with(|v| v.set(on));
}

pub fn reset_virtual_lists() {
    WROTE_VIRTUAL_LIST.with(|v| v.set(false));
}

pub fn wrote_virtual_lists() -> bool {
    WROTE_VIRTUAL_LIST.with(|v| v.get())
}

impl Tr<'_> {
    pub fn embed(&mut self, call: &CallExpression) -> String {
        let [arg] = call.arguments.as_slice() else {
            return self.refuse("embed:arity", "`Embed` with other than one argument", call.span);
        };
        match arg {
            Argument::JSXElement(el) => self.component(el),
            Argument::JSXFragment(fragment) => {
                let children: Vec<&JSXChild> = fragment.children.iter().filter(|c| !is_blank(c)).collect();
                match children.as_slice() {
                    [JSXChild::ExpressionContainer(c)] => match self.to_element_arg(&c.expression) {
                        Some(inner) => self.expr(inner),
                        None => self.refuse(
                            "embed:fragment",
                            "an `Embed` fragment that is not one `toElement(…)`",
                            fragment.span,
                        ),
                    },
                    // `Embed(<><X … /></>)`: the one element, a node (thread-preferences' trailing
                    // `<Button>`).
                    [JSXChild::Element(el)] => self.component(el),
                    // Several children: the fragment's children, one `Group`.
                    [_, _, ..] => self.fragment_value(fragment),
                    // `Embed(<></>)`: an element that draws nothing, an empty `Group`.
                    [] => format!("{} {{}}", self.name("Group", fragment.span)),
                    _ => self.refuse(
                        "embed:fragment",
                        "an `Embed` fragment that is not one `toElement(…)`",
                        fragment.span,
                    ),
                }
            }
            Argument::ArrowFunctionExpression(arrow) => {
                let param = match arrow.params.items.as_slice() {
                    [p] => match &p.pattern {
                        BindingPattern::BindingIdentifier(id) => Some(id.name.to_string()),
                        _ => None,
                    },
                    _ => None,
                };
                let (Some(param), Some(Expression::JSXElement(el))) =
                    (param, arrow.get_expression().map(|e| e.without_parentheses()))
                else {
                    return self.refuse(
                        "embed:render",
                        "an `Embed` render function that is not one element",
                        arrow.span,
                    );
                };
                let saved = self.scope.render.replace(param);
                let out = self.component(el);
                self.scope.render = saved;
                out
            }
            // JSX (or a conditional of it) is a node now: the boundary goes.
            // (A mapped list stays a value: `xs.map { … }`, one `[View]`.)
            other if self.is_view(other.to_expression()) => match other.to_expression().without_parentheses()
            {
                Expression::CallExpression(call) if crate::expr::is_map(call) => {
                    self.expr(other.to_expression())
                }
                e => self.child(e),
            },
            other => {
                // A TS value that is already a React node: it stays embedded.
                let value = self.expr(other.to_expression());
                format!("{}({value})", self.name("Embed", call.callee.span()))
            }
        }
    }

    /// `toElement(x)` (or the render prop's `render(x)`): `x`.
    fn to_element_arg<'a>(&self, e: &'a JSXExpression<'a>) -> Option<&'a Expression<'a>> {
        let Some(Expression::CallExpression(call)) = e.as_expression() else { return None };
        let Expression::Identifier(id) = &call.callee else { return None };
        let renders =
            self.is_lang(&id.name, "toElement") || self.scope.render.as_deref() == Some(id.name.as_str());
        match call.arguments.as_slice() {
            [arg] if renders => arg.as_expression(),
            _ => None,
        }
    }

    /// `<C a={x} b>…</C>` as `C(a: x, b: true) { … }`.
    pub fn component(&mut self, el: &JSXElement) -> String {
        if let Some(gated) = self.gated_element(el) {
            return gated;
        }
        if let Some(list) = self.virtual_list(el) {
            return list;
        }
        let name = match &el.opening_element.name {
            JSXElementName::IdentifierReference(id) => {
                // A local memo alias draws its view (`Tr::view_aliases`).
                let name =
                    self.view_aliases.get(id.name.as_str()).cloned().unwrap_or_else(|| id.name.to_string());
                self.import_name(&name, id.span)
            }
            JSXElementName::MemberExpression(m) => {
                let mut parts = vec![m.property.name.to_string()];
                let mut object = &m.object;
                loop {
                    match object {
                        JSXMemberExpressionObject::IdentifierReference(id) => {
                            parts.push(self.import_name(&id.name, id.span));
                            break;
                        }
                        JSXMemberExpressionObject::MemberExpression(inner) => {
                            parts.push(inner.property.name.to_string());
                            object = &inner.object;
                        }
                        JSXMemberExpressionObject::ThisExpression(t) => {
                            return self.refuse("class", "`this` in JSX", t.span);
                        }
                    }
                }
                parts.reverse();
                parts.join(".")
            }
            JSXElementName::Identifier(id) => {
                return self.refuse("jsx:host", format!("the host element `<{}>`", id.name), id.span);
            }
            other => return self.refuse("jsx:name", "a namespaced JSX name", other.span()),
        };
        if el.opening_element.type_arguments.is_some() {
            return self.refuse("ts:type-arguments", "type arguments on a JSX element", el.span);
        }
        let mut props = Vec::new();
        let mut node_id = None;
        for attribute in &el.opening_element.attributes {
            let note = self.note(attribute.span().start);
            match attribute {
                // `{...p}`: its fields as arguments, where JSX put them (a later prop wins).
                JSXAttributeItem::SpreadAttribute(s) => {
                    // `{...props}` of props written out (2.0 has no `..props`): each stored
                    // property by name, but those a later prop gives (JSX's later prop wins).
                    if let Expression::Identifier(id) = s.argument.without_parentheses()
                        && let Some(fields) = self.whole_props_fields(&id.name)
                    {
                        let later: Vec<String> = el
                            .opening_element
                            .attributes
                            .iter()
                            .skip_while(|a| a.span() != attribute.span())
                            .filter_map(|a| match a {
                                JSXAttributeItem::Attribute(a) => match &a.name {
                                    JSXAttributeName::Identifier(k) => Some(k.name.to_string()),
                                    _ => None,
                                },
                                _ => None,
                            })
                            .collect();
                        // The callee's literal defaults are this view's too, so the forward fits.
                        if let Some(defaults) = self.literal_defaults.get(name.as_str()).cloned() {
                            for (key, value) in defaults {
                                if fields.contains(&key)
                                    && !self.scope.field_defaults.iter().any(|(k, _)| *k == key)
                                {
                                    self.scope.field_defaults.push((key, value));
                                }
                            }
                        }
                        for f in fields.iter().filter(|f| !later.contains(f)) {
                            let value = self.name(f, id.span);
                            props.push(format!("{f}: {value}"));
                        }
                        continue;
                    }
                    let value = self.expr(&s.argument);
                    props.push(format!("{note}..{value}"));
                }
                JSXAttributeItem::Attribute(a) => {
                    let JSXAttributeName::Identifier(key) = &a.name else {
                        props.push(self.refuse("jsx:name", "a namespaced prop", a.span));
                        continue;
                    };
                    if key.name == "key" {
                        // A JSX `key` is the node's `.id(…)`.
                        node_id = Some(match &a.value {
                            Some(JSXAttributeValue::StringLiteral(s)) => {
                                crate::expr::quote(s.value.as_str().unwrap_or_default())
                            }
                            Some(JSXAttributeValue::ExpressionContainer(c)) => {
                                match c.expression.as_expression() {
                                    Some(e) => self.expr(e),
                                    None => self.refuse("jsx:key", "an empty `key`", a.span),
                                }
                            }
                            _ => self.refuse("jsx:key", "a `key` that is not a value", a.span),
                        });
                        continue;
                    }
                    let value = match &a.value {
                        None => "true".to_string(),
                        Some(JSXAttributeValue::StringLiteral(s)) => {
                            crate::expr::quote(s.value.as_str().unwrap_or_default())
                        }
                        Some(JSXAttributeValue::ExpressionContainer(c)) => match c.expression.as_expression()
                        {
                            Some(e) => self.prop_value(e),
                            None => self.refuse("jsx:empty", "an empty prop expression", c.span),
                        },
                        Some(other) => self.refuse("jsx:element-prop", "an element as a prop", other.span()),
                    };
                    // `aria-pressed={x}`: a name Bloom cannot label, passed as JSX passes it (a
                    // spread of a one-entry dictionary).
                    if key.name.contains('-') {
                        props.push(format!("{note}..[{}: {value}]", crate::expr::quote(&key.name)));
                        continue;
                    }
                    props.push(format!("{note}{}: {value}", key.name));
                }
            }
        }
        // A TS component's children of text and values (`<Text>Host</Text>`, `<C>({count})</C>`):
        // the `children` string React hands it.
        let text_children = !self.views.contains(name.as_str())
            && el.children.iter().any(|c| matches!(c, JSXChild::Text(t) if !t.value.trim().is_empty()));
        if text_children && let Some(text) = self.text_value(&el.children) {
            props.push(format!("children: {text}"));
            let node = format!("{name}({})", props.join(", "));
            return match node_id {
                Some(key) => format!("{node}.id({key})"),
                None => node,
            };
        }
        let lines = self.jsx_children(&el.children);
        // `<React.Fragment key={k}>…</React.Fragment>`: its children, one keyed `Group`.
        let fragment = match name.split_once('.') {
            Some((ns, "Fragment")) => self.react.get(ns).is_some_and(|e| e == "default" || e == "*"),
            None => self.react.get(&name).is_some_and(|e| e == "Fragment"),
            _ => false,
        };
        if fragment && props.is_empty() {
            self.used.remove(name.split('.').next().unwrap_or_default());
            let group = format!("{} {{\n{lines}\n}}", self.name("Group", el.span));
            return match node_id {
                Some(key) => format!("{group}.id({key})"),
                None => group,
            };
        }
        // A view of this module takes its children as the `children` prop (a `View`):
        // one view, or a `Group` of them.
        if !lines.is_empty() && self.views.contains(name.as_str()) {
            let single = el.children.iter().filter(|c| !is_blank(c)).count() == 1
                && !lines.starts_with("if ")
                && !lines.starts_with("for ");
            let children = if single {
                lines.clone()
            } else {
                format!("{} {{\n{lines}\n}}", self.name("Group", el.span))
            };
            props.push(format!("children: {children}"));
            let node = format!("{name}({})", props.join(", "));
            return match node_id {
                Some(key) => format!("{node}.id({key})"),
                None => node,
            };
        }
        let head = format!("{name}({})", props.join(", "));
        let node = if lines.is_empty() { head } else { format!("{head} {{\n{lines}\n}}") };
        match node_id {
            Some(key) => format!("{node}.id({key})"),
            None => node,
        }
    }

    /// JSX children as builder lines: `{toElement(x)}` is `x`, `{cond && x}` an `if`,
    /// `{xs.map(…)}` a `for`, an element a node, a fragment its children.
    /// `<Gate flag><X … /></Gate>`, `Gate` a TS import with a `.bloom` `struct Gate: ViewModifier`
    /// (`props::view_modifier_module`): the child with the gate applied, `X(…).modifier(Gate(flag:
    /// true))`, as a modifier is never drawn itself (B0421).
    fn gated_element(&mut self, el: &JSXElement) -> Option<String> {
        use oxc_ast::ast::{JSXAttributeItem, JSXAttributeName, JSXAttributeValue};
        let JSXElementName::IdentifierReference(gate) = &el.opening_element.name else { return None };
        let specifier = self.import_sources.get(gate.name.as_str())?.clone();
        let bloom = crate::props::view_modifier_module(&self.filename, &specifier, &gate.name)?;
        let mut inner = el.children.iter().filter(|c| match c {
            JSXChild::Text(t) => !t.value.trim().is_empty(),
            _ => true,
        });
        let (Some(JSXChild::Element(child)), None) = (inner.next(), inner.next()) else { return None };
        let mut args = Vec::new();
        for attr in &el.opening_element.attributes {
            let JSXAttributeItem::Attribute(a) = attr else { return None };
            let JSXAttributeName::Identifier(key) = &a.name else { return None };
            let value = match &a.value {
                None => "true".to_string(),
                Some(JSXAttributeValue::ExpressionContainer(c)) => self.expr(c.expression.as_expression()?),
                Some(JSXAttributeValue::StringLiteral(l)) => format!("{:?}", l.value.as_str()),
                _ => return None,
            };
            args.push(format!("{}: {value}", key.name));
        }
        let drawn = self.component(child);
        self.used.insert(gate.name.to_string());
        if !self.gate_imports.iter().any(|(n, ..)| *n == gate.name.as_str()) {
            self.gate_imports.push((gate.name.to_string(), specifier, bloom));
        }
        Some(format!("{drawn}.modifier({}({}))", gate.name, args.join(", ")))
    }

    pub fn jsx_children(&mut self, children: &oxc_allocator::Vec<JSXChild>) -> String {
        let mut lines = Vec::new();
        for child in children {
            if is_blank(child) {
                continue;
            }
            let line = match child {
                JSXChild::ExpressionContainer(c) => match self.to_element_arg(&c.expression) {
                    Some(inner) => self.child(inner),
                    None => match c.expression.as_expression() {
                        Some(e) => self.child(e),
                        None => continue,
                    },
                },
                JSXChild::Element(inner) => self.component(inner),
                JSXChild::Fragment(f) => self.jsx_children(&f.children),
                JSXChild::Text(t) => self.refuse("jsx:text", "text inside a TS component", t.span),
                JSXChild::Spread(s) => self.refuse("jsx:child", "a spread child `{...xs}`", s.span),
            };
            lines.push(line);
        }
        lines.join("\n")
    }

    /// Children that are text and values only (`Participants ({n})`, `{t('a')} · @{handle}`): one
    /// string, with JSX's whitespace (each line trimmed where it meets a line break, blank lines
    /// dropped, the rest joined by a space). `None` when a child is an element, a view, nothing,
    /// or a condition (`{a && 'x'}` draws nothing where a string would print `false`).
    fn text_value(&mut self, children: &oxc_allocator::Vec<JSXChild>) -> Option<String> {
        let drawn: Vec<&JSXChild> = children.iter().filter(|c| !is_blank(c)).collect();
        let values_only = !drawn.is_empty()
            && drawn.iter().all(|c| match c {
                JSXChild::ExpressionContainer(e) => e.expression.as_expression().is_some_and(|e| {
                    !self.is_view(e)
                        && !crate::expr::is_nothing(e)
                        && !matches!(
                            e.without_parentheses(),
                            Expression::LogicalExpression(_)
                                | Expression::ConditionalExpression(_)
                                | Expression::BooleanLiteral(_)
                                | Expression::JSXElement(_)
                                | Expression::JSXFragment(_)
                        )
                }),
                JSXChild::Text(_) => true,
                _ => false,
            });
        if !values_only {
            return None;
        }
        let mut out = String::from("\"");
        for child in children {
            match child {
                JSXChild::ExpressionContainer(e) => {
                    let Some(value) = e.expression.as_expression() else { continue };
                    // `{' · '}`: its text in the string.
                    if let Expression::StringLiteral(s) = value.without_parentheses() {
                        out.push_str(&crate::expr::escape(s.value.as_str().unwrap_or_default()));
                        continue;
                    }
                    let value = self.expr(value);
                    out.push_str(&format!("${{{value}}}"));
                }
                JSXChild::Text(t) => out.push_str(&crate::expr::escape(&jsx_text(t.value.as_str()))),
                _ => {}
            }
        }
        out.push('"');
        Some(out)
    }

    /// A fragment as one value: its only child, or a `Group` of them.
    pub fn fragment_value(&mut self, f: &JSXFragment) -> String {
        let count = f.children.iter().filter(|c| !is_blank(c)).count();
        // `<>{time}{count > 1 ? " · n" : ""}</>` (a prop): text of values, one string.
        if count > 1
            && let Some(text) = self.text_value(&f.children)
        {
            return text;
        }
        let lines = self.jsx_children(&f.children);
        match count {
            0 => self.refuse("jsx:fragment", "an empty fragment", f.span),
            1 => lines,
            _ => format!("Group {{\n{lines}\n}}"),
        }
    }

    /// React Native's `<FlatList data={xs} renderItem={row} …/>` as Bloom's
    /// `VirtualList(xs, row)` with its props as the list's modifiers (main's ruling: a behaviour
    /// proof, render-2's list trace, as Bloom's VirtualList is FlashList on native):
    ///
    /// | FlatList | VirtualList |
    /// |---|---|
    /// | `keyExtractor={k}` | `.itemKey(k)` |
    /// | `keyboardShouldPersistTaps="handled"` | `.keyboardTaps(.handled)` |
    /// | `ListHeaderComponent`, `ListFooterComponent`, `ListEmptyComponent` | `.headerContent(…)`, `.footerContent(…)`, `.emptyState(…)` |
    /// | `onEndReached={f}` | `.onEndReached(f)` |
    ///
    /// | `onEndReachedThreshold={0.4}` | `.onEndReached(f, 0.4)` |
    /// | `showsVerticalScrollIndicator={false}` | `.scrollbar(.never)` |
    /// | `className="flex-1"`, `"max-h-[300px]"` | `.flex("1")`, `.frame(maxHeight: "300")` (a length token) |
    ///
    /// The row is a name (a row function or closure of the view), which `virtual_list_rows`
    /// writes in Swift's form (`VirtualList(xs) { item in row(item) }`), or an inline
    /// `({ item }) => …`, the trailing row itself. A list with any other prop, another class, a
    /// spread or children stays React Native's.
    fn virtual_list(&mut self, el: &JSXElement) -> Option<String> {
        if !VIRTUAL_LISTS.with(|v| v.get()) {
            return None;
        }
        let JSXElementName::IdentifierReference(id) = &el.opening_element.name else { return None };
        if self.import_sources.get(id.name.as_str()).map(String::as_str) != Some("react-native")
            || id.name != "FlatList"
            || el.children.iter().any(|c| !is_blank(c))
            || el.opening_element.type_arguments.is_some()
        {
            return None;
        }
        const MODIFIERS: [(&str, &str); 5] = [
            ("keyExtractor", "itemKey"),
            ("ListHeaderComponent", "headerContent"),
            ("ListFooterComponent", "footerContent"),
            ("ListEmptyComponent", "emptyState"),
            ("onEndReached", "onEndReached"),
        ];
        let mut data = None;
        let mut row = None;
        let mut inline_row = None;
        let mut taps = None;
        let mut threshold = None;
        let mut indicators = None;
        let mut classes: Vec<String> = Vec::new();
        let mut modifiers: Vec<(&str, &Expression)> = Vec::new();
        for attribute in &el.opening_element.attributes {
            let JSXAttributeItem::Attribute(a) = attribute else { return None };
            let JSXAttributeName::Identifier(key) = &a.name else { return None };
            match (key.name.as_str(), &a.value) {
                ("keyboardShouldPersistTaps", Some(JSXAttributeValue::StringLiteral(v)))
                    if matches!(v.value.as_str(), Some("always" | "never" | "handled")) =>
                {
                    taps = v.value.as_str().map(str::to_string);
                }
                // NativeWind's classes on the list's own box: the modifiers the codemod writes.
                ("className", Some(JSXAttributeValue::StringLiteral(v))) => {
                    for class in v.value.as_str()?.split_whitespace() {
                        let modifier = if class == "flex-1" {
                            ".flex(\"1\")".to_string()
                        } else {
                            let px = class.strip_prefix("max-h-[")?.strip_suffix("px]")?;
                            // A length the language has a token for (`300`; `340` has none).
                            if !bloom_lang::is_token("length", px) {
                                return None;
                            }
                            format!(".frame(maxHeight: \"{px}\")")
                        };
                        classes.push(modifier);
                    }
                }
                ("onEndReachedThreshold", Some(JSXAttributeValue::ExpressionContainer(c))) => {
                    let Some(Expression::NumericLiteral(n)) = c.expression.as_expression() else {
                        return None;
                    };
                    threshold = Some(n.raw.as_ref().map_or_else(|| n.value.to_string(), |r| r.to_string()));
                }
                ("showsVerticalScrollIndicator", Some(JSXAttributeValue::ExpressionContainer(c))) => {
                    let Some(Expression::BooleanLiteral(b)) = c.expression.as_expression() else {
                        return None;
                    };
                    // Shown is the default; hidden is `.scrollbar(.never)`.
                    indicators = (!b.value).then_some("never");
                }
                (name, Some(JSXAttributeValue::ExpressionContainer(c))) => {
                    let value = c.expression.as_expression()?;
                    match name {
                        "data" => data = Some(value),
                        // A row the view names: an inline row is not proven yet.
                        "renderItem" => match value.without_parentheses() {
                            Expression::Identifier(_) => row = Some(value),
                            // `({ item }) => …`: the trailing row.
                            Expression::ArrowFunctionExpression(arrow) => {
                                let [param] = arrow.params.items.as_slice() else { return None };
                                let BindingPattern::ObjectPattern(pattern) = &param.pattern else {
                                    return None;
                                };
                                let only_item = pattern.rest.is_none()
                                    && matches!(pattern.properties.as_slice(), [p] if !p.computed
                                        && p.shorthand
                                        && crate::view::key_name(&p.key).as_deref() == Some("item"));
                                if !only_item || arrow.r#async {
                                    return None;
                                }
                                inline_row = Some(value);
                            }
                            _ => return None,
                        },
                        _ => {
                            let (_, modifier) = MODIFIERS.iter().find(|(prop, _)| *prop == name)?;
                            modifiers.push((modifier, value));
                        }
                    }
                }
                _ => return None,
            }
        }
        let data = data?;
        let head = self.name("VirtualList", id.span);
        let mut out = match (row, inline_row) {
            (Some(row), None) => {
                let data = self.expr(data);
                let row = self.expr(row);
                format!("{head}({data}, {row})")
            }
            (None, Some(arrow)) => {
                let data = self.expr(data);
                let closure = self.expr(arrow);
                format!("{head}({data}) {}", item_row(&closure)?)
            }
            _ => return None,
        };
        if threshold.is_some() && !modifiers.iter().any(|(m, _)| *m == "onEndReached") {
            return None;
        }
        for (modifier, value) in modifiers {
            let value = self.prop_value(value);
            match (&threshold, modifier) {
                (Some(threshold), "onEndReached") => {
                    out.push_str(&format!(".onEndReached({value}, {threshold})"))
                }
                _ => out.push_str(&format!(".{modifier}({value})")),
            }
        }
        if let Some(taps) = taps {
            out.push_str(&format!(".keyboardTaps({})", crate::expr::quote(&taps)));
        }
        if let Some(indicators) = indicators {
            out.push_str(&format!(".scrollbar({})", crate::expr::quote(indicators)));
        }
        for class in classes {
            out.push_str(&class);
        }
        WROTE_VIRTUAL_LIST.with(|v| v.set(true));
        Some(out)
    }

    /// A prop: a JSX element there is a component node too.
    fn prop_value(&mut self, e: &Expression) -> String {
        match e.without_parentheses() {
            Expression::JSXElement(el) => self.component(el),
            Expression::JSXFragment(f) => self.fragment_value(f),
            other => self.expr(other),
        }
    }
}

/// A JSX text as React reads it: each line trimmed where it meets a line break, blank lines
/// dropped, the others joined by a space (`<T>\n  Accounts in\n  this pack\n</T>` is
/// "Accounts in this pack"; `<T> ({n})</T>` keeps its leading space).
fn jsx_text(raw: &str) -> String {
    let lines: Vec<&str> = raw.split('\n').collect();
    let last = lines.len() - 1;
    lines
        .iter()
        .enumerate()
        .map(|(i, line)| {
            let line = if i > 0 { line.trim_start_matches([' ', '\t', '\r']) } else { line };
            if i < last { line.trim_end_matches([' ', '\t', '\r']) } else { line }
        })
        .filter(|line| !line.is_empty())
        .collect::<Vec<_>>()
        .join(" ")
}

fn is_blank(child: &JSXChild) -> bool {
    match child {
        JSXChild::Text(t) => t.value.trim().is_empty(),
        JSXChild::ExpressionContainer(c) => matches!(c.expression, JSXExpression::EmptyExpression(_)),
        _ => false,
    }
}

/// A row closure as translated (`{ arg in\n let { item } = arg\n body }`, typed or not) as
/// Swift's trailing row, `{ item in body }`.
fn item_row(closure: &str) -> Option<String> {
    let inner = closure.trim().strip_prefix('{')?.strip_suffix('}')?;
    let (head, body) = inner.split_once(" in")?;
    let param = head.trim();
    if !(param == "arg" || param.starts_with("arg:")) {
        return None;
    }
    let body = body.trim_start();
    let body = body.strip_prefix("let { item } = arg")?;
    let word = |c: char| c.is_alphanumeric() || c == '_';
    if body.match_indices("arg").any(|(i, _)| {
        !body[..i].chars().next_back().is_some_and(word) && !body[i + 3..].chars().next().is_some_and(word)
    }) {
        return None;
    }
    Some(format!("{{ item in\n{}\n}}", body.trim()))
}

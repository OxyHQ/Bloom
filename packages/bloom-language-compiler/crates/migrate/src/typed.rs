//! JS members that bloomc's types name. A member the codemod could not type is
//! written as JS wrote it (`picked.has(id)`); bloomc then says what the receiver
//! is (B0209 "`Set<String>` has no method `has`") and the member becomes its
//! `.bloom` name. Only receivers whose type has the member under another name are
//! rewritten; anything else stays an error (a refusal).
//!
//! A guard the source had (`?.`, `?.[`, `?.(`, `??`) is never dropped here, even where TS types
//! the value present: JS reads it at run time (a cache, a test's `as never`), so it stays as
//! written and bloomc keeps it on a TS value. A Bloom value bloomc says is never `none` refuses.

use bloom_lang::Diagnostic;
use std::collections::HashMap;

/// `source` with each member bloomc named respelled, or `None` when there is none. `ts` is the
/// file's TS text: a fallback the codemod wrote itself is told from the source's by it.
pub fn fix(source: &str, diagnostics: &[Diagnostic], ts: &str) -> Option<String> {
    let mut edits: Vec<(usize, usize, String)> = Vec::new();
    for d in diagnostics {
        let (start, end) = (d.span.start as usize, d.span.end as usize);
        let Some(text) = source.get(start..end) else { continue };
        let receiver = d.message.strip_prefix('`').and_then(|m| m.split_once('`')).map(|(r, _)| r);
        let list = receiver.is_some_and(|r| r.starts_with('['));
        let collection = receiver.is_some_and(|r| r.starts_with("Set<") || r.starts_with("Map<"));
        let edit = match (d.code, text) {
            // `s.has(x)`, `m.size`: a Bloom `Set`/`Map` has `contains` and `count`.
            ("B0209", "has") if collection => Some((start, end, "contains".to_string())),
            // `n.toFixed(d)`: Bloom's `n.formatted(fractionDigits: d)` (`Int` and `Float`).
            ("B0209", "toFixed")
                if matches!(receiver, Some("Int" | "Float" | "Int?" | "Float?"))
                    && source[end..].starts_with('(')
                    && !source[end..].starts_with("()") =>
            {
                Some((start, end + 1, "formatted(fractionDigits: ".to_string()))
            }
            // `n.toLocaleString()`: JS's default is 0 to 3 fraction digits (FormatStyle, #1065); an
            // `Int` has none.
            ("B0209", "toLocaleString")
                if matches!(receiver, Some("Int" | "Float")) && source[end..].starts_with("()") =>
            {
                let digits = if receiver == Some("Float") { "fractionDigits: 0...3" } else { "" };
                Some((start, end + 2, format!("formatted({digits})")))
            }
            ("B0205", "size") if collection => Some((start, end, "count".to_string())),
            // A JS URL's `hostname`, `pathname` and `href` on the stdlib's `URL` (`URL(string:)`).
            ("B0205", "hostname" | "pathname" | "href") if receiver == Some("URL") => {
                let field = match text {
                    "hostname" => "host",
                    "pathname" => "path",
                    _ => "absoluteString",
                };
                Some((start, end, field.to_string()))
            }
            // A JS regex's `re.test(s)` / `re.exec(s)` on the stdlib's `Regex`.
            ("B0209" | "B0205", "test") if receiver == Some("Regex") => {
                Some((start, end, "isMatch".to_string()))
            }
            // `m[n]` of a JS match (`exec`'s): the stdlib match's `group(n)`.
            ("B0201", n)
                if d.message == "expected `KeyPath<RegexMatch, _>`, found `Int`"
                    && n.chars().all(|c| c.is_ascii_digit())
                    && source[..start].ends_with('[')
                    && source[end..].starts_with(']') =>
            {
                Some((start - 1, end + 1, format!(".group({n})")))
            }
            ("B0209" | "B0205", "exec") if receiver == Some("Regex") && source[end..].starts_with('(') => {
                Some((start, end + 1, "firstMatch(in: ".to_string()))
            }
            // `a === b` on what has no equality (a TS object holding a function, a class
            // instance): JS compared the references, which is Swift's `===` (`!==`).
            ("B0210", _)
                if let Some(op) = ["==", "!="].into_iter().find(|op| d.message.starts_with(&format!("`{op}` cannot compare")))
                    // An object that holds what has no equality (a function); a type parameter
                    // or a value has no identity either (B0210 again).
                    && d.message.contains(" (it holds ")
                    && text.matches(&format!(" {op} ")).count() == 1 =>
            {
                let at = start + text.find(&format!(" {op} ")).unwrap_or_default() + 1;
                Some((at, at + 2, format!("{op}=")))
            }
            // `m.values()`, `m.keys()`, `m.entries()`: a Bloom `Map`/`Set`'s lists.
            ("B0209", "values" | "keys" | "entries") if collection && source[end..].starts_with("()") => {
                Some((start, end + 2, text.to_string()))
            }
            // `xs.some(f)`, `xs.every(f)`: a Bloom list's `any` and `all`.
            ("B0209", "some") if list => Some((start, end, "any".to_string())),
            ("B0209", "every") if list => Some((start, end, "all".to_string())),
            // `p.catch((e) => …)` as a statement, on a promise bloomc types: a task that awaits it,
            // `task { do { try await p } catch let e { … } }`.
            ("B0209", "catch")
                if receiver.is_some_and(|r| r.starts_with("Promise<")) && source[..start].ends_with('.') =>
            {
                promise_catch(source, start, end)
            }
            // A state read after the handler wrote it: React's closure reads the value of its
            // render, so the read is a snapshot taken before the first write.
            ("B0410", _) if text.chars().all(|c| c.is_alphanumeric() || c == '_') => {
                first_write(source, start, text).map(|line_start| {
                    let snapshot = format!("{text}Before");
                    let indent: String = source[line_start..].chars().take_while(|c| *c == ' ').collect();
                    let declared = format!("let {snapshot} = {text}\n");
                    let already = source[line_start..start].contains(&declared)
                        || source[..line_start].trim_end().ends_with(declared.trim_end())
                        || edits
                            .iter()
                            .any(|(a, b, t)| *a == line_start && *b == line_start && t.contains(&snapshot));
                    if !already {
                        edits.push((line_start, line_start, format!("{indent}let {snapshot} = {text}\n")));
                    }
                    (start, end, snapshot)
                })
            }
            // `xs = xs.add(x)` on a Bloom `Set`: TS's `add` mutates and returns the set, so the
            // assignment is the set with it inserted (`delete` is likewise `removing`; a `Map`'s
            // `set` is `setting`).
            ("B0209", "add" | "delete" | "set")
                if receiver.is_some_and(|r| collection_method(r, text).is_some())
                    && source[..start].ends_with('.')
                    && {
                        let before = &source[..start - 1];
                        let line = &before[before.rfind('\n').map_or(0, |i| i + 1)..];
                        let receiver_text = line.rsplit([' ', '(']).next().unwrap_or("");
                        !receiver_text.is_empty()
                            && (line.trim_start().starts_with(&format!("{receiver_text} = "))
                                || line.contains(&format!("{{ {receiver_text} = ")))
                    } =>
            {
                Some((
                    start,
                    end,
                    collection_method(receiver.unwrap_or(""), text).unwrap_or(text).to_string(),
                ))
            }
            // `new Set(xs).add(x)`: JS copies the set, then adds to the copy; with value semantics
            // that is `xs.inserting(x)` (`delete`: `removing`; `new Map(m).set(k, v)`:
            // `m.setting(k, v)`).
            ("B0209", "add" | "delete" | "set")
                if let Some(method) = receiver.and_then(|r| collection_method(r, text))
                    && source[..start].ends_with(").")
                    && let Some(kind) = receiver.map(|r| &r[..3])
                    && let Some(open) = source[..start - 2].rfind(&format!("{kind}("))
                    && source[..open].ends_with(|c: char| !(c.is_alphanumeric() || c == '_' || c == '.'))
                    && source[open + 4..start - 2]
                        .chars()
                        .all(|c| c.is_alphanumeric() || c == '_' || c == '.')
                    && !source[open + 4..start - 2].is_empty() =>
            {
                let copied = &source[open + 4..start - 2];
                Some((open, end, format!("{copied}.{method}")))
            }
            // `const x = f<T>(…)` where `f` returns a generic `G<T>`, not `T` itself
            // (`useInfiniteCatalogSearch<Row>(…)`): the binding is typed `G<T>`.
            ("B0201", _)
                if let Some((expected, found)) = d
                    .message
                    .strip_prefix("expected `")
                    .and_then(|m| m.split_once("`, found `"))
                    .and_then(|(e, f)| Some((e, f.strip_suffix('`')?)))
                    && found.ends_with("<_>")
                    && found.matches('_').count() == 1
                    && !expected.contains('_')
                    && text.ends_with(')')
                    && let Some(annotation) =
                        source[..start].strip_suffix(" = ").and_then(|b| b.strip_suffix(expected))
                    && annotation.ends_with(": ")
                    && annotation[annotation.rfind('\n').map_or(0, |i| i + 1)..]
                        .trim_start()
                        .starts_with("let ") =>
            {
                let at = annotation.len();
                let generic = &found[..found.len() - 3];
                // `G` comes from the callee's module: imported beside it, as a type.
                let callee = &text[..text.find('(').unwrap_or(0)];
                let imported = |line: &str| {
                    line.starts_with("import {") && line.split(['{', '}', ',', ' ']).any(|w| w == generic)
                };
                if !source.lines().any(imported)
                    && let Some(line) = source.lines().find(|l| {
                        l.starts_with("import {") && l.split(['{', '}', ',', ' ']).any(|w| w == callee)
                    })
                    && let Some(close) = line.rfind(" }")
                {
                    let line_at = line.as_ptr() as usize - source.as_ptr() as usize;
                    let insert = line_at + close;
                    if !edits.iter().any(|(a, _, t)| *a == insert && t.contains(generic)) {
                        edits.push((insert, insert, format!(", type {generic}")));
                    }
                }
                Some((at, at + expected.len(), found.replace('_', expected)))
            }
            // `0..<n` with a `Float` bound (a TS `number` given to `Array.from({ length })`, which
            // truncates it): `0..<Int(n)` (Swift's `Int(_:)` truncates).
            ("B0201", _)
                if d.message == "expected `Int`, found `Float`"
                    && (source[..start].ends_with("..<") || source[..start].ends_with("..<(")) =>
            {
                Some((start, end, format!("Int({text})")))
            }
            // `a !== b` of a function's type parameter `T`: Swift's `<T: Equatable>`. (A caller's
            // `T` that is not `Equatable`, a TS object compared by identity, stays an error.)
            ("B0210", _)
                if let Some(param) = d
                    .message
                    .strip_prefix("`==` cannot compare `")
                    .or_else(|| d.message.strip_prefix("`!=` cannot compare `"))
                    .and_then(|m| m.strip_suffix('`'))
                    && param.chars().all(|c| c.is_alphanumeric() || c == '_')
                    && let Some(fn_at) = source[..start].rfind("fn ")
                    && let Some(open) = source[fn_at..].find('<').map(|i| fn_at + i)
                    && let Some(close) = source[open..].find('>').map(|i| open + i)
                    && source[fn_at + 3..open].chars().all(|c| c.is_alphanumeric() || c == '_')
                    && let Some(at) = source[open + 1..close]
                        .split(',')
                        .scan(open + 1, |pos, part| {
                            let here = *pos;
                            *pos += part.len() + 1;
                            Some((here, part))
                        })
                        .find(|(_, part)| part.trim() == param)
                        .map(|(here, part)| here + part.find(param).unwrap_or(0)) =>
            {
                let insert = at + param.len();
                if !edits.iter().any(|(a, _, t)| *a == insert && t == ": Equatable") {
                    edits.push((insert, insert, ": Equatable".to_string()));
                }
                None
            }
            // `xs.slice(0, n)` with a TS `number` bound: JS's `slice` truncates it, `Int(n)`.
            ("B0201", _)
                if d.message == "expected `Int`, found `Float`"
                    && text.chars().all(|c| c.is_alphanumeric() || c == '_' || c == '.')
                    && (source[end..].starts_with(')') || source[end..].starts_with(','))
                    && enclosing_call(source, start).is_some_and(|callee| callee.ends_with(".slice")) =>
            {
                Some((start, end, format!("Int({text})")))
            }
            // `xs[i]` with a TS callback's `index: number` (a `Float` that is a whole number): the
            // element at `Int(i)`.
            ("B0201", _)
                if d.message == "expected `Int`, found `Float`"
                    && (source[..start].ends_with('[') || source[..start].ends_with("?["))
                    && source[end..].starts_with(']')
                    && text.chars().all(|c| c.is_alphanumeric() || c == '_') =>
            {
                Some((start, end, format!("Int({text})")))
            }
            // `n = value` where `@state n = 7` took an `Int` from its literal but TS's state is a
            // `number`: the state is a `Float` (`@state n: Float = 7`).
            ("B0201", _)
                if d.message == "expected `Int`, found `Float`"
                    && source[..start].trim_end().ends_with(" =")
                    && !source[..start].trim_end().ends_with("==") =>
            {
                let before = source[..start].trim_end().trim_end_matches('=').trim_end();
                let name_start =
                    before.rfind(|c: char| !(c.is_alphanumeric() || c == '_')).map_or(0, |i| i + 1);
                let name = &before[name_start..];
                let decl = format!("@state {name} = ");
                source.find(&decl).filter(|_| !name.is_empty()).and_then(|at| {
                    let value_at = at + decl.len();
                    let literal: String =
                        source[value_at..].chars().take_while(|c| c.is_ascii_digit()).collect();
                    let after = source[value_at + literal.len()..].chars().next();
                    (!literal.is_empty() && after.is_none_or(|c| c == '\n' || c == ' ')).then(|| {
                        (
                            at + "@state ".len() + name.len(),
                            at + "@state ".len() + name.len(),
                            ": Float".to_string(),
                        )
                    })
                })
            }
            // `xs.count < max` with a `Float` max (a TS `number`): JS compared numbers, so the
            // count is read as one, `xs.count.toFloat() < max`.
            // A string where a view is expected (TS's `ReactNode` takes one): its text node.
            ("B0201", _)
                if matches!(
                    d.message.as_str(),
                    "expected `View`, found `String`" | "expected `View?`, found `String`"
                ) && !text.starts_with("RawText(") =>
            {
                Some((start, end, format!("RawText({text})")))
            }
            // `cond && { opacity: 0.5 }` in a TS style list (`[styles.row, dim && { opacity: 0.5 }]`): JS
            // hands React Native `false` or the object, and it skips the `false`; in Bloom the value is
            // the object or none, `(cond ? { opacity: 0.5 } : none)`.
            ("B0201", _)
                if d.message.starts_with("expected `Bool`, found `{")
                    && source[..start].trim_end().ends_with("&&")
                    && let Some(left) = operand_start(source, source[..start].trim_end().len() - 2)
                    && source[end..].trim_start().starts_with([',', ']', ')']) =>
            {
                let amp = source[..start].trim_end().len() - 2;
                let test = source[left..amp].trim();
                Some((left, end, format!("({test} ? {text} : none)")))
            }
            // A number where a view is expected (`<Text style={…}>{count}</Text>`, a TS component's
            // child): React Native draws it as its text, so it is the text node of its string.
            ("B0201", _)
                if matches!(
                    d.message.as_str(),
                    "expected `View`, found `Int`"
                        | "expected `View?`, found `Int`"
                        | "expected `View`, found `Double`"
                        | "expected `View?`, found `Double`"
                        | "expected `View`, found `Float`"
                        | "expected `View?`, found `Float`"
                ) && crate::expr::is_postfix_text(text)
                    && (line_is(source, start, end) || braced(source, start, end)) =>
            {
                Some((start, end, format!("RawText(\"\\({text})\")")))
            }
            // An optional string where an optional view is expected (a TS `ReactNode` handed on:
            // pokes' `meta` to ProfileCard's): its text node when present, Swift's `Optional.map`.
            ("B0201", _) if d.message == "expected `View?`, found `String?`" => {
                let simple = text.chars().all(|c| c.is_alphanumeric() || c == '_' || c == '.');
                let value = if simple { text.to_string() } else { format!("({text})") };
                Some((start, end, format!("{value}.map {{ RawText($0) }}")))
            }
            // `Calendar.current.date(hour: h, …)` of a TS `number`: JS's date parts are truncated
            // (ToIntegerOrInfinity), so the part is `Int(h)`.
            ("B0201", _)
                if d.message == "expected `Int`, found `Float`"
                    && ["year: ", "month: ", "day: ", "hour: ", "minute: ", "second: "]
                        .iter()
                        .any(|l| source[..start].ends_with(l))
                    && source[start.saturating_sub(400)..start].rfind("Calendar").is_some_and(|at| {
                        let from = start.saturating_sub(400) + at;
                        source[from..start].contains(".date(")
                    }) =>
            {
                Some((start, end, format!("Int({text})")))
            }
            ("B0201", _) if d.message == "expected `Int`, found `Float`" => {
                let before = &source[..start];
                [" < ", " <= ", " > ", " >= ", " == ", " != "]
                    .iter()
                    .find(|op| before.ends_with(**op))
                    .and_then(|op| {
                        let left_end = start - op.len();
                        let left = &source[..left_end];
                        let left_start = left
                            .rfind(|c: char| !(c.is_alphanumeric() || matches!(c, '_' | '.' | '?' | '!')))
                            .map_or(0, |i| i + 1);
                        let operand = &source[left_start..left_end];
                        (!operand.is_empty() && operand.starts_with(|c: char| c.is_alphabetic()))
                            .then(|| (left_end, left_end, ".toFloat()".to_string()))
                    })
            }
            // A local `var` read by a closure (`task { await save(patch) }`) that nothing writes
            // after it: the closure reads its value then, a `let` bound before the closure's line.
            ("B0402", _) if text.chars().all(|c| c.is_alphanumeric() || c == '_') => {
                // The statement holding the closure: the nearest line up at the `var`'s indent.
                let decl = source[..start].rfind(&format!("var {text}"));
                let decl_line = decl.map_or(0, |d| source[..d].rfind('\n').map_or(0, |i| i + 1));
                let indent: String = source[decl_line..].chars().take_while(|c| *c == ' ').collect();
                let mut line_start = source[..start].rfind('\n').map_or(0, |i| i + 1);
                while line_start > decl_line
                    && source[line_start..].chars().take_while(|c| *c == ' ').count() > indent.len()
                {
                    line_start = source[..line_start - 1].rfind('\n').map_or(0, |i| i + 1);
                }
                let written_after = source[start..]
                    .lines()
                    .skip(1)
                    .take_while(|l| l.trim().is_empty() || l.len() - l.trim_start().len() >= indent.len())
                    .any(|l| {
                        let t = l.trim_start();
                        t.starts_with(&format!("{text} ="))
                            || t.starts_with(&format!("{text}."))
                            || t.starts_with(&format!("{text}["))
                    });
                let declared_var = decl.is_some_and(|d| d < line_start);
                (!written_after && declared_var).then(|| {
                    let snapshot = format!("{text}Now");
                    if !edits
                        .iter()
                        .any(|(a, b, t)| *a == line_start && *b == line_start && t.contains(&snapshot))
                    {
                        edits.push((line_start, line_start, format!("{indent}let {snapshot} = {text}\n")));
                    }
                    (start, end, snapshot)
                })
            }
            // A promise-returning call JS let go unawaited: started as a task.
            // A call of a module function the codemod made `async throws` (TS's rejection rejects
            // its promise): awaited, `try await f()`; handed on as TS's promise, a task of it.
            ("B0223", _) if d.message == "this call can throw, and it is not marked with `try`" => {
                let callee: String = text.chars().take_while(|c| c.is_alphanumeric() || *c == '_').collect();
                let declared = !callee.is_empty()
                    && text[callee.len()..].starts_with('(')
                    && [
                        format!("async fn {callee}("),
                        format!("async fn {callee}<"),
                        format!("func {callee}("),
                        format!("func {callee}<"),
                    ]
                    .iter()
                    .any(|head| {
                        source.match_indices(head.as_str()).any(|(at, _)| {
                            let sig = &source[at..];
                            let sig = &sig[..sig.find(" {\n").unwrap_or(sig.len())];
                            sig.contains(" throws")
                        })
                    });
                // A local async closure that awaits with `try` (TS's `const f = async (…) => …`,
                // called unawaited): `async throws` as well.
                let closure = !callee.is_empty()
                    && text[callee.len()..].starts_with('(')
                    && source.match_indices(&format!("let {callee} = {{")).any(|(at, _)| {
                        let open = at + format!("let {callee} = ").len();
                        block_end(source, open).is_some_and(|close| {
                            let inner = &source[open..close];
                            inner.contains("try await ") || inner.contains("(try await ")
                        })
                    });
                let declared = declared || closure;
                // The whole body of a closure (`{ signal, onClosed in showMenu({ … }) }`, TS's arrow
                // returning the promise of an `async throws` function of another module): the
                // closure returns its value, `try await` making it the same promise to TS.
                let head = source[..start].trim_end_matches([' ', '\t', '\n']);
                let whole_body = !callee.is_empty()
                    && text[callee.len()..].starts_with('(')
                    && head.ends_with(" in")
                    && head.rfind('{').is_some_and(|open| {
                        let params = &head[open + 1..head.len() - " in".len()];
                        params.split(',').all(|p| {
                            let p = p.split(':').next().unwrap_or_default().trim();
                            !p.is_empty() && p.chars().all(|c| c.is_alphanumeric() || c == '_')
                        })
                    })
                    && source[end..].trim_start_matches([' ', '\t', '\n']).starts_with('}');
                if whole_body && !declared {
                    Some((start, start, "try await ".to_string()))
                } else if !declared {
                    None
                } else if source[..start].ends_with("await ") {
                    Some((start - "await ".len(), start - "await ".len(), "try ".to_string()))
                } else if source[..start].ends_with("return ") {
                    // A closure that returned TS's promise (`({ pageParam }) => f(pageParam)`)
                    // returns its value from an async closure: the same promise to TS.
                    Some((start, start, "try await ".to_string()))
                } else {
                    Some((start, end, format!("task {{\ntry await {text}\n}}")))
                }
            }
            // TS's promise may reject: `try await`, unhandled as TS's was (main's ruling).
            // A throwing function handed on by name where a function value is expected
            // (`onPress: handleDelete`): the closure that calls it, `{ try await handleDelete() }`,
            // which bloomc takes where the reference is refused; its rejection stays unhandled,
            // as TS's was.
            ("B0201", _)
                if let Some((expected, found)) = d
                    .message
                    .strip_prefix("expected `")
                    .and_then(|m| m.split_once("`, found `"))
                    .map(|(e, f)| (e, f.trim_end_matches('`')))
                    && found.starts_with("async (")
                    && found.contains(") throws -> ")
                    && !expected.starts_with("async")
                    && text.chars().all(|c| c.is_alphanumeric() || c == '_' || c == '.')
                    && !text.is_empty() =>
            {
                let params = &found["async (".len()..found.find(") throws -> ").unwrap_or("async (".len())];
                let count = if params.trim().is_empty() { 0 } else { params.split(',').count() };
                let names: Vec<String> = (0..count).map(|i| format!("p{i}")).collect();
                let head = if names.is_empty() { String::new() } else { format!(" {} in", names.join(", ")) };
                Some((start, end, format!("{{{head} try await {text}({}) }}", names.join(", "))))
            }
            ("B0430", _) => Some((start, end, format!("task {{\ntry await {text}\n}}"))),
            // An async call a closure ends with, where the closure gives `Unit` (TS's unawaited
            // promise in a `then` callback): started as a task.
            ("B0201", _)
                if d.message == "expected `Unit`, found `async Unit`"
                    && text.ends_with(')')
                    && !text.starts_with('{')
                    && !source[..start].ends_with("await ") =>
            {
                Some((start, end, format!("task {{\ntry await {text}\n}}")))
            }
            // `await f()` of a call that is not async (TS awaited a plain value): the
            // call; a `task { await f() }` around it alone is the call too.
            ("B0215", _)
                if d.message.starts_with("`await` waits for an async call")
                    && source[..start].ends_with("await ") =>
            {
                let at = start - "await ".len();
                let before = source[..at].trim_end();
                let after = source[end..].trim_start();
                match (before.strip_suffix("task {"), after.starts_with('}')) {
                    (Some(head), true) => {
                        let close = end + (source[end..].len() - after.len()) + 1;
                        Some((head.len(), close, text.to_string()))
                    }
                    _ => Some((at, start, String::new())),
                }
            }
            // `typeof x === "string"` / `Array.isArray(x)` on a value bloomc types as
            // that (or its optional): the test is whether it is present.
            ("B0213", _) if d.message.starts_with("`is` tests a TS value, and this is `") => {
                let ty = d.message.split('`').nth(3).unwrap_or_default();
                let rest = &source[end..];
                let tested = rest.strip_prefix(" is ").and_then(|r| {
                    ["String", "Float", "Bool", "[Foreign]"].iter().find(|t| r.starts_with(**t)).copied()
                });
                let base = ty.strip_suffix('?').unwrap_or(ty);
                let same = match tested {
                    Some("[Foreign]") => base.starts_with('['),
                    Some(t) => base == t,
                    None => false,
                };
                match tested {
                    // `!(x is T)`: `x == none`, which narrows `x` after it as TS's test does.
                    Some(t)
                        if same && source[..start].ends_with("!(") && {
                            let close = end + " is ".len() + t.len();
                            source[close..].starts_with(')')
                        } =>
                    {
                        let close = end + " is ".len() + t.len() + 1;
                        let test = if ty.ends_with('?') { format!("{text} == none") } else { "false".into() };
                        Some((start - 2, close, test))
                    }
                    Some(t) if same => {
                        let close = end + " is ".len() + t.len();
                        let test = if ty.ends_with('?') { format!("{text} != none") } else { "true".into() };
                        Some((start, close, test))
                    }
                    _ => None,
                }
            }
            // `xs.filter((x): x is T => Boolean(x))` the codemod wrote `compactMap { x in !!x ? x :
            // none }` (or `compactMap { $0 }`), on a TS array (a `.map(…)` of a TS value): JS's
            // `filter` again, which is what the TS ran, `filter { x in !!x }` (`filter { !!$0 }`).
            ("B0601", "compactMap")
                if d.message.contains("is a Bloom list's") && source[..start].ends_with('.') =>
            {
                (|| {
                    let rest = &source[end..];
                    let open = rest.find('{').filter(|i| rest[..*i].trim().is_empty())?;
                    let close = rest[open..].find('}').map(|i| open + i)?;
                    let body = rest[open + 1..close].trim();
                    // `compactMap { $0 }`, the element's own presence.
                    if body == "$0" {
                        return Some((start, end + close + 1, "filter { !!$0 }".to_string()));
                    }
                    let (param, value) = body.split_once(" in ")?;
                    let param = param.trim();
                    let truthy = format!("!!{param} ? {param} : none");
                    let present = format!("{param} != none ? {param} : none");
                    let value = value.trim();
                    (param.chars().all(|c| c.is_alphanumeric() || c == '_')
                        && (value == truthy || value == present))
                        .then(|| (start, end + close + 1, format!("filter {{ {param} in !!{param} }}")))
                })()
            }
            // `xs.enumerated()`, `names.joined(", ")` on a TS value Bloom could not type (a
            // `Foreign<"P['k']">` member, a zustand selector's result): the list method is
            // Bloom's, so the binding is given its Bloom type, as bloomc's help says. The
            // elements are TS values (`[Foreign]`); `joined` takes strings (`[String]`). A `let`
            // is annotated (`let names: [String] = …`), a closure parameter too
            // (`{ (spine: [Foreign]) in`).
            ("B0601", method)
                if d.message.contains("is a Bloom list's") && source[..start].ends_with('.') =>
            {
                let before = &source[..start - 1];
                let name: String = before
                    .chars()
                    .rev()
                    .take_while(|c| c.is_alphanumeric() || *c == '_')
                    .collect::<Vec<_>>()
                    .into_iter()
                    .rev()
                    .collect();
                let preceded = before[..before.len() - name.len()].chars().next_back();
                let ty = if method == "joined" { "[String]" } else { "[Foreign]" };
                // A member chain (`x.tags.joined(",")`) has no binding to type: a member the
                // codemod renamed is TS's own again, as `foreign_js_names` writes it.
                let js = match method {
                    "joined" => Some("join"),
                    "contains" => Some("includes"),
                    "lowercased" => Some("toLowerCase"),
                    "uppercased" => Some("toUpperCase"),
                    "trimmed" => Some("trim"),
                    _ => None,
                };
                // `xs.enumerated().map { (i, x) in … }` on what has no binding to type (a member, a
                // destructured hook result): JS's own `map` with its index, `xs.map { x, i in … }`.
                let js_map =
                    || (method == "enumerated").then(|| enumerated_as_js_map(source, start)).flatten();
                if name.is_empty()
                    || name.starts_with(|c: char| c.is_ascii_digit())
                    || preceded.is_some_and(|c| c == '.' || c == '?')
                {
                    js.map(|js| (start, end, js.to_string())).or_else(js_map)
                } else {
                    let scope = &source[..start];
                    let word = |at: usize, len: usize| {
                        !scope[at + len..].starts_with(|c: char| c.is_alphanumeric() || c == '_')
                    };
                    let bound = [format!("let {name} = "), format!("var {name} = ")]
                        .iter()
                        .filter_map(|head| scope.rfind(head.as_str()).map(|at| (at + head.len() - 3, None)))
                        .chain(
                            [format!("{{ {name} in"), format!("{{\n{name} in")]
                                .iter()
                                .filter_map(|head| scope.rfind(head.as_str()))
                                .filter(|at| word(at + 2, name.len()))
                                .map(|at| (at + 2, Some(()))),
                        )
                        .max_by_key(|(at, _)| *at);
                    bound
                        .map(|(at, param)| match param {
                            None => (at, at, format!(": {ty}")),
                            Some(()) => (at, at + name.len(), format!("({name}: {ty})")),
                        })
                        .filter(|(a, ..)| !edits.iter().any(|(b, ..)| b == a))
                        .or_else(|| js.map(|js| (start, end, js.to_string())))
                        .or_else(js_map)
                }
            }
            // `s.substring(a, b)` from literal non-negative indices: Bloom's `slice`.
            ("B0209", "substring")
                if receiver == Some("String")
                    && source[end..]
                        .strip_prefix('(')
                        .is_some_and(|r| r.starts_with(|c: char| c.is_ascii_digit())) =>
            {
                Some((start, end, "slice".to_string()))
            }
            // `s.trimEnd()` / `s.trimStart()`: the standard library's `trimmingEnd()` /
            // `trimmingStart()` (JS's own, so the same whitespace).
            ("B0209", "trimEnd" | "trimStart")
                if receiver == Some("String") && source[end..].starts_with("()") =>
            {
                let name = if text == "trimEnd" { "trimmingEnd" } else { "trimmingStart" };
                Some((start, end, name.to_string()))
            }
            // Named arguments to a function whose one parameter is unnamed (a TS
            // options object, `(data: { text: string }) => void`): the record itself.
            // `t("k", defaultValue: "x")`, `f(id, kind: k)` to a TS function whose last parameter
            // is an options object: the trailing named arguments are that record.
            // `if let x = x` the codemod wrote for an optional's truthiness, where `x` is now a
            // `Bool` (spelled since): its truthiness, `if x`.
            ("B0303", _)
                if d.message.starts_with("`if let ")
                    && d.message.ends_with("unwraps an optional, and this is `Bool`") =>
            {
                let name = d.message["`if let ".len()..].split(' ').next().unwrap_or_default();
                let bind = format!("if let {name} = {name} ");
                let line = source[..start].rfind('\n').map_or(0, |i| i + 1);
                let line_end = source[start..].find('\n').map_or(source.len(), |i| start + i);
                source[line..line_end]
                    .find(&bind)
                    .filter(|_| name.chars().all(|c| c.is_alphanumeric() || c == '_'))
                    .map(|at| (line + at, line + at + bind.len(), format!("if {name} ")))
            }
            // `if let x = x { x }` the codemod wrote for an optional child, where bloomc has
            // narrowed `x` present (`tabBar ? Sticky { tabBar } : none`): the child itself.
            ("B0303", _)
                if d.message.starts_with("`if let ")
                    && d.message.ends_with("unwraps an optional, and this is `View`") =>
            {
                let name = d.message["`if let ".len()..].split(' ').next().unwrap_or_default();
                let whole = format!("if let {name} = {name} {{ {name} }}");
                let line = source[..start].rfind('\n').map_or(0, |i| i + 1);
                let line_end = source[start..].find('\n').map_or(source.len(), |i| start + i);
                source[line..line_end]
                    .find(&whole)
                    .filter(|_| name.chars().all(|c| c.is_alphanumeric() || c == '_'))
                    .map(|at| (line + at, line + at + whole.len(), name.to_string()))
            }
            // A function value TS typed with an optional parameter (`t: (key: string, o?: O) =>
            // string`) called without it: a Swift function type has no defaults, so it is `none`.
            ("B0207", _)
                if d.message.starts_with("missing argument(s): the ")
                    && d.message.split(", ").all(|m| m.ends_with("(unlabelled)"))
                    && source[..start].ends_with('(')
                    && source[end..].starts_with(')')
                    && options_record(source, start, end).is_none() =>
            {
                let callee: String = source[..start - 1]
                    .chars()
                    .rev()
                    .take_while(|c| c.is_alphanumeric() || *c == '_')
                    .collect::<Vec<_>>()
                    .into_iter()
                    .rev()
                    .collect();
                let missing = d.message.matches("(unlabelled)").count();
                let function_typed = !callee.is_empty()
                    && !source[..start - 1 - callee.len()].ends_with('.')
                    && source.contains(&format!("{callee}: ("));
                function_typed.then(|| {
                    let nones = vec!["none"; missing].join(", ");
                    let added = if text.trim().is_empty() { nones } else { format!(", {nones}") };
                    (end, end, added)
                })
            }
            // `t: t` (i18next's translator) handed to a TS helper that localizes itself now and no
            // longer takes it (main's ruling (a)): the argument goes.
            ("B0207" | "B0205", "t")
                if (d.message == "no parameter is named `t`" || d.message.ends_with("has no field `t`"))
                    && source[end..].starts_with(": t")
                    && !source[end + 3..].starts_with(|c: char| c.is_alphanumeric() || c == '_') =>
            {
                let stop = end + 3;
                let rest = &source[stop..];
                if let Some(after) = rest.strip_prefix(',') {
                    let skip = after.len() - after.trim_start_matches([' ', '\n']).len();
                    Some((start, stop + 1 + skip, String::new()))
                } else {
                    let before = source[..start].trim_end_matches([' ', '\n']);
                    match before.strip_suffix(',') {
                        Some(b) => Some((b.len(), stop, String::new())),
                        None => Some((start, stop, String::new())),
                    }
                }
            }
            ("B0207", _)
                if d.message.starts_with("no parameter is named `")
                    || (d.message.starts_with("missing argument(s): the ")
                        && d.message.ends_with("(unlabelled)")) =>
            {
                call_args(source, start, end).and_then(|(a, b)| options_record(source, a, b))
            }
            // JS `s.slice(n)` (to the end) on a plain receiver: Bloom's `slice` takes both ends.
            ("B0207", _)
                if d.message == "this takes 2 argument(s), not 1"
                    && source[..start].ends_with(".slice(")
                    && !text.trim_start().starts_with('-')
                    && source[end..].starts_with(')') =>
            {
                let dot = start - ".slice(".len();
                receiver_start(source, dot + 1).and_then(|at| {
                    let receiver = &source[at..dot];
                    (!receiver.is_empty()
                        && receiver.chars().all(|c| c.is_alphanumeric() || matches!(c, '_' | '.')))
                    .then(|| (end, end, format!(", {receiver}.count")))
                })
            }
            // JS `x.slice(-n)` (the last n): Swift's `suffix(n)` (a string's is its `utf16` view's,
            // in the 2.0 text, as JS counts it).
            ("B0207", _)
                if d.message == "this takes 2 argument(s), not 1"
                    && source[..start].ends_with(".slice(")
                    && source[end..].starts_with(')')
                    && text.trim_start().strip_prefix('-').is_some_and(|n| {
                        let n = n.trim();
                        !n.is_empty() && n.chars().all(|c| c.is_ascii_digit())
                    }) =>
            {
                let n = text.trim_start()[1..].trim().to_string();
                Some((start - ".slice(".len(), end + 1, format!(".suffix({n})")))
            }
            // A closure's optional parameters (`(a, b?: T) =>`, written `b: T?`) the call leaves out:
            // `none`, as JS passes `undefined`. (bloomc points at the last argument given.)
            ("B0207", _)
                if d.message.starts_with("missing argument(s): `")
                    && d.message != "missing argument(s): ``"
                    && source[end..].starts_with(')') =>
            {
                let missing = d.message.matches('`').count() / 2;
                Some((end, end, ", none".repeat(missing)))
            }
            // `X(a: x, b: y)` of a function that takes one unlabelled record (`func X(_ props: P)`,
            // a TS function of a props object now in Bloom): the labels are the record's fields.
            ("B0207", _)
                if d.message.starts_with("no parameter is named `")
                    && d.help.as_deref() == Some("the parameters are ") =>
            {
                call_args(source, start, end)
                    .filter(|(a, b)| {
                        let inner = source[*a..*b].trim();
                        !inner.starts_with('{')
                            && inner.split(',').next().is_some_and(|first| {
                                first.split_once(':').is_some_and(|(k, _)| {
                                    let k = k.trim();
                                    !k.is_empty() && k.chars().all(|c| c.is_alphanumeric() || c == '_')
                                })
                            })
                    })
                    .map(|(a, b)| (a, b, format!("{{ {} }}", source[a..b].trim())))
            }
            ("B0207", _) if d.message == "missing argument(s): ``" => call_args(source, start, end)
                .filter(|(a, b)| {
                    let inner = &source[*a..*b];
                    // Every argument named (`a: x, b: y`): one record.
                    inner.trim_start().starts_with(|c: char| c.is_alphabetic() || c == '_')
                        && inner.split(',').next().is_some_and(|first| {
                            first.split_once(':').is_some_and(|(k, _)| {
                                k.trim().chars().all(|c| c.is_alphanumeric() || c == '_')
                            })
                        })
                })
                .map(|(a, b)| (a, b, format!("{{ {} }}", source[a..b].trim()))),
            // `d.title` on a dictionary (TS's `Record<string, …>` read by a key): `d["title"]`.
            ("B0205", _)
                if receiver.is_some_and(|r| r.starts_with("[String: "))
                    && d.message.contains("has no member")
                    && text.chars().all(|c| c.is_alphanumeric() || c == '_')
                    && source[..start].ends_with('.') =>
            {
                let dot = if source[..start].ends_with("?.") { 2 } else { 1 };
                let open = if dot == 2 { "?[" } else { "[" };
                Some((start - dot, end, format!("{open}\"{text}\"]")))
            }
            // `X(props)`: TS's `createElement(X, props)`, a props object spread (`X(..props)`).
            ("B0207", _)
                if d.message == "a component takes its props by name"
                    && crate::expr::is_postfix_text(text) =>
            {
                Some((start, end, format!("..{text}")))
            }
            // `let s = useX().menu()`: the hook's call is a member of its own,
            // `let sHook = useX()`, then `let s = sHook.menu()`.
            ("B0420", _) if d.message.ends_with("is called outside a view member") => {
                let line_start = source[..start].rfind('\n').map_or(0, |i| i + 1);
                let head = &source[line_start..start];
                let name = head.trim_start().strip_prefix("let ").and_then(|h| h.strip_suffix(" = "));
                let call_end = source[end..].starts_with('(').then(|| matching_paren(source, end)).flatten();
                match (name, call_end) {
                    (Some(name), Some(close))
                        if name.chars().all(|c| c.is_alphanumeric() || c == '_')
                            && source[close..].starts_with('.') =>
                    {
                        let indent = &head[..head.len() - head.trim_start().len()];
                        let hook = format!("{name}Hook");
                        Some((
                            line_start,
                            close,
                            format!(
                                "{indent}let {hook} = {}\n{indent}let {name} = {hook}",
                                &source[start..close]
                            ),
                        ))
                    }
                    _ => None,
                }
            }
            // A list of views drawn as a child (`{rows}`): each of its views.
            ("B0201", _)
                if (d.message == "expected `View`, found `[View]`"
                    || d.message == "expected `View?`, found `[View]`")
                    && crate::expr::is_postfix_text(text)
                    && (line_is(source, start, end) || braced(source, start, end)) =>
            {
                Some((start, end, format!("for v in {text} {{ v }}")))
            }
            // A `[View?]` (TS's `Child[]`, `null`s drawn as nothing) as a child.
            ("B0201", _)
                if (d.message == "expected `View`, found `[View?]`"
                    || d.message == "expected `View?`, found `[View?]`")
                    && crate::expr::is_postfix_text(text)
                    && (line_is(source, start, end) || braced(source, start, end)) =>
            {
                Some((start, end, format!("for v in {text} {{ if let v = v {{ v }} }}")))
            }
            // An `if` with no `else`, the last view of a branch that must draw one (a view
            // function's `else if` holding `if note { … }`): a `Group`, which draws nothing when
            // the condition fails, as TS's `return undefined` did.
            ("B0201", _)
                if d.message == "expected `View`, found `View?`"
                    && source[start..].starts_with("if ")
                    && source[..start].trim_end_matches(' ').ends_with('\n')
                    && let Some(e) = if_chain_end(source, start) =>
            {
                Some((start, e, format!("Group {{\n{}\n}}", &source[start..e])))
            }
            // A `for` where one view is expected (an `if` branch given as a value): a `Group`.
            ("B0201", _)
                if d.message == "this block gives no value; expected `View`" && text.starts_with("for ") =>
            {
                block_end(source, start).map(|e| (start, e, format!("Group {{\n{}\n}}", &source[start..e])))
            }
            // `count > 1` on a `Float?`: JS compares `undefined` as `NaN` (false), as `0 > 1` is;
            // so for `> n` (n ≥ 0) and `>= n` (n > 0) the absent value is `0`.
            ("B0201", _)
                if (d.message == "`>` does not apply to `Float?`"
                    || d.message == "`>=` does not apply to `Float?`"
                    || d.message == "`>` does not apply to `Int?`"
                    || d.message == "`>=` does not apply to `Int?`")
                    && crate::expr::is_postfix_text(text) =>
            {
                let rest = source[end..].trim_start();
                let (op, after) = if let Some(a) = rest.strip_prefix(">=") {
                    (">=", a)
                } else if let Some(a) = rest.strip_prefix('>') {
                    (">", a)
                } else {
                    ("", rest)
                };
                let literal: String =
                    after.trim_start().chars().take_while(|c| c.is_ascii_digit() || *c == '.').collect();
                let n: Option<f64> = literal.parse().ok();
                let after_literal = after.trim_start()[literal.len()..].chars().next();
                let simple =
                    after_literal.is_none_or(|c| !(c.is_alphanumeric() || c == '_' || c == '.' || c == '('));
                match (op, n) {
                    (">", Some(n)) if n >= 0.0 && simple => Some((start, end, format!("({text} ?? 0)"))),
                    (">=", Some(n)) if n > 0.0 && simple => Some((start, end, format!("({text} ?? 0)"))),
                    // `i >= 0` on an index (`findIndex`): whether it was found.
                    _ => index_test(source, start, end, text),
                }
            }
            // `{}` where a dictionary is expected: the empty dictionary `[:]` (`{}` is a closure).
            ("B0201", "{}")
                if d.message.starts_with("expected `[") && d.message.ends_with("found `() -> Unit`") =>
            {
                Some((start, end, "[:]".to_string()))
            }
            // Text of an optional string: JS drew nothing for `undefined`.
            ("B0201", _)
                if d.message == "`String?` may be `none` here"
                    && (source[..start].ends_with("Text(") || source[..start].ends_with("RawText("))
                    && source[end..].starts_with(')') =>
            {
                Some((start, end, format!("{text} ?? \"\"")))
            }
            // `xs[i]?.x`: TS reads past the end as `undefined`; a list's `xs[i]` is the element
            // (out of range a trap), so the optional read is `xs.at(i)?.x`.
            ("B0201", _)
                if d.message.starts_with("`?.` reads an optional")
                    && source[..start].ends_with("]?.")
                    && subscript_open(source, start - 3).is_some() =>
            {
                let close = start - 3;
                subscript_open(source, close)
                    .map(|open| (open, close + 1, format!(".at({})", &source[open + 1..close])))
            }
            // `s?.startsWith?.(x)`: a method a Bloom type has is always there, `s?.startsWith(x)`.
            ("B0205", _) if d.message.contains("has no member") && source[end..].starts_with("?.(") => {
                Some((end, end + 2, String::new()))
            }
            // `p.then((v) => …)` as a statement, on a promise bloomc types: `task { let v = await p; … }`.
            ("B0209", "then")
                if receiver.is_some_and(|r| r.starts_with("Promise<")) && source[..start].ends_with('.') =>
            {
                promise_then(source, start, end)
            }
            // `[..xs].sort((a, b) => a.n - b.n)`: JS's comparator as Bloom's order, `sorted { a, b in (…) < 0 }`.
            ("B0209", "sort")
                if receiver.is_some_and(|r| r.starts_with('[')) && source[end..].starts_with(" {") =>
            {
                block_end(source, end).and_then(|close| {
                    let inner = source[end..close].trim().strip_prefix('{')?.strip_suffix('}')?.trim();
                    let (params, body) = inner.split_once(" in ")?;
                    (params.split(',').count() == 2 && !body.contains('\n'))
                        .then(|| (start, close, format!("sorted {{ {params} in ({}) < 0 }}", body.trim())))
                })
            }
            // `xs[i] ?? d`: the element when it is there, `xs.at(i) ?? d`.
            ("B0201", _)
                if d.message.starts_with("`??` gives a fallback")
                    && text.ends_with(']')
                    && subscript_open(source, end - 1).is_some_and(|o| o > start) =>
            {
                subscript_open(source, end - 1)
                    .map(|open| (open, end, format!(".at({})", &source[open + 1..end - 1])))
            }
            // `d.at(k)` on a dictionary (the codemod read a key as an index): `d[k]`, optional already.
            ("B0209", "at")
                if receiver.is_some_and(|r| r.starts_with('[') && r.contains(": ") || r == "_")
                    && source[..start].ends_with('.')
                    && source[end..].starts_with('(') =>
            {
                matching_paren(source, end)
                    .map(|close| (start - 1, close, format!("[{}]", &source[end + 1..close - 1])))
            }
            // A member of an optional TS had narrowed to present (`if (!p) return; p.x`, a
            // `p?.x` test before): TS's flow said it is there, so it is read as `p!.x` (a
            // release build emits `p.x`, as TS did; JS would have thrown on `undefined`).
            ("B0201", _)
                if d.message.ends_with("` may be `none`")
                    && source[..start].ends_with('.')
                    && !source[..start].ends_with("?.") =>
            {
                Some((start - 1, start - 1, "!".to_string()))
            }
            ("B0209" | "B0205", _)
                if receiver.is_some_and(|r| r.ends_with('?'))
                    && source[..start].ends_with('.')
                    && !source[..start].ends_with("?.") =>
            {
                Some((start - 1, start - 1, "!".to_string()))
            }
            // `p?.w && p?.h ? p.w / p.h : 1`: an operand TS's flow proved present by a test just
            // before it (`p?.w != none`), read as `p!.w!` (a release build emits TS's own `p.w`).
            ("B0201", _)
                if (d.message.ends_with("does not apply to `Float?`")
                    || d.message.ends_with("does not apply to `Int?`")
                    || (matches!(
                        d.message.as_str(),
                        "expected `Float`, found `Float?`" | "expected `Int`, found `Int?`"
                    ) && (["/ ", "* ", "- ", "+ ", "% "]
                        .iter()
                        .any(|op| source[..start].ends_with(op))
                        || [" / ", " * ", " - ", " + ", " % "]
                            .iter()
                            .any(|op| source[end..].starts_with(op)))))
                    && proven_operand(source, start, text) =>
            {
                Some((end, end, "!".to_string()))
            }
            // `xs.map { (x: T) in … }` over a list of TS values (`Foreign`): TS's annotation was a
            // claim TS checks, so the closure takes the element as it is (`{ x in … }`).
            ("B0201", _)
                if d.message.starts_with("expected `(Foreign(")
                    && d.message.contains("`, found `(")
                    && text.starts_with('{')
                    && let Some(colon) = closure_annotation(text) =>
            {
                Some((start + colon.0, start + colon.1, String::new()))
            }
            // `new Date(d)` of a value the codemod could not type, read as a parse, where bloomc
            // says it is a `Date`: a copy, the date itself (a Bloom `Date` is a value).
            ("B0201", _)
                if d.message == "expected `String`, found `Date`"
                    && source[..start].ends_with("((try? Date(")
                    && let Some(tail) = spaced_prefix(
                        &source[end..],
                        ",strategy:.iso8601))??Date(millisecondsSince1970:.nan))",
                    ) =>
            {
                Some((start - "((try? Date(".len(), end + tail, text.to_string()))
            }
            // `labels[kind]` where TS typed the value present (`Record<Kind, string>`): `labels[kind]!`.
            ("B0201", _)
                if d.message.starts_with("expected `")
                    && d.message.ends_with("?`")
                    && is_subscript(text)
                    && {
                        let (want, found) =
                            d.message["expected `".len()..].split_once("`, found `").unwrap_or_default();
                        !want.ends_with('?') && want != "Bool" && found.ends_with("?`")
                    } =>
            {
                Some((end, end, "!".to_string()))
            }
            // A value of a Bloom type TS had narrowed to present (`if (!params) return …;` before,
            // an `else` of the test), passed where it is required: `params!`.
            ("B0201", _)
                if d.message.starts_with("expected `")
                    && crate::expr::is_postfix_text(text)
                    && text.chars().all(|c| c.is_alphanumeric() || c == '_' || c == '.')
                    && {
                        let (want, found) =
                            d.message["expected `".len()..].split_once("`, found `").unwrap_or_default();
                        want.starts_with(|c: char| c.is_ascii_uppercase())
                            && want.chars().all(|c| c.is_alphanumeric() || c == '_')
                            // A string or number name TS narrowed (`if (!name || …) return …; else`):
                            // a plain name only, as a field path may be a TS getter's fresh read.
                            && (!["String", "Float", "Int", "Double", "Bool", "View"].contains(&want)
                                || (["String", "Float", "Int", "Double"].contains(&want)
                                    && text.chars().all(|c| c.is_alphanumeric() || c == '_')))
                            && found.strip_suffix("?`") == Some(want)
                    } =>
            {
                Some((end, end, "!".to_string()))
            }
            // An optional interpolated (JS printed `undefined`): its text or nothing, under review.
            ("B0201", _) if d.message == "an optional is interpolated" => {
                let line_start = source[..start].rfind('\n').map_or(0, |i| i + 1);
                let indent: String = source[line_start..].chars().take_while(|c| *c == ' ').collect();
                let note = format!(
                    "{indent}// {}: an optional interpolated as `?? \"\"`: JS printed `undefined` for it\n",
                    crate::REVIEW_MARKER
                );
                let value =
                    if crate::expr::is_postfix_text(text) { text.to_string() } else { format!("({text})") };
                if !edits.iter().any(|(a, b, _)| *a <= line_start && line_start < (*b).max(*a + 1)) {
                    edits.push((line_start, line_start, note));
                }
                Some((start, end, format!("{value} ?? \"\"")))
            }
            // The `?? ""` above on a number: its digits when it is there, `x != none ? "${x}" : ""` (narrowed).
            ("B0201", "\"\"")
                if (d.message == "expected `Float?`, found `String`"
                    || d.message == "expected `Int?`, found `String`")
                    && source[..start].ends_with(" ?? ") =>
            {
                let open = source[..start].rfind("${").map(|i| i + 2);
                open.and_then(|open| {
                    let operand = &source[open..start - " ?? ".len()];
                    crate::expr::is_postfix_text(operand)
                        .then(|| (open, end, format!("{operand} != none ? \"${{{operand}}}\" : \"\"")))
                })
            }
            // `i < 0` on an index Bloom gives as `Int?` (`indexOf`, `findIndex`: `none`, not `-1`).
            ("B0201", _)
                if (d.message == "`<` does not apply to `Int?`"
                    || d.message == "`>=` does not apply to `Int?`"
                    || d.message == "`>` does not apply to `Int?`")
                    && crate::expr::is_postfix_text(text) =>
            {
                index_test(source, start, end, text)
            }
            // A component chosen by a condition (`const Glyph = playing ? RiPauseFill : RiPlayFill`),
            // then drawn (`<Glyph size="sm" />`): each branch's component drawn with those
            // arguments, `playing ? RiPauseFill(size: "sm") : RiPlayFill(size: "sm")`.
            ("B0208", _)
                if d.message == "`View` cannot be called"
                    && !text.is_empty()
                    && text.chars().all(|c| c.is_alphanumeric() || c == '_')
                    && source[end..].starts_with('(')
                    && let Some(at) = source[..start].rfind(&format!("let {text} = "))
                    && let Some((test, a, b)) = {
                        let value = at + format!("let {text} = ").len();
                        let line = &source[value..value + source[value..].find('\n').unwrap_or(0)];
                        let ident =
                            |s: &str| !s.is_empty() && s.chars().all(|c| c.is_alphanumeric() || c == '_');
                        line.rsplit_once(" : ").and_then(|(head, b)| {
                            let (test, a) = head.rsplit_once(" ? ")?;
                            (ident(a.trim()) && ident(b.trim()) && !test.contains(['?', ':'])).then(|| {
                                (test.trim().to_string(), a.trim().to_string(), b.trim().to_string())
                            })
                        })
                    }
                    && let Some(close) = matching_paren(source, end) =>
            {
                let args = &source[end..close];
                Some((start, close, format!("({test} ? {a}{args} : {b}{args})")))
            }
            // A function read from a `Record<K, F>` that TS typed present (`const Glyph =
            // ICONS[mode]`), then called: JS calls it as it is, so the read is `ICONS[mode]!`.
            ("B0208", _)
                if d.message.ends_with("?` cannot be called")
                    && !text.is_empty()
                    && text.chars().all(|c| c.is_alphanumeric() || c == '_') =>
            {
                // Past `if let x = x` to the declaration it unwraps.
                let decl = format!("let {text} = ");
                let shadow = format!("let {text} = {text} {{");
                let mut before = start;
                let at = loop {
                    let at = source[..before].rfind(&decl)?;
                    if !source[at..].starts_with(&shadow) {
                        break at;
                    }
                    before = at;
                };
                let value = at + decl.len();
                let end_of = statement_end(source, value);
                // The one record read in the value, unwrapped (`c ? none : ICONS[k]`).
                let reads: Vec<usize> = (value..end_of)
                    .filter(|&i| {
                        source.as_bytes()[i] == b']'
                            && !source[i + 1..].starts_with(['!', '?'])
                            && is_subscript(&source[value..=i])
                            && subscript_open(source, i).is_some_and(|o| {
                                source[..o].ends_with(|c: char| c.is_alphanumeric() || c == '_')
                            })
                    })
                    .collect();
                match reads.as_slice() {
                    [close] => Some((close + 1, close + 1, "!".to_string())),
                    _ => None,
                }
            }
            // A TS tuple read by a constant index (`coordinates[0]`): Swift's tuple member,
            // `coordinates.0`. (`coordinates?.[0]` waits for bloomc to parse `x?.0`.)
            ("B0201", _)
                if d.message.ends_with("` cannot be indexed") && receiver.is_some_and(is_tuple_type) =>
            {
                tuple_index(source, end).map(|(n, close)| (end, close, format!(".{n}")))
            }
            // `p?.coordinates?.[0]` where bloomc types `coordinates` a tuple that is present (not
            // optional): the `?` TS kept is a no-op, and the read is `coordinates.0`.
            ("B0205", _)
                if d.message.ends_with("` has no subscript")
                    && receiver.is_some_and(is_tuple_type)
                    && source[..start].ends_with("?[")
                    && source[end..].starts_with(']')
                    && !text.is_empty()
                    && text.chars().all(|c| c.is_ascii_digit()) =>
            {
                Some((start - 2, end + 1, format!(".{text}")))
            }
            // `(a ?? b) != none` (TS's truthiness of `a ?? b`) of an object `a` and a string `b`:
            // `a` is truthy when present, else `b` when not empty.
            ("B0201", _)
                if d.message.starts_with("expected `")
                    && d.message.ends_with("?`, found `String?`")
                    && crate::expr::is_postfix_text(text)
                    && source[..start].ends_with("?? ") =>
            {
                let object = &d.message["expected `".len()..d.message.len() - "?`, found `String?`".len()];
                let plain_object = object.starts_with(|c: char| c.is_ascii_uppercase())
                    && !["String", "Float", "Int", "Bool", "Double", "Foreign"]
                        .iter()
                        .any(|p| object.starts_with(p));
                enclosing_group(source, start, end).and_then(|(open, close)| {
                    let inner = &source[open + 1..close - 1];
                    let (a, b) = inner.split_once(" ?? ")?;
                    // The test the codemod spelled, or TS's `Boolean(a ?? b)` (its `!!` dropped).
                    let tested = if source[close..].starts_with(" != none") {
                        close + " != none".len()
                    } else if ts.contains(&format!("Boolean({a} ?? {b})")) {
                        close
                    } else {
                        return None;
                    };
                    (plain_object && b == text && crate::expr::is_postfix_text(a))
                        .then(|| (open, tested, format!("({a} != none || {b} != none && !{b}.isEmpty)")))
                })
            }
            // Arithmetic on a `Record<K, number>` read TS typed present: `d[k]!`.
            ("B0201", _)
                if d.message.contains("` does not apply to `")
                    && d.message.ends_with("?`")
                    && is_subscript(text) =>
            {
                Some((end, end, "!".to_string()))
            }
            // `const [a, b] = f()` of a longer TS tuple: the rest of it is not bound, `(a, b, _)`.
            ("B0303", _)
                if d.message.starts_with("a tuple of ") && text.starts_with('(') && text.ends_with(')') =>
            {
                let have: usize = d.message["a tuple of ".len()..].split(' ').next()?.parse().ok()?;
                let ty = d
                    .message
                    .split_once("cannot match `")
                    .map(|(_, t)| t.trim_end_matches('`'))
                    .unwrap_or_default();
                let inner = ty.strip_prefix('(').and_then(|t| t.strip_suffix(')')).unwrap_or_default();
                let arity = tuple_arity(inner);
                (arity > have).then(|| {
                    let pad = ", _".repeat(arity - have);
                    (end - 1, end - 1, pad)
                })
            }
            // `match await f() { case .ok(v) => { …; await g() } case .err(_) => {} }` as a block's
            // last statement: the `.ok` case ends in a TS `await` whose `Result` nothing reads
            // (TS's `await g();`), so it is discarded, `let _ = await g()`.
            ("B0201", _)
                if d.message.starts_with("the branches give `Result<")
                    && d.message.ends_with("` and `Unit`")
                    && text.starts_with("match await ") =>
            {
                let err = text.rfind("case .err(_) => {}")?;
                let ok_end = text[..err].trim_end().strip_suffix('}')?.trim_end().len();
                let line = text[..ok_end].rfind('\n').map_or(0, |i| i + 1);
                let indent = text[line..].len() - text[line..].trim_start().len();
                // The last statement's first line: the last line at the case body's indentation.
                let head = text[..ok_end].rmatch_indices('\n').map(|(i, _)| i + 1).find(|&i| {
                    let l = &text[i..];
                    l.len() - l.trim_start().len() == indent && !l.trim_start().starts_with(['}', ')', '.'])
                })?;
                text[head + indent..].starts_with("await ").then(|| {
                    let at = start + head + indent;
                    (at, at, "let _ = ".to_string())
                })
            }
            // A TS tuple's `length` (`coordinates: [number, number]`): its arity.
            ("B0205", "count")
                if receiver.is_some_and(|r| r.starts_with('(') && r.ends_with(')'))
                    && source[..start].ends_with('.') =>
            {
                let r = receiver.unwrap_or_default();
                let inner = &r[1..r.len() - 1];
                let arity = tuple_arity(inner);
                receiver_start(source, start).map(|at| (at, end, arity.to_string()))
            }
            // An `Int?` index (`indexOf`, `findIndex`) TS's test had found (`if (i > 0)`), used
            // where the index is required (`xs[i]`, `removing(at: i)`): `i!`.
            ("B0201", _)
                if d.message == "expected `Int`, found `Int?`"
                    && text.chars().all(|c| c.is_alphanumeric() || c == '_')
                    && (source[..start].ends_with('[') || source[..start].ends_with("at: ")) =>
            {
                Some((end, end, "!".to_string()))
            }
            // `let s: SongSearch = useSearch(…)`: TS's annotation of a TS call's result with an
            // interface it is assignable to; Bloom's types are nominal, so the binding takes the
            // call's own type.
            ("B0201", _)
                if d.message.starts_with("expected `")
                    && {
                        let (want, found) =
                            d.message["expected `".len()..].split_once("`, found `").unwrap_or_default();
                        let found = found.trim_end_matches('`');
                        let named = |t: &str| {
                            t.starts_with(|c: char| c.is_ascii_uppercase())
                                && t.chars().all(|c| c.is_alphanumeric() || c == '_')
                                && !["String", "Float", "Int", "Bool", "View", "Foreign"].contains(&t)
                        };
                        named(want) && named(found)
                    }
                    && text.contains('(') =>
            {
                let line_start = source[..start].rfind('\n').map_or(0, |i| i + 1);
                let head = &source[line_start..start];
                let want =
                    d.message["expected `".len()..].split_once('`').map(|(w, _)| w).unwrap_or_default();
                let annotation = format!(": {want} = ");
                head.trim_start().starts_with("let ").then_some(()).and_then(|_| head.find(&annotation)).map(
                    |at| {
                        let a = line_start + at;
                        (a, a + annotation.len(), " = ".to_string())
                    },
                )
            }
            // A string tested for its truthiness (`user.handle ? … : …`): whether it is not empty.
            ("B0201", _)
                if d.message == "expected `Bool`, found `String`"
                    && !text.is_empty()
                    && text.chars().all(|c| c.is_alphanumeric() || matches!(c, '_' | '.' | '!'))
                    && !text.starts_with('!') =>
            {
                Some((start, end, format!("!{text}.isEmpty")))
            }
            // `.id(community.id || index)`: a number after a string's `||` is its text (a key reads
            // the same either way in JS).
            ("B0201", _)
                if matches!(
                    d.message.as_str(),
                    "expected `String?`, found `Int`"
                        | "expected `String`, found `Int`"
                        | "expected `String?`, found `Float`"
                        | "expected `String`, found `Float`"
                ) && source[..start].ends_with("|| ")
                    && text.chars().all(|c| c.is_alphanumeric() || c == '_') =>
            {
                Some((start, end, format!("\"${{{text}}}\"")))
            }
            // `RawText("@", handle)` of an optional string: JS draws nothing for `undefined`.
            ("B0201", _)
                if d.message == "`String?` may be `none` here"
                    && text.chars().all(|c| c.is_alphanumeric() || c == '_' || c == '.')
                    && source[..start].trim_end().ends_with([',', '('])
                    && source[..start]
                        .rfind("RawText(")
                        .is_some_and(|at| !source[at..start].contains(')')) =>
            {
                Some((start, end, format!("({text} ?? \"\")")))
            }
            // `let { a, b } = SIZES[size]` of a TS `Record<K, V>` (every key present): the read is `V`.
            ("B0303", _)
                if d.message.starts_with("a struct cannot match `")
                    && d.message.ends_with("?`")
                    && text.starts_with('{') =>
            {
                let line_end = source[end..].find('\n').map_or(source.len(), |i| end + i);
                let value = source[end..line_end].trim_end();
                let record =
                    value.strip_prefix(" = ").and_then(|v| v.split_once('[')).map(|(name, _)| name.trim());
                match record {
                    Some(name) if value.ends_with(']') && ts.contains(&format!("const {name}: Record<")) => {
                        let at = end + source[end..line_end].trim_end().len();
                        Some((at, at, "!".to_string()))
                    }
                    _ => None,
                }
            }
            // JS's truthiness of an optional list is its presence, empty or not.
            ("B0201", _)
                if d.message.starts_with("expected `Bool`, found `")
                    && d.message.ends_with("?`")
                    && (d.message.contains("found `[")) =>
            {
                let bare =
                    |t: &str| !t.is_empty() && t.chars().all(|c| c.is_alphanumeric() || c == '_' || c == '.');
                let inner = text.strip_prefix('(').and_then(|t| t.strip_suffix(')')).unwrap_or(text);
                if !bare(inner) {
                    None
                } else if inner != text {
                    if source[..start].ends_with('!') {
                        Some((start - 1, end, format!("({inner} == none)")))
                    } else {
                        Some((start, end, format!("({inner} != none)")))
                    }
                } else if source[..start].ends_with("!(") && source[end..].starts_with(')') {
                    Some((start - 2, end + 1, format!("({text} == none)")))
                } else if source[..start].ends_with('!') {
                    Some((start - 1, end, format!("({text} == none)")))
                } else {
                    Some((start, end, format!("({text} != none)")))
                }
            }
            // A test of an optional TS read for its truthiness (`if (members.find(…))`): an object
            // or a non-empty literal is truthy, so it is whether it is there; a `Bool?` whether it is `true`.
            ("B0201", _)
                if d.message.starts_with("expected `Bool`, found `") && d.message.ends_with("?`") =>
            {
                let found = &d.message["expected `Bool`, found `".len()..d.message.len() - 2];
                let literals = found.starts_with('"') && !found.contains("\"\"");
                let object =
                    !["String", "Float", "Int", "Double", "_", "["].iter().any(|p| found.starts_with(p))
                        && !found.starts_with('"')
                        && found != "Bool";
                let test = if found == "Bool" { "== true" } else { "!= none" };
                let head = source[..start].ends_with("if ") && source[end..].starts_with(" {");
                let plain = text.chars().all(|c| c.is_alphanumeric() || matches!(c, '_' | '.' | '!' | '?'));
                if found == "String" && plain {
                    // A `String?` is truthy when it is there and not empty.
                    Some((start, end, format!("(({text} ?? \"\") != \"\")")))
                } else {
                    (literals || object || found == "Bool").then(|| {
                        let spelled =
                            if head { format!("{text} {test}") } else { format!("({text} {test})") };
                        (start, end, spelled)
                    })
                }
            }
            // A string drawn as a child (`{description}`): its text.
            ("B0201", _)
                if (d.message == "expected `View?`, found `String`"
                    || d.message == "expected `View`, found `String`")
                    && (line_is(source, start, end) || braced(source, start, end)) =>
            {
                Some((start, end, format!("RawText({text})")))
            }
            // A list of a string and nodes (`[separator, Link(…) { … }]`, TS's `[s, Embed(<Link/>)]`
            // spread into a text): bloomc types it from the string, so its strings are text nodes.
            ("B0201", _)
                if d.message.ends_with(", found `View`")
                    && (d.message.starts_with("expected `String`")
                        || d.message.starts_with("expected `\"")) =>
            {
                texts_beside_nodes(source, start)
            }
            // An unwrap the codemod wrote before bloomc narrowed the value (a test spelled later): gone.
            // An optional handed on to a parameter with a default (`size: size`, TS's `size?:`
            // passed through, where `undefined` took the default): the default, `size ?? "md"`.
            ("B0201", _)
                if d.message.starts_with("expected `")
                    && d.message.split_once("`, found `").is_some_and(|(e, f)| {
                        let e = &e["expected `".len()..];
                        f.strip_suffix("?`").is_some_and(|f| f == e || f == format!("({e})"))
                    })
                    && text.chars().all(|c| c.is_alphanumeric() || c == '_') =>
            {
                let label = source[..start].trim_end().strip_suffix(':').map(str::trim_end).and_then(|h| {
                    let name: String =
                        h.chars().rev().take_while(|c| c.is_alphanumeric() || *c == '_').collect();
                    (!name.is_empty()).then(|| name.chars().rev().collect::<String>())
                });
                let expected =
                    d.message["expected `".len()..].split_once("`, found `").map(|(e, _)| e.to_string());
                label.zip(expected).and_then(|(label, expected)| {
                    let mut defaults = std::collections::BTreeSet::new();
                    for (at, _) in source.match_indices(&format!("{label}: {expected} = ")) {
                        let before = source[..at].chars().next_back();
                        if before.is_some_and(|c| c.is_alphanumeric() || c == '_') {
                            continue;
                        }
                        let value = &source[at + label.len() + expected.len() + 5..];
                        let value: String =
                            value.chars().take_while(|c| !matches!(c, ',' | '\n' | ')')).collect();
                        defaults.insert(value.trim().to_string());
                    }
                    match defaults.len() {
                        1 => Some((start, end, format!("{text} ?? {}", defaults.into_iter().next()?))),
                        _ => None,
                    }
                })
            }
            ("B0201", _) if d.message.starts_with("`!` unwraps an optional") => {
                if source[end..].starts_with('!') {
                    Some((end, end + 1, String::new()))
                } else if text.ends_with('!') {
                    Some((end - 1, end, String::new()))
                } else {
                    None
                }
            }
            // `(x ?? 0) > 0`, `(x ?? "") != ""`: a fallback the codemod wrote itself for a test of an
            // optional, where bloomc has since narrowed `x` present. The source had no `x ??`, so
            // nothing it guarded is dropped: the read is `x`.
            ("B0201", _)
                if d.message.starts_with("`??` gives a fallback")
                    && crate::expr::is_postfix_text(text)
                    && !ts.contains(&format!("{text} ??"))
                    // (Anywhere else, TS's `x || ""` is a guard: below, `x` is declared optional.)
                    && (source[..start].ends_with('(') || source[..start].ends_with("${")) =>
            {
                let rest = &source[end..];
                let at = rest.len() - rest.trim_start().len();
                if source[..start].ends_with('(') {
                    ["?? 0)", "?? \"\")"].iter().find_map(|own| {
                        rest[at..]
                            .starts_with(own)
                            .then(|| (start - 1, end + at + own.len(), text.to_string()))
                    })
                } else if source[..start].ends_with("${") && rest[at..].starts_with("?? \"\"}") {
                    // `"${x ?? ""}"`, the codemod's own for an interpolated optional: `"${x}"`, and
                    // its review note above the line goes with it.
                    let cut = end + at + "?? \"\"".len();
                    let line = source[..start].rfind('\n').map_or(0, |i| i + 1);
                    let note = source[..line.saturating_sub(1)].rfind('\n').map_or(0, |i| i + 1);
                    let noted = line > 0
                        && source[note..line]
                            .trim()
                            .starts_with("// bloom: review: an optional interpolated as")
                        && source[line..start].matches("${").count() == 1
                        && !source[cut..].split('\n').next().unwrap_or("").contains("${");
                    if noted {
                        Some((note, cut, format!("{}{text}", &source[line..start])))
                    } else {
                        Some((start, cut, text.to_string()))
                    }
                } else {
                    None
                }
            }
            // `d[k?.lowercased()]`: a subscript takes a key, not an optional one, so the read is
            // narrowed, `(k != none ? d[k.lowercased()] : none)`.
            ("B0201", _)
                if d.message.starts_with("expected `")
                    && d.message.ends_with("?`")
                    && source[..start].ends_with('[')
                    && source[end..].starts_with(']')
                    && text.matches("?.").count() == 1 =>
            {
                let (key_root, _) = text.split_once("?.").unwrap_or_default();
                let dict_end = start - 1;
                let dict_from = source[..dict_end]
                    .rfind(|c: char| !(c.is_alphanumeric() || c == '_' || c == '.'))
                    .map_or(0, |i| i + 1);
                let dict = &source[dict_from..dict_end];
                let simple = |t: &str| {
                    !t.is_empty()
                        && t.starts_with(|c: char| c.is_alphabetic() || c == '_')
                        && t.chars().all(|c| c.is_alphanumeric() || c == '_' || c == '.')
                };
                (simple(key_root) && simple(dict)).then(|| {
                    let key = text.replacen("?.", ".", 1);
                    (dict_from, end + 1, format!("({key_root} != none ? {dict}[{key}] : none)"))
                })
            }
            // `engagement?.likes`, `pollData.options ?? []`, `f?.(x)` on a field, parameter or prop the
            // codemod declared from TS's type (`engagement: Engagement`): the source guards it, so the
            // declaration is written optional (`Engagement?`) and the guard stays. One TS declared
            // optional that bloomc has narrowed present (`if onRate { … onRate?.(x) }`) is read as it.
            // bloomc warns of a `?.` on a value that is never `none` (B0951, read as `.`, #1473) and
            // refuses a `?.` call or a `??` on one (B0201): both are guards the source wrote.
            ("B0201" | "B0951", _)
                if d.message.starts_with("`?.` reads an optional, and this is `")
                    || (d.code == "B0201"
                        && d.message.starts_with("`??` gives a fallback for an optional, and this is `")) =>
            {
                let shown = d
                    .message
                    .split_once("this is `")
                    .and_then(|(_, t)| t.split_once('`'))
                    .map(|(t, _)| t)
                    .unwrap_or("");
                let fallback = d.message.starts_with("`??`");
                let (receiver, guard) = if fallback {
                    (text, None)
                } else if source[..start].ends_with("?.") {
                    let before = &source[..start - 2];
                    let from = before
                        .rfind(|c: char| !(c.is_alphanumeric() || c == '_' || c == '.'))
                        .map_or(0, |i| i + 1);
                    (&before[from..], Some((start - 2, start, ".")))
                } else if source[end..].starts_with("?.(") {
                    (text, Some((end, end + 2, "")))
                } else {
                    ("", None)
                };
                let simple = !receiver.is_empty()
                    && receiver.starts_with(|c: char| c.is_alphabetic() || c == '_')
                    && receiver.chars().all(|c| c.is_alphanumeric() || c == '_' || c == '.');
                let name = receiver.rsplit('.').next().unwrap_or("");
                match simple.then(|| guarded_decl(source, name, shown)).flatten() {
                    Some(Decl::Present(at)) => Some((at.0, at.1, at.2)),
                    Some(Decl::Narrowed) => guard.map(|(a, b, t)| (a, b, t.to_string())),
                    None => None,
                }
            }
            // `!communities` on a list the codemod declared from TS's type: the source guards it, so
            // it is declared optional, as a `?.` guard makes it (its truthiness is then spelled).
            ("B0201", _)
                if d.message.starts_with("expected `Bool`, found `[")
                    && !d.message.ends_with("?`")
                    && text.chars().all(|c| c.is_alphanumeric() || c == '_')
                    && (source[..start].ends_with("!(") || source[..start].ends_with('!')) =>
            {
                let shown = d.message.split("found `").nth(1).map(|t| t.trim_end_matches('`')).unwrap_or("");
                match guarded_decl(source, text, shown) {
                    Some(Decl::Present(at)) => Some(at),
                    _ => None,
                }
            }
            // `new Set(s)` copies `s`; a Bloom `Set` is a value, so the copy is `s`.
            ("B0201", _) => {
                let found = d.message.split("found `").nth(1).unwrap_or_default();
                let copied = ["Set(", "Map("]
                    .iter()
                    .find(|ctor| found.starts_with(&ctor[..3]) && source[..start].ends_with(*ctor));
                match copied {
                    Some(ctor) if source[end..].starts_with(')') => {
                        Some((start - ctor.len(), end + 1, text.to_string()))
                    }
                    _ => None,
                }
            }
            _ => None,
        };
        if let Some((s, e, t)) = edit
            && !edits.iter().any(|(a, b, x)| s < *b && *a < e || (*a, *b, x) == (s, e, &t))
        {
            edits.push((s, e, t));
        }
    }
    if edits.is_empty() {
        return None;
    }
    edits.sort_by_key(|(start, ..)| std::cmp::Reverse(*start));
    let mut out = source.to_string();
    for (start, end, text) in &edits {
        out.replace_range(*start..*end, text);
    }
    Some(out)
}

/// Whether `start..end` is all of its line.
/// Just past the `)` matching the `(` at `open`.
fn matching_paren(source: &str, open: usize) -> Option<usize> {
    let mut depth = 0i32;
    let mut quoted = false;
    for (i, b) in source.bytes().enumerate().skip(open) {
        match b {
            b'"' => quoted = !quoted,
            b'(' if !quoted => depth += 1,
            b')' if !quoted => {
                depth -= 1;
                if depth == 0 {
                    return Some(i + 1);
                }
            }
            _ => {}
        }
    }
    None
}

/// The argument list holding `start..end`: from just after its `(` to its `)`
/// (strings skipped crudely: a quote toggles).
fn call_args(source: &str, start: usize, end: usize) -> Option<(usize, usize)> {
    let bytes = source.as_bytes();
    let mut depth = 0i32;
    let mut open = None;
    let mut quoted = false;
    for i in (0..start).rev() {
        match bytes[i] {
            b'"' => quoted = !quoted,
            b')' | b']' | b'}' if !quoted => depth += 1,
            b'(' if !quoted && depth == 0 => {
                open = Some(i + 1);
                break;
            }
            b'(' | b'[' | b'{' if !quoted => depth -= 1,
            _ => {}
        }
    }
    let open = open?;
    let mut depth = 0i32;
    let mut quoted = false;
    for (i, &b) in bytes.iter().enumerate().skip(end) {
        match b {
            b'"' => quoted = !quoted,
            b'(' | b'[' | b'{' if !quoted => depth += 1,
            b')' if !quoted && depth == 0 => return Some((open, i)),
            b')' | b']' | b'}' if !quoted => depth -= 1,
            _ => {}
        }
    }
    None
}

/// The `[` of the subscript whose `]` is at `close` (strings skipped crudely), when what
/// precedes it is a receiver (`xs[`, `a.b[`, `f()[`), not a list literal.
fn subscript_open(source: &str, close: usize) -> Option<usize> {
    let bytes = source.as_bytes();
    if bytes.get(close) != Some(&b']') {
        return None;
    }
    let mut depth = 0i32;
    let mut quoted = false;
    for i in (0..=close).rev() {
        match bytes[i] {
            b'"' => quoted = !quoted,
            b']' | b')' | b'}' if !quoted => depth += 1,
            b'[' | b'(' | b'{' if !quoted => {
                depth -= 1;
                if depth == 0 {
                    let receiver = i > 0
                        && (bytes[i - 1].is_ascii_alphanumeric()
                            || matches!(bytes[i - 1], b'_' | b')' | b']'));
                    return (bytes[i] == b'[' && receiver).then_some(i);
                }
            }
            _ => {}
        }
    }
    None
}

/// Whether `text` is a subscript read, `d[k]` (a receiver, then one bracket to the end).
fn is_subscript(text: &str) -> bool {
    text.ends_with(']') && subscript_open(text, text.len() - 1).is_some_and(|o| o > 0)
}

/// The arguments `a..b` with their trailing named ones (`k: v`, all of them to the end) as
/// one record: `x, k: v, l: w` → `x, { k: v, l: w }`. `None` when none is named or a
/// positional one follows a named one.
fn options_record(source: &str, a: usize, b: usize) -> Option<(usize, usize, String)> {
    let inner = &source[a..b];
    let mut parts: Vec<(usize, usize)> = Vec::new();
    let (mut depth, mut quoted, mut from) = (0i32, false, 0usize);
    let mut prev = ' ';
    let mut comment = false;
    for (i, c) in inner.char_indices() {
        // A line comment among the arguments (`a: x, // why`) is skipped to its line's end.
        if comment {
            if c == '\n' {
                comment = false;
            }
            prev = c;
            continue;
        }
        match c {
            '/' if !quoted && inner[i..].starts_with("//") => comment = true,
            '"' if prev != '\\' => quoted = !quoted,
            '(' | '[' | '{' if !quoted => depth += 1,
            ')' | ']' | '}' if !quoted => depth -= 1,
            ',' if !quoted && depth == 0 => {
                parts.push((from, i));
                from = i + 1;
            }
            _ => {}
        }
        prev = c;
    }
    if !inner[from..].trim().is_empty() {
        parts.push((from, inner.len()));
    }
    // A part's code without the comment lines before it.
    let code = |s: usize, e: usize| -> &str {
        let mut part = inner[s..e].trim();
        while part.starts_with("//") {
            part = part.split_once('\n').map_or("", |(_, rest)| rest).trim();
        }
        part
    };
    let named = |&(s, e): &(usize, usize)| {
        let part = code(s, e);
        part.split_once(':').is_some_and(|(k, _)| {
            let k = k.trim();
            !k.is_empty() && k.chars().all(|c| c.is_alphanumeric() || c == '_')
        })
    };
    // A trailing comment after the last comma is not an argument.
    let trailing_comment = parts.last().is_some_and(|&(s, e)| code(s, e).is_empty());
    let (parts, tail) = if trailing_comment {
        let (&last, rest) = parts.split_last()?;
        (rest.to_vec(), inner[last.0..last.1].trim().to_string())
    } else {
        (parts, String::new())
    };
    let first = parts.iter().position(named)?;
    if !parts[first..].iter().all(named) {
        return None;
    }
    let fields: Vec<&str> = parts[first..].iter().map(|&(s, e)| inner[s..e].trim()).collect();
    let start = a + parts[first].0;
    let lead = if first == 0 { "" } else { " " };
    // With comments among them, one field a line (a `//` would swallow the rest of a line).
    let commented = !tail.is_empty() || fields.iter().any(|f| f.contains("//"));
    let record = if commented {
        format!("{lead}{{\n{},\n{tail}\n}}", fields.join(",\n"))
    } else {
        format!("{lead}{{ {} }}", fields.join(", "))
    };
    Some((start, b, record))
}

/// `receiver.then { v in body }` as a statement: the task that awaits it, then runs `body`.
fn promise_then(source: &str, start: usize, end: usize) -> Option<(usize, usize, String)> {
    let (at, close, receiver, inner) = promise_statement(source, start, end)?;
    // `p.then { … }` (TS's `() => …`): nothing is bound, the value is discarded.
    let first = inner.lines().next().unwrap_or_default();
    let has_param = first.split_once(" in").is_some_and(|(params, rest)| {
        (rest.is_empty() || rest.starts_with([' ', '\n']))
            && params.split(',').all(|p| {
                let p = p.split(':').next().unwrap_or_default().trim();
                !p.is_empty() && p.chars().all(|c| c.is_alphanumeric() || c == '_')
            })
    });
    let (name, body) = if has_param {
        let (params, body) = inner.split_once(" in")?;
        (params.split(':').next()?.trim(), body.trim_start())
    } else {
        ("_", inner.as_str())
    };
    if name.is_empty() || !name.chars().all(|c| c.is_alphanumeric() || c == '_') {
        return None;
    }
    let awaited = source[at..].starts_with("await") || source[at..].starts_with("try await");
    // The last statement of a function that returns the promise (`return p.then(…)`) stays a
    // value: a task there would return nothing.
    let tail = source[close..].trim_start().starts_with('}');
    let signature = source[..at]
        .rmatch_indices('\n')
        .map(|(i, _)| &source[i + 1..])
        .find(|l| {
            l.starts_with("fn ")
                || l.starts_with("pub fn ")
                || l.starts_with("async fn ")
                || l.starts_with("pub async fn ")
        })
        .and_then(|l| l.split(") {").next());
    if tail && signature.is_some_and(|l| l.contains("-> Promise")) {
        return None;
    }
    // `then` runs on success only; a rejection is not caught here: it propagates, unhandled
    // as TS left it (main's ruling: nothing catches what TS did not).
    let steps = format!("let {name} = try await {receiver}\n{body}");
    Some((at, close, if awaited { steps } else { format!("task {{\n{steps}\n}}") }))
}

/// A statement `receiver.m { … }` (`start..end` is `m`): where it starts and ends, its receiver
/// and the closure's inside.
fn promise_statement(source: &str, start: usize, end: usize) -> Option<(usize, usize, String, String)> {
    let at = receiver_start(source, start)?;
    let line_start = source[..at].rfind('\n').map_or(0, |i| i + 1);
    let lead = source[line_start..at].trim();
    // `await p.then(f)`, `try await p.then(f)` (a TS promise awaited where it may reject):
    // the statement starts at its `await` (or `try`).
    let awaited = awaited_lead(lead);
    if !(lead.is_empty() || lead.ends_with('{') || awaited.is_some()) || at == start - 1 {
        return None;
    }
    // `p.then({ v in … })` (a closure in parentheses, a setter handed on): the closure is the block.
    let (open, close) = if source[end..].starts_with("({") {
        let close = block_end(source, end + 1)?;
        if !source[close..].starts_with(')') {
            return None;
        }
        (end + 1, close + 1)
    } else {
        (end, block_end(source, end)?)
    };
    let inner_end = if open == end { close } else { close - 1 };
    let inner = source[open..inner_end].trim().strip_prefix('{')?.strip_suffix('}')?.trim().to_string();
    let after = source[close..].trim_start_matches([' ', '\t']);
    if !(after.is_empty() || after.starts_with('\n') || after.starts_with('}')) {
        return None;
    }
    let receiver = source[at..start - 1].trim().to_string();
    let at = awaited.map_or(at, |n| source[..at].trim_end().len() - n);
    Some((at, close, receiver, inner))
}

/// A statement's lead before an awaited receiver, `await` or `try await` (after the line's
/// start or a `{`): the length of that `await` / `try await`.
fn awaited_lead(lead: &str) -> Option<usize> {
    let before = lead.strip_suffix("await")?;
    if !(before.is_empty() || before.ends_with([' ', '{'])) {
        return None;
    }
    let before = before.trim_end();
    let (before, n) = match before.strip_suffix("try") {
        Some(b) if b.is_empty() || b.ends_with([' ', '{']) => (b.trim_end(), lead.len() - b.len()),
        _ => (before, "await".len()),
    };
    (before.is_empty() || before.ends_with('{')).then_some(n)
}

/// Where the receiver of the member at `start` (just after its `.`) begins: `a.b(…)`, back
/// over whitespace and line breaks.
fn receiver_start(source: &str, start: usize) -> Option<usize> {
    let bytes = source.as_bytes();
    let mut at = source[..start - 1].trim_end().len();
    loop {
        if at > 0 && bytes[at - 1] == b')' {
            let mut depth = 0i32;
            let mut i = at;
            while i > 0 {
                i -= 1;
                match bytes[i] {
                    b')' => depth += 1,
                    b'(' => {
                        depth -= 1;
                        if depth == 0 {
                            break;
                        }
                    }
                    _ => {}
                }
            }
            at = i;
        }
        let ident = source[..at].trim_end_matches(|c: char| c.is_alphanumeric() || c == '_');
        if ident.len() == at {
            break;
        }
        at = ident.len();
        if at > 0 && bytes[at - 1] == b'.' {
            at -= 1;
            // `a!.b`, `a?.b`: the unwrap belongs to the receiver.
            while at > 0 && matches!(bytes[at - 1], b'!' | b'?') {
                at -= 1;
            }
            continue;
        }
        break;
    }
    Some(at)
}

/// `receiver.catch { e: T in body }` as a statement (`start..end` is `catch`): the task that
/// awaits the receiver and catches its error.
fn promise_catch(source: &str, start: usize, end: usize) -> Option<(usize, usize, String)> {
    let bytes = source.as_bytes();
    // The receiver: `a.b(…)`, back from the dot (over whitespace and line breaks).
    let mut at = source[..start - 1].trim_end().len();
    loop {
        if at > 0 && bytes[at - 1] == b')' {
            let mut depth = 0i32;
            let mut i = at;
            while i > 0 {
                i -= 1;
                match bytes[i] {
                    b')' => depth += 1,
                    b'(' => {
                        depth -= 1;
                        if depth == 0 {
                            break;
                        }
                    }
                    _ => {}
                }
            }
            at = i;
        }
        let ident = source[..at].trim_end_matches(|c: char| c.is_alphanumeric() || c == '_');
        if ident.len() == at {
            break;
        }
        at = ident.len();
        if at > 0 && bytes[at - 1] == b'.' {
            at -= 1;
            continue;
        }
        break;
    }
    let line_start = source[..at].rfind('\n').map_or(0, |i| i + 1);
    let lead = source[line_start..at].trim();
    // `await p.catch(…)`, `try await p.catch(…)` in async code: awaited where it is, no task
    // of its own.
    let awaited_len = awaited_lead(lead);
    let awaited = awaited_len.is_some();
    if !(lead.is_empty() || lead.ends_with('{') || awaited) || at == start - 1 {
        return None;
    }
    let receiver = source[at..start - 1].trim();
    let at = awaited_len.map_or(at, |n| source[..at].trim_end().len() - n);
    let close = block_end(source, end)?;
    let closure = source[end..close].trim();
    let inner = closure.strip_prefix('{')?.strip_suffix('}')?.trim();
    // `{ e in … }`, its `in` at the end of the line when the parameter is long.
    let split = [" in ", " in\n"].iter().filter_map(|sep| inner.find(sep).map(|i| (i, sep.len()))).min();
    let (name, body) = match split.map(|(i, n)| (&inner[..i], &inner[i + n..])) {
        // One name, maybe annotated (`error: Foreign<"unknown">`): not a pattern.
        Some((params, body))
            if params.split(':').next().is_some_and(|n| {
                let n = n.trim();
                !n.is_empty() && n.chars().all(|c| c.is_alphanumeric() || c == '_')
            }) =>
        {
            (params.split(':').next()?.trim(), body)
        }
        _ => ("", inner),
    };
    if !name.chars().all(|c| c.is_alphanumeric() || c == '_') {
        return None;
    }
    let catch = if name.is_empty() { "catch".to_string() } else { format!("catch let {name}") };
    // `p.catch { … }.finally { … }`: the `finally` block runs after either, Swift's `defer` when
    // the statement ends its block, else the line after the `do`.
    let mut close = close;
    let mut finally = None;
    let rest = source[close..].trim_start_matches([' ', '\t', '\n']);
    if let Some(f) = rest.strip_prefix(".finally") {
        let f_at = source.len() - f.len();
        if f.trim_start().starts_with('{') {
            let f_close = block_end(source, f_at)?;
            let inner = source[f_at..f_close].trim().strip_prefix('{')?.strip_suffix('}')?.trim().to_string();
            finally = Some(inner);
            close = f_close;
        }
    }
    let after = source[close..].trim_start_matches([' ', '\t']);
    if !(after.is_empty() || after.starts_with('\n') || after.starts_with('}')) {
        return None;
    }
    let mut handled = format!("do {{\ntry await {receiver}\n}} {catch} {{\n{body}\n}}");
    if let Some(finally) = finally {
        let last = after.trim_start_matches([' ', '\t', '\n']).starts_with('}');
        handled = if last && !awaited {
            format!("defer {{\n{finally}\n}}\n{handled}")
        } else {
            format!("{handled}\n{finally}")
        };
    }
    Some((at, close, if awaited { handled } else { format!("task {{\n{handled}\n}}") }))
}

/// The JS members the codemod renamed (`length` → `count`, `trim()` → `trimmed()`, …) put back
/// where bloomc types the receiver `Foreign`: there the member is TS's own, emitted as written.
pub fn foreign_js_names(source: &str, filename: &str, options: &bloom_lang::Options) -> Option<String> {
    const NAMES: &[(&str, &str)] = &[
        ("count", "length"),
        ("trimmed", "trim"),
        ("contains", "includes"),
        ("joined", "join"),
        ("lowercased", "toLowerCase"),
        ("uppercased", "toUpperCase"),
    ];
    let checked = crate::spelling::check(source, filename, options);
    let mut ends: std::collections::HashMap<usize, &str> = std::collections::HashMap::new();
    for (span, ty) in &checked.types {
        let end = span.end as usize;
        // The widest expression ending there is the receiver.
        ends.entry(end).or_insert(ty.as_str());
        if ty.starts_with("Foreign") {
            ends.insert(end, ty.as_str());
        }
    }
    let mut edits: Vec<(usize, usize, &str)> = Vec::new();
    for (bloom, js) in NAMES {
        for (at, _) in source.match_indices(&format!(".{bloom}")) {
            let name_start = at + 1;
            let name_end = name_start + bloom.len();
            let next = source[name_end..].chars().next();
            if next.is_some_and(|c| c.is_alphanumeric() || c == '_') {
                continue;
            }
            let receiver_end = if source[..at].ends_with('?') { at - 1 } else { at };
            if ends.get(&receiver_end).is_some_and(|ty| ty.starts_with("Foreign")) {
                edits.push((name_start, name_end, js));
            }
        }
    }
    if edits.is_empty() {
        return None;
    }
    edits.sort_by_key(|(start, ..)| std::cmp::Reverse(*start));
    let mut out = source.to_string();
    for (start, end, text) in edits {
        out.replace_range(start..end, text);
    }
    Some(out)
}

/// JS's string lengths and offsets are UTF-16 units, Bloom's `String` counts characters (as
/// Swift's does): `count`, `slice(…)`, `suffix(…)` and `paddingStart`/`paddingEnd` (the codemod's
/// spellings of `length`, `slice`/`substring`, `slice(-n)` and `padStart`/`padEnd`) on a receiver bloomc types `String` read
/// its `utf16` view, which keeps JS's exact semantics and costs nothing (the lead's decision).
pub fn utf16_units(source: &str, filename: &str, options: &bloom_lang::Options) -> Option<String> {
    const MEMBERS: &[&str] = &["count", "slice(", "suffix(", "paddingStart(", "paddingEnd("];
    let checked = crate::spelling::check(source, filename, options);
    let mut ends: HashMap<usize, &str> = HashMap::new();
    for (span, ty) in &checked.types {
        ends.entry(span.end as usize).or_insert(ty.as_str());
    }
    let mut at_dots: Vec<usize> = Vec::new();
    for member in MEMBERS {
        for (at, _) in source.match_indices(&format!(".{member}")) {
            let end = at + 1 + member.len();
            if !member.ends_with('(') && source[end..].starts_with(|c: char| c.is_alphanumeric() || c == '_')
            {
                continue;
            }
            if source[..at].ends_with(".utf16") || source[..at].ends_with(".utf16?") {
                continue;
            }
            let receiver_end = if source[..at].ends_with('?') { at - 1 } else { at };
            if ends.get(&receiver_end).is_some_and(|ty| matches!(*ty, "String" | "String?")) {
                at_dots.push(at);
            }
        }
    }
    if at_dots.is_empty() {
        return None;
    }
    at_dots.sort_unstable_by(|a, b| b.cmp(a));
    let mut out = source.to_string();
    for at in at_dots {
        out.insert_str(at, ".utf16");
    }
    Some(out)
}

/// JS's string methods Bloom's `String` still answers to (`startsWith`, `endsWith`) by the
/// standard library's Swift names (`hasPrefix`, `hasSuffix`), on a receiver bloomc types
/// `String`: a TS value (`Foreign`) keeps JS's own, which it runs. A pass of the 2.0 text, kept
/// only where the file sees the standard library and still checks.
pub fn swift_string_names(source: &str, filename: &str, options: &bloom_lang::Options) -> Option<String> {
    const NAMES: &[(&str, &str)] = &[("startsWith(", "hasPrefix("), ("endsWith(", "hasSuffix(")];
    let checked = crate::spelling::check(source, filename, options);
    let mut ends: HashMap<usize, &str> = HashMap::new();
    for (span, ty) in &checked.types {
        ends.entry(span.end as usize).or_insert(ty.as_str());
    }
    let mut edits: Vec<(usize, usize, &str)> = Vec::new();
    for (js, swift) in NAMES {
        for (at, _) in source.match_indices(&format!(".{js}")) {
            let receiver_end = if source[..at].ends_with('?') { at - 1 } else { at };
            if ends.get(&receiver_end).is_some_and(|ty| matches!(*ty, "String" | "String?")) {
                edits.push((at + 1, at + 1 + js.len(), swift));
            }
        }
    }
    if edits.is_empty() {
        return None;
    }
    edits.sort_by_key(|(start, ..)| std::cmp::Reverse(*start));
    let mut out = source.to_string();
    for (start, end, text) in edits {
        out.replace_range(start..end, text);
    }
    Some(out)
}

/// `Boolean(x)`'s `!!x` as `x` where bloomc types `x` a `Bool`. Where it types `x` a TS value it
/// could not type (`Foreign`), `!!x` stays JS's truthiness: jobs/[id]'s
/// `enabled: Boolean(job?.employerOxyUserId)` is not the id string handed to `enabled`.
pub fn double_negations(source: &str, filename: &str, options: &bloom_lang::Options) -> Option<String> {
    let at = crate::truthiness::double_negations_at(source);
    if at.is_empty() {
        return None;
    }
    let checked = crate::spelling::check(source, filename, options);
    // The widest expression starting at each offset.
    let mut starts: HashMap<usize, (usize, &str)> = HashMap::new();
    for (span, ty) in &checked.types {
        let (start, end) = (span.start as usize, span.end as usize);
        let entry = starts.entry(start).or_insert((end, ty.as_str()));
        if end > entry.0 {
            *entry = (end, ty.as_str());
        }
    }
    let mut out = source.to_string();
    let mut changed = false;
    // An `if`/`while`/`guard` head tests `x`'s truthiness either way.
    let in_head = |at: usize| {
        let line_start = source[..at].rfind('\n').map_or(0, |i| i + 1);
        let line_end = source[at..].find('\n').map_or(source.len(), |i| at + i);
        let line = source[line_start..line_end].trim_start();
        let line = line.strip_prefix("} ").unwrap_or(line);
        let line = line.strip_prefix("else ").unwrap_or(line);
        ["if ", "while ", "guard "].iter().any(|k| line.starts_with(k))
            && source[at..line_end].contains(" {")
            && !source[line_start..at].contains('{')
            && !source[line_start..at].contains(" = ")
    };
    for at in at.into_iter().rev() {
        if in_head(at) || starts.get(&(at + 2)).is_some_and(|(_, ty)| *ty == "Bool") {
            out.replace_range(at..at + 2, "");
            changed = true;
        }
    }
    changed.then_some(out)
}

/// The start of the line of the first write `name = …` before `read`, in the closure or
/// function holding it (scanned back to its head line).
fn first_write(source: &str, read: usize, name: &str) -> Option<usize> {
    let mut found = None;
    let mut depth = 0i32;
    let mut line_end = source[read..].find('\n').map_or(source.len(), |i| read + i);
    loop {
        let line_start = source[..line_end].rfind('\n').map_or(0, |i| i + 1);
        let line = &source[line_start..line_end];
        let scanned = if line_start <= read && read <= line_end { &source[line_start..read] } else { line };
        let opens = scanned.matches('{').count() as i32;
        let closes = scanned.matches('}').count() as i32;
        depth += closes - opens;
        let trimmed = line.trim_start();
        for op in [" = ", " += ", " -= "] {
            if trimmed.starts_with(&format!("{name}{op}")) && line_start < read {
                found = Some(line_start);
            }
        }
        if depth < 0 {
            let head = trimmed.trim_end();
            let closure = head.ends_with(" in")
                || head.contains(".on")
                || head.starts_with("task")
                || head.starts_with("fn ")
                || head.starts_with("func ")
                || head.contains(" fn ")
                || head.contains(" func ")
                || head.contains(" in ");
            if closure {
                // React reads the handler's state as of its render all through it: the snapshot
                // is the same at the top of the handler, where every read is in its scope (a
                // write inside a `do` is read by its `catch`).
                return found.map(|_| line_end + 1);
            }
            depth = 0;
        }
        if line_start == 0 || trimmed.starts_with("body ") || trimmed.starts_with("var body") {
            break;
        }
        line_end = line_start - 1;
    }
    found
}

/// How many items a tuple type's inside (`A, (B) -> C, [D]`) lists: its commas outside brackets
/// (an arrow's `>` is not one).
fn tuple_arity(inner: &str) -> usize {
    let mut depth = 0i32;
    let mut prev = ' ';
    let mut commas = 0;
    for c in inner.chars() {
        match c {
            '(' | '[' | '{' | '<' => depth += 1,
            '>' if prev == '-' => {}
            ')' | ']' | '}' | '>' => depth -= 1,
            ',' if depth == 0 => commas += 1,
            _ => {}
        }
        prev = c;
    }
    commas + 1
}

/// The list literal holding the node at `at`, with each of its string items (a literal, or
/// a lowercase name or member path) written `RawText(item)`; `None` when it has none.
fn texts_beside_nodes(source: &str, at: usize) -> Option<(usize, usize, String)> {
    // The innermost `[` open at `at`.
    let bytes = source.as_bytes();
    let mut depth = 0i32;
    let mut open = None;
    for i in (0..at).rev() {
        match bytes[i] {
            b')' | b']' | b'}' => depth += 1,
            b'(' | b'{' if depth == 0 => return None,
            b'(' | b'{' => depth -= 1,
            b'[' if depth == 0 => {
                open = Some(i);
                break;
            }
            b'[' => depth -= 1,
            _ => {}
        }
    }
    let open = open?;
    // A list literal, not a subscript: nothing that ends a value right before it.
    let before = source[..open].trim_end();
    let word = before.rsplit(|c: char| !(c.is_alphanumeric() || c == '_')).next().unwrap_or("");
    let keyword = matches!(word, "return" | "in" | "else" | "yield" | "await");
    if !keyword
        && before.ends_with(|c: char| c.is_alphanumeric() || matches!(c, '_' | ')' | ']' | '?' | '!' | '"'))
    {
        return None;
    }
    let close = subscript_close(source, open)?;
    let inner = &source[open + 1..close];
    let mut items: Vec<(usize, usize)> = Vec::new();
    let (mut depth, mut quote, mut from, mut prev) = (0i32, false, 0usize, ' ');
    for (i, c) in inner.char_indices() {
        if quote {
            if c == '"' && prev != '\\' {
                quote = false;
            }
            prev = c;
            continue;
        }
        match c {
            '"' => quote = true,
            '(' | '[' | '{' => depth += 1,
            ')' | ']' | '}' => depth -= 1,
            ',' if depth == 0 => {
                items.push((from, i));
                from = i + 1;
            }
            _ => {}
        }
        prev = c;
    }
    items.push((from, inner.len()));
    let mut out = String::with_capacity(inner.len() + 16);
    let mut wrapped = false;
    let mut last = 0;
    for (a, b) in items {
        let raw = &inner[a..b];
        let item = raw.trim();
        let Some(text) = (!item.is_empty()).then(|| as_text(item)).flatten() else { continue };
        let lead = a + (raw.len() - raw.trim_start().len());
        out.push_str(&inner[last..lead]);
        out.push_str(&text);
        last = lead + item.len();
        wrapped = true;
    }
    out.push_str(&inner[last..]);
    wrapped.then(|| (open + 1, close, out))
}

/// Whether `item` is a string: a literal, or a lowercase name or member path.
fn text_item(item: &str) -> bool {
    let literal = item.len() >= 2 && item.starts_with('"') && item.ends_with('"');
    let path = item.starts_with(|c: char| c.is_lowercase() || c == '_')
        && item.chars().all(|c| c.is_alphanumeric() || matches!(c, '_' | '.'));
    literal || path
}

/// `item` as a node when it is a string (`RawText(item)`), or a ternary whose string
/// branches are (`c ? RawText(a) : Link(…)`, `RawText(c ? "a" : "b")`); `None` otherwise.
fn as_text(item: &str) -> Option<String> {
    if text_item(item) {
        return Some(format!("RawText({item})"));
    }
    let (q, colon) = ternary(item)?;
    let (cond, yes, no) = (&item[..q], item[q + 1..colon].trim(), item[colon + 1..].trim());
    if text_item(yes) && text_item(no) {
        return Some(format!("RawText({item})"));
    }
    let yes2 = as_text(yes);
    let no2 = as_text(no);
    if yes2.is_none() && no2.is_none() {
        return None;
    }
    let yes = yes2.unwrap_or_else(|| yes.to_string());
    let no = no2.unwrap_or_else(|| no.to_string());
    Some(format!("{}? {yes} : {no}", cond))
}

/// The top-level `?` and its `:` of a ternary `item` (strings and brackets skipped).
fn ternary(item: &str) -> Option<(usize, usize)> {
    let bytes = item.as_bytes();
    let (mut depth, mut quote, mut q, mut nested) = (0i32, false, None, 0);
    for (i, &b) in bytes.iter().enumerate() {
        if quote {
            if b == b'"' && bytes[i - 1] != b'\\' {
                quote = false;
            }
            continue;
        }
        match b {
            b'"' => quote = true,
            b'(' | b'[' | b'{' => depth += 1,
            b')' | b']' | b'}' => depth -= 1,
            // `?.`, `??` and a postfix `x?` are not the ternary's.
            b'?' if depth == 0
                && bytes.get(i + 1).is_some_and(|n| *n == b' ')
                && i > 0
                && bytes[i - 1] == b' ' =>
            {
                if q.is_none() {
                    q = Some(i);
                } else {
                    nested += 1;
                }
            }
            b':' if depth == 0 && q.is_some() => {
                if nested == 0 {
                    return q.map(|q| (q, i));
                }
                nested -= 1;
            }
            _ => {}
        }
    }
    None
}

/// The `]` matching the `[` at `open` (strings skipped).
fn subscript_close(source: &str, open: usize) -> Option<usize> {
    let mut depth = 0i32;
    let mut quote = false;
    let mut prev = ' ';
    for (i, c) in source[open..].char_indices() {
        if quote {
            if c == '"' && prev != '\\' {
                quote = false;
            }
            prev = c;
            continue;
        }
        match c {
            '"' => quote = true,
            '[' | '(' | '{' => depth += 1,
            ']' | ')' | '}' => {
                depth -= 1;
                if depth == 0 {
                    return (c == ']').then_some(open + i);
                }
            }
            _ => {}
        }
        prev = c;
    }
    None
}

/// Whether `start..end` is a builder's only line written inline: `{ rows }`.
fn braced(source: &str, start: usize, end: usize) -> bool {
    source[..start].trim_end().ends_with('{') && source[end..].trim_start().starts_with('}')
}

fn line_is(source: &str, start: usize, end: usize) -> bool {
    let before = &source[..start];
    let line_start = before.rfind('\n').map_or(0, |i| i + 1);
    let after = &source[end..];
    let line_end = after.find('\n').unwrap_or(after.len());
    before[line_start..].trim().is_empty() && after[..line_end].trim().is_empty()
}

/// The end of the block whose `{` is the first one at or after `start`: just past
/// its matching `}` (strings skipped).
fn block_end(source: &str, start: usize) -> Option<usize> {
    let open = start + source[start..].find('{')?;
    let mut depth = 0i32;
    let mut quote = false;
    let mut prev = ' ';
    for (i, c) in source[open..].char_indices() {
        if quote {
            if c == '"' && prev != '\\' {
                quote = false;
            }
            prev = c;
            continue;
        }
        match c {
            '"' => quote = true,
            '{' => depth += 1,
            '}' => {
                depth -= 1;
                if depth == 0 {
                    return Some(open + i + 1);
                }
            }
            _ => {}
        }
        prev = c;
    }
    None
}

/// A TS cast the codemod dropped (`x as Tab`, [`crate::module::Translated::casts`]) where bloomc
/// expected a string literal union and found `String`: Bloom's checked cast, `(x as! Tab)` (a
/// trap in a dev build when `x` is not one of the cases, TS's plain cast in a release one).
pub fn casts(source: &str, diagnostics: &[Diagnostic], casts: &HashMap<String, String>) -> Option<String> {
    let mut edits: Vec<(usize, usize, String)> = Vec::new();
    for d in diagnostics {
        if d.code != "B0201" {
            continue;
        }
        // `String?` too: a route param the codemod declared optional (TS's guard), cast where TS
        // cast it (`descriptor as FeedType`).
        let Some(expected) = d.message.strip_prefix("expected `").and_then(|m| {
            m.strip_suffix("`, found `String`").or_else(|| m.strip_suffix("`, found `String?`"))
        }) else {
            continue;
        };
        if !expected.starts_with('"') {
            continue;
        }
        let (mut start, mut end) = (d.span.start as usize, d.span.end as usize);
        let Some(mut text) = source.get(start..end) else { continue };
        // bloomc points at a branch of the conditional the cast's `a || b` was spelled as: the
        // cast is the group around it.
        if !casts.contains_key(&crate::truthiness::squeeze(text))
            && let Some((s, e)) = enclosing_group(source, start, end)
            && unspelled_or(&crate::truthiness::squeeze(&source[s + 1..e - 1])).is_some()
        {
            (start, end, text) = (s, e, &source[s..e]);
        }
        let key = crate::truthiness::squeeze(text);
        let bare = key.strip_prefix('(').and_then(|k| k.strip_suffix(')')).unwrap_or(&key);
        let Some(ty) = casts.get(&key).or_else(|| casts.get(bare)).or_else(|| {
            let or = unspelled_or(bare)?;
            casts.get(&or).or_else(|| casts.get(&format!("({or})")))
        }) else {
            continue;
        };
        if edits.iter().any(|(s, e, _)| start < *e && *s < end) {
            continue;
        }
        // An unnamed TS type (`Trend['type']`) is cast to the union bloomc expected.
        let ty = if ty.is_empty() { format!("({expected})") } else { ty.clone() };
        edits.push((start, end, format!("({text} as! {ty})")));
    }
    if edits.is_empty() {
        return None;
    }
    edits.sort_by_key(|(start, ..)| std::cmp::Reverse(*start));
    let mut out = source.to_string();
    for (start, end, text) in edits {
        out.replace_range(start..end, &text);
    }
    Some(out)
}

/// Where the statement whose value starts at `start` ends: a line break outside brackets that
/// neither ends in an operator nor is followed by a line continuing it (`?`, `:`, `.`, `&&`).
fn statement_end(source: &str, start: usize) -> usize {
    let bytes = source.as_bytes();
    let mut depth = 0i32;
    let mut quote = false;
    for i in start..bytes.len() {
        match bytes[i] {
            b'"' => quote = !quote,
            _ if quote => {}
            b'(' | b'[' | b'{' => depth += 1,
            b')' | b']' | b'}' => {
                depth -= 1;
                if depth < 0 {
                    return i;
                }
            }
            b'\n' if depth == 0 => {
                let line = source[start..i].trim_end();
                let next = source[i + 1..].trim_start();
                let continued = line
                    .ends_with(['=', '!', '<', '>', '?', ':', '&', '|', '+', '-', '*', '/', ','])
                    || next.starts_with(['?', ':', '.', '&', '|']);
                if !continued {
                    return i;
                }
            }
            _ => {}
        }
    }
    bytes.len()
}

/// `i < 0`, `i >= 0` (and `> -1`, `<= -1`) on an `Int?` index Bloom gives as `none` where JS
/// gives `-1`: `i == none`, `i != none`.
fn index_test(source: &str, start: usize, end: usize, text: &str) -> Option<(usize, usize, String)> {
    let rest = &source[end..];
    [(" < 0", "== none"), (" >= 0", "!= none"), (" > -1", "!= none"), (" <= -1", "== none")]
        .iter()
        .find(|(op, _)| {
            rest.starts_with(op)
                && rest[op.len()..].chars().next().is_none_or(|c| !c.is_ascii_digit() && c != '.')
        })
        .map(|(op, test)| (start, end + op.len(), format!("{text} {test}")))
}

/// Whether a bloomc type is a tuple, `(A, B)` (not a function type or a group).
fn is_tuple_type(ty: &str) -> bool {
    ty.starts_with('(') && ty.ends_with(')') && !ty.contains("->") && tuple_arity(&ty[1..ty.len() - 1]) > 1
}

/// `[N]` right at `at`, an integer literal index: `N` and the end of the `]`.
fn tuple_index(source: &str, at: usize) -> Option<(String, usize)> {
    let rest = source[at..].strip_prefix('[')?;
    let close = rest.find(']')?;
    let n = &rest[..close];
    (!n.is_empty() && n.chars().all(|c| c.is_ascii_digit())).then(|| (n.to_string(), at + 1 + close + 1))
}

/// The parenthesised group of `source` around `start..end`: `(` … `)`.
fn enclosing_group(source: &str, start: usize, end: usize) -> Option<(usize, usize)> {
    let bytes = source.as_bytes();
    let mut depth = 0i32;
    let open = (0..start).rev().find(|&i| {
        match bytes[i] {
            b')' => depth += 1,
            b'(' if depth == 0 => return true,
            b'(' => depth -= 1,
            _ => {}
        }
        false
    })?;
    let mut depth = 0i32;
    let close = (end..bytes.len()).find(|&i| {
        match bytes[i] {
            b'(' => depth += 1,
            b')' if depth == 0 => return true,
            b')' => depth -= 1,
            _ => {}
        }
        false
    })?;
    Some((open, close + 1))
}

/// A JS value `a || b` as `crate::truthiness` spelled it for a `String` or a number
/// (`a.isEmpty ? b : a`, `a == 0 ? b : a`), squeezed: the `a||b` a cast was recorded by.
fn unspelled_or(text: &str) -> Option<String> {
    let (test, rest) = text.split_once('?')?;
    let (right, left) = rest.rsplit_once(':')?;
    let a = test.strip_suffix(".isEmpty").or_else(|| test.strip_suffix("==0"))?;
    let a = a.strip_prefix('(').and_then(|x| x.strip_suffix(')')).unwrap_or(a);
    let left = left.strip_prefix('(').and_then(|x| x.strip_suffix(')')).unwrap_or(left);
    (a == left).then(|| format!("{a}||{right}"))
}

/// What a guarded name's one declaration in the draft says.
enum Decl {
    /// Declared with TS's type, present: the edit that writes it optional.
    Present((usize, usize, String)),
    /// Declared optional already: bloomc narrowed it, so the guard reads a present value.
    Narrowed,
}

/// The one declaration `name: T` in `source` (a stored property, a field of a record type or
/// struct, a parameter) whose type is bloomc's `shown`, or `shown` made optional.
fn guarded_decl(source: &str, name: &str, shown: &str) -> Option<Decl> {
    if name.is_empty() || shown.is_empty() || shown.ends_with('?') {
        return None;
    }
    // `if let onRate = onRate { … onRate?.(x) }`: bound present, whatever it was declared.
    if source.contains(&format!("if let {name} = {name} ")) {
        return Some(Decl::Narrowed);
    }
    // bloomc shows a record's optional field as `x?: T?`; the codemod writes `x: T?`.
    let shown = shown.replace("?: ", ": ");
    let needle = format!("{name}: ");
    let mut found = Vec::new();
    let mut from = 0;
    while let Some(i) = source[from..].find(&needle) {
        let at = from + i;
        from = at + needle.len();
        let boundary = source[..at].chars().next_back().is_none_or(|c| !(c.is_alphanumeric() || c == '_'));
        if !boundary {
            continue;
        }
        let start = at + needle.len();
        let end = type_end(source, start);
        let ty = source[start..end].trim_end();
        let compound = ty.contains("->") || ty.contains(" | ");
        if ty == shown {
            let edit = if compound {
                (start, start + ty.len(), format!("({ty})?"))
            } else {
                (start + ty.len(), start + ty.len(), "?".to_string())
            };
            found.push(Decl::Present(edit));
        } else if ty == format!("{shown}?") || ty == format!("({shown})?") {
            found.push(Decl::Narrowed);
        }
    }
    (found.len() == 1).then(|| found.pop()).flatten()
}

/// Where a type written at `start` ends: a `,`, `)`, `]`, `}`, `=`, a line end or ` in` outside
/// brackets and strings.
fn type_end(source: &str, start: usize) -> usize {
    let mut depth = 0i32;
    let mut quoted = false;
    for (i, c) in source[start..].char_indices() {
        let at = start + i;
        match c {
            '"' => quoted = !quoted,
            _ if quoted => {}
            '(' | '[' | '{' => depth += 1,
            ')' | ']' | '}' if depth > 0 => depth -= 1,
            ',' | ')' | ']' | '}' | '=' | '\n' if depth == 0 => return at,
            ' ' if depth == 0 && (source[at..].starts_with(" in ") || source[at..].starts_with(" in\n")) => {
                return at;
            }
            _ => {}
        }
    }
    source.len()
}

/// The `: T` of a closure's one annotated parameter (`{ feed: FeedItem in …`), as offsets in `text`.
fn closure_annotation(text: &str) -> Option<(usize, usize)> {
    let head = text.strip_prefix('{')?;
    let lead = head.len() - head.trim_start().len();
    let name_len = head.trim_start().find(|c: char| !(c.is_alphanumeric() || c == '_'))?;
    let after = &head.trim_start()[name_len..];
    let ty = after.strip_prefix(": ")?;
    let ty_len = ty.find(" in")?;
    let ty_text = &ty[..ty_len];
    if ty_len == 0
        || !ty_text.chars().all(|c| c.is_alphanumeric() || matches!(c, '_' | '.' | '?' | '<' | '>'))
    {
        return None;
    }
    let colon = 1 + lead + name_len;
    Some((colon, colon + 2 + ty_len))
}

/// The length of `text`'s prefix that is `squeezed` with whitespace between its characters
/// (the formatter's line breaks), or `None`.
fn spaced_prefix(text: &str, squeezed: &str) -> Option<usize> {
    let mut want = squeezed.chars().peekable();
    for (i, c) in text.char_indices() {
        let Some(&w) = want.peek() else { return Some(i) };
        if c == w {
            want.next();
        } else if !c.is_whitespace() {
            return None;
        }
    }
    want.peek().is_none().then_some(text.len())
}

/// Whether `text` (`p!.w`) is a member path a test of the same expression proved present
/// (`p?.w != none` within the text before it).
fn proven_operand(source: &str, start: usize, text: &str) -> bool {
    let simple = text.contains('.')
        && !text.ends_with('!')
        && text.chars().all(|c| c.is_alphanumeric() || matches!(c, '_' | '.' | '!' | '?'));
    let before = &source[start.saturating_sub(400)..start];
    let path = text.replace("!.", "?.");
    simple && (before.contains(&format!("{path} != none")) || before.contains(&format!("{text} != none")))
}

/// The callee of the call whose arguments `at` is inside (`xs.slice` for `xs.slice(0, |n)`).
fn enclosing_call(source: &str, at: usize) -> Option<&str> {
    let mut depth = 0usize;
    for (i, c) in source[..at].char_indices().rev() {
        match c {
            ')' | ']' | '}' => depth += 1,
            '(' if depth == 0 => {
                let before = &source[..i];
                let start = before
                    .rfind(|c: char| !(c.is_alphanumeric() || c == '_' || c == '.' || c == '?'))
                    .map_or(0, |j| j + 1);
                return Some(&before[start..]);
            }
            '[' | '{' if depth == 0 => return None,
            '(' | '[' | '{' => depth -= 1,
            '\n' if depth == 0 && source[i..at].trim().is_empty() => {}
            _ => {}
        }
    }
    None
}

/// JS's `xs.filter(Boolean)` and `Number(x)` in their Swift forms, where bloomc types the receiver
/// or the argument (a TS value, `Foreign`, keeps JS's own):
/// - `[String]` drops the empty strings, `.filter { !$0.isEmpty }`; `[String?]` the `none`s and
///   the empty strings, `.compactMap { $0 }.filter { !$0.isEmpty }`; a list of optional objects its
///   `none`s, `.compactMap { $0 }` (an object is never falsy).
/// - `Number(s)` of a `String` is `s.trimmed().isEmpty ? 0 : (Float(s) ?? Double.nan)` (JS reads a
///   blank string as 0 and text that is no number as `NaN`), of a `String?` `NaN` for `none` too
///   (JS's `Number(undefined)`), of an `Int` `n.toFloat()`, of a `Float` itself.
///
/// A closure's parameter that is `Number`'s argument is annotated with the type bloomc gives it
/// (`{ (value: String) in … }`): inside a generic's closure (`Binding(get:set:)`) its methods are
/// looked up before it is inferred.
///
/// Each edit (its replacements) is returned on its own: the caller keeps those the file still
/// checks with.
pub fn js_builtins(
    source: &str,
    filename: &str,
    options: &bloom_lang::Options,
) -> Vec<Vec<(usize, usize, String)>> {
    let checked = crate::spelling::check(source, filename, options);
    let mut ends: HashMap<usize, &str> = HashMap::new();
    let mut spans: HashMap<(usize, usize), &str> = HashMap::new();
    for (span, ty) in &checked.types {
        ends.entry(span.end as usize).or_insert(ty.as_str());
        spans.insert((span.start as usize, span.end as usize), ty.as_str());
    }
    let primitive = |t: &str| matches!(t, "String" | "Int" | "Float" | "Bool" | "Double");
    let mut edits = Vec::new();
    for (at, m) in source.match_indices(".filter(Boolean)") {
        // The receiver ends before the line break a chain is formatted with.
        let Some(ty) = ends.get(&source[..at].trim_end().len()) else { continue };
        let Some(element) = ty.strip_prefix('[').and_then(|t| t.strip_suffix(']')) else { continue };
        let text = match element {
            "String" => ".filter { !$0.isEmpty }",
            "String?" => ".compactMap { $0 }.filter { !$0.isEmpty }",
            e if e.ends_with('?') && !primitive(e.trim_end_matches('?')) && !e.starts_with("Foreign") => {
                ".compactMap { $0 }"
            }
            _ => continue,
        };
        edits.push(vec![(at, at + m.len(), text.to_string())]);
    }
    for (at, _) in source.match_indices("Number(") {
        if source[..at].ends_with(|c: char| c.is_alphanumeric() || c == '_' || c == '.') {
            continue;
        }
        let open = at + "Number".len();
        let Some(close) = matching_paren(source, open) else { continue };
        let (a, b) = (open + 1, close - 1);
        let arg = source[a..b].trim();
        if arg.is_empty() || arg.contains('\n') {
            continue;
        }
        let ty = spans.get(&(a, b));
        let Some(ty) = ty else { continue };
        let wrapped = if arg.chars().all(|c| c.is_alphanumeric() || c == '_' || c == '.') {
            arg.to_string()
        } else {
            format!("({arg})")
        };
        let parse = |s: &str| format!("({s}.trimmed().isEmpty ? 0.0 : (Float({s}) ?? Double.nan))");
        let text = match *ty {
            // A regex match's group that is digits whenever the match is (`m.group(1)` of
            // `^(\d\d):(\d\d)$`): an `Int`, its defaults never taken.
            "String?" if regex_digits_group(source, arg) => format!("(Int({arg} ?? \"\") ?? 0)"),
            "String" => parse(&wrapped),
            "String?" => format!("({wrapped} != none ? {} : Double.nan)", parse(&format!("{wrapped}!"))),
            "Int" => format!("{wrapped}.toFloat()"),
            "Float" => wrapped,
            _ => continue,
        };
        let mut edit = vec![(at, close, text)];
        let header = format!("{{ {arg} in");
        if arg.chars().all(|c| c.is_alphanumeric() || c == '_')
            && let Some(h) = source[..at].rfind(&header)
        {
            edit.push((h, h + header.len(), format!("{{ ({arg}: {ty}) in")));
        }
        edits.push(edit);
    }
    edits
}

/// Whether `read` is `m.group(n)` of a `let m = R.firstMatch(in: …)` whose regex (`let R = try!
/// Regex("…")` in `source`) makes group `n` digits whenever it matches: the group is at the
/// pattern's top level, unquantified, outside any alternation, and each of its alternatives is
/// digit atoms (`\d`, `[0-5]`, `7`), one at least never optional.
fn regex_digits_group(source: &str, read: &str) -> bool {
    let Some((m, rest)) = read.split_once(".group(") else { return false };
    let Some(Ok(n)) = rest.strip_suffix(')').map(str::parse::<usize>) else { return false };
    if n == 0 || !m.chars().all(|c| c.is_alphanumeric() || c == '_') {
        return false;
    }
    let Some(regex) = source.split_once(&format!("let {m} = ")).and_then(|(_, r)| {
        let r = r.split_once(".firstMatch(in:")?.0;
        r.chars().all(|c| c.is_alphanumeric() || c == '_').then_some(r)
    }) else {
        return false;
    };
    let Some(pattern) = source
        .split_once(&format!("let {regex} = try! Regex(\""))
        .and_then(|(_, r)| r.split_once("\")\n").map(|(p, _)| p))
    else {
        return false;
    };
    let pattern = pattern.replace("\\\\", "\\").replace("\\$", "$");
    digits_group(&pattern, n)
}

fn digits_group(pattern: &str, n: usize) -> bool {
    let chars: Vec<char> = pattern.chars().collect();
    // An alternation at the top level may leave out any group.
    let (mut depth, mut class, mut escaped) = (0usize, false, false);
    for &c in &chars {
        match c {
            _ if escaped => escaped = false,
            '\\' => escaped = true,
            '[' => class = true,
            ']' => class = false,
            '(' if !class => depth += 1,
            ')' if !class => depth = depth.saturating_sub(1),
            '|' if !class && depth == 0 => return false,
            _ => {}
        }
    }
    let (mut i, mut depth, mut seen, mut class) = (0, 0usize, 0, false);
    let mut group = None;
    while i < chars.len() {
        match chars[i] {
            '\\' => i += 1,
            '[' => class = true,
            ']' => class = false,
            '(' if !class => {
                depth += 1;
                if chars.get(i + 1) != Some(&'?') {
                    seen += 1;
                    if seen == n {
                        if depth != 1 {
                            return false;
                        }
                        group = Some(i + 1);
                    }
                }
            }
            ')' if !class => {
                depth = depth.saturating_sub(1);
                if let Some(start) = group
                    && depth == 0
                {
                    if matches!(chars.get(i + 1), Some('?' | '*' | '{')) {
                        return false;
                    }
                    let body: String = chars[start..i].iter().collect();
                    return body.split('|').all(digit_atoms);
                }
            }
            _ => {}
        }
        i += 1;
    }
    false
}

/// Whether `alt` is digit atoms only, one at least neither `?` nor `*`.
fn digit_atoms(alt: &str) -> bool {
    let chars: Vec<char> = alt.chars().collect();
    let (mut i, mut required) = (0, false);
    while i < chars.len() {
        let atom = match chars[i] {
            '\\' if chars.get(i + 1) == Some(&'d') => 2,
            '[' => match chars[i..].iter().position(|&c| c == ']') {
                Some(end)
                    if end > 1 && chars[i + 1..i + end].iter().all(|c| c.is_ascii_digit() || *c == '-') =>
                {
                    end + 1
                }
                _ => return false,
            },
            c if c.is_ascii_digit() => 1,
            _ => return false,
        };
        i += atom;
        match chars.get(i) {
            Some('?' | '*') => i += 1,
            Some('+') => {
                i += 1;
                required = true;
            }
            Some('{') => return false,
            _ => required = true,
        }
    }
    required
}

/// A Bloom `Set`'s or `Map`'s value-semantics method for TS's mutating one: `add` is `inserting`,
/// `delete` `removing`, a map's `set` `setting`. `None` for any other receiver or method.
fn collection_method(receiver: &str, method: &str) -> Option<&'static str> {
    match (&receiver[..receiver.len().min(4)], method) {
        ("Set<", "add") => Some("inserting"),
        ("Set<" | "Map<", "delete") => Some("removing"),
        ("Map<", "set") => Some("setting"),
        _ => None,
    }
}

/// The end of the `if … { } else if … { }` chain that starts at `start` (its last block's `}`).
fn if_chain_end(source: &str, start: usize) -> Option<usize> {
    let mut end = block_end(source, start)?;
    while let Some(rest) = source[end..].trim_start().strip_prefix("else") {
        let at = source.len() - rest.len();
        end = block_end(source, at)?;
    }
    Some(end)
}

/// `.enumerated().map { (i, x) in` from `start` (the `enumerated` after its `.`): the span from the
/// `.` to the `in`, and JS's `.map { x, i in` (its callback takes the element, then the index).
fn enumerated_as_js_map(source: &str, start: usize) -> Option<(usize, usize, String)> {
    let dot = start.checked_sub(1).filter(|d| source[*d..].starts_with('.'))?;
    let rest = source[start..].strip_prefix("enumerated()")?;
    let rest = rest.trim_start().strip_prefix(".map")?.trim_start().strip_prefix('{')?.trim_start();
    let rest = rest.strip_prefix('(')?;
    let close = rest.find(')')?;
    let (index, element) = rest[..close].split_once(',')?;
    let (index, element) = (index.trim(), element.trim());
    let ident = |s: &str| !s.is_empty() && s.chars().all(|c| c.is_alphanumeric() || c == '_');
    if !ident(index) || !ident(element) {
        return None;
    }
    let after = rest[close + 1..].trim_start().strip_prefix("in")?;
    let end = source.len() - after.len();
    Some((dot, end, format!(".map {{ {element}, {index} in")))
}

/// Where the left operand of the `&&` at `amp` starts: just after the `[`, `(` or `,` that opens
/// its list position at bracket depth 0 (strings skipped crudely). `None` past a line's start.
fn operand_start(source: &str, amp: usize) -> Option<usize> {
    let bytes = source.as_bytes();
    let mut depth = 0i32;
    let mut i = amp;
    while i > 0 {
        i -= 1;
        match bytes[i] {
            b')' | b']' | b'}' => depth += 1,
            b'(' | b'[' | b'{' if depth > 0 => depth -= 1,
            b'(' | b'[' | b',' if depth == 0 => {
                let start = i + 1;
                return (!source[start..amp].trim().is_empty()
                    && !source[start..amp].contains("&&")
                    && !source[start..amp].contains("||"))
                .then(|| start + (source[start..amp].len() - source[start..amp].trim_start().len()));
            }
            b'{' | b'=' if depth == 0 => return None,
            _ => {}
        }
    }
    None
}

#[cfg(test)]
mod tests {
    use bloom_lang::{Diagnostic, Span};

    fn fixed(source: &str, code: &'static str, at: &str, message: &str) -> Option<String> {
        let start = source.find(at).expect("the span") as u32;
        let span = Span { start, end: start + at.len() as u32 };
        super::fix(source, &[Diagnostic::error(code, span, message)], "")
    }

    // A regex group that is digits whenever its match is: `Number(m.group(1))` is an `Int`.
    #[test]
    fn a_digits_group_of_a_match_is_an_int() {
        let source = "private let TIME = try! Regex(\"^([01]?\\\\d|2[0-3]):([0-5]\\\\d)\\$\")\n\
                      func f(_ s: String) {\n  let m = TIME.firstMatch(in: s)\n}\n";
        assert!(super::regex_digits_group(source, "m.group(1)"));
        assert!(super::regex_digits_group(source, "m.group(2)"));
        assert!(!super::regex_digits_group(source, "m.group(3)"));
        assert!(!super::digits_group("^(\\d+)?:(a)$", 1));
        assert!(!super::digits_group("^(\\d)|(\\d)$", 1));
        assert!(!super::digits_group("^(\\d?)$", 1));
        assert!(!super::digits_group("^x(\\d{2}|[0-9]+)$", 1));
        assert!(super::digits_group("^x(\\d\\d|[0-9]+)$", 1));
    }

    // The standard library's (`Core.bloom`), which a package's files see: a golden is not in one.
    #[test]
    fn trim_end_and_start_are_the_standard_librarys() {
        let source = "let a = name.trimEnd()\nlet b = name.trimStart()\n";
        let end = fixed(source, "B0209", "trimEnd", "`String` has no method `trimEnd`");
        assert_eq!(end.as_deref(), Some("let a = name.trimmingEnd()\nlet b = name.trimStart()\n"));
        let start = fixed(source, "B0209", "trimStart", "`String` has no method `trimStart`");
        assert_eq!(start.as_deref(), Some("let a = name.trimEnd()\nlet b = name.trimmingStart()\n"));
    }

    // A JS URL's members on the stdlib's `URL` (a `new URL(s)` the codemod wrote `URL(string:)`).
    #[test]
    fn a_js_url_member_is_the_stdlib_urls() {
        let source = "if target.hostname != home { return none }\nreturn target.pathname\n";
        let host = fixed(source, "B0205", "hostname", "`URL` has no member `hostname`");
        assert_eq!(host.as_deref(), Some("if target.host != home { return none }\nreturn target.pathname\n"));
        let path = fixed(source, "B0205", "pathname", "`URL` has no member `pathname`");
        assert_eq!(path.as_deref(), Some("if target.hostname != home { return none }\nreturn target.path\n"));
        assert_eq!(fixed(source, "B0205", "pathname", "`Post` has no member `pathname`"), None);
    }

    // `.catch { error: Foreign<"unknown"> in … }` (a TS `unknown` error) is a task's `catch let`.
    #[test]
    fn an_annotated_catch_is_a_task() {
        let source =
            "fn f() {\n  update([field: value])\n  .catch { error: Foreign<\"unknown\"> in log(error) }\n}\n";
        let fixed = fixed(source, "B0209", "catch", "`Promise<Unit>` has no method `catch`");
        assert_eq!(
            fixed.as_deref(),
            Some(
                "fn f() {\n  task {\ndo {\ntry await update([field: value])\n} catch let error {\nlog(error)\n}\n}\n}\n"
            )
        );
    }
}

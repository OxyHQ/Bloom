//! `bloomc fmt`: the one canonical layout of a `.bloom` file (spec section 14).
//!
//! No options: two-space indent, 100 columns, a chain that does not fit goes
//! one modifier per line, trailing commas in multi-line argument lists, at
//! most one empty line, imports sorted by path, and every comment kept.
//! Formatting is idempotent, and the formatted file parses to the same tree.

mod doc;
mod format;

pub use format::Migration;

pub use bloom_lang::Diagnostic;

/// The width a line is fitted to.
pub const WIDTH: usize = 100;

/// The file formatted, or its syntax errors (a file that does not parse is
/// never rewritten).
pub fn format(source: &str, filename: &str) -> Result<String, Vec<Diagnostic>> {
    let (file, comments, diagnostics) = bloom_lang::parse(source, filename);
    if !diagnostics.is_empty() {
        return Err(diagnostics);
    }
    let doc = format::Formatter::new(source, &comments).file(&file);
    let mut out = doc::print(&doc, WIDTH);
    if !out.is_empty() {
        out.push('\n');
    }
    Ok(out)
}

/// `bloom migrate --from 0.x`: the file printed in 2.0's forms (`func`, labels, `public`,
/// `\(x)`, `switch`, `case`, `struct X: View`), and notes on what stays 0.x. The output is
/// re-parsed; a migration that does not parse is an error, never a write.
pub fn migrate(source: &str, filename: &str) -> Result<(String, Vec<String>), Vec<Diagnostic>> {
    let original = source;
    let (file, _, diagnostics) = bloom_lang::parse(source, filename);
    if !diagnostics.is_empty() {
        return Err(diagnostics);
    }
    // A view's `effect` members as modifiers of its body, before the rest is printed. Each
    // rewrite is a layer of edits, so a note on the rewritten text is reported at its line in
    // the file as written.
    let (edits, early) = effects_as_modifiers(source, &file);
    let mut layers: Vec<Vec<Edit>> = Vec::new();
    let mut rewritten = source.to_string();
    if !edits.is_empty() {
        rewritten = apply(&rewritten, &edits);
        layers.push(edits);
        let timers = unused_js_timers(&rewritten);
        if !timers.is_empty() {
            rewritten = apply(&rewritten, &timers);
            layers.push(timers);
        }
    }
    let source = rewritten.as_str();
    let (file, comments, diagnostics) = bloom_lang::parse(source, filename);
    if !diagnostics.is_empty() {
        return Err(diagnostics);
    }
    // A `public` declaration that names a type of the file makes it public too, until none is
    // left (each round can expose the types a newly public one names).
    let mut publicize: Vec<String> = Vec::new();
    let (out, notes) = loop {
        let migration = Migration {
            labels: labels(&file),
            publicize: publicize.clone(),
            notes: Vec::new(),
            refs: Vec::new(),
        };
        let mut formatter = format::Formatter::migrating(source, &comments, migration);
        let doc = formatter.file(&file);
        let notes = formatter.into_notes();
        let mut out = doc::print(&doc, WIDTH);
        if !out.is_empty() {
            out.push('\n');
        }
        let more: Vec<String> =
            bloom_lang::exposed_types(&out).into_iter().filter(|n| !publicize.contains(n)).collect();
        if more.is_empty() || publicize.len() > 64 {
            break (out, notes);
        }
        publicize.extend(more);
    };
    let (_, _, diagnostics) = bloom_lang::parse(&out, filename);
    if !diagnostics.is_empty() {
        return Err(diagnostics);
    }
    let line = |at: usize| original[..at.min(original.len())].matches('\n').count() + 1;
    let mut located: Vec<(usize, String)> = early;
    located.extend(notes.into_iter().map(|(span, note)| {
        let at = layers.iter().rev().fold(span.start as usize, |at, layer| origin(layer, at));
        (at, note)
    }));
    located.sort_by_key(|(at, _)| *at);
    let notes = located.into_iter().map(|(at, note)| format!("{filename}:{}: {note}", line(at))).collect();
    Ok((out, notes))
}

/// A replacement of `source[start..end]` by the text.
type Edit = (usize, usize, String);

/// `source` with `edits` (sorted by start, none overlapping) made.
fn apply(source: &str, edits: &[Edit]) -> String {
    let mut out = String::with_capacity(source.len());
    let mut at = 0;
    for (start, end, text) in edits {
        out.push_str(&source[at..*start]);
        out.push_str(text);
        at = *end;
    }
    out.push_str(&source[at..]);
    out
}

/// Where an offset of the text `edits` made was in the text before them: inside an inserted
/// text, where the edit starts.
fn origin(edits: &[Edit], at: usize) -> usize {
    // How far the rewritten text runs ahead of the source.
    let mut shift: isize = 0;
    for (start, end, text) in edits {
        let rewritten_start = (*start as isize + shift) as usize;
        if at < rewritten_start {
            break;
        }
        if at < rewritten_start + text.len() {
            return *start;
        }
        shift += text.len() as isize - (*end - *start) as isize;
    }
    (at as isize - shift).max(0) as usize
}

/// Whether `edits` (sorted by start) overlap: one starts inside another's replaced text.
fn overlapping(edits: &[Edit]) -> bool {
    edits.windows(2).any(|pair| pair[1].0 < pair[0].1)
}

/// `name` as a whole word of `text`.
fn reads(text: &str, name: &str) -> bool {
    let word = |c: Option<char>| c.is_some_and(|c| c.is_alphanumeric() || c == '_' || c == '$');
    text.match_indices(name)
        .any(|(i, _)| !word(text[..i].chars().next_back()) && !word(text[i + name.len()..].chars().next()))
}

/// A 0.x view's `effect` members as 2.0's modifiers on its body (one expression), as edits of
/// `source`, and notes (at offsets of `source`) on the views it leaves alone. `effect(id: 0)`
/// or `effect(id: ())` (once) is `.onAppear { … }`, its top-level `defer` the `.onDisappear {
/// … }`, unless the `defer` reads a local of the effect (which an `.onDisappear` cannot see):
/// that one is a `.task { … }` that waits for its cancellation, as `effect(id: x)` is `.task(id:
/// x) { … }`, its `defer` run when the task is cancelled (as the effect's cleanup was). An
/// `effect` without an `id:` re-runs for what it reads, which no modifier says: it stays, and so
/// does its view, except the reset of a state when a value changes (`if seen != v { seen = v; …
/// }`) of a state that starts as `v`, which is an `.onChange(of: v)`.
fn effects_as_modifiers(source: &str, file: &bloom_lang::ast::File) -> (Vec<Edit>, Vec<(usize, String)>) {
    use bloom_lang::ast::*;
    let slice = |s: Span| &source[s.start as usize..s.end as usize];
    // A block's text inside its braces (comments included).
    let inner = |s: Span| {
        let text = slice(s);
        let open = text.find('{').map_or(0, |i| i + 1);
        let close = text.rfind('}').unwrap_or(text.len()).max(open);
        text[open..close].trim().to_string()
    };
    let mut edits: Vec<Edit> = Vec::new();
    let mut notes: Vec<(usize, String)> = Vec::new();
    for item in &file.items {
        let ItemKind::View(v) = &item.kind else { continue };
        if v.surface.is_some() {
            continue;
        }
        let effects: Vec<&EffectDecl> = v
            .members
            .iter()
            .filter_map(|m| match m {
                Member::Effect(e) => Some(e),
                _ => None,
            })
            .collect();
        let [Stmt { kind: StmtKind::Expr(root), .. }] = v.body.stmts.as_slice() else { continue };
        let view_text = slice(v.span);
        // An effect without an `id:` that resets state when a value changes (`if seen != v {
        // seen = v; … }`, TS's adjust-state-while-drawing) is an `.onChange(of: v)`: the test
        // holds only after `v` changed. `.onChange` does not run on mount, where the effect did:
        // only a state that starts as `v` (the test fails on mount) and that nothing else writes
        // (no other change re-runs the effect) is watched so.
        let watched = |e: &EffectDecl| -> Option<Span> {
            let [Stmt { kind: StmtKind::Expr(only), .. }] = e.body.stmts.as_slice() else { return None };
            let ExprKind::If(i) = &only.kind else { return None };
            let Cond::Expr(cond) = &i.cond else { return None };
            let ExprKind::Binary(BinaryOp::Ne, seen, value) = &cond.kind else { return None };
            let ExprKind::Name(seen) = &seen.kind else { return None };
            let assignment = format!("{seen} = ");
            let assigns = i.then.stmts.iter().any(|s| slice(s.span).starts_with(&assignment));
            let state = v.members.iter().find_map(|m| match m {
                Member::State(s) if s.attr == StateAttr::State && s.name.name == *seen => Some(s),
                _ => None,
            })?;
            let starts_as_value = slice(state.value.span).trim() == slice(value.span).trim();
            let count = |s: Span| slice(s).matches(assignment.as_str()).count();
            let written_elsewhere = count(v.span) != count(e.span) + count(state.span)
                || reads(view_text, &format!("${seen}"))
                || view_text.contains(&format!("{seen} +="))
                || view_text.contains(&format!("{seen} -="));
            (i.otherwise.is_none() && assigns && starts_as_value && !written_elsewhere).then_some(value.span)
        };
        // `.onScreenFocus`/`.onScreenBlur` are 2.0's own: such a view stays as written.
        if effects.is_empty() || effects.iter().any(|e| e.focus || (e.id.is_none() && watched(e).is_none())) {
            continue;
        }
        // A view that stays 0.x for another reason keeps its effects as written.
        let stays = v.params.iter().flatten().any(|p| p.spread || p.rest)
            || v.members.iter().any(
                |m| matches!(m, Member::State(s) if matches!(s.attr, StateAttr::List | StateAttr::Record)),
            )
            || format::shadowed_ref(v, view_text).is_some();
        if stays {
            continue;
        }
        // `.task(id:)` first: the parser reads `.onAppear`/`.onDisappear` only at the chain's end.
        let mut modifiers = String::new();
        let mut once = String::new();
        // A `.task`'s top-level `defer` runs when its body returns, where React ran the cleanup on
        // unmount or a new id: a body with a cleanup ends waiting for its cancellation
        // (`await Task.cancellation`, the stdlib's), so the `defer` runs then. A debounce, a
        // `setTimeout` its cleanup clears, is a cancellable `sleep(for:)` before the work
        // (repros/mention15/task-defer-runs-at-once). The bodies are sliced from the source
        // between their statements, so their comments stay.
        let task_body = |e: &EffectDecl| -> String {
            let stmts = &e.body.stmts;
            if !stmts.iter().any(|s| matches!(s.kind, StmtKind::Defer(_))) {
                return slice(e.body.span).to_string();
            }
            if let [before @ .., timer, cleanup] = stmts.as_slice()
                && let StmtKind::Let(l) = &timer.kind
                && let PatternKind::Bind(name) = &l.pattern.kind
                && let ExprKind::Call(call) = &l.value.kind
                && matches!(&call.callee.kind, ExprKind::Name(n) if n == "setTimeout")
                && let [work, delay] = call.args.as_slice()
                && work.label.is_none()
                && delay.label.is_none()
                && let ExprKind::Closure(work) = &work.value.kind
                && work.params.is_empty()
                && !work.has_in
                && let StmtKind::Defer(block) = &cleanup.kind
                && let [clear] = block.stmts.as_slice()
                && slice(clear.span).trim() == format!("clearTimeout({})", name.name)
                && !before.iter().any(|s| reads(slice(s.span), name.name.as_str()))
            {
                let body = e.body.span;
                let open = slice(body).find('{').map_or(0, |i| i + 1) + body.start as usize;
                let close = slice(body).rfind('}').map_or(body.end as usize, |i| i + body.start as usize);
                let mut lines: Vec<String> = Vec::new();
                let head = source[open..timer.span.start as usize].trim();
                if !head.is_empty() {
                    lines.push(head.to_string());
                }
                lines.push(format!("try? await sleep(for: .milliseconds({}))", slice(delay.value.span)));
                let work = inner(work.span);
                if !work.is_empty() {
                    lines.push(work);
                }
                // The comments between the timer, its cleanup and the body's end.
                for gap in [
                    &source[timer.span.end as usize..cleanup.span.start as usize],
                    &source[cleanup.span.end as usize..close.max(cleanup.span.end as usize)],
                ] {
                    let gap = gap.trim().trim_start_matches(';').trim();
                    if gap.contains("//") || gap.contains("/*") {
                        lines.push(gap.to_string());
                    }
                }
                return format!("{{\n{}\n}}", lines.join("\n"));
            }
            let body = slice(e.body.span);
            let close = body.rfind('}').unwrap_or(body.len());
            format!("{}\nawait Task.cancellation\n}}", body[..close].trim_end())
        };
        for effect in &effects {
            let Some(id) = effect.id.as_ref() else {
                let value = watched(effect).expect("a watched value");
                modifiers.push_str(&format!(
                    "\n.onChange(of: {}) {{ _, _ in\n{}\n}}",
                    slice(value),
                    inner(effect.body.span)
                ));
                continue;
            };
            let runs_once = matches!(id.kind, ExprKind::Unit | ExprKind::Int(_))
                || matches!(&id.kind, ExprKind::Tuple(values, _) if values.is_empty());
            if !runs_once {
                modifiers.push_str(&format!("\n.task(id: {}) {}", slice(id.span), task_body(effect)));
                continue;
            }
            let (defers, rest): (Vec<&Stmt>, Vec<&Stmt>) =
                effect.body.stmts.iter().partition(|s| matches!(s.kind, StmtKind::Defer(_)));
            // The names the effect's own statements declare: a `defer` reading one is the
            // effect's cleanup of what it made, which a separate `.onDisappear` cannot see.
            let mut locals: Vec<String> = Vec::new();
            for stmt in &rest {
                match &stmt.kind {
                    StmtKind::Let(l) => bloom_lang::analysis::walk_pattern(&l.pattern, &mut |node| {
                        if let bloom_lang::analysis::Node::Pattern(p) = node {
                            match &p.kind {
                                PatternKind::Bind(name) => locals.push(name.name.clone()),
                                PatternKind::Record(fields) => locals.extend(
                                    fields.iter().filter(|(_, p)| p.is_none()).map(|(n, _)| n.name.clone()),
                                ),
                                _ => {}
                            }
                        }
                    }),
                    StmtKind::Var(var) => locals.push(var.name.name.clone()),
                    StmtKind::Deferred(d) => locals.push(d.name.name.clone()),
                    StmtKind::Func(f) => locals.push(f.name.name.clone()),
                    _ => {}
                }
            }
            if defers.iter().any(|d| locals.iter().any(|name| reads(slice(d.span), name))) {
                modifiers.push_str(&format!("\n.task {}", task_body(effect)));
                continue;
            }
            if !rest.is_empty() {
                // The body without its `defer`s, sliced so its comments stay.
                let body = effect.body.span;
                let open = slice(body).find('{').map_or(0, |i| i + 1) + body.start as usize;
                let close = slice(body).rfind('}').map_or(body.end as usize, |i| i + body.start as usize);
                let mut text = String::new();
                let mut at = open;
                for defer in &defers {
                    text.push_str(&source[at..defer.span.start as usize]);
                    at = defer.span.end as usize;
                }
                text.push_str(&source[at..close.max(at)]);
                once.push_str(&format!("\n.onAppear {{\n{}\n}}", text.trim()));
            }
            for defer in defers {
                let StmtKind::Defer(block) = &defer.kind else { continue };
                once.push_str(&format!("\n.onDisappear {}", slice(block.span)));
            }
        }
        modifiers.push_str(&once);
        let mut view_edits: Vec<Edit> = Vec::new();
        for effect in &effects {
            // The member, its `;` and the spaces after it (not the rest of its line, which may
            // hold another member).
            let mut end = effect.span.end as usize;
            let after = |at: usize| source[at..].len() - source[at..].trim_start_matches([' ', '\t']).len();
            end += after(end);
            if source[end..].starts_with(';') {
                end += 1;
                end += after(end);
            }
            view_edits.push((effect.span.start as usize, end, String::new()));
        }
        // A body that is an `if` or a `match` draws its branch: the modifiers go on a `Group`.
        if matches!(root.kind, ExprKind::If(_) | ExprKind::Match(_)) {
            view_edits.push((root.span.start as usize, root.span.start as usize, "Group {\n".to_string()));
            modifiers.insert_str(0, "\n}");
        }
        view_edits.push((root.span.end as usize, root.span.end as usize, modifiers));
        let mut all: Vec<Edit> = edits.iter().cloned().chain(view_edits.iter().cloned()).collect();
        all.sort_by_key(|e| e.0);
        if overlapping(&all) {
            notes.push((
                v.name.span.start as usize,
                format!("view `{}` keeps its effects: their rewrites overlap", v.name.name),
            ));
            continue;
        }
        edits = all;
    }
    (edits, notes)
}

/// `setTimeout`/`clearTimeout` dropped from the file's `"js"` import once no debounce reads them
/// (a debounce is a `sleep(for:)` now), and the import with them when it names nothing else: the
/// edits of `source` that do so.
fn unused_js_timers(source: &str) -> Vec<Edit> {
    let mut edits = Vec::new();
    if !source.contains("} from \"js\"") {
        return edits;
    }
    let mut at = 0;
    while let Some(line_end) = source[at..].find('\n').map(|i| at + i) {
        let line = &source[at..line_end];
        let start = at;
        at = line_end + 1;
        let trimmed = line.trim();
        let Some(names) = trimmed.strip_prefix("import {").and_then(|r| r.strip_suffix("} from \"js\""))
        else {
            continue;
        };
        let used = |name: &str| {
            source.match_indices(name).any(|(i, _)| {
                let before = source[..i].chars().next_back();
                let after = source[i + name.len()..].chars().next();
                let word = |c: Option<char>| c.is_some_and(|c| c.is_alphanumeric() || c == '_' || c == '$');
                !word(before) && !word(after) && !source[..i].ends_with("import { ") && after == Some('(')
            })
        };
        let all: Vec<&str> = names.split(',').map(str::trim).filter(|n| !n.is_empty()).collect();
        let kept: Vec<&str> =
            all.iter().copied().filter(|n| !matches!(*n, "setTimeout" | "clearTimeout") || used(n)).collect();
        if kept.len() == all.len() && line == format!("import {{ {} }} from \"js\"", kept.join(", ")) {
            continue;
        }
        let text = if kept.is_empty() {
            String::new()
        } else {
            format!("import {{ {} }} from \"js\"\n", kept.join(", "))
        };
        edits.push((start, at, text));
    }
    edits
}

/// Each local function's parameters: labelled (`Some(name)`) when a call in the file names
/// it, `_` otherwise, so every call keeps compiling.
fn labels(file: &bloom_lang::ast::File) -> std::collections::HashMap<String, Vec<Option<String>>> {
    use bloom_lang::analysis::{Node, walk_file};
    use bloom_lang::ast::*;
    let mut fns: Vec<&FnDecl> = Vec::new();
    for item in &file.items {
        match &item.kind {
            ItemKind::Fn(f) => fns.push(f),
            ItemKind::View(v) => fns.extend(v.members.iter().filter_map(|m| match m {
                Member::Fn(f) => Some(f),
                _ => None,
            })),
            _ => {}
        }
    }
    let mut named: std::collections::HashSet<(String, String)> = Default::default();
    walk_file(file, &mut |node| {
        if let Node::Expr(Expr { kind: ExprKind::Call(call), .. }) = node
            && let ExprKind::Name(callee) = &call.callee.kind
        {
            for arg in &call.args {
                if let Some(label) = &arg.label {
                    named.insert((callee.clone(), label.name.clone()));
                }
            }
        }
    });
    // A 2.0 `func` has its labels already (and may be overloaded by them): only a 0.x `fn`'s are
    // read off its calls.
    fns.into_iter()
        .filter(|f| !f.func)
        .map(|f| {
            let labels = f
                .params
                .iter()
                .map(|p| {
                    named.contains(&(f.name.name.clone(), p.name.name.clone())).then(|| p.name.name.clone())
                })
                .collect();
            (f.name.name.clone(), labels)
        })
        .collect()
}

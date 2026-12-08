//! `bloom migrate --from 0.x` over the compiler's 0.x emit fixtures: each migrated file parses,
//! is formatted, and compiles to the TypeScript its 0.x source compiles to.

use std::collections::BTreeMap;
use std::path::{Path, PathBuf};

fn fixtures() -> PathBuf {
    Path::new(env!("CARGO_MANIFEST_DIR")).join("../lang/tests/fixtures")
}

fn options() -> bloom_lang::Options {
    let mut paths = BTreeMap::new();
    paths.insert("@/*".to_string(), vec!["stubs/frontend/*".to_string()]);
    paths.insert("react-i18next".to_string(), vec!["stubs/react-i18next.d.ts".to_string()]);
    paths.insert("@oxy.so/services/ui/client".to_string(), vec!["stubs/oxy-services.d.ts".to_string()]);
    paths.insert("@oxy.so/core/logger".to_string(), vec!["stubs/oxy-logger.d.ts".to_string()]);
    bloom_lang::Options { root: Some(fixtures()), paths, ..Default::default() }
}

/// `line` without the casts a `var` list's value takes (`(tags as string[])`: `tags`).
fn uncast(line: &str) -> String {
    let mut out = line.to_string();
    while let Some(at) = out.find(" as ").filter(|&at| {
        let rest = &out[at + 4..];
        rest.find(')').is_some_and(|end| rest[..end].contains("[]") && !rest[..end].contains('('))
    }) {
        let end = at + 4 + out[at + 4..].find(')').unwrap_or_default();
        // The `(` that opens the cast: the one the value's own parentheses balance back to.
        let mut depth = 0;
        let open = out[..at].char_indices().rev().find(|&(_, c)| {
            match c {
                ')' | ']' | '}' => depth += 1,
                '(' | '[' | '{' if depth > 0 => depth -= 1,
                '(' => return true,
                _ => {}
            }
            false
        });
        let Some((open, _)) = open else { break };
        out = format!("{}{}{}", &out[..open], &out[open + 1..at], &out[end + 1..]);
    }
    out
}

/// The code without `export`: a migration makes `public` the types a 0.x `pub` declaration
/// named, which 2.0 exports (0.x declared them beside it, unexported).
/// A 0.x `screen` is its file's default export; 2.0's `struct X: Screen` is so only in a route
/// (`bloom migrate` rewrites its importers), and a named export elsewhere.
/// And without a struct property's mutability: a migration writes a 0.x field (a `var`, emitted
/// `readonly`) as `let` or `var`, and 2.0 emits a `var` as a mutable property (its lists cast).
fn unexported(code: &str) -> String {
    code.lines()
        .map(|l| l.strip_prefix("export ").unwrap_or(l))
        .map(|l| match l.strip_prefix("  ") {
            Some(property) if l.ends_with(';') && property.contains(": ") => {
                format!("  {}", property.replace("readonly ", ""))
            }
            _ => l.to_string(),
        })
        .map(|l| uncast(&l))
        .map(|l| match l.strip_prefix("default screen(function ") {
            Some(rest) => {
                let name = rest.split('(').next().unwrap_or_default();
                format!("const {name} = screen(function {rest}")
            }
            None => l.to_string(),
        })
        .collect::<Vec<_>>()
        .join("\n")
}

#[test]
fn migrated_fixtures_compile_to_the_same_typescript() {
    let mut sources: Vec<PathBuf> = std::fs::read_dir(fixtures().join("emit"))
        .expect("the emit fixtures")
        .map(|e| e.expect("an entry").path())
        .filter(|p| p.extension().is_some_and(|e| e == "bloom"))
        .filter(|p| !p.file_name().is_some_and(|n| n.to_string_lossy().starts_with("surface_")))
        .collect();
    sources.sort();
    let mut failures = Vec::new();
    for path in sources {
        let source = std::fs::read_to_string(&path).expect("the fixture");
        let name = format!("emit/{}", path.file_name().expect("a name").to_string_lossy());
        let migrated = match bloom_fmt::migrate(&source, &name) {
            Ok((migrated, _)) => migrated,
            Err(diagnostics) => {
                let rendered: Vec<&str> = diagnostics.iter().map(|d| d.rendered.as_str()).collect();
                failures.push(format!("{name} does not migrate:\n{}", rendered.join("\n")));
                continue;
            }
        };
        match bloom_fmt::format(&migrated, &name) {
            Ok(formatted) if formatted == migrated => {}
            _ => failures.push(format!("{name}: the migration is not formatted")),
        }
        // A value `@ref` becomes the standard library's `Ref(v)` in `@State` (one hook, no
        // render, as `useRef`): its TypeScript differs, and the fixture tree has no package for
        // the standard library. `refs_become_ref_and_view_ref` checks its text.
        if migrated.contains("= Ref(") {
            continue;
        }
        // Against the formatted 0.x source: formatting alone sorts the imports.
        let formatted = bloom_fmt::format(&source, &name).expect("the fixture formats");
        let before = bloom_lang::compile(&formatted, &name, &options());
        // A fixture whose 0.x source draws what the DOM does not (a TS hook, a lazy view) has no
        // TypeScript to compare.
        if !before.diagnostics.is_empty() {
            continue;
        }
        let after = bloom_lang::compile(&migrated, &name, &options());
        if !after.diagnostics.is_empty() {
            let rendered: Vec<&str> = after.diagnostics.iter().map(|d| d.rendered.as_str()).collect();
            failures.push(format!("{name}: the migration has errors:\n{}", rendered.join("\n")));
        } else if unexported(&before.code) != unexported(&after.code) {
            let (before, after) = (unexported(&before.code), unexported(&after.code));
            let first = before.lines().zip(after.lines()).find(|(a, b)| a != b);
            failures.push(format!("{name}: the migration compiles differently: {first:?}"));
        }
    }
    assert!(failures.is_empty(), "{} of the fixtures:\n\n{}", failures.len(), failures.join("\n\n"));
}

/// A view's `effect` members become modifiers of its body: once is `.onAppear` (its `defer`
/// the `.onDisappear`), an `id:` is `.task(id:)`; the view is then a `struct`.
#[test]
fn effects_become_body_modifiers() {
    let source = r#"pub view Search(id: String) {
  @state query = ""

  effect(id: 0) {
    query = id
    defer { query = "" }
  }

  effect(id: (id, query)) {
    query = query + id
  }

  body {
    Text(query)
  }
}
"#;
    let (migrated, notes) = bloom_fmt::migrate(source, "search.bloom").expect("it migrates");
    assert!(notes.is_empty(), "{notes:?}");
    assert_eq!(
        migrated,
        r#"public struct Search: View {
  let id: String
  @State private var query = ""

  var body: some View {
    Text(query)
    .task(id: (id, query)) { query = query + id }
    .onAppear { query = id }
    .onDisappear { query = "" }
  }
}
"#
    );
    let compiled = bloom_lang::compile(&migrated, "search.bloom", &options());
    assert!(compiled.diagnostics.is_empty(), "{:?}", compiled.diagnostics);
    assert!(compiled.warnings.iter().all(|w| w.code != "B0950"), "{:?}", compiled.warnings);
}

/// A value `@ref x = v` is `@State private var x = Ref(v)`, read and written as `x.value`; a
/// ref handed to a host view (`.ref(field)`) with `T? = none` is `ViewRef<T>()`.
#[test]
fn refs_become_ref_and_view_ref() {
    let source = std::fs::read_to_string(fixtures().join("sources/refs.bloom")).expect("the fixture");
    let (migrated, _) = bloom_fmt::migrate(&source, "sources/refs.bloom").expect("it migrates");
    assert!(migrated.contains("@State private var timer = Ref(0)"), "{migrated}");
    assert!(migrated.contains("@State private var field = ViewRef<ViewInstance>()"), "{migrated}");
    assert!(migrated.contains("timer.value = field == none ? 0 : timer.value + 1"), "{migrated}");
    assert!(migrated.contains(".ref(field)"), "{migrated}");
    assert!(!migrated.lines().any(|l| l.trim_start().starts_with("@ref")), "{migrated}");
}

fn migrated(source: &str) -> (String, Vec<String>) {
    bloom_fmt::migrate(source, "view.bloom").unwrap_or_else(|d| {
        panic!("it migrates: {:?}", d.iter().map(|d| d.rendered.as_str()).collect::<Vec<_>>())
    })
}

fn compiles(source: &str) {
    let compiled = bloom_lang::compile(source, "view.bloom", &options());
    assert!(compiled.diagnostics.is_empty(), "{source}\n{:?}", compiled.diagnostics);
}

/// A run-once effect whose `defer` reads a local of the effect is one `.task` that waits for its
/// cancellation: an `.onDisappear` of its own could not see the local (B0202).
#[test]
fn a_run_once_cleanup_of_a_local_is_a_task() {
    let source = r#"import { setInterval, clearInterval } from "js"

pub view Ticker() {
  @state ticks = 0

  effect(id: 0) {
    let timer = setInterval({ ticks = ticks + 1 }, 1000)
    defer { clearInterval(timer) }
  }

  body {
    Text("\(ticks)")
  }
}
"#;
    let (out, notes) = migrated(source);
    assert!(notes.is_empty(), "{notes:?}");
    assert!(out.contains(".task {"), "{out}");
    assert!(out.contains("await Task.cancellation"), "{out}");
    assert!(!out.contains(".onDisappear"), "{out}");
    compiles(&out);
}

/// Two effects on one line: each rewrite ends at its effect (and its `;`), so none overlaps.
#[test]
fn two_effects_on_one_line_migrate() {
    let source = r#"pub view Search(id: String) {
  @state query = ""

  effect(id: 0) { query = id }; effect(id: id) { query = query + id }

  body {
    Text(query)
  }
}
"#;
    let (out, notes) = migrated(source);
    assert!(notes.is_empty(), "{notes:?}");
    assert!(out.contains(".task(id: id) { query = query + id }"), "{out}");
    assert!(out.contains(".onAppear { query = id }"), "{out}");
    assert!(!out.contains("effect"), "{out}");
    compiles(&out);
}

/// A `@ref` that a parameter or a loop's binding shadows is not read as `x.value` there: the view
/// stays 0.x, with a note, rather than rewrite the binding's reads.
#[test]
fn a_shadowed_ref_keeps_its_view() {
    for (shadow, body) in [
        ("fn bump(count: Int) -> Int { count + 1 }", "Text(\"\\(bump(count: 1))\")"),
        ("", "VStack { ForEach(items) { count in Text(count) } }"),
        ("", "VStack { for count in items { Text(count) } }"),
        ("fn last() -> String { let count = items.count\n \"\\(count)\" }", "Text(last())"),
        ("fn run() { do { try go() } catch let count { print(count) } }", "Text(\"a\")"),
    ] {
        let source = format!(
            "pub view List(items: [String]) {{\n  @ref count = 0\n  {shadow}\n\n  body {{\n    {body}\n  }}\n}}\n"
        );
        let (out, notes) = migrated(&source);
        assert!(!out.contains("count.value"), "{out}");
        assert!(out.contains("@ref count = 0"), "{out}");
        assert_eq!(notes.len(), 1, "{notes:?}");
        assert!(notes[0].starts_with("view.bloom:1: view `List` stays 0.x: a binding shadows"), "{notes:?}");
    }
    // `if let count = count`: its block reads the binding, which the print follows.
    let source = "pub view List() {\n  @ref count: Int? = none\n\n  body {\n    if let count = count {\n      Text(\"\\(count)\")\n    } else {\n      Text(\"\\(count == none)\")\n    }\n  }\n}\n";
    let (out, notes) = migrated(source);
    assert!(notes.is_empty(), "{notes:?}");
    assert!(out.contains("if let count = count.value {"), "{out}");
    assert!(out.contains("Text(\"\\(count)\")"), "{out}");
    assert!(out.contains("Text(\"\\(count.value == none)\")"), "{out}");
}

/// The comments of a rebuilt body stay: it is sliced from the source between its statements.
#[test]
fn rebuilt_bodies_keep_their_comments() {
    let source = r#"import { setTimeout, clearTimeout } from "js"

pub view Search(id: String) {
  @state query = ""
  @state seen = id

  effect(id: 0) {
    // Start from the id.
    query = id
    defer { query = "" }
    // After the cleanup.
  }

  effect(id: query) {
    // Before the timer.
    let timer = setTimeout({
      // The work.
      query = query + id
    }, 300)
    defer { clearTimeout(timer) }
  }

  effect {
    // A new id resets the query.
    if seen != id {
      seen = id
      query = ""
    }
  }

  body {
    Text(query)
  }
}
"#;
    let (out, notes) = migrated(source);
    assert!(notes.is_empty(), "{notes:?}");
    for comment in [
        "// Start from the id.",
        "// After the cleanup.",
        "// Before the timer.",
        "// The work.",
        "// A new id resets the query.",
    ] {
        assert!(out.contains(comment), "{comment}\n{out}");
    }
    assert!(out.contains(".onChange(of: id)"), "{out}");
    assert!(out.contains("try? await sleep(for: .milliseconds(300))"), "{out}");
    // Not compiled: the fixture tree has no standard library for `sleep(for: .milliseconds(…))`.
    assert!(!out.contains("setTimeout"), "{out}");
}

/// `.onChange` does not run on mount: an `if seen != v` reset is one only when `seen` starts as
/// `v` (the effect's test fails on mount too); otherwise the effect, and its view, stay.
#[test]
fn an_on_change_reset_starts_as_its_value() {
    let source = r#"pub view Search(id: String) {
  @state query = ""
  @state seen = ""

  effect {
    if seen != id {
      seen = id
      query = ""
    }
  }

  body {
    Text(query)
  }
}
"#;
    let (out, notes) = migrated(source);
    assert!(!out.contains(".onChange"), "{out}");
    assert!(out.contains("effect {"), "{out}");
    assert_eq!(notes.len(), 1, "{notes:?}");
}

/// A note's line is the line in the file as written, not in the text the effects were rewritten
/// to.
#[test]
fn notes_are_at_the_lines_as_written() {
    let source = r#"pub view First(id: String) {
  @state query = ""

  effect(id: 0) {
    query = id
    query = query + id
    query = query + id
  }

  body {
    Text(query)
  }
}

pub view Second(items: [String]) {
  @ref count = 0
  fn bump(count: Int) -> Int { count + 1 }

  body {
    Text("\(bump(count: 1))")
  }
}
"#;
    let (_, notes) = migrated(source);
    assert_eq!(notes.len(), 1, "{notes:?}");
    assert!(notes[0].starts_with("view.bloom:15: view `Second` stays 0.x"), "{notes:?}");
}

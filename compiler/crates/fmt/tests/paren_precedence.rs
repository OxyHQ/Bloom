//! Parentheses that carry meaning survive `bloom fmt` and `bloom fmt --fix` (mc8, 12-02:
//! `(xs ?? []).slice(0, 5)` was fixed to `xs ?? [][0..<5]`, the slice of `[]`, and Mention's
//! WelcomeStarterPacks drew every pack). The formatter keeps the tree of every expression form
//! written as a parenthesised operand; a fix-it's rewrite parses as the subscript it means.

/// The tree's debug print without positions (spans and expression ids), as `tests/fmt.rs` reads it.
fn shape(source: &str) -> String {
    let (ast, _, diagnostics) = bloom_lang::parse(source, "x.bloom");
    assert!(diagnostics.is_empty(), "{source}\n{}", diagnostics[0].rendered);
    let debug = format!("{ast:?}");
    let mut out = String::with_capacity(debug.len());
    let mut rest = debug.as_str();
    while let Some(index) = rest.find(['S', 'E']) {
        let (before, after) = rest.split_at(index);
        out.push_str(before);
        if let Some(tail) = after.strip_prefix("Span { start: ") {
            rest = &tail[tail.find('}').expect("a span ends") + 1..];
            out.push('_');
        } else if let Some(tail) = after.strip_prefix("ExprId(") {
            rest = &tail[tail.find(')').expect("an id ends") + 1..];
            out.push('_');
        } else {
            out.push_str(&after[..1]);
            rest = &after[1..];
        }
    }
    out.push_str(rest);
    out
}

/// Every expression form that binds looser than a postfix operator, or than an operator beside it.
const LOOSE: &[&str] = &[
    "a ?? b",
    "a + b",
    "a * b",
    "a - b",
    "a == b",
    "a < b",
    "a && b",
    "a || b",
    "c ? a : b",
    "-a",
    "!c",
    "a as Int",
    "a is Int",
    "0..<a",
    "0...a",
    "try? f(a)",
    "await f(a)",
    "{ a }",
];

/// The places an operand sits: after a postfix (member, call, subscript, force) or beside a binary
/// operator of each precedence.
const PLACES: &[&str] = &[
    "(X).foo",
    "(X)?.foo",
    "(X).foo(1)",
    "(X)[0]",
    "(X)!",
    "(X) * 2",
    "2 * (X)",
    "(X) + 2",
    "2 - (X)",
    "(X) ?? 2",
    "2 ?? (X)",
    "(X) == 2",
    "(X) && c",
    "c || (X)",
    "c ? (X) : 2",
    "-(X)",
    "!(X)",
    "f((X))",
];

#[test]
fn the_formatter_keeps_every_parenthesised_operand() {
    let mut failures = Vec::new();
    for loose in LOOSE {
        for place in PLACES {
            let expr = place.replace('X', loose);
            let source = format!("func t() {{\n  let y = {expr}\n}}\n");
            let Ok(formatted) = bloom_fmt::format(&source, "x.bloom") else { continue };
            // Only what parses as written is held (`(a as Int)!` and the like may not).
            if bloom_lang::parse(&source, "x.bloom").2.is_empty() && shape(&source) != shape(&formatted) {
                failures.push(format!("{expr}  =>  {}", formatted.lines().nth(1).unwrap_or("").trim()));
            }
        }
    }
    assert!(failures.is_empty(), "fmt changed the tree of:\n{}", failures.join("\n"));
}

/// `source` with its B0951 fix-its applied, as `bloom fmt --fix` applies them (bloomc's `fixed`).
fn fixed(source: &str) -> String {
    let mut text = source.to_string();
    for _ in 0..4 {
        let checked = bloom_lang::check(&text, "x.bloom", &bloom_lang::Options::default());
        let mut edits: Vec<(bloom_lang::ast::Span, String)> = checked
            .diagnostics
            .iter()
            .chain(&checked.warnings)
            .filter(|d| d.code == "B0951")
            .filter_map(|d| d.fix.clone())
            .collect();
        if edits.is_empty() {
            break;
        }
        edits.sort_by_key(|(span, _)| std::cmp::Reverse((span.start, span.end)));
        let mut before = u32::MAX;
        for (span, replacement) in edits {
            if span.end > before {
                continue;
            }
            text.replace_range(span.start as usize..span.end as usize, &replacement);
            before = span.start;
        }
    }
    text
}

#[test]
fn a_js_slice_is_fixed_to_the_subscript_it_means() {
    let cases = [
        ("(xs ?? []).slice(0, 5)", "(xs ?? [])[0..<5]"),
        ("(c ? ys : zs).slice(1, 2)", "(c ? ys : zs)[1..<2]"),
        ("ys.slice(a ?? 0, n)", "ys[(a ?? 0)..<n]"),
        ("ys.slice(0, n - 1)", "ys[0..<(n - 1)]"),
        ("ys.slice(c ? 1 : 0, n)", "ys[(c ? 1 : 0)..<n]"),
        ("(t + t).slice(1, 2)", "(t + t)[1..<2]"),
        ("(s ?? \"\").slice(n)", "(s ?? \"\")[n...]"),
        ("ys.slice(0, 5)", "ys[0..<5]"),
    ];
    let mut rewritten = 0;
    for (written, expected) in &cases {
        let source = format!(
            "func t(xs: [Int]?, ys: [Int], zs: [Int], s: String?, t: String, a: Int?, n: Int, c: Bool) {{\n  let y = {written}\n}}\n"
        );
        let out = fixed(&source);
        let line = out.lines().nth(1).unwrap_or("").trim().to_string();
        // Left as written (no fix-it for that receiver) is safe too; a rewrite must be this one.
        if line == format!("let y = {written}") {
            continue;
        }
        assert_eq!(line, format!("let y = {expected}"), "{written}");
        rewritten += 1;
        // What it means: a subscript of the whole receiver, never a binary operator over a slice.
        let tree = shape(&out);
        let init = &tree[tree.find("Let").expect("a let")..];
        assert!(
            init.contains("kind: Index(") && init.find("kind: Index(") < init.find("kind: Binary("),
            "{written} => {line}\n{tree}"
        );
    }
    // The receivers and bounds that need their parentheses are among those rewritten.
    assert!(rewritten >= 6, "only {rewritten} of {} rewritten", cases.len());
}

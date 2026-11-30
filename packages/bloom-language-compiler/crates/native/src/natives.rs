//! The standard library's natives a patch calls, bound through Bloom wrappers (ADR 0004 D4).
//!
//! A patch names a std native by the IR's symbol (`std.Array.map(_:)`), and the store build's ABI
//! record lists each one's call-site signatures (`typed`: `([Int], (Int) -> Post) -> [Post]`).
//! Rather than a hand-written adapter per built-in member, a patchable build synthesises one Bloom
//! function per native and signature (`func bloomVmNative3(_ a0: [Int], _ a1: (Int) -> Post) ->
//! [Post] { a0.map(a1) }`) in a module of its own, [`MODULE`]. The checker types it and the Kotlin
//! backend compiles the call as it compiles the app's, so the VM calls exactly what AOT code calls.
//! A wrapper the checker or the backend refuses is dropped and its native stays unbound.

use std::collections::{BTreeMap, BTreeSet};

/// The synthetic module of a patchable build's native wrappers: not patchable, never guarded.
pub const MODULE: &str = "BloomVmNatives";

/// The wrappers' source, one function per line, and which native each line wraps.
pub struct Wrappers {
    pub source: String,
    /// Line `i` (0-based) of `source`: the native it wraps and the wrapper's name, if any.
    pub lines: Vec<Option<(String, String)>>,
}

/// The wrappers for `natives` (the ABI's std natives: symbol to call-site signatures). The file is
/// checked as one of a package target's (the checker needs its target for the standard library),
/// and the app's own types (`app_types`, by name) become the wrapper's type parameters: a wrapper
/// cannot name another module's internal type, and Kotlin erases them anyway. Natives in `skip`
/// (bound another way) get none.
///
/// `fixes` are what the checker said of an earlier attempt, by wrapper name: a wrapper that
/// throws (the record's signature does not say so) gets `throws` and `try`, a refused one is left
/// out. Names stay the same from one attempt to the next.
pub fn wrappers(
    natives: &BTreeMap<String, Vec<String>>,
    app_types: &BTreeSet<String>,
    foreign: &BTreeMap<String, String>,
    fixes: &BTreeMap<String, Fix>,
    skip: impl Fn(&str) -> bool,
) -> Wrappers {
    let mut source = String::new();
    let mut lines = Vec::new();
    source.push_str("import Bloom\n");
    lines.push(None);
    let mut n = 0;
    for (symbol, typed) in natives {
        if skip(symbol) {
            continue;
        }
        for sig in typed {
            if ui_type(sig) {
                continue;
            }
            let mut generics: Vec<String> = Vec::new();
            let sig = generic(sig, app_types, &mut generics);
            let Some((params, ret, effects)) = parse_signature(&sig) else { continue };
            let Some(call) = call_expr(symbol, params.len()) else { continue };
            let name = format!("bloomVmNative{n}");
            n += 1;
            let stage = fixes.get(&name).copied().unwrap_or(0);
            if stage >= DROP {
                continue;
            }
            let effects = if stage >= THROWS && !effects.contains("throws") {
                format!("{effects} throws").trim().to_string()
            } else {
                effects
            };
            let ps: Vec<String> = params
                .iter()
                .enumerate()
                .map(|(k, t)| {
                    let t = bloom_type(t, foreign);
                    let t = if stage == 0 { async_closure(&t) } else { t };
                    format!("_ a{k}: {t}")
                })
                .collect();
            let ret = bloom_type(&ret, foreign);
            let call = dictionary_closures(&call, &params, &ps);
            let call = match (effects.contains("throws"), effects.contains("async")) {
                (true, true) => format!("try await {call}"),
                (true, false) => format!("try {call}"),
                (false, true) => format!("await {call}"),
                _ => call,
            };
            let body = if ret == "Void" { call } else { format!("return {call}") };
            let generics =
                if generics.is_empty() { String::new() } else { format!("<{}>", generics.join(", ")) };
            let effects = if effects.is_empty() { String::new() } else { format!(" {effects}") };
            source.push_str(&format!(
                "func {name}{generics}({}){effects} -> {ret} {{ {body} }}\n",
                ps.join(", ")
            ));
            lines.push(Some((symbol.clone(), name)));
        }
    }
    Wrappers { source, lines }
}

/// `call` with a dictionary's two-parameter closures given as Swift's destructuring closure
/// (`d.filter { k, v in … }`): the record types the call site's closure `(Int, Int) -> Bool`,
/// which the member's `((key: Int, value: Int)) -> Bool` takes only as a closure literal.
/// `params` are the record's types, `written` the wrapper's parameters (`_ a1: (Int, Int) throws
/// -> Bool`).
fn dictionary_closures(call: &str, params: &[String], written: &[String]) -> String {
    let dictionary = params.first().is_some_and(|t| {
        let t = t.trim();
        t.starts_with('[') && matching(t, 0) == Some(t.len() - 1) && top_colon(&t[1..t.len() - 1])
    });
    if !dictionary {
        return call.to_string();
    }
    let mut out = call.to_string();
    for (k, t) in params.iter().enumerate().skip(1) {
        let t = t.trim();
        let Some(close) = t.starts_with('(').then(|| matching(t, 0)).flatten() else { continue };
        if !t[close + 1..].trim_start().starts_with("->") || split_top(&t[1..close]).len() != 2 {
            continue;
        }
        let w = written.get(k).map_or("", String::as_str);
        let w = w.split_once(':').map_or(w, |(_, ty)| ty);
        let arrow = w.find("->").unwrap_or(w.len());
        let effects = &w[..arrow];
        let inner = format!("a{k}(p0, p1)");
        let inner = match (effects.contains("throws"), effects.contains("async")) {
            (true, true) => format!("try await {inner}"),
            (true, false) => format!("try {inner}"),
            (false, true) => format!("await {inner}"),
            _ => inner,
        };
        out = replace_word(&out, &format!("a{k}"), &format!("{{ p0, p1 in {inner} }}"));
    }
    out
}

/// Whether `s` has a `:` outside brackets (a dictionary's `K: V`).
fn top_colon(s: &str) -> bool {
    let mut depth = 0i32;
    let mut prev = ' ';
    for c in s.chars() {
        match c {
            '(' | '[' | '<' => depth += 1,
            ')' | ']' => depth -= 1,
            '>' if prev != '-' => depth -= 1,
            ':' if depth == 0 => return true,
            _ => {}
        }
        prev = c;
    }
    false
}

/// `s` with the word `word` (not part of a longer one) replaced by `with`.
fn replace_word(s: &str, word: &str, with: &str) -> String {
    let mut out = String::new();
    let mut rest = s;
    while let Some(i) = rest.find(word) {
        let before = rest[..i].chars().next_back();
        let after = rest[i + word.len()..].chars().next();
        let boundary = |c: Option<char>| c.is_none_or(|c| !c.is_alphanumeric() && c != '_');
        out.push_str(&rest[..i]);
        out.push_str(if boundary(before) && boundary(after) { with } else { word });
        rest = &rest[i + word.len()..];
    }
    out.push_str(rest);
    out
}

/// The standard library's aliases of host types (`public typealias TaskSignal =
/// Foreign<"AbortSignal">`), host name to alias, read from its sources.
pub fn foreign_aliases(std_sources: &[String]) -> BTreeMap<String, String> {
    let mut out = BTreeMap::new();
    for src in std_sources {
        for line in src.lines() {
            let Some(rest) = line.trim().strip_prefix("public typealias ") else { continue };
            let Some((name, value)) = rest.split_once('=') else { continue };
            let Some(host) = value.trim().strip_prefix("Foreign<\"").and_then(|v| v.strip_suffix("\">"))
            else {
                continue;
            };
            out.entry(host.to_string()).or_insert_with(|| name.trim().to_string());
        }
    }
    out
}

/// A wrapper's attempt, raised by one each time the checker refuses it. At 0 its closure
/// parameters are `async throws` (the record's signatures drop a closure's effects, and a native
/// that takes an async closure calls it as a `suspend` function); at [`AS_TYPED`] they are as the
/// record types them; at [`THROWS`] the wrapper also `throws` (its native does); at [`DROP`] it is
/// left out.
pub type Fix = u8;
pub const AS_TYPED: Fix = 1;
pub const THROWS: Fix = 2;
pub const DROP: Fix = 3;

/// A parameter's closure type with `async throws` (`(Int) -> Bool` is `(Int) async throws -> Bool`).
fn async_closure(t: &str) -> String {
    let t = t.trim();
    if !t.starts_with('(') {
        return t.to_string();
    }
    let Some(close) = matching(t, 0) else { return t.to_string() };
    let rest = t[close + 1..].trim();
    if !rest.starts_with("->") {
        return t.to_string();
    }
    format!("{} async throws {rest}", &t[..=close])
}

/// A signature over a view, a binding or a tab: the UI host's, not a wrapper's.
fn ui_type(sig: &str) -> bool {
    words(sig).any(|w| matches!(w, "View" | "Binding" | "Tab" | "Modifier"))
}

fn words(s: &str) -> impl Iterator<Item = &str> {
    s.split(|c: char| !c.is_alphanumeric() && c != '_').filter(|w| !w.is_empty())
}

/// The record's spelling of a type as Bloom source spells it.
fn bloom_type(t: &str, foreign: &BTreeMap<String, String>) -> String {
    let t = t.trim();
    if t == "Unit" || t == "()" {
        return "Void".into();
    }
    // `Foreign(AbortSignal)`: a host type, by the standard library's alias for it (`TaskSignal`),
    // else as source writes it, `Foreign<"AbortSignal">`.
    let mut out = t.replace("-> Unit", "-> Void");
    while let Some(i) = out.find("Foreign(") {
        let Some(close) = matching(&out, i + 7) else { break };
        let host = &out[i + 8..close];
        let named = foreign.get(host).cloned().unwrap_or_else(|| format!("Foreign<\"{host}\">"));
        out = format!("{}{named}{}", &out[..i], &out[close + 1..]);
    }
    out
}

/// `sig` with each of the app's type names replaced by a type parameter (`T0`, `T1`…), which it
/// appends to `generics`.
fn generic(sig: &str, app_types: &BTreeSet<String>, generics: &mut Vec<String>) -> String {
    let mut out = String::new();
    let mut word = String::new();
    let mut flush = |word: &mut String, out: &mut String| {
        if app_types.contains(word.as_str()) {
            let i = match generics.iter().position(|g| g == &format!("T{}", word_index(word, app_types))) {
                Some(i) => i,
                None => {
                    generics.push(format!("T{}", word_index(word, app_types)));
                    generics.len() - 1
                }
            };
            out.push_str(&generics[i]);
        } else {
            out.push_str(word);
        }
        word.clear();
    };
    for c in sig.chars() {
        if c.is_alphanumeric() || c == '_' {
            word.push(c);
        } else {
            flush(&mut word, &mut out);
            out.push(c);
        }
    }
    flush(&mut word, &mut out);
    out
}

fn word_index(word: &str, set: &BTreeSet<String>) -> usize {
    set.iter().position(|w| w == word).unwrap_or(0)
}

/// `(A, B) -> R`: the parameters' types, the result's, split at the top level, and the effects
/// written either side of the arrow (`async`, `throws`).
fn parse_signature(sig: &str) -> Option<(Vec<String>, String, String)> {
    let sig = sig.trim();
    if !sig.starts_with('(') {
        return None;
    }
    let close = matching(sig, 0)?;
    let mut rest = sig[close + 1..].trim();
    let mut effects: Vec<&str> = Vec::new();
    for e in ["async", "throws"] {
        if let Some(r) = rest.strip_prefix(e) {
            effects.push(e);
            rest = r.trim();
        }
    }
    let mut ret = rest.strip_prefix("->")?.trim();
    for e in ["async", "throws"] {
        if let Some(r) = ret.strip_prefix(e).filter(|r| r.starts_with(' ')) {
            effects.push(e);
            ret = r.trim();
        }
    }
    let inner = &sig[1..close];
    let params = if inner.trim().is_empty() { Vec::new() } else { split_top(inner) };
    Some((params, ret.to_string(), effects.join(" ")))
}

/// The index of the bracket closing the one at `open`.
fn matching(s: &str, open: usize) -> Option<usize> {
    let mut depth = 0i32;
    for (i, c) in s.char_indices().skip(open) {
        match c {
            '(' | '[' | '<' => depth += 1,
            ')' | ']' | '>' => {
                // `->` is not a bracket.
                if c == '>' && i > 0 && s.as_bytes()[i - 1] == b'-' {
                    continue;
                }
                depth -= 1;
                if depth == 0 {
                    return Some(i);
                }
            }
            _ => {}
        }
    }
    None
}

/// `s` split at its top-level commas.
fn split_top(s: &str) -> Vec<String> {
    let mut out = Vec::new();
    let mut depth = 0i32;
    let mut start = 0;
    let bytes = s.as_bytes();
    for (i, c) in s.char_indices() {
        match c {
            '(' | '[' | '<' => depth += 1,
            ')' | ']' => depth -= 1,
            '>' if i == 0 || bytes[i - 1] != b'-' => depth -= 1,
            ',' if depth == 0 => {
                out.push(s[start..i].trim().to_string());
                start = i + 1;
            }
            _ => {}
        }
    }
    out.push(s[start..].trim().to_string());
    out
}

/// A built-in member's name as Bloom source spells it: the IR keeps the checker's canonical
/// names (`check/call.rs`'s `swift_builtin`), which source writes the Swift way.
fn source_member(name: &str, labels: &[&str]) -> (String, Vec<String>) {
    let l = |v: &[&str]| v.iter().map(|s| s.to_string()).collect::<Vec<_>>();
    match (name, labels) {
        ("startsWith", ["_"]) => ("hasPrefix".into(), l(&["_"])),
        ("endsWith", ["_"]) => ("hasSuffix".into(), l(&["_"])),
        ("split", ["separatedBy"]) => ("components".into(), l(&["separatedBy"])),
        ("replace", ["of", "with"]) => ("replacingOccurrences".into(), l(&["of", "with"])),
        ("find", ["where"] | ["_"]) => ("first".into(), l(&["where"])),
        ("findIndex", ["where"] | ["_"]) => ("firstIndex".into(), l(&["where"])),
        ("indexOf", ["of"] | ["_"]) => ("firstIndex".into(), l(&["of"])),
        ("any", ["where"] | ["_"]) => ("contains".into(), l(&["where"])),
        ("all", ["_"] | ["where"]) => ("allSatisfy".into(), l(&["_"])),
        ("at", ["at"] | ["_"]) => ("element".into(), l(&["at"])),
        ("reduceInto", ["into", "_"]) => ("reduce".into(), l(&["into", "_"])),
        _ => (name.to_string(), l(labels)),
    }
}

/// The arguments `a<from>…` with their labels.
fn args(labels: &[String], from: usize) -> String {
    labels
        .iter()
        .enumerate()
        .map(|(k, l)| if l == "_" { format!("a{}", k + from) } else { format!("{l}: a{}", k + from) })
        .collect::<Vec<_>>()
        .join(", ")
}

/// The Bloom call a native's symbol stands for, with `arity` arguments `a0…` (the receiver first
/// for a member). `None` for a form with no source spelling here (a mutating member, a subscript,
/// an operator).
fn call_expr(symbol: &str, arity: usize) -> Option<String> {
    let s = symbol.strip_prefix("std.")?;
    if s.contains("$mutating") || s.contains("subscript") || s.contains("lessThan") {
        return None;
    }
    let (head, labels) = match s.find('(') {
        Some(i) => {
            let inner = s[i + 1..].strip_suffix(')')?;
            let labels: Vec<&str> = inner.split(':').filter(|l| !l.is_empty()).collect();
            (&s[..i], Some(labels))
        }
        None => (s, None),
    };
    // `Owner$$member`, `Owner$$get$member`: a static member.
    if let Some((owner, member)) = head.split_once("$$") {
        if let Some(prop) = member.strip_prefix("get$") {
            return (arity == 0).then(|| format!("{owner}.{prop}"));
        }
        return match labels {
            None => (arity == 0).then(|| format!("{owner}.{member}")),
            Some(ls) => {
                let (name, ls) = source_member(member, &ls);
                (ls.len() == arity).then(|| format!("{owner}.{name}({})", args(&ls, 0)))
            }
        };
    }
    // `Owner$member(_:…)`: an extension member, its receiver the first label.
    if let Some((_, member)) = head.split_once('$') {
        if arity == 0 {
            return None;
        }
        return match labels {
            None => (arity == 1).then(|| format!("a0.{member}")),
            Some(ls) => {
                let (name, ls) = source_member(member, ls.get(1..).unwrap_or(&[]));
                (ls.len() + 1 == arity).then(|| format!("a0.{name}({})", args(&ls, 1)))
            }
        };
    }
    match head.split_once('.') {
        // `Owner.init(…)`: an initializer.
        Some((owner, "init")) => {
            let ls: Vec<String> = labels?.iter().map(|l| l.to_string()).collect();
            (ls.len() == arity).then(|| format!("{owner}({})", args(&ls, 0)))
        }
        // `Owner.member`, `Owner.member(…)`: an instance member on `a0`; with no receiver, a
        // static method called bare (`std.Task.yield` is `Task.yield()`).
        Some((owner, member)) => match labels {
            None if arity == 0 => Some(format!("{owner}.{member}()")),
            None => (arity == 1).then(|| format!("a0.{member}")),
            Some(ls) => {
                let (name, ls) = source_member(member, &ls);
                (ls.len() + 1 == arity).then(|| format!("a0.{name}({})", args(&ls, 1)))
            }
        },
        // A free function or a type's initializer (`range(_:)`, `Ledger(entries:)`).
        None => {
            let ls: Vec<String> = labels?.iter().map(|l| l.to_string()).collect();
            (ls.len() == arity).then(|| format!("{head}({})", args(&ls, 0)))
        }
    }
}

/// A Kotlin type erased for an `is` test (`List<Long>` is `List<*>`, `(Long) -> Boolean` is
/// `Function1<*, *>`); `None` when it cannot be tested.
pub fn erased(ty: &str) -> Option<String> {
    let t = ty.trim();
    let (t, nullable) = match t.strip_suffix('?') {
        Some(inner) if !inner.ends_with(')') || inner.starts_with('(') => (inner.trim(), true),
        _ => (t, false),
    };
    let base = if t.starts_with('(') {
        let close = matching(t, 0)?;
        if !t[close + 1..].trim().starts_with("->") {
            // A parenthesized type.
            return erased(&t[1..close]).map(|e| if nullable { format!("{e}?") } else { e });
        }
        let inner = &t[1..close];
        let n = if inner.trim().is_empty() { 0 } else { split_top(inner).len() };
        let stars = vec!["*"; n + 1].join(", ");
        format!("Function{n}<{stars}>")
    } else if let Some(i) = t.find('<') {
        let close = matching(t, i)?;
        let n = split_top(&t[i + 1..close]).len();
        format!("{}<{}>", &t[..i], vec!["*"; n].join(", "))
    } else {
        t.to_string()
    };
    let head = base.split('<').next().unwrap_or("");
    if head.is_empty() || head.contains(' ') {
        return None;
    }
    Some(if nullable { format!("{base}?") } else { base })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_native_becomes_the_call_source_writes() {
        assert_eq!(call_expr("std.Array.map(_:)", 2).as_deref(), Some("a0.map(a1)"));
        assert_eq!(
            call_expr("std.String.replace(of:with:)", 3).as_deref(),
            Some("a0.replacingOccurrences(of: a1, with: a2)")
        );
        assert_eq!(call_expr("std.String.startsWith(_:)", 2).as_deref(), Some("a0.hasPrefix(a1)"));
        assert_eq!(call_expr("std.String.lowercased()", 1).as_deref(), Some("a0.lowercased()"));
        assert_eq!(call_expr("std.Array.first", 1).as_deref(), Some("a0.first"));
        assert_eq!(call_expr("std.Int$$max", 0).as_deref(), Some("Int.max"));
        assert_eq!(call_expr("std.ContinuousClock$$get$now", 0).as_deref(), Some("ContinuousClock.now"));
        assert_eq!(call_expr("std.Gauge$$make(celsius:)", 1).as_deref(), Some("Gauge.make(celsius: a0)"));
        assert_eq!(call_expr("std.String$dropFirst(_:)", 1).as_deref(), Some("a0.dropFirst()"));
        assert_eq!(call_expr("std.String$dropFirst(_:_:)", 2).as_deref(), Some("a0.dropFirst(a1)"));
        assert_eq!(call_expr("std.Array$indices", 1).as_deref(), Some("a0.indices"));
        assert_eq!(call_expr("std.Array.init(_:)", 1).as_deref(), Some("Array(a0)"));
        assert_eq!(call_expr("std.range(_:)", 1).as_deref(), Some("range(a0)"));
        assert_eq!(call_expr("std.Ledger(entries:)", 1).as_deref(), Some("Ledger(entries: a0)"));
        assert_eq!(call_expr("std.SubscriptBoard()", 0).as_deref(), Some("SubscriptBoard()"));
        assert_eq!(call_expr("std.Array.reduceInto(into:_:)", 3).as_deref(), Some("a0.reduce(into: a1, a2)"));
        assert_eq!(call_expr("std.Set.insert$mutating(_:)", 2), None);
        assert_eq!(call_expr("std.Task.yield", 0).as_deref(), Some("Task.yield()"));
        assert_eq!(async_closure("(Int) -> Bool"), "(Int) async throws -> Bool");
        assert_eq!(async_closure("[Int]"), "[Int]");
        let none = BTreeMap::new();
        assert_eq!(
            bloom_type("((Foreign(AbortSignal)) -> String)", &none),
            "((Foreign<\"AbortSignal\">) -> String)"
        );
        let aliases: BTreeMap<String, String> =
            [("AbortSignal".to_string(), "TaskSignal".to_string())].into();
        assert_eq!(bloom_type("(Foreign(AbortSignal)) -> String", &aliases), "(TaskSignal) -> String");
    }

    #[test]
    fn a_dictionarys_two_parameter_closure_is_destructured() {
        let params = vec!["[Int: Int]".to_string(), "(Int, Int) -> Bool".to_string()];
        let written = vec!["_ a0: [Int: Int]".to_string(), "_ a1: (Int, Int) throws -> Bool".to_string()];
        assert_eq!(
            dictionary_closures("a0.filter(a1)", &params, &written),
            "a0.filter({ p0, p1 in try a1(p0, p1) })"
        );
        // A tuple closure, or an array's, is passed as it is.
        let tuple = vec!["[String: Int]".to_string(), "((key: String, value: Int)) -> Bool".to_string()];
        assert_eq!(dictionary_closures("a0.filter(a1)", &tuple, &written), "a0.filter(a1)");
        let array = vec!["[Int]".to_string(), "(Int, Int) -> Bool".to_string()];
        assert_eq!(dictionary_closures("a0.sorted(by: a1)", &array, &written), "a0.sorted(by: a1)");
        assert_eq!(replace_word("a1 + a10", "a1", "x"), "x + a10");
    }

    #[test]
    fn signatures_split_at_the_top_level() {
        let (p, r, _) = parse_signature("([Int], (Int) -> Post) -> [Post]").unwrap();
        assert_eq!(p, vec!["[Int]", "(Int) -> Post"]);
        assert_eq!(r, "[Post]");
        let (p, r, _) =
            parse_signature("([String: Int], ((key: String, value: Int)) -> Bool) -> [String: Int]").unwrap();
        assert_eq!(p, vec!["[String: Int]", "((key: String, value: Int)) -> Bool"]);
        assert_eq!(r, "[String: Int]");
        let (p, r, _) = parse_signature("() -> Int").unwrap();
        assert!(p.is_empty());
        assert_eq!(r, "Int");
        assert_eq!(parse_signature("(Range<Int>, Int) -> Bool").unwrap().0, vec!["Range<Int>", "Int"]);
        let (p, r, e) = parse_signature("(Duration) -> async Unit").unwrap();
        assert_eq!((p, r.as_str(), e.as_str()), (vec!["Duration".to_string()], "Unit", "async"));
    }

    #[test]
    fn kotlin_types_erase_for_an_is_test() {
        assert_eq!(erased("List<Long>").as_deref(), Some("List<*>"));
        assert_eq!(erased("Map<String, Long>").as_deref(), Some("Map<*, *>"));
        assert_eq!(erased("(Long) -> Boolean").as_deref(), Some("Function1<*, *>"));
        assert_eq!(erased("LongRange").as_deref(), Some("LongRange"));
        assert_eq!(erased("String?").as_deref(), Some("String?"));
    }

    #[test]
    fn ui_signatures_get_no_wrapper() {
        let mut natives = BTreeMap::new();
        natives.insert(
            "std.Array.map(_:)".to_string(),
            vec![
                "([Int], (Int) -> Post) -> [Post]".to_string(),
                "([String], (String) -> View) -> [View]".to_string(),
            ],
        );
        let app: BTreeSet<String> = ["Author", "Post"].iter().map(|s| s.to_string()).collect();
        let w = wrappers(&natives, &app, &BTreeMap::new(), &BTreeMap::new(), |_| false);
        assert_eq!(
            w.source,
            "import Bloom\nfunc bloomVmNative0<T1>(_ a0: [Int], _ a1: (Int) async throws -> T1) -> [T1] { return a0.map(a1) }\n"
        );
        assert_eq!(
            w.lines,
            vec![None, Some(("std.Array.map(_:)".to_string(), "bloomVmNative0".to_string()))]
        );
    }
}

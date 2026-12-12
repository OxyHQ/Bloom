//! Every token argument of every modifier takes an expression of its type on every platform: the DOM, Compose and SwiftUI.
//!
//! For each modifier of the spec (on a node that takes it: a text for the shared ones, the node itself for a node's own) and
//! each of its token parameters, one view writes the token (`.sizing(.fill)`) and a second hands the modifier a value of the
//! token's type instead (`let v: SheetSizing`, `.sizing(v)`). Where the written form compiles, the value must too: the DOM with
//! no report, and the Kotlin and SwiftUI backends with no uncovered construct the written form did not have, reading the value
//! (a backend that drops the modifier for a value it cannot read fails silently, which is a failure here). An argument the
//! language still needs written out is refused by the checker itself (B0424) on every platform, so `bloom check --platform web`
//! fails where Android would: an app's push is never stopped at kotlinc by a check that passed.
//!
//! `SURVEY=1` prints every case's outcome instead of failing.

use std::collections::{BTreeMap, BTreeSet};

use bloom_lang::backend::{ParamKind, modifier_params, param_kind, signature, swift_names};
use bloom_language_compiler::spec::{NODES, NodeSpec, TOKEN_SETS};

struct Case {
    /// The node and the modifier, for the report.
    what: String,
    /// The view that writes the token, then the one that passes the value, each a struct of its own.
    literal: String,
    value: String,
    literal_name: String,
    value_name: String,
    /// The host with no modifier: a written form that emits the same is a modifier the platform does not draw (a cursor on a
    /// phone), whose value there is rightly unread.
    bare: String,
    bare_name: String,
}

fn upper_first(s: &str) -> String {
    let mut c = s.chars();
    c.next().map(|f| f.to_uppercase().collect::<String>() + c.as_str()).unwrap_or_default()
}

fn dom(source: &str) -> Vec<String> {
    let options =
        bloom_lang::Options { platform: Some(bloom_lang::Platform::Web), ..bloom_lang::Options::default() };
    let out = bloom_lang::compile(source, "Case.bloom", &options);
    out.diagnostics.iter().map(|d| format!("{} {}", d.code, d.message)).collect()
}

/// A token of `set` as Bloom writes it (`.md`, `.fullScreen`), or as a string where it has no Swift name (a text shadow's CSS).
fn token(set: &str) -> Option<String> {
    swift_names(set).next().map(|t| format!(".{t}")).or_else(|| {
        TOKEN_SETS.iter().find(|(s, _)| *s == set).and_then(|(_, t)| t.first()).map(|t| format!("{t:?}"))
    })
}

fn view(name: &str, ty: &str, body: &str) -> String {
    format!(
        "public struct {name}: View {{\n  let v: {ty}\n  @State private var open = false\n  public var body: some View {{\n    {body}\n  }}\n}}\n"
    )
}

/// A presented node is drawn where it is presented: a sheet's in `.sheet`, a popover's in `.popover`, a dialog's in `.dialog`.
fn presented(kind: &str, call: &str) -> String {
    match kind {
        "bottomSheet" => {
            format!("Text(\"a\").sheet(open, {{ {call} }}, {{ onDismiss: {{ open = false }} }})")
        }
        "popover" => format!("Text(\"a\").popover($open, {call})"),
        "dialog" => format!("Text(\"a\").dialog($open, {call})"),
        _ => call.to_string(),
    }
}

/// A call of `node`'s first constructor that checks, with placeholder arguments.
fn host(node: &NodeSpec) -> Option<String> {
    let constructor = node.constructors.first()?;
    let params = signature(constructor);
    // A node that holds views is given one first (a string there is a title some nodes do not take on Android: `HStack("x")`),
    // then its text, then nothing.
    let mut shapes = vec![
        format!("{constructor} {{ Text(\"x\") }}"),
        format!("{constructor}(Text(\"x\"))"),
        format!("{constructor}(\"x\")"),
    ];
    // A text is its string (a text of texts is its runs, another construct).
    if node.kind == "text" {
        shapes.rotate_left(2);
    }
    shapes.extend([format!("{constructor}()"), format!("{constructor}(\"x\") {{ Text(\"x\") }}")]);
    if !params.is_empty() {
        shapes.push(format!(
            "{constructor}({})",
            params.iter().map(|_| "\"x\"").collect::<Vec<_>>().join(", ")
        ));
    }
    shapes.into_iter().find(|h| dom(&view("Probe", "Bool", &presented(node.kind, h))).is_empty())
}

fn cases() -> (Vec<Case>, Vec<String>) {
    let mut cases = Vec::new();
    let mut skipped = Vec::new();
    let mut hosts: BTreeMap<&str, Option<String>> = BTreeMap::new();
    let mut seen: BTreeSet<String> = BTreeSet::new();
    // The shared modifiers on a text first (every view takes them), then each node's own.
    let text = NODES.iter().find(|n| n.kind == "text").expect("the spec's text");
    let ordered = std::iter::once(text).chain(NODES.iter().filter(|n| n.kind != "text"));
    for node in ordered {
        for modifier in node.modifiers {
            let own = node.params.iter().any(|(name, _)| name == modifier);
            let key = if own { format!("{}.{modifier}", node.kind) } else { modifier.to_string() };
            if seen.contains(&key) {
                continue;
            }
            // A node no placeholder builds leaves a shared modifier to the next node that takes it.
            let Some(host) = hosts.entry(node.kind).or_insert_with(|| host(node)).clone() else {
                if own {
                    skipped.push(format!(
                        "{}.{modifier}: no placeholder call of {} checks",
                        node.kind, node.kind
                    ));
                }
                continue;
            };
            seen.insert(key);
            let Some(params) = modifier_params(node, modifier) else { continue };
            let kinds: Vec<ParamKind> =
                params.iter().map(|p| param_kind(node, p.trim_end_matches('?'))).collect();
            if !kinds.iter().any(|k| matches!(k, ParamKind::Token(_) | ParamKind::TokenOrPoints(_))) {
                continue;
            }
            // The written form of each parameter: a token, `true`, a text; a free value one of a few placeholders that checks
            // (a view, an action, a string, the state, a number), chosen in order; an optional one it cannot write ends the list.
            const VALUES: &[&str] = &["Text(\"o\")", "{ }", "\"k\"", "open", "1.0", "{ _ in }"];
            let mut written: Vec<String> = Vec::new();
            let mut free: Vec<usize> = Vec::new();
            for (param, k) in params.iter().zip(&kinds) {
                let arg = match k {
                    ParamKind::Token(set) | ParamKind::TokenOrPoints(set) => token(&set.name),
                    ParamKind::Bool => Some("true".into()),
                    ParamKind::View => Some("Text(\"y\")".into()),
                    _ => None,
                };
                match arg {
                    Some(arg) => written.push(arg),
                    None if param.ends_with('?') => break,
                    None => {
                        free.push(written.len());
                        written.push(VALUES[0].to_string());
                    }
                }
            }
            let checks = |args: &[String]| {
                dom(&view(
                    "Probe",
                    "Bool",
                    &presented(node.kind, &format!("{host}.{modifier}({})", args.join(", "))),
                ))
                .is_empty()
            };
            for &at in &free {
                if let Some(value) = VALUES.iter().find(|v| {
                    let mut args = written.clone();
                    args[at] = v.to_string();
                    checks(&args)
                }) {
                    written[at] = value.to_string();
                }
            }
            if !free.is_empty() && !checks(&written) {
                skipped.push(format!(
                    "{}.{modifier}: no placeholder for its other parameters checks",
                    node.kind
                ));
                continue;
            }
            for (i, kind) in kinds.iter().enumerate().take(written.len()) {
                let (ParamKind::Token(set) | ParamKind::TokenOrPoints(set)) = kind else { continue };
                // A node's own densities are a set with no type of its own to hold.
                if !TOKEN_SETS.iter().any(|(s, _)| *s == set.name) {
                    continue;
                }
                let ty = upper_first(&set.name);
                // A token type named as a standard library type (`Duration`) is not reachable by its name: the name is the
                // library's, which these modifiers do not take (yet).
                if bloom_native::kotlin::STDLIB_TYPES.contains(&ty.as_str()) {
                    skipped
                        .push(format!("{}.{modifier}: `{ty}` names the standard library's type", node.kind));
                    continue;
                }
                let n = cases.len();
                let call = |arg: &str| {
                    let mut args = written.clone();
                    args[i] = arg.to_string();
                    presented(node.kind, &format!("{host}.{modifier}({})", args.join(", ")))
                };
                let (literal_name, value_name, bare_name) =
                    (format!("Written{n}"), format!("Passed{n}"), format!("Bare{n}"));
                cases.push(Case {
                    what: format!("{}.{modifier} #{i} ({ty})", node.kind),
                    literal: view(&literal_name, &ty, &call(&written[i])),
                    value: view(&value_name, &ty, &call("v")),
                    literal_name,
                    value_name,
                    bare: view(&bare_name, &ty, &presented(node.kind, &host)),
                    bare_name,
                });
            }
        }
    }
    (cases, skipped)
}

/// The cases whose written form kotlinc itself refuses (the emitter's or the placeholder host's gap, not the argument's: a `Slider`
/// written with no value, a `.ring` whose `Tokens` Kotlin lacks), each with what kotlinc said. They are left out of the golden that
/// `scripts/compile-goldens.sh` compiles; each one fixed is taken off this list (the golden then holds it). A node added to the spec
/// whose placeholder kotlinc refuses goes here when its golden is blessed.
const KOTLINC_WRITTEN_GAPS: &[(&str, &str)] = &[
    ("resizeHandle.thickness #0 (Space)", "No value passed for parameter 'onResize'."),
    ("text.background #0 (Color)", "Unresolved reference 'center'."),
    ("text.background #1 (OverlayAlignment)", "Unresolved reference 'center'."),
    ("text.ring #0 (Ring)", "Unresolved reference 'Tokens'."),
    ("text.ring #1 (BorderWidth)", "Unresolved reference 'Tokens'."),
    ("text.ring #2 (Space)", "Unresolved reference 'Tokens'."),
    ("icon.size #0 (IconSize)", "None of the following candidates is applicable:"),
    ("avatar.shape #0 (ShapeName)", "No value passed for parameter 'source'."),
    ("avatarGroup.layout #0 (AvatarLayout)", "No value passed for parameter 'items'."),
    ("avatarGroup.overflow #0 (AvatarOverflow)", "No value passed for parameter 'items'."),
    ("avatarGroup.ringColor #0 (Color)", "No value passed for parameter 'items'."),
    (
        "badge.style #0 (BadgeStyle)",
        "Too many arguments for 'fun Badge(content: Any? = ..., style: BadgeStyle = ..., tint: Tone",
    ),
    ("image.contentFit #0 (ContentFit)", "No value passed for parameter 'source'."),
    ("shape.fill #0 (Color)", "No value passed for parameter 'name'."),
    ("shape.stroke #0 (Color)", "No value passed for parameter 'name'."),
    ("shape.stroke #1 (BorderWidth)", "No value passed for parameter 'name'."),
    (
        "menuItem.avatar #1 (ShapeName)",
        "Argument type mismatch: actual type is 'Unit', but 'DestinationAvatar?' was expected.",
    ),
    ("menuItem.iconForeground #0 (Color)", "No value passed for parameter 'title'."),
    ("divider.lineStyle #0 (DividerStyle)", "No value passed for parameter 'label'."),
    ("divider.align #0 (DividerAlign)", "No value passed for parameter 'label'."),
    ("tabs.pressOpenTab #0 (PressOpenTab)", "Cannot infer type for this parameter. Specify it explicitly."),
    ("tabs.separator #0 (GroupedSeparator)", "Cannot infer type for this parameter. Specify it explicitly."),
    ("tabItem.font #0 (LabelFont)", "No value passed for parameter 'label'."),
    ("textEditor.autocapitalize #0 (Autocapitalize)", "No value passed for parameter 'text'."),
    ("pager.pageTransition #0 (PageTransition)", "No value passed for parameter 'selection'."),
    ("option.foreground #0 (ColorRole)", "No parameter with name 'foreground' found."),
    ("search.submitLabel #0 (SubmitLabel)", "No value passed for parameter 'text'."),
    ("timeField.hourFormat #0 (HourFormat)", "No value passed for parameter 'selection'."),
    ("meter.trackTint #0 (Color)", "No value passed for parameter 'value'."),
    ("meter.thickness #0 (Space)", "No value passed for parameter 'value'."),
    ("meter.barCorner #0 (CornerRadius)", "No value passed for parameter 'value'."),
    ("meterRing.backdrop #0 (Color)", "No value passed for parameter 'value'."),
    ("table.minWidth #0 (TableWidth)", "Unresolved reference 'Tokens'."),
    ("tableColumn.width #0 (TableWidth)", "None of the following candidates is applicable:"),
    ("tableColumn.minWidth #0 (TableWidth)", "Unresolved reference 'Tokens'."),
    ("tableColumn.align #0 (TableAlign)", "None of the following candidates is applicable:"),
    ("tableColumn.sort #0 (TableSort)", "None of the following candidates is applicable:"),
    ("tableCell.width #0 (TableWidth)", "None of the following candidates is applicable:"),
    ("tableCell.minWidth #0 (TableWidth)", "Unresolved reference 'Tokens'."),
    ("tableCell.align #0 (TableAlign)", "None of the following candidates is applicable:"),
    (
        "listItem.supportingLines #0 (SupportingLines)",
        "Too many arguments for 'fun ListItem(title: String = ..., subtitle: String? = ..., support",
    ),
    (
        "listItem.compactPadding #0 (Space)",
        "Too many arguments for 'fun ListItem(title: String = ..., subtitle: String? = ..., support",
    ),
    (
        "virtualList.scrollTargetBehavior #0 (ScrollTargetBehavior)",
        "Cannot infer type for this parameter. Specify it explicitly.",
    ),
    (
        "virtualList.keyboardNavigation #0 (KeyboardNavigation)",
        "Cannot infer type for this parameter. Specify it explicitly.",
    ),
    ("slider.thumbSize #0 (Space)", "No value passed for parameter 'value'."),
    ("slider.fillTint #0 (Color)", "No value passed for parameter 'value'."),
    ("slider.thumbTint #0 (Color)", "No value passed for parameter 'value'."),
    (
        "edgeScrim.color #0 (Color)",
        "Too many arguments for 'fun EdgeScrim(edge: Edge = ..., color: Color = ..., modifier: Modi",
    ),
    ("video.videoGravity #0 (VideoGravity)", "None of the following candidates is applicable:"),
    ("video.controls #0 (VideoControls)", "None of the following candidates is applicable:"),
    ("socialButton.intent #0 (SocialIntent)", "No value passed for parameter 'brand'."),
    ("agentAvatar.mood #0 (AgentMood)", "No value passed for parameter 'size'."),
    ("messageBubble.groupPosition #0 (MessagePosition)", "No value passed for parameter 'direction'."),
    ("messageBubble.mediaFit #0 (MessageMediaFit)", "No value passed for parameter 'direction'."),
];

/// The struct each line of `source` is in.
fn struct_at(source: &str, offset: usize) -> String {
    let before = &source[..offset.min(source.len())];
    let at = before.rfind("public struct ").map_or(0, |i| i + "public struct ".len());
    source[at..].split(':').next().unwrap_or_default().to_string()
}

/// The text of `name`'s emitted declaration (`fun Passed3(` in Kotlin, `struct Passed3:` in Swift), to its closing line.
fn declaration<'t>(text: &'t str, name: &str) -> Option<&'t str> {
    let start = text.find(&format!("fun {name}(")).or_else(|| text.find(&format!("struct {name}:")))?;
    let end = text[start..].find("\n}\n").map_or(text.len(), |e| start + e);
    Some(&text[start..end])
}

/// Whether the emitted body reads the value `v` (past its declaration).
fn reads_value(decl: &str) -> bool {
    let body = decl.split_once('{').map_or(decl, |(_, b)| b);
    let body = body.replacen("let v:", "", 1);
    body.char_indices().any(|(i, c)| {
        c == 'v'
            && !body[..i]
                .chars()
                .last()
                .is_some_and(|p| p.is_alphanumeric() || p == '_' || p == '.' || p == '$')
            && !body[i + 1..].chars().next().is_some_and(|n| n.is_alphanumeric() || n == '_' || n == ':')
    })
}

#[test]
fn every_token_argument_takes_an_expression() {
    let survey = std::env::var_os("SURVEY").is_some();
    let (cases, skipped) = cases();
    let mut failures: Vec<String> = Vec::new();
    let mut unwritable = Vec::new();
    let mut refused = Vec::new();
    let mut gaps = Vec::new();
    let mut native: Vec<&Case> = Vec::new();
    for case in &cases {
        let written = dom(&case.literal);
        let reports = dom(&case.value);
        if reports.iter().any(|r| r.starts_with("B0424")) {
            refused.push(case.what.clone());
            continue;
        }
        // A modifier the DOM does not draw yet (B0960) is still held to the native backends, which may.
        let web_only_gap = !written.is_empty() && written.iter().all(|r| r.starts_with("B0960"));
        if !written.is_empty() && !web_only_gap {
            unwritable.push(format!("{}: {written:?}", case.what));
            continue;
        }
        if reports != written {
            failures.push(format!("{} on the web: {reports:?}", case.what));
            continue;
        }
        native.push(case);
    }
    // The cases the checker and the DOM take, emitted together by both native backends. A case the package's checker refuses (the
    // standard library in scope) is a failure of its own, and the rest are loaded again without it.
    let root = std::env::temp_dir().join(format!("bloom-token-arguments-{}", std::process::id()));
    let module = root.join("Sources/Cases");
    std::fs::create_dir_all(&module).unwrap();
    std::fs::write(
        root.join("Package.bloom"),
        "let package = Package(name: \"Cases\", platforms: [.android(26), .iOS(17)], targets: [.module(\"Cases\")])\n",
    )
    .unwrap();
    let (program, source, native) = loop {
        let source: String = native
            .iter()
            .map(|c| format!("{}\n{}\n{}", c.literal, c.value, c.bare))
            .collect::<Vec<_>>()
            .join("\n");
        std::fs::write(module.join("Cases.bloom"), &source).unwrap();
        match bloom_native::load(&root) {
            Ok(program) => break (program, source, native),
            Err(problems) => {
                let named: BTreeSet<String> =
                    problems.iter().map(|p| struct_at(&source, p.span.start as usize)).collect();
                let out: Vec<&Case> = native
                    .iter()
                    .copied()
                    .filter(|c| {
                        [&c.literal_name, &c.value_name, &c.bare_name].iter().any(|n| named.contains(*n))
                    })
                    .collect();
                assert!(!out.is_empty(), "{:?}", problems.iter().map(|p| &p.message).collect::<Vec<_>>());
                for case in &out {
                    let why: Vec<&str> = problems
                        .iter()
                        .filter(|p| {
                            [&case.literal_name, &case.value_name]
                                .contains(&&struct_at(&source, p.span.start as usize))
                        })
                        .map(|p| p.message.as_str())
                        .collect();
                    failures.push(format!("{} in a package: {why:?}", case.what));
                }
                native.retain(|c| !out.iter().any(|o| std::ptr::eq(*o, *c)));
            }
        }
    };
    let (kotlin, kotlin_problems) = bloom_native::kotlin::emit_all(&program);
    let (swift, swift_problems) = bloom_native::swift::emit_all(&program);
    let _ = std::fs::remove_dir_all(&root);
    let kotlin: String = kotlin.iter().map(|f| f.text.clone()).collect();
    let swift: String = swift.iter().map(|f| f.text.clone()).collect();
    for (backend, problems, text) in
        [("Kotlin", &kotlin_problems, &kotlin), ("SwiftUI", &swift_problems, &swift)]
    {
        let mut by_struct: BTreeMap<String, Vec<String>> = BTreeMap::new();
        for p in problems {
            by_struct.entry(struct_at(&source, p.span.start as usize)).or_default().push(p.message.clone());
        }
        for case in &native {
            // What the written form cannot do either is the node's gap, not the argument's.
            if let Some(problems) = by_struct.get(&case.literal_name) {
                gaps.push(format!("{} on {backend}: {}", case.what, problems.join("; ")));
                continue;
            }
            if let Some(problems) = by_struct.get(&case.value_name) {
                failures.push(format!("{} on {backend}: {}", case.what, problems.join("; ")));
                continue;
            }
            let same = |a: &str, b: &str| match (declaration(text, a), declaration(text, b)) {
                (Some(x), Some(y)) => x.replacen(a, "", 1) == y.replacen(b, "", 1),
                _ => false,
            };
            // A platform that does not draw the modifier (a cursor on a phone), or draws it without the token either way, emits
            // the written form as it emits the value: nothing of the value is lost there.
            if same(&case.literal_name, &case.bare_name) || same(&case.literal_name, &case.value_name) {
                continue;
            }
            match declaration(text, &case.value_name) {
                Some(decl) if !reads_value(decl) => {
                    failures.push(format!(
                        "{} on {backend}: the value is never read (the modifier is dropped)",
                        case.what
                    ));
                }
                _ => {}
            }
        }
    }
    // The values that pass, as goldens both native backends' compilers check (`scripts/compile-goldens.sh` runs kotlinc on
    // `tests/golden/token_arguments.kt`, and the Swift goldens are type-checked): an emitted value of the wrong Kotlin or Swift
    // type fails there, not in an app. `BLESS=1` rewrites them.
    // A case whose written form a backend cannot emit either (the node's gap) is left out: it would only carry the gap.
    let mut failed: BTreeSet<&str> =
        failures.iter().chain(gaps.iter()).filter_map(|f| f.split(" on ").next()).collect();
    failed.extend(KOTLINC_WRITTEN_GAPS.iter().map(|(what, _)| *what));
    let golden: String = std::iter::once(
        "// Generated by tests/token_arguments.rs (BLESS=1): every token argument handed a value of its type.\n".to_string(),
    )
    .chain(
        native
            .iter()
            .filter(|c| !failed.contains(c.what.as_str()))
            .map(|c| format!("\n// {}\n{}{}", c.what, c.literal, c.value)),
    )
    .collect();
    let dir = std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join("tests");
    for path in [dir.join("golden/token_arguments.bloom"), dir.join("golden-swift/token_arguments.bloom")] {
        // Written on `BLESS=1` only: a modifier added since is still walked above, and joins the kotlinc golden when it is blessed
        // (a committed copy held equal would fail every change to the spec in the merge queue).
        if std::env::var_os("BLESS").is_some() {
            std::fs::write(&path, &golden).unwrap();
        }
    }
    if survey {
        eprintln!(
            "{} cases, {} through the native backends, {} refused by the checker",
            cases.len(),
            native.len(),
            refused.len()
        );
        eprintln!("--- skipped ({}):\n{}", skipped.len(), skipped.join("\n"));
        eprintln!("--- unwritable ({}):\n{}", unwritable.len(), unwritable.join("\n"));
        eprintln!("--- refused ({}):\n{}", refused.len(), refused.join("\n"));
        eprintln!("--- written form uncovered ({}):\n{}", gaps.len(), gaps.join("\n"));
        eprintln!("--- failures ({}):\n{}", failures.len(), failures.join("\n"));
        return;
    }
    assert!(
        failures.is_empty(),
        "{} token argument(s) refuse an expression:\n{}",
        failures.len(),
        failures.join("\n")
    );
}

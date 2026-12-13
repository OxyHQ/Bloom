//! No Android runtime layout lays out at an unbounded size. A width or height is `Constraints.Infinity` in a scroll's direction and in
//! every intrinsic query (`IntrinsicSize`, a `FlowRow`, a parent that asks its children's widths before it measures them), and
//! `layout()` and `Constraints.fixed()` throw for it ("Size(318 x 2147483647) is out of range"). `ButtonGroup`'s segments laid out at
//! `constraints.maxHeight`, and Mention 2.3.0 closed on every profile whose header has a group of buttons. A layout that fills its
//! room lays out at `constraints.fillWidth(content)` / `fillHeight(content)` (`ui/Modifiers.kt`): the bound when there is one, else
//! what its children need.

use std::path::{Path, PathBuf};

fn kotlin_files(dir: &Path, out: &mut Vec<PathBuf>) {
    for entry in std::fs::read_dir(dir).unwrap_or_else(|e| panic!("{}: {e}", dir.display())) {
        let path = entry.unwrap().path();
        if path.is_dir() {
            kotlin_files(&path, out);
        } else if path.extension().is_some_and(|e| e == "kt") {
            out.push(path);
        }
    }
}

/// The text of a call's arguments: from just after `open` (the call's `(`) to its matching `)`.
fn call_args(text: &str, open: usize) -> &str {
    let mut depth = 0usize;
    for (i, ch) in text[open..].char_indices() {
        match ch {
            '(' => depth += 1,
            ')' => {
                depth -= 1;
                if depth == 0 {
                    return &text[open + 1..open + i];
                }
            }
            _ => {}
        }
    }
    &text[open + 1..]
}

/// The arguments with every clamp's own arguments removed: `x.coerceIn(min, constraints.maxWidth)` is bounded by `x`.
fn without_clamps(args: &str) -> String {
    let mut out = String::new();
    let mut rest = args;
    loop {
        let found = [".coerceIn(", ".coerceAtMost(", ".constrainWidth(", ".constrainHeight(", "minOf("]
            .iter()
            .filter_map(|c| rest.find(c).map(|i| (i, c.len())))
            .min();
        let Some((at, len)) = found else {
            out.push_str(rest);
            return out;
        };
        out.push_str(&rest[..at]);
        let open = at + len - 1;
        let inner = call_args(rest, open);
        rest = &rest[(open + inner.len() + 2).min(rest.len())..];
    }
}

fn is_ident(ch: char) -> bool {
    ch.is_ascii_alphanumeric() || ch == '_'
}

fn mentions_word(text: &str, word: &str) -> bool {
    text.match_indices(word).any(|(i, _)| {
        let before = text[..i].chars().next_back();
        let after = text[i + word.len()..].chars().next();
        !before.is_some_and(is_ident) && before != Some('.') && !after.is_some_and(is_ident)
    })
}

/// Names a line binds straight to an incoming bound: `val h = constraints.maxHeight`.
fn bound_name(line: &str) -> Option<String> {
    let line = line.trim();
    let rest = line.strip_prefix("val ").or_else(|| line.strip_prefix("var "))?;
    let (name, value) = rest.split_once('=')?;
    let value = value.trim();
    let raw = value.ends_with(".maxWidth") || value.ends_with(".maxHeight");
    (raw && value.chars().all(|c| is_ident(c) || c == '.')).then(|| name.trim().to_string())
}

/// Every `layout(…)` and `Constraints.fixed(…)` call in [source] given an unchecked incoming bound, as `line: call`.
fn unbounded_layouts(source: &str) -> Vec<String> {
    let mut found = Vec::new();
    let lines: Vec<&str> = source.lines().collect();
    let mut offsets = Vec::with_capacity(lines.len());
    let mut at = 0;
    for line in &lines {
        offsets.push(at);
        at += line.len() + 1;
    }
    for (n, line) in lines.iter().enumerate() {
        for call in ["layout(", "Constraints.fixed("] {
            for (i, _) in line.match_indices(call) {
                if line[..i]
                    .chars()
                    .next_back()
                    .is_some_and(|c| is_ident(c) || (c == '.' && call == "layout("))
                {
                    continue;
                }
                let open = offsets[n] + i + call.len() - 1;
                let args = without_clamps(call_args(source, open));
                let raw = [".maxWidth", ".maxHeight"].iter().any(|m| {
                    args.match_indices(m)
                        .any(|(j, _)| !args[j + m.len()..].starts_with(|c: char| is_ident(c)))
                });
                // A name bound to an incoming bound in the forty lines before (the measure block that uses it).
                let named = lines[n.saturating_sub(40)..n]
                    .iter()
                    .filter_map(|l| bound_name(l))
                    .any(|name| mentions_word(&args, &name));
                if raw || named {
                    found.push(format!("{}: {}", n + 1, line.trim()));
                }
            }
        }
    }
    found
}

#[test]
fn no_runtime_layout_is_laid_out_at_an_unbounded_size() {
    let root = PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../../../runtime/android");
    let mut files = Vec::new();
    kotlin_files(&root, &mut files);
    files.sort();
    assert!(files.len() > 20, "the Android runtime's sources were not found under {}", root.display());
    let mut found = Vec::new();
    for file in &files {
        let source = std::fs::read_to_string(file).unwrap();
        for hit in unbounded_layouts(&source) {
            found.push(format!("{}:{hit}", file.strip_prefix(&root).unwrap().display()));
        }
    }
    assert!(
        found.is_empty(),
        "these lay out at an incoming bound that is unbounded in an intrinsic query or a scroll; use constraints.fillWidth(content) / fillHeight(content):\n{}",
        found.join("\n")
    );
}

/// The check itself: the crash's shape is caught, and a bounded or clamped size is not.
#[test]
fn the_check_finds_the_shapes_that_crash() {
    let group = "{ measurables, constraints ->\n  val width = 10\n  val h = constraints.maxHeight\n  layout(width, h) {\n  }\n}\n";
    assert_eq!(unbounded_layouts(group).len(), 1, "a name bound to maxHeight passed to layout()");
    assert_eq!(unbounded_layouts("layout(constraints.maxWidth, y) {}").len(), 1);
    assert_eq!(unbounded_layouts("m.measure(Constraints.fixed(c.maxWidth, side))").len(), 1);
    assert!(
        unbounded_layouts(
            "layout(constraints.fillWidth(w), h.coerceIn(constraints.minHeight, constraints.maxHeight)) {}"
        )
        .is_empty()
    );
    assert!(
        unbounded_layouts("layout(placeable.width, placeable.height) { placeable.place(0, 0) }").is_empty()
    );
    assert!(
        unbounded_layouts("val max = if (bounded) constraints.maxWidth else 0\nlayout(max, 0) {}").is_empty()
    );
}

/// `ButtonGroup`'s segments are the group's height when it has one and their own in an intrinsic query.
#[test]
fn a_button_groups_segments_never_take_an_unbounded_height() {
    let path =
        PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../../../runtime/android/so/oxy/bloom/ui/Chrome.kt");
    let chrome = std::fs::read_to_string(&path).unwrap();
    let body = chrome.split("private fun GroupSegments(").nth(1).expect("GroupSegments");
    let body = body.split("\n}\n").next().unwrap();
    assert!(body.contains("constraints.fillHeight(placeables.maxOfOrNull { it.height } ?: 0)"));
}

/// The same on Compose: each runtime layout that fills its room, asked its width (`IntrinsicSize`, a `FlowRow`) and in a scroll, lays
/// out without throwing, and a `ButtonGroup` asked its width keeps its own height. Run with Gradle 9.4.1 on PATH and the Android 37 SDK:
/// cargo test -p bloom_native --test native_layout_bounds -- --ignored
#[test]
#[ignore = "builds a generated Android app and runs Compose on Robolectric (no emulator required)"]
fn no_layout_throws_where_its_parent_leaves_it_no_bound() {
    use std::{fs, process::Command};
    let root = std::env::temp_dir().join(format!("bloom-layout-bounds-{}", std::process::id()));
    let source = root.join("bounds");
    fs::create_dir_all(source.join("Sources/Bounds")).unwrap();
    fs::write(
        source.join("Package.bloom"),
        "let package = Package(name: \"Bounds\", platforms: [.android(26)], targets: [.app(\"Bounds\")])\n",
    )
    .unwrap();
    fs::write(
        source.join("Sources/Bounds/App.bloom"),
        "public struct App: View {\n  var body: some View {\n    Text(\"Bounds\")\n  }\n}\n",
    )
    .unwrap();
    let project = root.join("generated");
    let generate = Command::new(env!("CARGO_BIN_EXE_bloom-native"))
        .args(["emit", "--target", "kotlin-compose"])
        .arg(&source)
        .args(["--std", "JSON,Core", "--android-project"])
        .arg(&project)
        .args(["--app-id", "org.oxy.layoutbounds"])
        .status()
        .expect("generate the app");
    assert!(generate.success());
    let app = project.join("app");
    let gradle_file = app.join("build.gradle.kts");
    let mut gradle = fs::read_to_string(&gradle_file).unwrap();
    gradle.push_str(
        r#"
android { testOptions.unitTests.isIncludeAndroidResources = true }
dependencies {
  testImplementation("junit:junit:4.13.2")
  testImplementation("org.robolectric:robolectric:4.15.1")
  testImplementation("androidx.compose.ui:ui-test-junit4:1.12.1")
}
"#,
    );
    fs::write(gradle_file, gradle).unwrap();
    let tests = app.join("src/test/kotlin");
    fs::create_dir_all(&tests).unwrap();
    fs::write(tests.join("LayoutBoundsTest.kt"), include_str!("android/LayoutBoundsTest.kt")).unwrap();
    let result = Command::new("gradle")
        .current_dir(&project)
        .args(["--console=plain", ":app:testDebugUnitTest"])
        .status()
        .expect("Gradle 9.4.1 on PATH");
    assert!(result.success(), "generated project retained at {}", project.display());
    fs::remove_dir_all(root).unwrap();
}

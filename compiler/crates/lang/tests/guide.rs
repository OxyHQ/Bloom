//! The Bloom Language guide (`docs/bloom-language-guide.mdx`) compiles: every ```` ```bloom ````
//! block is a module of its own in one package (the standard library in scope, as an app's files
//! have it) and compiles with no error and no warning. A block that shows a mistake is fenced
//! ```` ```bloom fails B0403 ```` and must report that code. A guide that drifts from the
//! compiler fails here, so a reader copying an example copies code that builds.

use std::path::Path;

use bloom_lang::{Options, compile, stdlib};

struct Example {
    line: usize,
    fails: Option<String>,
    source: String,
}

fn examples(text: &str) -> Vec<Example> {
    let mut out = Vec::new();
    let mut open: Option<Example> = None;
    for (index, line) in text.lines().enumerate() {
        match &mut open {
            None => {
                if let Some(info) = line.strip_prefix("```bloom") {
                    let fails = info.trim().strip_prefix("fails ").map(|c| c.trim().to_string());
                    open = Some(Example { line: index + 1, fails, source: String::new() });
                }
            }
            Some(_) if line == "```" => out.push(open.take().unwrap()),
            Some(example) => {
                example.source.push_str(line);
                example.source.push('\n');
            }
        }
    }
    assert!(open.is_none(), "the guide ends inside a ```bloom block");
    out
}

#[test]
fn every_example_of_the_guide_compiles() {
    let guide = Path::new(env!("CARGO_MANIFEST_DIR")).join("../../../docs/bloom-language-guide.mdx");
    let text = std::fs::read_to_string(&guide).unwrap();
    let examples = examples(&text);
    assert!(examples.len() >= 40, "the guide shows {} examples", examples.len());

    let root = bloom_test_dir::run_dir(env!("CARGO_TARGET_TMPDIR")).join("guide");
    let _ = std::fs::remove_dir_all(&root);
    let targets: Vec<String> = examples.iter().map(|e| format!("    .module(\"Line{}\"),", e.line)).collect();
    let manifest =
        format!("let package = Package(\n  name: \"Guide\",\n  targets: [\n{}\n  ]\n)\n", targets.join("\n"));
    std::fs::create_dir_all(&root).unwrap();
    std::fs::write(root.join("Package.bloom"), manifest).unwrap();
    for example in &examples {
        let dir = root.join(format!("Sources/Line{}", example.line));
        std::fs::create_dir_all(&dir).unwrap();
        std::fs::write(dir.join("Example.bloom"), &example.source).unwrap();
    }
    stdlib::ensure(&root);

    let mut failures = Vec::new();
    for example in &examples {
        let path = root.join(format!("Sources/Line{}/Example.bloom", example.line));
        // Built for each platform: an example's `#if os(…)` branches each compile.
        let outs: Vec<_> = bloom_lang::Platform::ALL
            .iter()
            .map(|&p| {
                compile(
                    &example.source,
                    &path.to_string_lossy(),
                    &Options { platform: Some(p), ..Options::default() },
                )
            })
            .collect();
        let mut reported: Vec<_> = Vec::new();
        for out in &outs {
            for d in out.diagnostics.iter().chain(&out.warnings) {
                if !reported
                    .iter()
                    .any(|r: &&bloom_lang::Diagnostic| r.span == d.span && r.message == d.message)
                {
                    reported.push(d);
                }
            }
        }
        let at = format!("docs/bloom-language-guide.mdx:{}", example.line);
        match &example.fails {
            None if !reported.is_empty() => failures.push(format!(
                "{at}:\n{}",
                reported.iter().map(|d| d.rendered.as_str()).collect::<Vec<_>>().join("\n")
            )),
            Some(code) if !reported.iter().any(|d| d.code == code) => failures.push(format!(
                "{at}: expected {code}, reported {:?}",
                reported.iter().map(|d| d.code).collect::<Vec<_>>()
            )),
            _ => {}
        }
    }
    assert!(failures.is_empty(), "{}", failures.join("\n\n"));
}

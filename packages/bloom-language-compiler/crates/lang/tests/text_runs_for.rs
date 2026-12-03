//! A `for` among a `Text`'s runs (`Text { for p in parts { … } }`, `RawText { … }`): its runs are
//! the text's own, spread in order (`...parts.map(…)`, `...parts.flatMap(…)` when an iteration
//! draws several), wherever the loop stands and whatever its body is. A run is never a list:
//! `RawText(parts.map(…))` was one run holding an array, which drew nothing (mc12, Mention's
//! signup legal notice). (Its own file, not `dom.rs`: tests appended to one shared file made every
//! pair of PRs conflict.)

use std::path::{Path, PathBuf};

use bloom_lang::{Options, compile};

const MANIFEST: &str = r#"let package = Package(
  name: "App",
  targets: [
    .app("App"),
  ]
)
"#;

fn package(name: &str, files: &[(&str, &str)]) -> PathBuf {
    let root = Path::new(env!("CARGO_TARGET_TMPDIR")).join("text_runs_for").join(name);
    let _ = std::fs::remove_dir_all(&root);
    for (path, text) in [("Package.bloom", MANIFEST)].iter().chain(files) {
        let path = root.join(path);
        std::fs::create_dir_all(path.parent().unwrap()).unwrap();
        std::fs::write(path, text).unwrap();
    }
    root
}

fn code(name: &str, source: &str) -> String {
    let root = package(name, &[("Sources/App/Legal.bloom", source)]);
    let path = root.join("Sources/App/Legal.bloom");
    let out = compile(source, &path.to_string_lossy(), &Options::default());
    let errors: Vec<&str> = out.diagnostics.iter().map(|d| d.rendered.as_str()).collect();
    assert!(errors.is_empty(), "{}", errors.join("\n"));
    out.code
}

#[test]
fn a_raw_texts_only_for_with_an_if_body_spreads_its_runs() {
    let out = code(
        "raw-if",
        r#"public struct Legal: View {
  let parts: [String]
  let url: URL
  var body: some View {
    RawText {
      for part in parts {
        if part == "terms" { Text("Terms").link(url) } else { Text(part) }
      }
    }
  }
}
"#,
    );
    assert!(out.contains("return RawText(...parts.map((part) => "), "{out}");
}

#[test]
fn an_iteration_drawing_several_runs_is_flattened_in_order() {
    let out = code(
        "flat",
        r#"public struct Names: View {
  let names: [String]
  var body: some View {
    Text {
      Text("With ")
      for name in names {
        Text(name).weight(.bold)
        Text(", ")
      }
      Text("and you")
    }
  }
}
"#,
    );
    assert!(out.contains(", ...names.flatMap((name) => ["), "{out}");
    // The run after the loop stays after its runs.
    let loop_at = out.find("...names.flatMap").expect("the loop");
    let tail_at = out[loop_at..].find("]), ").expect("the loop's end");
    assert!(out[loop_at + tail_at..].starts_with("]), $view"), "{out}");
}

#[test]
fn a_stacks_for_keeps_its_list() {
    // Not runs: a stack's loop with an `if` body stays one list of children (its rows' keys).
    let out = code(
        "stack",
        r#"public struct Rows: View {
  let parts: [String]
  var body: some View {
    VStack {
      for part in parts {
        if part == "x" { Text("a") } else { Text(part) }
      }
    }
  }
}
"#,
    );
    assert!(out.contains("VStack(parts.map((part) => "), "{out}");
}

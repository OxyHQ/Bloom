//! `@Environment(\.colorScheme)` on the DOM: the runtime's `$colorScheme()`, a getter of the scheme the view is drawn in (the nearest
//! `.colorScope(…)` that names one, else the page's `prefers-color-scheme`), and `.colorScope(…)` giving its scheme to what is inside it.

use std::path::PathBuf;

use bloom_lang::{Options, compile};

fn package(name: &str, files: &[(&str, &str)]) -> PathBuf {
    let root = bloom_test_dir::run_dir(env!("CARGO_TARGET_TMPDIR")).join("dom_color_scheme").join(name);
    let _ = std::fs::remove_dir_all(&root);
    for (path, text) in files {
        let path = root.join(path);
        std::fs::create_dir_all(path.parent().unwrap()).unwrap();
        std::fs::write(path, text).unwrap();
    }
    root
}

const MANIFEST: &str =
    "let package = Package(\n  name: \"Bench\",\n  platforms: [.web],\n  targets: [.module(\"Maps\")]\n)\n";

fn web(name: &str, source: &str) -> String {
    let root = package(name, &[("Package.bloom", MANIFEST), ("Sources/Maps/Maps.bloom", source)]);
    let path = root.join("Sources/Maps/Maps.bloom");
    let options = Options { platform: Some(bloom_lang::Platform::Web), ..Options::default() };
    let out = compile(source, &path.to_string_lossy(), &options);
    assert!(out.diagnostics.is_empty(), "{:#?}", out.diagnostics);
    out.code
}

#[test]
fn the_scheme_is_a_getter_of_a_color_scope_mode() {
    let code = web(
        "getter",
        r#"public struct Tiles: View {
  @Environment(\.colorScheme) var scheme

  public var body: some View {
    Text(scheme == .dark ? "night" : "day")
  }
}
"#,
    );
    assert!(code.contains("const scheme = $colorScheme();"), "{code}");
    assert!(code.contains("scheme()"), "read as a getter: {code}");
}

/// A scope gives its scheme to what is inside it, as an environment value: `.colorScope(nil)` too, which the runtime's key keeps as
/// the scheme above.
#[test]
fn a_color_scope_provides_its_scheme() {
    let code = web(
        "scope",
        r#"public struct Tiles: View {
  @Environment(\.colorScheme) var scheme

  public var body: some View {
    Text(scheme == .dark ? "night" : "day")
  }
}

public struct Page: View {
  let chosen: ColorScopeMode? = nil

  public var body: some View {
    VStack {
      Tiles()
      Tiles().colorScope(.dark)
    }
    .colorScope(chosen)
  }
}
"#,
    );
    assert!(code.contains("environmentValues.colorScheme, \"dark\"]"), "{code}");
    assert!(code.contains("environmentValues.colorScheme, "), "{code}");
    assert!(code.contains("$provide("), "{code}");
}

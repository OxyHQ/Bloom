//! A glyph's name reaches ternary branches, list elements, record fields and dictionary values
//! (core28's ruling): the expected `Glyph` names Bloom's icon there as it does as an argument.

use std::path::{Path, PathBuf};

use bloom_lang::{Options, compile};

const MANIFEST: &str = r#"let package = Package(
  name: "App",
  targets: [
    .app("App", dependencies: ["Model"]),
    .module("Model"),
  ]
)
"#;

fn package(name: &str, files: &[(&str, &str)]) -> PathBuf {
    let root = Path::new(env!("CARGO_TARGET_TMPDIR")).join("glyph-expected-branches").join(name);
    let _ = std::fs::remove_dir_all(&root);
    for (path, text) in [("Package.bloom", MANIFEST)].iter().chain(files) {
        let path = root.join(path);
        std::fs::create_dir_all(path.parent().unwrap()).unwrap();
        std::fs::write(path, text).unwrap();
    }
    root
}

fn rendered(output: &bloom_lang::Output) -> String {
    output.diagnostics.iter().map(|d| d.rendered.as_str()).collect::<Vec<_>>().join("\n")
}

const GLYPH_BRANCHES: &str = r#"public struct Tip {
  public let icon: Glyph
  public var title: String? = none
}

public func pick(_ c: Bool) -> Glyph { c ? .close : .home }
public func tips(_ c: Bool) -> [Tip] { [Tip(icon: .team), Tip(icon: c ? .close : .home, title: "x")] }
public func byName() -> [String: Glyph] { ["a": .team, "b": .close] }
public func list(_ c: Bool) -> [Glyph] { [.team, c ? .close : .home] }
"#;

#[test]
fn a_glyph_is_named_through_branches_lists_and_dictionaries() {
    // core28's ruling: the expected `Glyph` reaches a ternary's branches, a list's elements and a
    // dictionary's values, so `.close` names Bloom's icon there as it does as an argument.
    let root = package("glyph-branches", &[("Sources/Model/Tips.bloom", GLYPH_BRANCHES)]);
    let path = root.join("Sources/Model/Tips.bloom");
    let out = compile(GLYPH_BRANCHES, &path.to_string_lossy(), &Options::default());
    assert!(out.diagnostics.is_empty(), "{}", rendered(&out));
    for glyph in ["RiCloseLine", "RiHomeLine", "RiTeamLine"] {
        assert!(
            out.code.contains(&format!("import {{ {glyph} }} from \"@oxy.so/bloom/icons/{glyph}\"")),
            "{}",
            out.code
        );
    }
    assert!(out.code.contains("return c ? (RiCloseLine) : (RiHomeLine);"), "{}", out.code);
}

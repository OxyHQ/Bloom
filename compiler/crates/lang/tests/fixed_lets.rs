//! A struct's `let` with a `Bool`, `String` or number literal default is fixed (shared types, ruling
//! 20): the memberwise init leaves it out (as Swift's), its TS type is the literal (`readonly paid:
//! false`), decoding does not read it and encoding writes it. The runtime test is
//! `test/fixed-lets.test.ts`.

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
    let root = bloom_test_dir::run_dir(env!("CARGO_TARGET_TMPDIR")).join("fixed-lets").join(name);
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

/// format-app's program, which the runtime test runs.
const FIXED: &str = include_str!("../../../test/packages/format-app/Sources/App/FixedLets.bloom");

/// Another module builds the struct: the fixed `let` is fixed there too.
const USE: &str = "public func three() -> Subscriptions { Subscriptions(count: 3) }\n";

#[test]
fn a_let_with_a_literal_default_is_fixed() {
    let root =
        package("fixed", &[("Sources/Model/FixedLets.bloom", FIXED), ("Sources/Model/Use.bloom", USE)]);
    for (file, source, stem) in [("FixedLets", FIXED, "fixed-lets"), ("Use", USE, "fixed-lets-use")] {
        let path = root.join(format!("Sources/Model/{file}.bloom"));
        let out = compile(source, &path.to_string_lossy(), &Options::default());
        assert!(out.diagnostics.is_empty(), "{}", rendered(&out));
        let name = format!("{stem}.ts.snap");
        let golden = Path::new(env!("CARGO_MANIFEST_DIR")).join("tests/fixtures/stdlib").join(&name);
        if std::env::var_os("BLOOM_BLESS").is_some() {
            std::fs::write(&golden, &out.code).unwrap();
        }
        assert_eq!(std::fs::read_to_string(&golden).unwrap_or_default(), out.code, "{name}");
    }
}

#[test]
fn a_fixed_let_is_not_given() {
    let given = "public func given() -> Subscriptions { Subscriptions(paidSubscriptionsAvailable: true, count: 1) }\n";
    let root =
        package("given", &[("Sources/Model/FixedLets.bloom", FIXED), ("Sources/Model/Given.bloom", given)]);
    let path = root.join("Sources/Model/Given.bloom");
    let out = compile(given, &path.to_string_lossy(), &Options::default());
    let text = rendered(&out);
    assert!(
        out.diagnostics.iter().any(|d| d.code == "B0207"
            && d.message.contains(
                "`paidSubscriptionsAvailable` is fixed: a `let` with a literal default is not given"
            )),
        "{text}"
    );
    // A `var`, or a `let` with no literal default, is given as before.
    let open = "public struct Open {\n  public var paid = false\n  public let at: Double = -1.5\n  public let kind: String = \"a\\(1)\"\n}\n\npublic func open() -> Open { Open(paid: true, kind: \"b\") }\n";
    let root = package("open", &[("Sources/Model/Open.bloom", open)]);
    let path = root.join("Sources/Model/Open.bloom");
    let out = compile(open, &path.to_string_lossy(), &Options::default());
    assert!(out.diagnostics.is_empty(), "{}", rendered(&out));
    assert!(
        out.code.contains("readonly at: -1.5;") && out.code.contains("readonly kind: string;"),
        "{}",
        out.code
    );
}

//! `Bloom.Illustration` (stdlib/Bloom/Illustration.bloom): SVG art as a typed tree, drawn by
//! `illustration-canvas.ts` as an inline `<svg>`. (Its own file, not `stdlib.rs`: tests appended
//! to one shared file made every pair of PRs conflict.) The drawing itself is
//! `test/illustration.test.tsx`'s; the generator is bloomc's `gen_illustrations`.

use std::path::PathBuf;

use bloom_lang::{Options, compile, stdlib};

const MANIFEST: &str = "let package = Package(\n  name: \"App\",\n  targets: [\n    .app(\"App\"),\n  ]\n)\n";

/// A generated illustration's art (`bloom gen illustrations`), as committed in the test package.
const BADGE: &str =
    include_str!("../../../test/packages/illustrations/Sources/Art/BadgeMarkIllustrationArt.bloom");
/// The view that draws it once it has loaded.
const BADGE_VIEW: &str =
    include_str!("../../../test/packages/illustrations/Sources/Art/BadgeMarkIllustration.bloom");

fn package(name: &str, files: &[(&str, &str)]) -> PathBuf {
    let root = bloom_test_dir::run_dir(env!("CARGO_TARGET_TMPDIR")).join("stdlib-illustration").join(name);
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

fn value_imports(code: &str) -> Vec<String> {
    code.lines()
        .filter(|l| l.starts_with("import ") && !l.starts_with("import type "))
        .filter_map(|l| {
            let quote = if l.contains('"') { '"' } else { '\'' };
            let end = l.rfind(quote)?;
            let start = l[..end].rfind(quote)?;
            Some(l[start + 1..end].to_string())
        })
        .collect()
}

/// The canvas is reached only through an illustration: `Illustration.bloom` alone imports
/// `illustration-canvas.ts`, no file imports react-native-svg, and a file that draws no
/// illustration imports neither (a web build's boot carries none of it).
#[test]
fn only_an_illustration_reaches_react_native_svg() {
    let app = "public struct Home: View {\n  var body: some View {\n    Text(\"\\(Date.now.timeIntervalSince1970)\")\n  }\n}\n";
    let root = package("reach", &[("Sources/App/Home.bloom", app)]);
    let files = stdlib::ensure(&root);
    let dir = files[0].parent().unwrap().to_path_buf();
    for (name, source) in stdlib::SOURCES {
        let code = if name.ends_with(".bloom") {
            let path = dir.join(name);
            let out = compile(source, &path.to_string_lossy(), &Options::default());
            assert!(out.diagnostics.is_empty(), "{name}: {}", rendered(&out));
            out.code
        } else {
            source.to_string()
        };
        let imports = value_imports(&code);
        let svg = imports.iter().any(|i| i == "react-native-svg");
        assert!(!svg, "{name}: {imports:?}");
        let canvas = imports.iter().any(|i| i == "./illustration-canvas");
        assert_eq!(canvas, *name == "Illustration.bloom", "{name}: {imports:?}");
    }
    let path = root.join("Sources/App/Home.bloom");
    let out = compile(app, &path.to_string_lossy(), &Options::default());
    assert!(out.diagnostics.is_empty(), "{}", rendered(&out));
    assert!(!out.code.contains("Illustration"), "{}", out.code);
}

/// The DOM renderer (the web without React) draws an illustration: the std's `IllustrationView`, whose canvas is
/// `illustration-canvas.ts` (an inline `<svg>`), with no diagnostic.
#[test]
fn the_dom_renderer_draws_an_illustration() {
    let root = package("dom", &[("Sources/App/BadgeMarkIllustrationArt.bloom", BADGE)]);
    let path = root.join("Sources/App/BadgeMarkIllustrationArt.bloom");
    let dom = Options { platform: Some(bloom_lang::Platform::Web), ..Options::default() };
    let out = compile(BADGE, &path.to_string_lossy(), &dom);
    assert!(out.diagnostics.is_empty(), "{}", rendered(&out));
    // `IllustrationView` is a live view function: the reactive size is handed as a getter, in the call's region.
    assert!(out.code.contains("$r(() => IllustrationView(art, $r(() => props.size)))"), "{}", out.code);
}

/// The generated view loads its art when it first draws it: the art's file is a dynamic import (a chunk of its own in a web build), drawn
/// in a `Deferred` with Bloom's skeleton in the art's square until it is there.
#[test]
fn the_dom_renderer_loads_an_illustrations_art_when_it_draws_it() {
    let root = package(
        "dom-lazy",
        &[
            ("Sources/App/BadgeMarkIllustrationArt.bloom", BADGE),
            ("Sources/App/BadgeMarkIllustration.bloom", BADGE_VIEW),
        ],
    );
    let path = root.join("Sources/App/BadgeMarkIllustration.bloom");
    let dom = Options { platform: Some(bloom_lang::Platform::Web), ..Options::default() };
    let out = compile(BADGE_VIEW, &path.to_string_lossy(), &dom);
    assert!(out.diagnostics.is_empty(), "{}", rendered(&out));
    assert!(
        out.code.contains(
            "const BadgeMarkIllustrationArt = $lazy(\"BadgeMarkIllustrationArt\", () => import(\"./BadgeMarkIllustrationArt.bloom\"));"
        ),
        "{}",
        out.code
    );
    assert!(!out.code.contains("from \"./BadgeMarkIllustrationArt"), "{}", out.code);
    assert!(out.code.contains("$deferred(() => "), "{}", out.code);
    assert!(out.code.contains("Skeleton(\"box\")"), "{}", out.code);
}

/// A colour may blend towards the theme's `primary` (`.primary`, a brand's mark drawn in the theme's own colour, as Oxy's mark and
/// wordmark are): it checks and compiles for the DOM, whose canvas paints it from `--primary`.
#[test]
fn an_illustration_paints_with_the_themes_primary() {
    const MARK: &str = "private let mark = Illustration(\n  width: 10.0,\n  height: 10.0,\n  nodes: [\n    .path(IllustrationPath(d: \"M0 0h10v10H0z\", fill: .solid(IllustrationColor(hex: \"#9422ae\", role: .primary, strength: 100)))),\n  ],\n)\n\npublic struct Mark: View {\n  var body: some View {\n    IllustrationView(mark, size: 24.0)\n  }\n}\n";
    let root = package("primary", &[("Sources/App/Mark.bloom", MARK)]);
    let path = root.join("Sources/App/Mark.bloom");
    let dom = Options { platform: Some(bloom_lang::Platform::Web), ..Options::default() };
    let out = compile(MARK, &path.to_string_lossy(), &dom);
    assert!(out.diagnostics.is_empty(), "{}", rendered(&out));
    let canvas = include_str!("../../../../stdlib/Bloom/illustration-canvas.ts");
    assert!(canvas.contains("primary: '--primary'"), "the DOM canvas has no `primary` role");
}

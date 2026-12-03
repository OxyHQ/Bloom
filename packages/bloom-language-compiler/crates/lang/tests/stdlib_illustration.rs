//! `Bloom.Illustration` (stdlib/Bloom/Illustration.bloom): SVG art as a typed tree, drawn by
//! `illustration-canvas.ts` with react-native-svg. (Its own file, not `stdlib.rs`: tests appended
//! to one shared file made every pair of PRs conflict.) The drawing itself is
//! `test/illustration.test.tsx`'s; the generator is bloomc's `gen_illustrations`.

use std::path::{Path, PathBuf};

use bloom_lang::{Options, Renderer, compile, stdlib};

const MANIFEST: &str = "let package = Package(\n  name: \"App\",\n  targets: [\n    .app(\"App\"),\n  ]\n)\n";

/// A generated illustration (`bloom gen illustrations`), as committed for the Jest test.
const BADGE: &str =
    include_str!("../../../test/packages/illustrations/Sources/Art/BadgeMarkIllustration.bloom");

fn package(name: &str, files: &[(&str, &str)]) -> PathBuf {
    let root = Path::new(env!("CARGO_TARGET_TMPDIR")).join("stdlib-illustration").join(name);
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

/// The generated view is its art as one module constant (made once, when the module loads) and a
/// view drawing it with the std's `IllustrationView`; nothing else is imported.
#[test]
fn a_generated_illustration_is_its_art_as_a_constant_and_a_view() {
    let root = package("badge", &[("Sources/App/BadgeMarkIllustration.bloom", BADGE)]);
    let path = root.join("Sources/App/BadgeMarkIllustration.bloom");
    let out = compile(BADGE, &path.to_string_lossy(), &Options::default());
    assert!(out.diagnostics.is_empty(), "{}", rendered(&out));
    assert!(out.code.contains("\nconst art = { width: 384, height: 330, nodes: ["), "{}", out.code);
    assert!(out.code.contains("IllustrationView(art, size)"), "{}", out.code);
    let imports = value_imports(&out.code);
    assert!(
        imports.iter().all(|i| i == "../../.bloom/std/Bloom/Illustration.bloom"
            || i.starts_with("@oxy.so/bloom-language")
            || i == "react/compiler-runtime"),
        "{imports:?}"
    );
    let golden =
        Path::new(env!("CARGO_MANIFEST_DIR")).join("tests/fixtures/stdlib/illustration-badge.ts.snap");
    if std::env::var_os("BLOOM_BLESS").is_some() {
        std::fs::write(&golden, &out.code).unwrap();
    }
    assert_eq!(std::fs::read_to_string(&golden).unwrap_or_default(), out.code);
}

/// react-native-svg is reached only through an illustration: `illustration-canvas.ts` alone
/// imports it, `Illustration.bloom` alone imports that, and a file that draws no illustration
/// imports neither (a web build's boot carries none of it).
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
        assert_eq!(svg, *name == "illustration-canvas.ts", "{name}: {imports:?}");
        let canvas = imports.iter().any(|i| i == "./illustration-canvas");
        assert_eq!(canvas, *name == "Illustration.bloom", "{name}: {imports:?}");
    }
    let path = root.join("Sources/App/Home.bloom");
    let out = compile(app, &path.to_string_lossy(), &Options::default());
    assert!(out.diagnostics.is_empty(), "{}", rendered(&out));
    assert!(!out.code.contains("Illustration"), "{}", out.code);
}

/// The DOM renderer (the web without React) does not draw an illustration yet: B0960 at the call,
/// never a React element placed as a DOM node.
#[test]
fn the_dom_renderer_reports_an_illustration() {
    let root = package("dom", &[("Sources/App/BadgeMarkIllustration.bloom", BADGE)]);
    let path = root.join("Sources/App/BadgeMarkIllustration.bloom");
    let dom =
        Options { renderer: Renderer::Dom, platform: Some(bloom_lang::Platform::Web), ..Options::default() };
    let out = compile(BADGE, &path.to_string_lossy(), &dom);
    let text = rendered(&out);
    assert_eq!(out.diagnostics.len(), 1, "{text}");
    assert!(
        text.contains("error[B0960]: the DOM renderer does not draw `IllustrationView`, an illustration (react-native-svg) yet"),
        "{text}"
    );
    assert!(text.contains("IllustrationView(art, size: size)"), "{text}");
}

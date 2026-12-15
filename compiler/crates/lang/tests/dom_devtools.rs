//! `Options::devtools` (ADR 0006): the DOM emitter stamps what a view draws with where it is written,
//! makes the view a hot-swappable one and retains its data by key. View nodes stay with their render.

use std::path::{Path, PathBuf};

use bloom_lang::{DevTools, Options, compile};

const MANIFEST: &str = "let package = Package(\n  name: \"Probe\",\n  platforms: [.web],\n  targets: [\n    .module(\"Probe\"),\n  ]\n)\n";

const VIEW: &str = "import Bloom\n\npublic struct Counter: View {\n  @State private var count = 0\n\n  public var body: some View {\n    HStack {\n      Text(\"Count: \\(count)\")\n      Button(\"Add\") { count += 1 }\n    }\n  }\n}\n";

fn package(name: &str) -> (PathBuf, PathBuf) {
    let root = bloom_test_dir::run_dir(env!("CARGO_TARGET_TMPDIR")).join("dom_devtools").join(name);
    let _ = std::fs::remove_dir_all(&root);
    std::fs::create_dir_all(root.join("Sources/Probe")).unwrap();
    std::fs::write(root.join("Package.bloom"), MANIFEST).unwrap();
    let file = root.join("Sources/Probe/Counter.bloom");
    std::fs::write(&file, VIEW).unwrap();
    (root, file)
}

fn dom(devtools: Option<DevTools>) -> Options {
    Options { platform: Some(bloom_lang::Platform::Web), dev: true, devtools, ..Options::default() }
}

fn emit(file: &Path, options: &Options) -> String {
    let source = std::fs::read_to_string(file).unwrap();
    let output = compile(&source, &file.to_string_lossy(), options);
    assert!(
        output.diagnostics.is_empty(),
        "{:?}",
        output.diagnostics.iter().map(|d| &d.rendered).collect::<Vec<_>>()
    );
    output.code
}

#[test]
fn a_node_knows_where_it_is_written_and_the_view_that_draws_it() {
    let (root, file) = package("origins");
    let code = emit(&file, &dom(Some(DevTools { root: root.clone() })));
    // The `HStack` is on line 7, column 5; the `Text` inside it on line 8, column 7.
    assert!(code.contains("\"Sources/Probe/Counter.bloom:7:5\", \"Counter\""), "{code}");
    assert!(code.contains("\"Sources/Probe/Counter.bloom:8:7\", \"Counter\""), "{code}");
    assert!(code.contains("\"Sources/Probe/Counter.bloom:9:7\", \"Counter\""), "{code}");
    assert!(code.contains("$devAt(Text("), "{code}");
}

#[test]
fn a_view_is_a_stable_function_with_a_replaceable_body_and_a_state_is_a_keyed_cell() {
    let (root, file) = package("views");
    let code = emit(&file, &dom(Some(DevTools { root })));
    assert!(
        code.contains("Counter = $devView(\"Counter\", \"Sources/Probe/Counter.bloom:3:15\", Counter);"),
        "{code}"
    );
    assert!(code.contains("$devState<number>(\"count:number\", 0)"), "{code}");
    assert!(
        code.contains("from \"@oxy.so/bloom-language/dom/dev\""),
        "the tools are imported from their own module: {code}"
    );
    // Not from the runtime a production page bundles.
    let runtime =
        code.lines().find(|l| l.contains("from \"@oxy.so/bloom-language/dom\"")).unwrap_or_default();
    assert!(!runtime.contains("$dev"), "{runtime}");
}

#[test]
fn a_kept_view_belongs_to_its_render_even_across_hot_swaps_and_row_recycling() {
    let (root, file) = package("kept");
    std::fs::write(
        &file,
        r#"import Bloom

public struct Counter: View {
  @State private var kept: View = VStack { Text("Main") }
  @State private var count = 0

  public var body: some View {
    HStack {
      kept
      Button("Add") { count += 1 }
    }
  }
}
"#,
    )
    .unwrap();
    for tools in [None, Some(DevTools { root })] {
        let code = emit(&file, &dom(tools));
        assert!(code.contains("$signal<Node>("), "{code}");
        assert!(!code.contains("kept:Node"), "{code}");
        assert!(code.contains("count:number"), "{code}");
    }
}

#[test]
fn without_the_option_the_output_has_none_of_it() {
    let (_, file) = package("plain");
    let code = emit(&file, &dom(None));
    assert!(!code.contains("$dev") && !code.contains("bloom-language/dom/dev"), "{code}");
    assert!(code.contains("$state"), "{code}");
}

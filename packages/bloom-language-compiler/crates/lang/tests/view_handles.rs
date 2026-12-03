//! A view's handle (main's ruling "B", 12-02): a view's `public func`s are what a parent holding a
//! `ViewRef<Field>` calls (`field?.focus()`), React's `forwardRef` + `useImperativeHandle` on TS.
//! (Its own file, not `dom.rs`: tests appended to one shared file made every pair of PRs conflict.)

use std::path::{Path, PathBuf};

use bloom_lang::{Options, compile};

const MANIFEST: &str = r#"let package = Package(
  name: "App",
  targets: [
    .app("App"),
  ]
)
"#;

const FIELD: &str = r#"public struct Field: View {
  let label: String
  @State private var text = ""
  @State private var shown = 0

  public func clear() { text = "" }
  public func reveal(_ times: Int) { shown += times }
  func hidden() {}

  var body: some View {
    TextField($text, label)
  }
}
"#;

const FORM: &str = r#"public struct Form: View {
  @State private var field = ViewRef<Field>()
  var body: some View {
    VStack {
      Field(label: "Name").ref(field)
      Button(Text("Clear")).onPress {
        field?.clear()
        field?.reveal(2)
      }
    }
  }
}
"#;

fn package(name: &str, files: &[(&str, &str)]) -> PathBuf {
    let root = Path::new(env!("CARGO_TARGET_TMPDIR")).join("view_handles").join(name);
    let _ = std::fs::remove_dir_all(&root);
    for (path, text) in [("Package.bloom", MANIFEST)].iter().chain(files) {
        let path = root.join(path);
        std::fs::create_dir_all(path.parent().unwrap()).unwrap();
        std::fs::write(path, text).unwrap();
    }
    root
}

fn code(root: &Path, file: &str) -> String {
    let path = root.join(file);
    let source = std::fs::read_to_string(&path).unwrap();
    let out = compile(&source, &path.to_string_lossy(), &Options::default());
    let errors: Vec<&str> = out.diagnostics.iter().map(|d| d.rendered.as_str()).collect();
    assert!(errors.is_empty(), "{}", errors.join("\n"));
    out.code
}

#[test]
fn a_view_with_public_funcs_fills_the_ref_its_caller_passes() {
    let root = package("child", &[("Sources/App/Field.bloom", FIELD)]);
    let out = code(&root, "Sources/App/Field.bloom");
    assert!(out.contains("import { handleView } from \"@oxy.so/bloom-language/core\";"), "{out}");
    assert!(
        out.contains("export type FieldHandle = { clear: () => void; reveal: (times: number) => void };"),
        "{out}"
    );
    assert!(
        out.contains(
            "export const Field = handleView(function Field(props: FieldProps, $ref: import(\"react\").Ref<"
        ),
        "{out}"
    );
    // Only the public ones, the current ones of each render.
    assert!(out.contains("useImperativeHandle($ref, () => ({ clear, reveal }), [clear, reveal]);"), "{out}");
}

#[test]
fn a_view_without_public_funcs_stays_a_plain_view() {
    let root = package(
        "plain",
        &[(
            "Sources/App/Plain.bloom",
            "public struct Plain: View {\n  func tap() {}\n  var body: some View { Text(\"x\") }\n}\n",
        )],
    );
    let out = code(&root, "Sources/App/Plain.bloom");
    assert!(!out.contains("handleView") && !out.contains("useImperativeHandle"), "{out}");
}

#[test]
fn a_parent_holds_another_files_view_handle_and_calls_it() {
    let root = package("parent", &[("Sources/App/Field.bloom", FIELD), ("Sources/App/Form.bloom", FORM)]);
    let out = code(&root, "Sources/App/Form.bloom");
    assert!(
        out.contains(
            "const field = useRef<{ clear: () => void; reveal: (times: number) => void } | null>(null);"
        ),
        "{out}"
    );
    assert!(out.contains("Field({ label: \"Name\" }).ref(field)"), "{out}");
    assert!(out.contains("(field.current ?? undefined)?.clear();"), "{out}");
    assert!(out.contains("(field.current ?? undefined)?.reveal(2);"), "{out}");
}

const INPUT: &str = r#"public protocol TextInputInstance {
  func focus()
}

public struct MentionInput: View {
  @Forwarded let ref: ViewRef<TextInputInstance>?
  @State private var text = ""

  var body: some View {
    TextField($text, "Say something").ref(ref)
  }
}
"#;

const WRAPPER: &str = r#"public struct LabeledField: View {
  @Forwarded let inner: ViewRef<Field>?

  var body: some View {
    VStack {
      Text("Label")
      Field(label: "Name").ref(inner)
    }
  }
}
"#;

const OUTER: &str = r#"public struct Page: View {
  @State private var field = ViewRef<LabeledField>()
  var body: some View {
    LabeledField().ref(field)
      .onAppear { field?.clear() }
  }
}
"#;

fn diagnostics(root: &Path, file: &str, options: &Options) -> Vec<(String, String)> {
    let path = root.join(file);
    let source = std::fs::read_to_string(&path).unwrap();
    let out = compile(&source, &path.to_string_lossy(), options);
    out.diagnostics.iter().map(|d| (d.code.to_string(), d.rendered.clone())).collect()
}

#[test]
fn a_forwarded_ref_is_the_callers_passed_on_to_a_host_view() {
    let root = package("forward-host", &[("Sources/App/MentionInput.bloom", INPUT)]);
    let out = code(&root, "Sources/App/MentionInput.bloom");
    assert!(out.contains("export const MentionInput = handleView(function MentionInput("), "{out}");
    assert!(out.contains("$ref: import(\"react\").Ref<TextInputInstance>"), "{out}");
    assert!(out.contains("export type MentionInputHandle = TextInputInstance;"), "{out}");
    assert!(out.contains("const ref = $ref;"), "{out}");
    assert!(out.contains(".ref(ref)"), "{out}");
    assert!(!out.contains("useImperativeHandle"), "{out}");
}

#[test]
fn a_forwarded_ref_carries_another_views_handle_to_its_caller() {
    let root = package(
        "forward-view",
        &[
            ("Sources/App/Field.bloom", FIELD),
            ("Sources/App/LabeledField.bloom", WRAPPER),
            ("Sources/App/Page.bloom", OUTER),
        ],
    );
    let wrapper = code(&root, "Sources/App/LabeledField.bloom");
    assert!(wrapper.contains("Field({ label: \"Name\" }).ref(inner)"), "{wrapper}");
    assert!(wrapper.contains("const inner = $ref;"), "{wrapper}");
    // The caller holds Field's handle through the wrapper.
    let page = code(&root, "Sources/App/Page.bloom");
    assert!(
        page.contains(
            "const field = useRef<{ clear: () => void; reveal: (times: number) => void } | null>(null);"
        ),
        "{page}"
    );
    assert!(page.contains("(field.current ?? undefined)?.clear();"), "{page}");
}

#[test]
fn a_forwarded_ref_is_only_passed_on() {
    let root = package(
        "forward-read",
        &[(
            "Sources/App/Input.bloom",
            r#"public protocol TextInputInstance {
  func focus()
}

public struct Input: View {
  @Forwarded let ref: ViewRef<TextInputInstance>?
  @State private var text = ""

  func tap() { if ref != none { text = "x" } }

  var body: some View {
    TextField($text, "x").ref(ref).onSubmit { tap() }
  }
}
"#,
        )],
    );
    let found = diagnostics(&root, "Sources/App/Input.bloom", &Options::default());
    assert!(
        found.iter().any(|(code, text)| code == "B0411" && text.contains("forwarded ref, only passed on")),
        "{found:?}"
    );
}

#[test]
fn a_view_forwards_its_ref_or_has_public_funcs_not_both() {
    let root = package(
        "forward-both",
        &[(
            "Sources/App/Input.bloom",
            r#"public protocol TextInputInstance {
  func focus()
}

public struct Input: View {
  @Forwarded let ref: ViewRef<TextInputInstance>?
  @State private var text = ""

  public func clear() { text = "" }

  var body: some View {
    TextField($text, "x").ref(ref)
  }
}
"#,
        )],
    );
    let found = diagnostics(&root, "Sources/App/Input.bloom", &Options::default());
    assert!(
        found
            .iter()
            .any(|(code, text)| code == "B0101" && text.contains("forwards its ref and has `public func`s")),
        "{found:?}"
    );
}

#[test]
fn a_forwarded_ref_names_its_viewref_type() {
    let root = package(
        "forward-untyped",
        &[(
            "Sources/App/Input.bloom",
            "public struct Input: View {\n  @Forwarded let ref: String?\n  var body: some View { Text(\"x\") }\n}\n",
        )],
    );
    let found = diagnostics(&root, "Sources/App/Input.bloom", &Options::default());
    assert!(
        found.iter().any(|(code, text)| code == "B0101" && text.contains("is a `ViewRef<…>?`")),
        "{found:?}"
    );
}

#[test]
fn the_dom_renderer_does_not_draw_a_view_with_a_handle_yet() {
    let root = package("dom", &[("Sources/App/Field.bloom", FIELD)]);
    let options = Options {
        renderer: bloom_lang::Renderer::Dom,
        platform: Some(bloom_lang::Platform::Web),
        ..Options::default()
    };
    let found = diagnostics(&root, "Sources/App/Field.bloom", &options);
    assert!(
        found.iter().any(|(code, text)| code == "B0960" && text.contains("a view with a handle")),
        "{found:?}"
    );
}

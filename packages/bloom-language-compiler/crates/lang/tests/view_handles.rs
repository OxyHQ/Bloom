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

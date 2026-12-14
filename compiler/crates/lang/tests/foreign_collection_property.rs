//! Mention's migration (G4 and G6, silent miscompiles): a TS value Bloom could not type
//! (`Foreign`) read with Swift's collection properties. `items.count` was written as the TS field
//! `.count` (`undefined` for an array, so `items.count > 0` was always false and the list never
//! drew); it is now B0601 with the way out, and a typed value keeps Swift's meaning (`.length`).
//! `if let value = <TS ternary>` tests the value for `null` and never emits `if (true)`.

use std::path::PathBuf;

use bloom_lang::{Diagnostic, Options, compile};

fn package(name: &str, files: &[(&str, &str)]) -> PathBuf {
    let root =
        bloom_test_dir::run_dir(env!("CARGO_TARGET_TMPDIR")).join("foreign-collection-property").join(name);
    let _ = std::fs::remove_dir_all(&root);
    for (path, text) in files {
        let path = root.join(path);
        std::fs::create_dir_all(path.parent().unwrap()).unwrap();
        std::fs::write(path, text).unwrap();
    }
    root
}

const SOURCE: &str = "export function readReference(): { status: 'loading' | 'ready'; value: any } {\n  return { status: 'loading' };\n}\nexport function useList(): { data?: any } {\n  return { data: ['a', 'b'] };\n}\n";

fn build(name: &str, source: &str) -> (String, Vec<Diagnostic>) {
    let root = package(name, &[("g-source.ts", SOURCE), ("Use.bloom", source)]);
    let options = Options { allow_ts_imports: true, root: Some(root.clone()), ..Options::default() };
    let path = root.join("Use.bloom");
    let out = compile(source, &path.to_string_lossy(), &options);
    (out.code, out.diagnostics)
}

fn list_view(read: &str) -> String {
    format!(
        "import {{ useList }} from \"./g-source\"\n\npublic struct G6: View {{\n  let list = useList()\n  var body: some View {{\n    let items = list.data\n{read}\n  }}\n}}\n"
    )
}

#[test]
fn count_of_an_untyped_ts_value_is_refused_with_its_fix() {
    let (_, diagnostics) = build(
        "count",
        &list_view(
            "    if items != none && items.count > 0 {\n      Text(\"has items\")\n    } else {\n      Text(\"empty\")\n    }",
        ),
    );
    let [d] = diagnostics.as_slice() else { panic!("{diagnostics:#?}") };
    assert_eq!(d.code, "B0601", "{d:#?}");
    assert!(d.message.contains("`.count`"), "{d:#?}");
    let help = d.help.as_deref().expect("a help line");
    assert!(help.contains("let items: [String] = …") && help.contains("value[\"count\"]"), "{help}");
}

#[test]
fn is_empty_first_and_last_of_an_untyped_ts_value_are_refused_too() {
    for member in ["isEmpty", "first", "last"] {
        let (_, diagnostics) = build(member, &list_view(&format!("    Text(\"\\(items.{member})\")")));
        assert!(
            diagnostics.iter().any(|d| d.code == "B0601" && d.message.contains(&format!("`.{member}`"))),
            "{member}: {diagnostics:#?}"
        );
    }
}

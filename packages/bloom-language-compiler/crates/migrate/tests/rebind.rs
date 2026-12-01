//! A module already in Bloom (a shipped one): `bloom migrate --from bindings` binds its TS imports.

use bloom_migrate::rebind;

/// An app whose `utils/names.ts` is a TS facade over `utils/port.bloom`, and a shipped module
/// that imports the facade.
fn app() -> (std::path::PathBuf, bloom_lang::Options) {
    let root = std::env::temp_dir().join(format!("bloom-migrate-rebind-{}", std::process::id()));
    std::fs::create_dir_all(root.join("utils")).unwrap();
    std::fs::write(
        root.join("utils/names.ts"),
        "import { shout as port } from './port.bloom';\nexport function shout(s: string): string { return port(s); }\n",
    )
    .unwrap();
    std::fs::write(
        root.join("utils/port.bloom"),
        "public func shout(_ s: String) -> String {\n  s.uppercased()\n}\n",
    )
    .unwrap();
    let options =
        bloom_lang::Options { root: Some(root.clone()), allow_ts_imports: true, ..Default::default() };
    (root, options)
}

const SHIPPED: &str =
    "import { shout } from \"@/utils/names\"\n\npublic func greet() -> String {\n  shout(\"hi\")\n}\n";

#[test]
fn a_shipped_module_reads_the_port_its_facade_reads() {
    let (root, options) = app();
    let out = rebind(SHIPPED, "lib/greet.bloom", &[], &options).expect("rebound");
    assert!(out.contains("import { shout } from \"@/utils/port\""), "{out}");
    // Only the passes named run.
    assert_eq!(rebind(SHIPPED, "lib/greet.bloom", &["router".to_string()], &options), None);
    // A module that does not check as it is gets no pass.
    let broken = SHIPPED.replace("shout(\"hi\")", "missing()");
    assert_eq!(rebind(&broken, "lib/greet.bloom", &[], &options), None);
    std::fs::remove_dir_all(root).unwrap();
}

use std::path::Path;

#[test]
fn generated_apple_app_owns_the_connection_notice_and_library_hosts_do_not() {
    let fixture = Path::new(env!("CARGO_MANIFEST_DIR")).join("tests/connection-app");
    let program = bloom_native::load(&fixture).expect("load app");
    let out = bloom_native::emit(&program, bloom_native::Target::SwiftUI).expect("SwiftUI");
    let root = std::env::temp_dir().join(format!("bloom-apple-connection-{}", std::process::id()));
    let app = root.join("app");
    bloom_native::swift::project::write_project(&app, &program, &out, "so.bloom.connectioncheck").unwrap();
    let entry = std::fs::read_to_string(app.join("App/ConnectionCheckApp.swift")).unwrap();
    assert!(entry.contains("@StateObject private var connection = BloomAppConnection()"));
    assert!(entry.contains("BloomConnectionFrame(connection: connection)"));
    assert!(app.join("App/BloomConnectionFrame.swift").is_file());
    assert_eq!(
        std::fs::read(app.join("App/bloom-connection-messages.json")).unwrap(),
        include_bytes!("../../../../runtime/assets/connection-messages.json"),
    );
    let yml = std::fs::read_to_string(app.join("project.yml")).unwrap();
    assert!(yml.contains("  BloomRuntime:\n    path: BloomRuntime"));
    for direct_import in ["Bloom", "BloomUI"] {
        assert!(yml.contains(&format!("- package: BloomRuntime\n        product: {direct_import}\n")));
    }
    assert!(yml.contains("PRODUCT_MODULE_NAME: ConnectionCheckAppHost"));
    let library = root.join("library");
    bloom_native::swift::project::write_library(&library, &program, &out).unwrap();
    assert!(!library.join("App").exists());
    assert!(!library.join("BloomRuntime/Sources/BloomUI/BloomConnectionFrame.swift").exists());
    std::fs::remove_dir_all(root).unwrap();
}

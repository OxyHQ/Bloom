//! `cleartextHosts:` on iOS: plain `http://` to a server on the device or the person's network (a local model's), which App Transport
//! Security refuses unless `Info.plist` allows it. Both of the iOS projects write it: local networking allowed, each named host that
//! is not local nor an address an exception; an app that names none keeps ATS as it is.

use std::path::PathBuf;

fn package(tag: &str, app: &str) -> (PathBuf, bloom_native::Program) {
    let root: PathBuf =
        std::env::temp_dir().join(format!("bloom-native-cleartext-{tag}-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&root);
    let module = root.join("Sources/Gemies");
    std::fs::create_dir_all(&module).expect("package");
    std::fs::write(
        root.join("Package.bloom"),
        format!(
            "let package = Package(\n  name: \"Gemies\",\n  platforms: [.iOS(17)],\n  app: {app},\n  targets: [.app(\"Gemies\")]\n)\n"
        ),
    )
    .expect("manifest");
    std::fs::write(
        module.join("App.bloom"),
        "public struct App: View {\n  public var body: some View { Text(\"x\") }\n}\n",
    )
    .expect("source");
    let program = bloom_native::load_modules_for_target(&root, &[], None, bloom_native::Target::SwiftUI)
        .unwrap_or_else(|p| panic!("{}", p[0].message));
    (root, program)
}

fn written(tag: &str, app: &str) -> (String, String) {
    let (root, program) = package(tag, app);
    let emitted = bloom_native::emit(&program, bloom_native::Target::SwiftUI).expect("SwiftUI");
    let out = root.join("app");
    bloom_native::swift::project::write_app_project(&out, &program, &emitted, "ai.gemies.app", 17)
        .expect("app");
    let plist = std::fs::read_to_string(out.join("App/Info.plist")).expect("Info.plist");
    let bench = root.join("bench");
    bloom_native::swift::project::write_project(&bench, &program, &emitted, "ai.gemies.app").expect("bench");
    let yml = std::fs::read_to_string(bench.join("project.yml")).expect("project.yml");
    let _ = std::fs::remove_dir_all(&root);
    (plist, yml)
}

#[test]
fn the_ios_projects_allow_the_hosts_the_app_names() {
    let (plist, yml) = written(
        "listed",
        "App(id: \"ai.gemies.app\", cleartextHosts: [\"localhost\", \"127.0.0.1\", \"models.example\"])",
    );
    assert!(
        plist.contains(
            "\t<key>LSRequiresIPhoneOS</key>\n\t<true/>\n\t<key>NSAppTransportSecurity</key>\n\t<dict>\n\t\t<key>NSAllowsLocalNetworking</key>\n\t\t<true/>\n\t\t<key>NSExceptionDomains</key>\n\t\t<dict>\n\t\t\t<key>models.example</key>\n\t\t\t<dict>\n\t\t\t\t<key>NSExceptionAllowsInsecureHTTPLoads</key>\n\t\t\t\t<true/>\n\t\t\t</dict>\n\t\t</dict>\n\t</dict>\n"
        ),
        "{plist}"
    );
    // `localhost` is local networking and an address needs no exception.
    assert!(!plist.contains("<key>localhost</key>") && !plist.contains("<key>127.0.0.1</key>"), "{plist}");
    assert!(
        yml.contains(
            "        NSAppTransportSecurity:\n          NSAllowsLocalNetworking: true\n          NSExceptionDomains:\n            \"models.example\":\n              NSExceptionAllowsInsecureHTTPLoads: true\n"
        ),
        "{yml}"
    );
}

#[test]
fn an_app_that_names_no_host_keeps_app_transport_security() {
    let (plist, yml) = written("none", "App(id: \"ai.gemies.app\")");
    assert!(!plist.contains("NSAppTransportSecurity"), "{plist}");
    assert!(!yml.contains("NSAppTransportSecurity"), "{yml}");
}

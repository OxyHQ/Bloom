//! `queries:`' `.scheme`s on iOS: the URL schemes `InstalledApps.isInstalled` asks `canOpenURL` about, which iOS answers false
//! for unless `Info.plist` lists them in `LSApplicationQueriesSchemes`. Both of the iOS projects write them: an app's own
//! `Info.plist` and the bench's XcodeGen spec.

use std::path::PathBuf;

fn package(tag: &str, app: &str) -> (PathBuf, bloom_native::Program) {
    let root: PathBuf =
        std::env::temp_dir().join(format!("bloom-native-query-schemes-{tag}-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&root);
    let module = root.join("Sources/Mention");
    std::fs::create_dir_all(&module).expect("package");
    std::fs::write(
        root.join("Package.bloom"),
        format!(
            "let package = Package(\n  name: \"Mention\",\n  platforms: [.iOS(17)],\n  app: {app},\n  targets: [.app(\"Mention\")]\n)\n"
        ),
    )
    .expect("manifest");
    std::fs::write(
        module.join("App.bloom"),
        "public struct App: View {\n  public var body: some View { Text(InstalledApps.isInstalled(android: \"so.oxy.allo\", ios: \"allo\") ? \"Allo\" : \"here\") }\n}\n",
    )
    .expect("source");
    let program = bloom_native::load_modules_for_target(&root, &[], None, bloom_native::Target::SwiftUI)
        .unwrap_or_else(|p| panic!("{}", p[0].message));
    (root, program)
}

#[test]
fn the_ios_projects_list_the_schemes_the_app_queries() {
    let (root, program) = package(
        "listed",
        "App(id: \"org.mention.app\", schemes: [\"mention\"], queries: [.package(\"so.oxy.allo\"), .scheme(\"allo\"), .scheme(\"oxy-auth\")])",
    );
    let emitted = bloom_native::emit(&program, bloom_native::Target::SwiftUI).expect("SwiftUI");
    let app = root.join("app");
    bloom_native::swift::project::write_app_project(&app, &program, &emitted, "org.mention.app", 17)
        .expect("app");
    let plist = std::fs::read_to_string(app.join("App/Info.plist")).expect("Info.plist");
    assert!(
        plist.contains(
            "\t<key>LSApplicationQueriesSchemes</key>\n\t<array>\n\t\t<string>allo</string>\n\t\t<string>oxy-auth</string>\n\t</array>\n\t<key>LSRequiresIPhoneOS</key>"
        ),
        "{plist}"
    );
    // The app's own scheme stays its URL type; Android's package is not iOS's.
    assert!(
        plist.contains("\t\t\t\t<string>mention</string>\n") && !plist.contains("so.oxy.allo"),
        "{plist}"
    );
    let bench = root.join("bench");
    bloom_native::swift::project::write_project(&bench, &program, &emitted, "org.mention.app")
        .expect("bench");
    let yml = std::fs::read_to_string(bench.join("project.yml")).expect("project.yml");
    assert!(
        yml.contains(
            "          - CFBundleURLSchemes: [app]\n        LSApplicationQueriesSchemes: [allo, oxy-auth]\n"
        ),
        "{yml}"
    );
    let _ = std::fs::remove_dir_all(&root);
}

#[test]
fn an_app_that_queries_no_scheme_writes_no_key() {
    let (root, program) =
        package("none", "App(id: \"org.mention.app\", queries: [.package(\"so.oxy.allo\")])");
    let emitted = bloom_native::emit(&program, bloom_native::Target::SwiftUI).expect("SwiftUI");
    let app = root.join("app");
    bloom_native::swift::project::write_app_project(&app, &program, &emitted, "org.mention.app", 17)
        .expect("app");
    let plist = std::fs::read_to_string(app.join("App/Info.plist")).expect("Info.plist");
    assert!(!plist.contains("LSApplicationQueriesSchemes"), "{plist}");
    let bench = root.join("bench");
    bloom_native::swift::project::write_project(&bench, &program, &emitted, "org.mention.app")
        .expect("bench");
    let yml = std::fs::read_to_string(bench.join("project.yml")).expect("project.yml");
    assert!(!yml.contains("LSApplicationQueriesSchemes"), "{yml}");
    let _ = std::fs::remove_dir_all(&root);
}

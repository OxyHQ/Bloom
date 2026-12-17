//! A view name two modules declare (Inbox's `AccountSettings` page beside OxyServices' `AccountSettings`): each module's call of
//! it takes its own declaration's props, so a trailing closure fills that view's `content` and never lands, positionally, in
//! another parameter (`archiveOptions`), which Kotlin refused (`Function0<Unit>` where `AccountArchiveOptions` was expected).

fn emitted(files: &[(&str, &str)]) -> Vec<bloom_native::Emitted> {
    let root =
        std::env::temp_dir().join(format!("bloom-native-shared-view-{}-{}", std::process::id(), files.len()));
    for (path, text) in files {
        let path = root.join(path);
        std::fs::create_dir_all(path.parent().expect("dir")).expect("package");
        std::fs::write(path, text).expect("source");
    }
    let program = bloom_native::load(&root).unwrap_or_else(|p| panic!("{}", p[0].message));
    let (out, problems) = bloom_native::kotlin::emit_all(&program);
    let _ = std::fs::remove_dir_all(&root);
    assert!(problems.is_empty(), "{:?}", problems.iter().map(|p| &p.message).collect::<Vec<_>>());
    out
}

fn file(files: &[bloom_native::Emitted], stem: &str) -> String {
    files
        .iter()
        .find(|f| f.path.file_stem().is_some_and(|s| s == stem))
        .map(|f| f.text.clone())
        .unwrap_or_else(|| panic!("no {stem}.kt"))
}

const LIBRARY: &str = "public struct ArchiveOptions {\n  public var title: String = \"\"\n  public init() {}\n}\n\n\
public struct AccountSettings: View {\n  let account: String\n  var archiveOptions: ArchiveOptions = ArchiveOptions()\n  var onUpdated: ((String) -> Void)? = none\n  let content: View\n\n  public var body: some View {\n    VStack {\n      Text(account)\n      content\n    }\n  }\n}\n\n\
public struct AccountSettingsScreen: View {\n  let account: String\n\n  public var body: some View {\n    AccountSettings(account: account) {\n      EmptyView()\n    }\n  }\n}\n";

#[test]
fn a_library_call_takes_its_own_view_beside_an_app_view_of_the_same_name() {
    let out = emitted(&[
        (
            "Package.bloom",
            "let package = Package(\n  name: \"Shared\",\n  platforms: [.android(26)],\n  targets: [.module(\"Center\"), .module(\"Settings\", dependencies: [\"Center\"])]\n)\n",
        ),
        ("Sources/Center/AccountSettingsScreen.bloom", LIBRARY),
        (
            "Sources/Settings/Pages.bloom",
            "struct AccountSettings: View {\n  var body: some View { Text(\"Account\") }\n}\n\npublic struct Page: View {\n  public var body: some View { AccountSettings() }\n}\n",
        ),
    ]);
    let screen = file(&out, "AccountSettingsScreen");
    // The library's own view: its trailing closure is `content`, by name, never the third argument.
    assert!(screen.contains("content = {"), "{screen}");
    assert!(!screen.contains("account = account, {"), "{screen}");
    let pages = file(&out, "Pages");
    assert!(pages.contains("AccountSettings("), "{pages}");
    assert!(!pages.contains("content ="), "{pages}");
}

#[test]
fn a_file_importing_a_view_whose_name_another_module_also_declares_takes_the_imported_one() {
    let out = emitted(&[
        (
            "Package.bloom",
            "let package = Package(\n  name: \"Shared\",\n  platforms: [.android(26)],\n  targets: [.module(\"Center\"), .module(\"Other\"), .module(\"Host\", dependencies: [\"Center\", \"Other\"])]\n)\n",
        ),
        ("Sources/Center/AccountSettingsScreen.bloom", LIBRARY),
        (
            "Sources/Other/Other.bloom",
            "public struct AccountSettings: View {\n  public var body: some View { Text(\"Other\") }\n}\n",
        ),
        (
            "Sources/Host/Host.bloom",
            "import Center\n\npublic struct Host: View {\n  public var body: some View {\n    AccountSettings(account: \"a\") {\n      Text(\"Mine\")\n    }\n  }\n}\n",
        ),
    ]);
    let host = file(&out, "Host");
    assert!(host.contains("content = {"), "{host}");
}

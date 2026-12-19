//! A name two modules declare as different kinds (Gemies' own data `NotificationRow(id:kind:…)` beside NotificationCenter's internal
//! view `NotificationRow(item:unread:onAction:)`): each file's call takes the declaration it sees, its own module's first, then the
//! one public declaration of a module it imports. Another module's private or internal name never takes part: the table once took
//! the view's parameters for the app's struct (`Mixing named and positional arguments` from kotlinc, in a file that does not even
//! import NotificationCenter) once any file of the app imported it.

fn emitted(tag: &str, files: &[(&str, &str)]) -> Vec<bloom_native::Emitted> {
    let root = std::env::temp_dir().join(format!("bloom-native-call-by-name-{tag}-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&root);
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

const PACKAGE: &str = "let package = Package(\n  name: \"Gemies\",\n  platforms: [.android(26)],\n  targets: [.module(\"Center\"), .module(\"Notes\"), .module(\"App\", dependencies: [\"Center\", \"Notes\"])]\n)\n";

/// The app's own data of the same name, in a module of its own (Gemies' `notifications`), each field but its id defaulted.
const NOTES: &str = "public struct NotificationRow: Identifiable {\n  public let id: String\n  public var header: String? = none\n  public var kind: String = \"\"\n  public var title: String = \"\"\n  public var unread: Bool = false\n}\n";

/// NotificationCenter's shape: an internal row view, called by its public bell.
const CENTER: &str = "public struct Item {\n  public let id: String\n  public init(id: String) { self.id = id }\n}\n\n\
struct NotificationRow: View {\n  let item: Item\n  let unread: Bool\n  let onAction: (String) -> Void\n\n  var body: some View {\n    Text(item.id)\n  }\n}\n\n\
public struct NotificationBell: View {\n  let items: [Item]\n\n  public var body: some View {\n    VStack {\n      ForEach(items) { item in\n        NotificationRow(item: item, unread: true, onAction: { _ in })\n      }\n    }\n  }\n}\n\nextension Item: Identifiable {}\n";

/// The app's screen builds them, in a file that imports `Notes` and not Center.
const ACTIVITY: &str = "import Notes\n\n\
public struct ActivityScreen: View {\n  let rows = [NotificationRow(id: \"today\", header: \"Today\"), NotificationRow(id: \"a\", kind: \"reply\", title: \"Ada replied\", unread: true)]\n\n  public var body: some View {\n    VStack {\n      ForEach(rows) { row in\n        Text(row.title)\n      }\n    }\n  }\n}\n";

/// Another file of the app imports Center for the bell.
const SHELL: &str = "import Center\n\npublic struct Shell: View {\n  public var body: some View {\n    NotificationBell(items: [Item(id: \"x\")])\n  }\n}\n";

#[test]
fn an_apps_own_struct_keeps_its_fields_beside_an_imported_modules_internal_view_of_the_same_name() {
    let out = emitted(
        "struct-vs-view",
        &[
            ("Package.bloom", PACKAGE),
            ("Sources/Center/NotificationCenter.bloom", CENTER),
            ("Sources/Notes/Notes.bloom", NOTES),
            ("Sources/App/Activity.bloom", ACTIVITY),
            ("Sources/App/Shell.bloom", SHELL),
        ],
    );
    let activity = file(&out, "Activity");
    // The app's data class, built by its own fields: never the view's parameters.
    assert!(activity.contains("NotificationRow(\"today\", \"Today\")"), "{activity}");
    assert!(
        activity.contains("NotificationRow(\"a\", kind = \"reply\", title = \"Ada replied\", unread = true)"),
        "{activity}"
    );
    assert!(!activity.contains("item ="), "{activity}");
    assert!(!activity.contains("onAction"), "{activity}");
    // The library's own call still takes its own view.
    let center = file(&out, "NotificationCenter");
    assert!(center.contains("NotificationRow(item, true, {"), "{center}");
}

#[test]
fn a_file_that_imports_the_module_still_takes_its_own_modules_name() {
    // The same, with the app's call in the file that imports Center: its own module's name wins, and Center's internal one is
    // not visible to it at all.
    let shell = "import Center\n\npublic struct Shell: View {\n  let rows = [NotificationRow(id: \"today\", header: \"Today\"), NotificationRow(id: \"a\", kind: \"reply\")]\n\n  public var body: some View {\n    NotificationBell(items: [Item(id: \"x\")])\n  }\n}\n";
    let activity = "struct NotificationRow: Identifiable {\n  let id: String\n  var header: String? = none\n  var kind: String = \"\"\n}\n";
    let out = emitted(
        "own-wins",
        &[
            ("Package.bloom", PACKAGE),
            ("Sources/Center/NotificationCenter.bloom", CENTER),
            ("Sources/App/Activity.bloom", activity),
            ("Sources/App/Shell.bloom", shell),
        ],
    );
    let shell = file(&out, "Shell");
    assert!(shell.contains("NotificationRow(\"today\", \"Today\")"), "{shell}");
    assert!(shell.contains("NotificationRow(\"a\", kind = \"reply\")"), "{shell}");
    assert!(!shell.contains("item ="), "{shell}");
}

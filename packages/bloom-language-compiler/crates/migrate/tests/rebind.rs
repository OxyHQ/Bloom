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

#[test]
fn a_shipped_views_unread_theme_goes_with_its_import() {
    let root = std::env::temp_dir().join(format!("bloom-migrate-rebind-theme-{}", std::process::id()));
    std::fs::create_dir_all(root.join("utils")).unwrap();
    std::fs::write(
        root.join("utils/theme.ts"),
        "export function useTheme(): { dark: boolean } { return { dark: false }; }\n",
    )
    .unwrap();
    let options =
        bloom_lang::Options { root: Some(root.clone()), allow_ts_imports: true, ..Default::default() };
    let shipped = "import { useTheme } from \"@/utils/theme\"\n\npublic struct Badge: View {\n  let theme = useTheme()\n\n  \
                   public var body: some View {\n    Text(\"Private\")\n  }\n}\n";
    let out = rebind(shipped, "components/Badge.bloom", &["theme".to_string()], &options).expect("rebound");
    assert!(!out.contains("useTheme"), "{out}");
    // A theme the view reads stays.
    let read = shipped.replace("Text(\"Private\")", "Text(theme.dark ? \"Dark\" : \"Light\")");
    assert_eq!(rebind(&read, "components/Badge.bloom", &["theme".to_string()], &options), None);
    // A comment that names it is no read, nor is a second view's own unread `let theme`.
    let two = format!(
        "{}\npublic struct Pill: View {{\n  let theme = useTheme()\n\n  public var body: some View {{\n    \
         // theme.colors.primary + '15' was a tint\n    Text(\"Pill\")\n  }}\n}}\n",
        shipped
    );
    let out = rebind(&two, "components/Badge.bloom", &["theme".to_string()], &options).expect("rebound");
    assert!(!out.contains("useTheme"), "{out}");
    std::fs::remove_dir_all(root).unwrap();
}

/// An app that declares `OxyCore` (oxy core's helpers in Bloom) beside `@oxy.so/core`'s TS.
fn oxy_app(root: &std::path::Path) -> bloom_lang::Options {
    let write = |path: &str, text: &str| {
        let path = root.join(path);
        std::fs::create_dir_all(path.parent().unwrap()).unwrap();
        std::fs::write(path, text).unwrap();
    };
    write(
        "Package.bloom",
        "let package = Package(\n  name: \"App\",\n  dependencies: [\n    .package(\"Bloom\", from: \"23.0.0\"),\n  ],\n  \
         targets: [\n    .app(\"App\", path: \".\", dependencies: [\"OxyCore\"]),\n    .module(\"OxyCore\"),\n  ]\n)\n",
    );
    write(
        "Sources/OxyCore/UserHandle.bloom",
        "public struct UserHandleInput {\n  public var username: String? = none\n  public var handle: String? = none\n  \
         public var instance: String? = none\n  public var isFederated: Bool? = none\n  public var type: String? = none\n  \
         public var federationDomain: String? = none\n}\n\n\
         public func normalizedUserHandle(_ input: UserHandleInput?) -> String? {\n  input?.username\n}\n\n\
         public func nativeLanguageName(_ code: String?) -> String {\n  code ?? \"\"\n}\n",
    );
    write(
        "node_modules/@oxy.so/core/package.json",
        "{ \"name\": \"@oxy.so/core\", \"types\": \"index.d.ts\" }\n",
    );
    write(
        "node_modules/@oxy.so/core/index.d.ts",
        "export interface UserHandleInput { username?: string | null; handle?: string | null; instance?: string | null; \
         isFederated?: boolean | null; type?: string | null; federation?: { domain?: string | null } | null }\n\
         export declare function getNormalizedUserHandle(user: UserHandleInput | null | undefined): string | null;\n\
         export declare function getNativeLanguageName(code?: string | null): string;\n",
    );
    write(
        "utils/people.ts",
        "export interface Person { username?: string; instance?: string | null; isFederated?: boolean }\n",
    );
    bloom_lang::Options {
        root: Some(root.to_path_buf()),
        package: Some(root.to_path_buf()),
        paths: [("@/*".to_string(), vec!["*".to_string()])].into_iter().collect(),
        allow_ts_imports: true,
        ..Default::default()
    }
}

#[test]
fn oxy_cores_helpers_are_its_bloom_ones_with_the_fields_the_type_has() {
    let root = std::env::temp_dir().join(format!("bloom-migrate-rebind-oxy-{}", std::process::id()));
    let options = oxy_app(&root);
    let shipped = "import { type Person } from \"@/utils/people\"\n\
                   import { getNativeLanguageName, getNormalizedUserHandle } from \"@oxy.so/core\"\n\n\
                   public func who(_ p: Person) -> String {\n  getNormalizedUserHandle(p) ?? getNativeLanguageName(\"en\")\n}\n";
    let oxy = ["oxy-core".to_string()];
    let file = root.join("lib/who.bloom").to_string_lossy().into_owned();
    let out = rebind(shipped, &file, &oxy, &options).expect("rebound");
    // One line, as the formatter may wrap the call.
    let flat =
        |s: &str| s.split_whitespace().collect::<Vec<_>>().join(" ").replace("( ", "(").replace(", )", ")");
    let out = flat(&out);
    assert!(out.contains("import OxyCore"), "{out}");
    assert!(!out.contains("@oxy.so/core"), "{out}");
    assert!(out.contains("nativeLanguageName(\"en\")"), "{out}");
    // The fields `Person` has, read as TS's helper reads them; the rest are none, as in TS.
    assert!(out.contains("normalizedUserHandle(UserHandleInput(username: p?.username, instance: p?.instance, isFederated: p?.isFederated))"), "{out}");
    assert!(out.contains("instance: p") && out.contains("isFederated: p"), "{out}");
    assert!(!out.contains("handle: p") && !out.contains("type: p") && !out.contains("federation"), "{out}");
    // TS's object form: Bloom's labels.
    let labelled = shipped.replace(
        "getNormalizedUserHandle(p)",
        "getNormalizedUserHandle(username: p.username, isFederated: true)",
    );
    let out = flat(&rebind(&labelled, &file, &oxy, &options).expect("rebound"));
    assert!(
        out.contains("normalizedUserHandle(UserHandleInput(username: p.username, isFederated: true))"),
        "{out}"
    );
    // An app that does not declare OxyCore keeps the TS.
    std::fs::write(
        root.join("Package.bloom"),
        "let package = Package(\n  name: \"App\",\n  targets: [\n    .app(\"App\", path: \".\"),\n  ]\n)\n",
    )
    .unwrap();
    assert_eq!(rebind(shipped, &file, &oxy, &options), None);
    std::fs::remove_dir_all(root).unwrap();
}

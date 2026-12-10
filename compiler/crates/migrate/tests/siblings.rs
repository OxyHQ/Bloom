//! A module migrated beside siblings already written as `.bloom` (`--write`'s second pass).

use bloom_migrate::{Status, migrate};

/// A TS file-private name a sibling of the module also declares is the file's own (`private`),
/// so the module's one namespace (B0807) does not refuse the file.
#[test]
fn a_file_private_name_a_sibling_declares_is_private() {
    let root = std::env::temp_dir().join(format!("bloom-migrate-siblings-{}", std::process::id()));
    std::fs::create_dir_all(root.join("Compose")).unwrap();
    std::fs::write(
        root.join("Package.bloom"),
        "let package = Package(\n  name: \"Siblings\",\n  platforms: [.web],\n  targets: [\n    .app(\"Siblings\", path: \".\"),\n  ]\n)\n",
    )
    .unwrap();
    std::fs::write(
        root.join("Compose/layout.bloom"),
        "let AVATAR_SIZE = 40\n\npublic func composeAvatar() -> Int { AVATAR_SIZE }\n",
    )
    .unwrap();
    let ts = "import { Text, view } from '@oxy.so/bloom-language';\n\nconst AVATAR_SIZE = 64;\n\n\
              export const Card = view(function Card() {\n  return Text(String(AVATAR_SIZE));\n});\n";
    let file = root.join("Card.tsx");
    let options =
        bloom_lang::Options { package: Some(root.clone()), allow_ts_imports: true, ..Default::default() };
    let m = migrate(ts, &file.to_string_lossy(), &options);
    let _ = std::fs::remove_dir_all(&root);
    assert_eq!(m.status, Status::Migrated, "{:?}", m.reasons);
    assert!(m.bloom.as_deref().unwrap_or_default().contains("private let AVATAR_SIZE = 64"), "{:?}", m.bloom);
}

/// A TS `ReactNode` handed on as an optional string, to a sibling's `View?` (pokes' `meta` to
/// ProfileCard's): its text node when present.
#[test]
fn an_optional_string_handed_to_an_optional_view_is_its_text() {
    let root = std::env::temp_dir().join(format!("bloom-migrate-meta-{}", std::process::id()));
    std::fs::create_dir_all(&root).unwrap();
    std::fs::write(
        root.join("Package.bloom"),
        "let package = Package(\n  name: \"Meta\",\n  platforms: [.web],\n  targets: [\n    .app(\"Meta\", path: \".\"),\n  ]\n)\n",
    )
    .unwrap();
    std::fs::write(
        root.join("Row.bloom"),
        "public struct Row: View {\n  var meta: View? = none\n\n  var body: some View {\n    VStack {\n      if let meta = meta { meta }\n    }\n  }\n}\n",
    )
    .unwrap();
    let ts = "import { view } from '@oxy.so/bloom-language';\nimport { Row } from './Row';\n\n\
              export const Poke = view(function Poke({ meta }: { meta?: string }) {\n  return Row({ meta });\n});\n";
    let file = root.join("Poke.tsx");
    let options =
        bloom_lang::Options { package: Some(root.clone()), allow_ts_imports: true, ..Default::default() };
    let m = migrate(ts, &file.to_string_lossy(), &options);
    let _ = std::fs::remove_dir_all(&root);
    assert!(matches!(m.status, Status::Migrated | Status::NeedsReview), "{:?} {:?}", m.reasons, m.bloom);
    assert!(m.bloom.as_deref().unwrap_or_default().contains("meta.map { RawText($0) }"), "{:?}", m.bloom);
}

/// A view's TS that draws a sibling function of one props record by name (`AccountBadge({ kind })`,
/// written `AccountBadge(kind: kind)` against its TS): against the sibling's `.bloom`, whose
/// `func Badge(_ props: BadgeProps)` takes no labels, the labels are the record's fields.
#[test]
fn labels_to_a_sibling_of_one_props_record_are_its_record() {
    let root = std::env::temp_dir().join(format!("bloom-migrate-record-{}", std::process::id()));
    std::fs::create_dir_all(&root).unwrap();
    std::fs::write(
        root.join("Package.bloom"),
        "let package = Package(\n  name: \"Record\",\n  platforms: [.web],\n  targets: [\n    .app(\"Record\", path: \".\"),\n  ]\n)\n",
    )
    .unwrap();
    std::fs::write(
        root.join("Badge.bloom"),
        "public struct BadgeProps {\n  var kind: String? = nil\n  var size: String? = nil\n}\n\n\
         public func Badge(_ props: BadgeProps) -> View? {\n  if let kind = props.kind { Text(kind) }\n}\n",
    )
    .unwrap();
    let ts = "import { Text, VStack, view } from '@oxy.so/bloom-language';\nimport { Badge } from './Badge';\n\n\
              export const Name = view(function Name({ kind }: { kind?: string }) {\n  return VStack(Text('n'), Badge({ kind, size: '15' }));\n});\n";
    let file = root.join("Name.tsx");
    let options =
        bloom_lang::Options { package: Some(root.clone()), allow_ts_imports: true, ..Default::default() };
    let m = migrate(ts, &file.to_string_lossy(), &options);
    let _ = std::fs::remove_dir_all(&root);
    assert_eq!(m.status, Status::Migrated, "{:?} {:?}", m.reasons, m.bloom);
    assert!(
        m.bloom.as_deref().unwrap_or_default().contains("Badge({ kind: kind, size: \"15\" })"),
        "{:?}",
        m.bloom
    );
}

/// An exported `(…): T | null` whose `null` a test tells from `undefined` (`toBeNull()`):
/// `@jsNull`, so the TS caller still gets `null` (main's ruling).
#[test]
fn an_observed_null_result_is_js_null() {
    let root = std::env::temp_dir().join(format!("bloom-migrate-jsnull-{}", std::process::id()));
    std::fs::create_dir_all(root.join("__tests__")).unwrap();
    std::fs::write(root.join("package.json"), "{}\n").unwrap();
    std::fs::write(
        root.join("__tests__/when.test.ts"),
        "import { when } from '../When';\nit('is null', () => expect(when('')).toBeNull());\n",
    )
    .unwrap();
    let ts = "import { Text, view } from '@oxy.so/bloom-language';\n\n\
              export const Label = view(function Label() {\n  return Text('x');\n});\n\n\
              export function when(s: string): string | null {\n  if (!s) return null;\n  return s;\n}\n";
    let file = root.join("When.tsx");
    std::fs::write(&file, ts).unwrap();
    let options = bloom_lang::Options { allow_ts_imports: true, ..Default::default() };
    let m = migrate(ts, &file.to_string_lossy(), &options);
    let _ = std::fs::remove_dir_all(&root);
    assert!(m.bloom.as_deref().unwrap_or_default().contains("@jsNull"), "{:?} {:?}", m.reasons, m.bloom);
}

/// A defaulted optional prop a caller of the package may pass `undefined` (`days={item.days}`):
/// `var days: Float? = none`, resolved by the view's first member (main's ruling, Swift's way);
/// with no such caller it keeps `var days: Float = 7`.
#[test]
fn a_defaulted_prop_a_caller_may_pass_undefined_is_optional_and_resolved() {
    let ts = "import { Text, view } from '@oxy.so/bloom-language';\n\n\
              export const Poll = view(function Poll({ days = 7 }: { days?: number }) {\n  return Text(String(days));\n});\n";
    let run = |caller: Option<&str>, tag: &str| {
        let root = std::env::temp_dir().join(format!("bloom-migrate-default-{tag}-{}", std::process::id()));
        std::fs::create_dir_all(&root).unwrap();
        std::fs::write(root.join("package.json"), "{ \"name\": \"defaults\" }\n").unwrap();
        std::fs::write(
            root.join("Package.bloom"),
            "let package = Package(\n  name: \"Defaults\",\n  platforms: [.web],\n  targets: [\n    .app(\"Defaults\", path: \".\"),\n  ]\n)\n",
        )
        .unwrap();
        if let Some(caller) = caller {
            std::fs::write(root.join("Caller.tsx"), caller).unwrap();
        }
        let file = root.join("Poll.tsx");
        std::fs::write(&file, ts).unwrap();
        let options =
            bloom_lang::Options { package: Some(root.clone()), allow_ts_imports: true, ..Default::default() };
        let m = migrate(ts, &file.to_string_lossy(), &options);
        let _ = std::fs::remove_dir_all(&root);
        assert!(matches!(m.status, Status::Migrated | Status::NeedsReview), "{:?} {:?}", m.reasons, m.bloom);
        m.bloom.unwrap_or_default()
    };
    let passed = run(
        Some(
            "import { Poll } from './Poll';\n\nexport const Caller = ({ item }: { item: { days?: number } }) => <Poll days={item.days} />;\n",
        ),
        "passed",
    );
    assert!(passed.contains("var days: Float? = none"), "{passed}");
    assert!(passed.contains("let daysOrDefault = days ?? 7"), "{passed}");
    assert!(passed.contains("String(daysOrDefault)") || passed.contains("\\(daysOrDefault)"), "{passed}");
    let literal = run(
        Some("import { Poll } from './Poll';\n\nexport const Caller = () => <Poll days={3} />;\n"),
        "literal",
    );
    assert!(literal.contains("var days: Float = 7"), "{literal}");
    let none = run(None, "none");
    assert!(none.contains("var days: Float = 7"), "{none}");
}

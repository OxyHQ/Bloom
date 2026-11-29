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

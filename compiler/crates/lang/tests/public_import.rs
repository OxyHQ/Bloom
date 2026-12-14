//! `public import { X, Y as Z } from "./M"` re-exports those names (TS's `export { X, Y as Z }
//! from "./M"`, in the module and its `.d.bloom.ts`), and `public import { default } from "./M"` a
//! TS module's default: a `.bloom` importer of the module sees them with their types. A plain
//! `import` stays the file's own.

use std::path::{Path, PathBuf};

use bloom_lang::{Options, Platform, compile};

/// Files written to a fresh directory.
fn files(name: &str, files: &[(&str, &str)]) -> PathBuf {
    let root = bloom_test_dir::run_dir(env!("CARGO_TARGET_TMPDIR")).join("public-import").join(name);
    let _ = std::fs::remove_dir_all(&root);
    for (path, text) in files {
        let path = root.join(path);
        std::fs::create_dir_all(path.parent().unwrap()).unwrap();
        std::fs::write(path, text).unwrap();
    }
    root
}

fn build(root: &Path, file: &str, options: &Options) -> bloom_lang::Output {
    let path = root.join(file);
    let source = std::fs::read_to_string(&path).unwrap();
    compile(&source, &path.to_string_lossy(), options)
}

fn messages(out: &bloom_lang::Output) -> Vec<String> {
    out.diagnostics.iter().map(|d| d.rendered.clone()).collect()
}

const MODEL: &str = "public struct Post {\n  public let id: String\n}\npublic func makePost(_ id: String) -> Post { Post(id: id) }\n";

const READER: &str = "import { Post, build } from \"./Api\"\npublic func firstId() -> String {\n  let post: Post = build(\"a\")\n  return post.id\n}\n";

/// Mention's platform shim (`Feed.bloom`): the screen is a TS module per platform.
const FEED: &str = "#if os(web)\npublic import { default } from \"./Feed.web\"\n#else\npublic import { default } from \"./Feed.native\"\n#endif\n";

#[test]
fn a_platform_shim_reexports_each_platforms_default() {
    let root = files(
        "feed",
        &[
            ("Feed.bloom", FEED),
            ("Feed.web.tsx", "export default function FeedWeb(): null {\n  return null;\n}\n"),
            ("Feed.native.tsx", "export default function FeedNative(): null {\n  return null;\n}\n"),
            ("Home.bloom", "import { default as Feed } from \"./Feed\"\npublic let feedScreen = Feed\n"),
        ],
    );
    for (platform, source) in [(Platform::Web, "./Feed.web"), (Platform::Android, "./Feed.native")] {
        let options = Options { platform: Some(platform), ..Default::default() };
        let out = build(&root, "Feed.bloom", &options);
        assert!(out.diagnostics.is_empty(), "{platform:?}: {:#?}", messages(&out));
        let export = format!("export {{ default }} from \"{source}\";");
        assert!(out.code.contains(&export), "{platform:?}:\n{}", out.code);
        // No binding of the file's own: TS has no `import { default }`.
        assert!(!out.code.contains("import {"), "{platform:?}:\n{}", out.code);
        let dts = out.dts.unwrap_or_default();
        assert!(dts.contains(&export), "{platform:?}:\n{dts}");
        // The other platform's module is not named.
        let other = if platform == Platform::Web { "./Feed.native" } else { "./Feed.web" };
        assert!(!out.code.contains(other), "{platform:?}:\n{}", out.code);
        // An importer of the shim reads the default through it.
        let home = build(&root, "Home.bloom", &options);
        assert!(home.diagnostics.is_empty(), "{platform:?}: {:#?}", messages(&home));
        assert!(home.code.contains("import { default as Feed } from \"./Feed\";"), "{}", home.code);
    }
}

#[test]
fn a_public_import_reexports_its_names_with_their_types() {
    let root = files(
        "named",
        &[
            ("Model.bloom", MODEL),
            ("Api.bloom", "public import { Post, makePost as build } from \"./Model\"\n"),
            ("Reader.bloom", READER),
        ],
    );
    let api = build(&root, "Api.bloom", &Options::default());
    assert!(api.diagnostics.is_empty(), "{:#?}", messages(&api));
    // A struct is a type to TS: re-exported as one.
    let export = "export { type Post, makePost as build } from \"./Model\";";
    assert!(api.code.contains(export), "{}", api.code);
    assert!(api.dts.unwrap_or_default().contains(export));
    let reader = build(&root, "Reader.bloom", &Options::default());
    assert!(reader.diagnostics.is_empty(), "{:#?}", messages(&reader));
    assert!(reader.code.contains("import { type Post, build } from \"./Api\";"), "{}", reader.code);
    // Typed as declared: `build` gives a `Post`, whose `id` is a `String`.
    let wrong = "import { Post, build } from \"./Api\"\npublic func firstId() -> Int {\n  let post: Post = build(\"a\")\n  return post.id\n}\n";
    let path = root.join("Wrong.bloom");
    let out = compile(wrong, &path.to_string_lossy(), &Options::default());
    assert!(out.diagnostics.iter().any(|d| d.code == "B0201"), "{:#?}", messages(&out));
}

/// The file uses what it re-exports: imported for itself too.
#[test]
fn a_public_import_is_the_files_import_too() {
    let root = files(
        "own-use",
        &[
            ("Model.bloom", MODEL),
            (
                "Api.bloom",
                "public import { Post, makePost } from \"./Model\"\npublic func first() -> Post { makePost(\"a\") }\n",
            ),
        ],
    );
    let api = build(&root, "Api.bloom", &Options::default());
    assert!(api.diagnostics.is_empty(), "{:#?}", messages(&api));
    assert!(api.code.contains("export { type Post, makePost } from \"./Model\";"), "{}", api.code);
    assert!(api.code.contains("import { type Post, makePost } from \"./Model\";"), "{}", api.code);
}

#[test]
fn a_plain_import_stays_the_files_own() {
    let root = files(
        "plain",
        &[
            ("Model.bloom", MODEL),
            ("Api.bloom", "import { Post, makePost as build } from \"./Model\"\n"),
            ("Reader.bloom", READER),
        ],
    );
    let api = build(&root, "Api.bloom", &Options::default());
    assert!(!api.code.contains("export"), "{}", api.code);
    let reader = build(&root, "Reader.bloom", &Options::default());
    let missing: Vec<&str> =
        reader.diagnostics.iter().filter(|d| d.code == "B0603").map(|d| d.message.as_str()).collect();
    assert_eq!(
        missing,
        ["\"./Api\" has no `pub` item `Post`", "\"./Api\" has no `pub` item `build`"],
        "{:#?}",
        messages(&reader)
    );
}

/// Another module's importer (`import Api`) sees what the module re-exports as its own.
#[test]
fn a_module_reexport_is_the_modules_public_name() {
    let root = files(
        "modules",
        &[
            (
                "Package.bloom",
                "let package = Package(\n  name: \"Demo\",\n  targets: [\n    .app(\"Demo\", dependencies: [\"Api\"]),\n    .module(\"Api\", dependencies: [\"Model\"]),\n    .module(\"Model\"),\n  ]\n)\n",
            ),
            ("Sources/Model/Model.bloom", MODEL),
            ("Sources/Api/Api.bloom", "import Model\npublic import { Post } from \"../Model/Model.bloom\"\n"),
            (
                "Sources/Demo/Home.bloom",
                "import Api\npublic func title(_ post: Post) -> String { post.id }\n",
            ),
        ],
    );
    let api = build(&root, "Sources/Api/Api.bloom", &Options::default());
    assert!(api.diagnostics.is_empty(), "{:#?}", messages(&api));
    assert!(api.code.contains("export { type Post } from \"../Model/Model.bloom\";"), "{}", api.code);
    let home = build(&root, "Sources/Demo/Home.bloom", &Options::default());
    assert!(home.diagnostics.is_empty(), "{:#?}", messages(&home));
    assert!(home.code.contains("from \"../Api/Api.bloom\""), "{}", home.code);
}

#[test]
fn a_ts_reexport_points_at_public_import() {
    let out = compile("export { default } from \"./Feed.web\"\n", "Feed.bloom", &Options::default());
    let rendered = messages(&out).join("\n");
    assert!(rendered.contains("a re-export is a `public import`"), "{rendered}");
    let out = compile("public import * as feed from \"./Feed.web\"\n", "Feed.bloom", &Options::default());
    assert!(
        out.diagnostics.iter().any(|d| d.message == "a `public import` names what it re-exports"),
        "{:#?}",
        messages(&out)
    );
}

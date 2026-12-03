//! `public import { X } from "./M"` on the Kotlin backend: no wrapper of its own; an importer of
//! the re-exporting file calls the source declaration (the module's files share one package).

#[test]
fn a_reexport_forwards_to_the_source_declaration() {
    let root = std::env::temp_dir().join(format!("bloom-native-reexport-{}", std::process::id()));
    let module = root.join("Sources/Posts");
    std::fs::create_dir_all(&module).expect("package");
    std::fs::write(
        root.join("Package.bloom"),
        "let package = Package(\n  name: \"Posts\",\n  platforms: [.android(26)],\n  targets: [.module(\"Posts\")]\n)\n",
    )
    .expect("manifest");
    std::fs::write(
        module.join("Model.bloom"),
        "public struct Post {\n  public let id: String\n}\npublic func makePost(_ id: String) -> Post { Post(id: id) }\n",
    )
    .expect("model");
    std::fs::write(module.join("Api.bloom"), "public import { Post, makePost } from \"./Model\"\n")
        .expect("api");
    std::fs::write(
        module.join("Feed.bloom"),
        "import { Post, makePost } from \"./Api\"\npublic func firstId() -> String {\n  let post: Post = makePost(\"a\")\n  return post.id\n}\n",
    )
    .expect("feed");
    let app = bloom_native::load(&root).unwrap_or_else(|p| panic!("{}", p[0].message));
    let (files, problems) = bloom_native::kotlin::emit_all(&app);
    let _ = std::fs::remove_dir_all(&root);
    assert!(problems.is_empty(), "{:?}", problems.iter().map(|p| &p.message).collect::<Vec<_>>());
    let file = |stem: &str| {
        files
            .iter()
            .find(|f| f.path.file_stem().is_some_and(|s| s == stem))
            .map(|f| f.text.clone())
            .unwrap_or_default()
    };
    let feed = file("Feed");
    assert!(feed.contains("val post: Post = makePost(\"a\")"), "{feed}");
    // The re-exporting file declares nothing: no wrapper, no alias of `makePost` or `Post`.
    let api = file("Api");
    assert!(!api.contains("fun makePost") && !api.contains("Post("), "{api}");
}

//! `error as? HTTPError` on Kotlin. The thrown value of a failed request is a `BloomError` that
//! holds the `HTTPError`, so a plain `error as? HTTPError` never matched and every failure read as
//! something else (a transport that took each non-2xx for "offline"). The cast is the type's own
//! (`HTTPError$$cast`), as `catch let failed as HTTPError` already was.

use std::path::PathBuf;

fn emit(tag: &str, source: &str) -> String {
    let root: PathBuf =
        std::env::temp_dir().join(format!("bloom-native-error-cast-{tag}-{}", std::process::id()));
    let module = root.join("Sources/Net");
    std::fs::create_dir_all(&module).expect("package");
    std::fs::write(
        root.join("Package.bloom"),
        "let package = Package(\n  name: \"Net\",\n  platforms: [.android(26)],\n  targets: [.module(\"Net\")]\n)\n",
    )
    .expect("manifest");
    std::fs::write(module.join("Net.bloom"), source).expect("source");
    let program = bloom_native::load_modules(&root, &["JSON", "Core", "HTTP"], None)
        .unwrap_or_else(|p| panic!("{}", p[0].message));
    let (files, problems) = bloom_native::kotlin::emit_all(&program);
    let _ = std::fs::remove_dir_all(&root);
    assert!(problems.is_empty(), "{:?}", problems.iter().map(|p| &p.message).collect::<Vec<_>>());
    files.iter().map(|f| f.text.clone()).collect()
}

const SOURCE: &str = "public func status(_ client: HTTPClient) async -> Int {\n  do {\n    _ = try await client.send(.post, \"/x\")\n    return 200\n  } catch {\n    if let failed = error as? HTTPError { return failed.status }\n    return -1\n  }\n}\n";

#[test]
fn an_error_cast_to_a_type_with_a_cast_is_read_through_it() {
    let text = emit("cast", SOURCE);
    assert!(text.contains("HTTPError__cast(error)"), "{text}");
    assert!(!text.contains("(error as? HTTPError)"), "{text}");
}

//! `await field?.save() ?? false` on the Kotlin backend: the optional chain's suspend call and
//! its `?:` default.

#[test]
fn an_optional_chains_async_call_under_await_is_a_suspend_call() {
    let root = std::env::temp_dir().join(format!("bloom-native-await-opt-{}", std::process::id()));
    let module = root.join("Sources/Saver");
    std::fs::create_dir_all(&module).expect("package");
    std::fs::write(
        root.join("Package.bloom"),
        "let package = Package(\n  name: \"Saver\",\n  platforms: [.android(26)],\n  targets: [.module(\"Saver\")]\n)\n",
    )
    .expect("manifest");
    std::fs::write(
        module.join("Saver.bloom"),
        "public struct H {\n  let save: () async -> Bool\n}\npublic func viaField(_ h: H?) async -> Bool {\n  return await h?.save() ?? false\n}\n",
    )
    .expect("source");
    let app = bloom_native::load(&root).unwrap_or_else(|p| panic!("{}", p[0].message));
    let (files, problems) = bloom_native::kotlin::emit_all(&app);
    let _ = std::fs::remove_dir_all(&root);
    assert!(problems.is_empty(), "{:?}", problems.iter().map(|p| &p.message).collect::<Vec<_>>());
    let text: String = files.iter().map(|f| f.text.clone()).collect();
    assert!(text.contains("suspend fun viaField("), "{text}");
    assert!(text.contains("?: false"), "{text}");
}

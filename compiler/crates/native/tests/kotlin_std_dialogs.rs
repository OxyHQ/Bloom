//! The standard library's `Dialogs` on the Kotlin backend: `confirm`/`alert` compile to suspend
//! calls of the runtime's externs (`DialogsExterns.kt`, over the host's `bloomDialogs`).

#[test]
fn confirm_and_alert_reach_the_hosts_dialogs() {
    let root = std::env::temp_dir().join(format!("bloom-native-dialogs-{}", std::process::id()));
    let module = root.join("Sources/Posts");
    std::fs::create_dir_all(&module).expect("package");
    std::fs::write(
        root.join("Package.bloom"),
        "let package = Package(\n  name: \"Posts\",\n  platforms: [.android(26)],\n  targets: [.module(\"Posts\")]\n)\n",
    )
    .expect("manifest");
    std::fs::write(
        module.join("Delete.bloom"),
        "public func deletePost() async -> Bool {\n  guard await confirm(title: \"Delete post?\", destructive: true) else { return false }\n  await alert(title: \"Deleted\", message: \"Gone.\")\n  return true\n}\n",
    )
    .expect("source");
    let app = bloom_native::load_with_std(&root, &["Core", "Dialogs"])
        .unwrap_or_else(|p| panic!("{}", p[0].message));
    let (files, problems) = bloom_native::kotlin::emit_all(&app);
    let runtime = bloom_native::android::runtime_sources(&app);
    let _ = std::fs::remove_dir_all(&root);
    assert!(problems.is_empty(), "{:?}", problems.iter().map(|p| &p.message).collect::<Vec<_>>());
    let text: String = files.iter().map(|f| f.text.clone()).collect();
    assert!(text.contains("suspend fun deletePost(): Boolean"), "{text}");
    assert!(text.contains("dialogConfirm("), "{text}");
    assert!(text.contains("dialogAlert("), "{text}");
    let externs = runtime.iter().find(|f| f.path.ends_with("DialogsExterns.kt")).expect("DialogsExterns.kt");
    assert!(externs.text.contains("var bloomDialogs: BloomDialogs? = null"), "{}", externs.text);
}

#[test]
fn choose_reaches_the_hosts_three_way_dialog() {
    let root = std::env::temp_dir().join(format!("bloom-native-dialogs-choose-{}", std::process::id()));
    let module = root.join("Sources/Posts");
    std::fs::create_dir_all(&module).expect("package");
    std::fs::write(
        root.join("Package.bloom"),
        "let package = Package(\n  name: \"Posts\",\n  platforms: [.android(26)],\n  targets: [.module(\"Posts\")]\n)\n",
    )
    .expect("manifest");
    std::fs::write(
        module.join("Leave.bloom"),
        "public func leave() async -> Int {\n  switch await choose(title: \"Save draft?\", confirmLabel: \"Save draft\", alternateLabel: \"Discard\", cancelLabel: \"Keep editing\", destructiveAlternate: true) {\n  case .confirm:\n    return 1\n  case .alternate:\n    return 2\n  case .cancel:\n    return 0\n  }\n}\n",
    )
    .expect("source");
    let app = bloom_native::load_with_std(&root, &["Core", "Dialogs"])
        .unwrap_or_else(|p| panic!("{}", p[0].message));
    let (files, problems) = bloom_native::kotlin::emit_all(&app);
    let runtime = bloom_native::android::runtime_sources(&app);
    let _ = std::fs::remove_dir_all(&root);
    assert!(problems.is_empty(), "{:?}", problems.iter().map(|p| &p.message).collect::<Vec<_>>());
    let text: String = files.iter().map(|f| f.text.clone()).collect();
    assert!(text.contains("dialogChoose("), "{text}");
    let externs = runtime.iter().find(|f| f.path.ends_with("DialogsExterns.kt")).expect("DialogsExterns.kt");
    assert!(externs.text.contains("internal suspend fun dialogChoose("), "{}", externs.text);
    let host = runtime.iter().find(|f| f.path.ends_with("DialogHost.kt")).expect("DialogHost.kt");
    assert!(host.text.contains("request.alternateLabel?.let"), "{}", host.text);
}

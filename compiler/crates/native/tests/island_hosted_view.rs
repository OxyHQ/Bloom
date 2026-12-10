//! Both native hosts place an existing React/Fabric child by its slot descriptor.
#[test]
fn a_required_island_view_parameter_uses_the_host_slot() {
    let root = std::env::temp_dir().join(format!("bloom-island-view-slot-{}", std::process::id()));
    let dir = root.join("Sources/Welcome");
    std::fs::create_dir_all(&dir).unwrap();
    std::fs::write(root.join("Package.bloom"), "let package = Package(name: \"Welcome\", platforms: [.iOS(17), .android(26)], targets: [.module(\"Welcome\", native: .island)])").unwrap();
    std::fs::write(
        dir.join("Welcome.bloom"),
        "public struct Welcome: View {\n let child: View\n var body: some View { VStack { child } }\n}\n",
    )
    .unwrap();
    let mut program = bloom_native::load(&root).unwrap_or_else(|errors| panic!("{}", errors[0].message));
    program.islands = vec!["Welcome".to_string()];
    for (files, errors, required) in [
        {
            let (files, errors) = bloom_native::kotlin::emit_all(&program);
            (
                files,
                errors,
                "so.oxy.bloom.islands.BloomHostedSlot(Math.toIntExact(p_child_index), p_child_width.toFloat(), p_child_height.toFloat())",
            )
        },
        {
            let (files, errors) = bloom_native::swift::emit_all(&program);
            (files, errors, "decodeValue(BloomHostedSlot.self")
        },
    ] {
        assert!(errors.is_empty(), "{}", errors.first().map_or("", |e| &e.message));
        let source = files.iter().map(|f| f.text.as_str()).collect::<String>();
        assert!(source.contains(required), "{source}");
    }
    let _ = std::fs::remove_dir_all(&root);
}

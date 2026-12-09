//! `TimeField` on the Kotlin backend: the time's binding and its own options as the runtime's parameters (the bounds as `min` and
//! `max`, the step, how it is drawn, the size and the placeholder), and its disabled state its own paint.

fn package(source: &str) -> std::path::PathBuf {
    let name = std::thread::current().name().unwrap_or("test").replace("::", "-");
    let root = std::env::temp_dir().join(format!("bloom-native-time-field-{}-{name}", std::process::id()));
    let _ = std::fs::remove_dir_all(&root);
    let module = root.join("Sources/Booking");
    std::fs::create_dir_all(&module).expect("package");
    std::fs::write(
        root.join("Package.bloom"),
        "let package = Package(\n  name: \"Booking\",\n  platforms: [.android(26)],\n  targets: [.module(\"Booking\")]\n)\n",
    )
    .expect("manifest");
    std::fs::write(module.join("Booking.bloom"), source).expect("source");
    root
}

const SOURCE: &str = "public struct Slot: View {\n  @State private var time: String? = none\n  @State private var day: Date? = none\n  public var body: some View {\n    HStack {\n      DatePicker($day).placeholder(\"Day\")\n      TimeField($time)\n        .bounds(\"09:00\", \"18:00\")\n        .step(15)\n        .hourFormat(\"12h\")\n        .size(.sm)\n        .placeholder(\"Time\")\n        .disabled(false)\n    }\n  }\n}\n";

#[test]
fn a_time_field_takes_its_options_as_the_runtimes_parameters() {
    let root = package(SOURCE);
    let program = bloom_native::load(&root).unwrap_or_else(|p| panic!("{}", p[0].message));
    let (files, problems) = bloom_native::kotlin::emit_all(&program);
    let _ = std::fs::remove_dir_all(&root);
    let problems: Vec<String> = problems.into_iter().map(|p| p.message).collect();
    assert!(problems.is_empty(), "{problems:?}");
    let text: String = files.iter().map(|f| f.text.clone()).collect();
    assert!(
        text.contains(
            "TimeField(Binding({ time }, { time = it }), min = \"09:00\", max = \"18:00\", step = 15L, hourFormat = HourFormat._12h, size = ControlSize.sm, placeholder = \"Time\", disabled = false)"
        ),
        "{text}"
    );
}

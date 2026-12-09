//! `PhoneInput` on the Kotlin backend: the number's binding and title, its own options as the runtime's parameters (the country
//! binding, the countries and the wording as the runtime's types, the trailing glyph from Bloom's set), and an app that draws one
//! packs the DOM runtime's country tables into its assets.

fn package(source: &str) -> std::path::PathBuf {
    // One directory per test: they run in threads of the same process.
    let name = std::thread::current().name().unwrap_or("test").replace("::", "-");
    let root = std::env::temp_dir().join(format!("bloom-native-phone-input-{}-{name}", std::process::id()));
    let _ = std::fs::remove_dir_all(&root);
    let module = root.join("Sources/Contact");
    std::fs::create_dir_all(&module).expect("package");
    std::fs::write(
        root.join("Package.bloom"),
        "let package = Package(\n  name: \"Contact\",\n  platforms: [.android(26)],\n  targets: [.module(\"Contact\")]\n)\n",
    )
    .expect("manifest");
    std::fs::write(module.join("Contact.bloom"), source).expect("source");
    root
}

const SOURCE: &str = "public struct ContactPhone: View {\n  @State private var number = \"\"\n  @State private var country = \"ES\"\n  public var body: some View {\n    VStack {\n      PhoneInput($number, \"Phone\")\n        .country($country)\n        .placeholder(\"600 000 000\")\n        .description(\"We text you a code\")\n        .required()\n        .showsInfo()\n        .size(.sm)\n        .labels({ phoneNumber: \"Teléfono\", countryCode: \"Prefijo\" })\n      PhoneInput($number)\n        .countries([{ iso2: \"US\", name: \"United States\", dial: \"1\" }])\n        .trailingIcon(.phone)\n        .disabled(true)\n    }\n  }\n}\n";

#[test]
fn a_phone_input_takes_its_options_as_the_runtimes_parameters() {
    let root = package(SOURCE);
    let program = bloom_native::load(&root).unwrap_or_else(|p| panic!("{}", p[0].message));
    let (files, problems) = bloom_native::kotlin::emit_all(&program);
    let _ = std::fs::remove_dir_all(&root);
    let problems: Vec<String> = problems.into_iter().map(|p| p.message).collect();
    assert!(problems.is_empty(), "{problems:?}");
    let text: String = files.iter().map(|f| f.text.clone()).collect();
    assert!(
        text.contains(
            "PhoneInput(Binding({ number }, { number = it }), \"Phone\", country = Binding({ country }, { country = it }), placeholder = \"600 000 000\", description = \"We text you a code\", required = true, showsInfo = true, size = ControlSize.sm, labels = PhoneInputLabels(phoneNumber = \"Teléfono\", countryCode = \"Prefijo\"))"
        ),
        "{text}"
    );
    assert!(
        text.contains(
            "countries = listOf(PhoneCountry(iso2 = \"US\", name = \"United States\", dial = \"1\")), trailingIcon = Icons.phone, disabled = true)"
        ),
        "{text}"
    );
}

#[test]
fn an_app_that_draws_a_phone_input_packs_the_country_tables() {
    let root = package(SOURCE);
    let program = bloom_native::load(&root).unwrap_or_else(|p| panic!("{}", p[0].message));
    let out = root.join("out");
    bloom_native::android::write_app_project(&out, &program, "so.example.contact", 26).expect("project");
    let assets = out.join("app/src/main/assets/bloom/phone");
    let countries = std::fs::read_to_string(assets.join("countries.json")).expect("countries");
    let flags = std::fs::read_to_string(assets.join("flags.json")).expect("flags");
    let _ = std::fs::remove_dir_all(&root);
    assert!(countries.starts_with("[[\"AF\",\"Afghanistan\",\"93\"]"), "{}", &countries[..80]);
    assert!(countries.contains("[\"ES\",\"Spain\",\"34\"]"));
    assert!(flags.starts_with("{\"AF\":[0,[["), "{}", &flags[..80]);
    assert!(flags.contains("\"ES-CT\":"));
}

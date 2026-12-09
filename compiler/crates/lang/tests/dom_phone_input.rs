//! `PhoneInput` on the DOM renderer: the runtime's node over the number's binding and title, its own options (the country binding,
//! the countries, the title's asterisk and info glyph) each the runtime's own modifier, no longer B0960.

use bloom_lang::{Options, compile};

#[test]
fn a_phone_input_is_the_runtimes_node_with_its_own_options() {
    let source = "public struct ContactPhone: View {\n  @State private var number = \"\"\n  @State private var country = \"ES\"\n  public var body: some View {\n    PhoneInput($number, \"Phone\")\n      .country($country)\n      .countries([{ iso2: \"US\", name: \"United States\", dial: \"1\" }])\n      .required()\n      .showsInfo()\n  }\n}\n";
    let options = Options { platform: Some(bloom_lang::Platform::Web), ..Options::default() };
    let out = compile(source, "ContactPhone.bloom", &options);
    assert!(out.diagnostics.is_empty(), "{:#?}", out.diagnostics);
    assert!(
        out.code.contains(
            "m$showsInfo(m$required(m$countries(m$country(PhoneInput([number, setNumber] as const, \"Phone\"), [country, setCountry] as const), [{ iso2: \"US\", name: \"United States\", dial: \"1\" }])))"
        ),
        "{}",
        out.code
    );
}

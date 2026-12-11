//! `InputGroup` and `InputGroupAddon` on the DOM renderer: the runtime's nodes (`input-group.ts`), no longer B0960. An addon's words
//! are its child as written, its `.divider()` and `.flush()` its own modifiers, and the group's `.disabled()` reaches the field inside
//! through the environment, as it reaches any control under it.

use bloom_lang::{Options, compile};

#[test]
fn an_input_group_is_the_runtimes_node_around_its_addons_and_field() {
    let source = "public struct Invite: View {\n  @State private var email = \"\"\n  @State private var off = false\n  public var body: some View {\n    InputGroup {\n      InputGroupAddon(\"to:\")\n      TextField($email, \"Email\")\n      InputGroupAddon {\n        Button(\"Send\").size(.sm)\n      }\n      .divider()\n      .flush()\n    }\n    .size(.sm)\n    .invalid(off)\n    .disabled(off)\n  }\n}\n";
    let options = Options { platform: Some(bloom_lang::Platform::Web), ..Options::default() };
    let out = compile(source, "Invite.bloom", &options);
    assert!(out.diagnostics.is_empty(), "{:#?}", out.diagnostics);
    for part in [
        "InputGroupAddon(\"to:\")",
        "TextField([email, setEmail] as const, \"Email\")",
        "m$flush(m$divider(InputGroupAddon(",
        "m$size(InputGroup(",
        "environmentValues.disabled",
    ] {
        assert!(out.code.contains(part), "{part}: {}", out.code);
    }
}

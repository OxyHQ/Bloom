use std::path::Path;

#[test]
fn standalone_composer_calls_the_shared_compiled_view_on_each_platform() {
    let fixture = Path::new(env!("CARGO_MANIFEST_DIR")).join("../../test/packages/message-composer");
    let path = Path::new(env!("CARGO_TARGET_TMPDIR")).join("standalone-composer");
    std::fs::create_dir_all(path.join("Sources/Screen")).unwrap();
    for rel in ["Package.bloom", "Sources/Screen/Screen.bloom"] {
        std::fs::copy(fixture.join(rel), path.join(rel)).unwrap();
    }
    let program = bloom_native::load(&path).unwrap_or_else(|p| panic!("{}", p[0].message));
    for target in [bloom_native::Target::KotlinCompose, bloom_native::Target::SwiftUI] {
        let files = bloom_native::emit(&program, target).unwrap_or_else(|p| panic!("{p:?}"));
        let src = files.iter().map(|f| f.text.as_str()).collect::<String>();
        assert_eq!(src.matches("PortableComposer(").count(), 4, "{src}");
        for value in ["\"pill\"", "\"chat\"", "maxLines", "onSubmit", "grow"] {
            assert!(src.contains(value), "{value} missing in {src}");
        }
        let separator = if matches!(target, bloom_native::Target::KotlinCompose) { " = " } else { ": " };
        for option in ["true", "false", "grow"] {
            assert!(src.contains(&format!("expandOnFocus{separator}{option}")), "{src}");
        }
        assert!(!src.contains("ComposerLayout."), "a string layout was emitted as a Kotlin enum");
    }
}

/// One bar, one geometry (`ComposerBar.bloom`): every circular control of the composer takes the
/// bar's single `edge`, which is the control's size inside the field's capsule (`pill`) or the disc
/// outside it (`chat`), and the disc is the control plus the capsule's inset on both sides.
#[test]
fn every_circular_control_of_a_bar_has_the_bars_one_edge() {
    let root = Path::new(env!("CARGO_MANIFEST_DIR")).join("runtime/android/so/oxy/bloom/ui");
    let view = std::fs::read_to_string(root.join("PortableComposer.generated.kt")).unwrap();
    let bar = std::fs::read_to_string(root.join("ComposerBar.generated.kt")).unwrap();
    let circles = view.matches("shape = ButtonShape.circle").count();
    assert_eq!(circles, 3, "the stop, the microphone and the send: {view}");
    assert_eq!(view.matches("bloomFrame(width = edge, height = edge)").count(), circles, "{view}");
    // Which edge each layout hands its action: inside the capsule the control, outside it the disc.
    assert_eq!(view.matches(", controlEdge, onSubmit").count(), 3, "{view}");
    assert_eq!(view.matches(", outerDiscEdge, onSubmit").count(), 1, "{view}");
    assert!(view.contains("bloomFrame(minHeight = outerDiscEdge)"), "the capsule is as high as the disc");
    assert!(bar.contains("val outerDiscSize = Math.addExact(controlSize, Math.multiplyExact(2L, capsuleInset))"), "{bar}");
    assert!(bar.contains("val outerDiscEdge: Double = (outerDiscSize).toDouble()"), "{bar}");
}

#[test]
fn chat_composer_is_the_same_compiled_composer_with_its_own_option_names() {
    let path = Path::new(env!("CARGO_TARGET_TMPDIR")).join("standalone-chat-composer");
    std::fs::create_dir_all(path.join("Sources/Screen")).unwrap();
    std::fs::write(
        path.join("Package.bloom"),
        "let package = Package(name: \"Chat\", platforms: [.android(26)], targets: [.module(\"Screen\")])\n",
    )
    .unwrap();
    std::fs::write(
        path.join("Sources/Screen/Screen.bloom"),
        "public struct Ask: View {
  @State private var draft = \"\"
  func send(_ text: String) { draft = \"\" }
  func dictate() {}
  public var body: some View {
    ChatComposer($draft, { onSend: send, onMicPress: dictate, maxLines: 3 })
  }
}
",
    )
    .unwrap();
    let program = bloom_native::load(&path).unwrap_or_else(|p| panic!("{}", p[0].message));
    let files = bloom_native::emit(&program, bloom_native::Target::KotlinCompose).unwrap_or_else(|p| panic!("{p:?}"));
    let src = files.iter().map(|f| f.text.as_str()).collect::<String>();
    assert!(src.contains("PortableComposer(draft = Binding({ draft }, { draft = it }), layout = \"chat\""), "{src}");
    assert!(src.contains("onSubmit = ::send") && src.contains("onMicrophone = ::dictate"), "{src}");
    assert!(src.contains("maxLines = 3L"), "{src}");
}

//! BloomUI's call (`ui/Sources/CallUI`) drawn on the DOM with no B0960. `CallScreen` takes the callee's own look (an avatar view of
//! the app's in place of `Avatar`, a colour that seeds the stage), the call's sound beside the loudspeaker, and a control that is drawn
//! but not usable now stays in its place as Bloom's disabled Button. All in flow: no offset, margin, absolute box or stacking order.

use std::path::{Path, PathBuf};
use std::sync::LazyLock;

use bloom_lang::{Options, compile};

const UI: &str = concat!(env!("CARGO_MANIFEST_DIR"), "/../../../ui/Sources");

/// Both tests compile CallScreen.bloom in parallel. Copy the module once before either test reads it.
static CALL_UI: LazyLock<PathBuf> = LazyLock::new(|| {
    let root = bloom_test_dir::run_dir(env!("CARGO_TARGET_TMPDIR")).join("dom-call-ui");
    let to = root.join("Sources").join("CallUI");
    std::fs::create_dir_all(&to).unwrap();
    std::fs::write(
        root.join("Package.bloom"),
        "let package = Package(\n  name: \"Bench\",\n  platforms: [.web],\n  targets: [.module(\"CallUI\")]\n)\n",
    )
    .unwrap();
    for file in std::fs::read_dir(Path::new(UI).join("CallUI")).unwrap() {
        let file = file.unwrap().path();
        std::fs::copy(&file, to.join(file.file_name().unwrap())).unwrap();
    }
    to
});

/// One file of the module compiled for the web, on a thread with a main thread's stack (the checker recurses deep on a long file).
fn compiled(file: &str) -> bloom_lang::Output {
    let path = CALL_UI.join(file);
    let source = std::fs::read_to_string(&path).unwrap();
    let options = Options { platform: Some(bloom_lang::Platform::Web), ..Options::default() };
    std::thread::Builder::new()
        .stack_size(16 * 1024 * 1024)
        .spawn(move || compile(&source, &path.to_string_lossy(), &options))
        .unwrap()
        .join()
        .unwrap()
}

fn in_flow(file: &str, out: &bloom_lang::Output) {
    assert!(out.diagnostics.is_empty(), "{file}: {:#?}", out.diagnostics);
    for out_of_flow in ["m$offset", "m$position", "m$zIndex", "m$margin"] {
        assert!(!out.code.contains(out_of_flow), "{file} {out_of_flow}: {}", out.code);
    }
}

#[test]
fn the_call_screen_wears_the_callees_avatar_view_and_colour() {
    let out = compiled("CallScreen.bloom");
    in_flow("CallScreen.bloom", &out);
    let screen = &out.code[out.code.find("export function CallScreen(").expect(&out.code)..];
    // The app's own avatar view in the avatar's place, else Bloom's `Avatar`.
    assert!(screen.contains("\"call-screen-avatar-view\""), "{}", out.code);
    assert!(screen.contains("Avatar("), "{}", out.code);
    // The backdrop is the first layer of the stage's stack, over its paint and under the caller: no touch, out of the accessibility tree.
    let backdrop = screen.find("\"call-screen-backdrop\"").expect(&out.code);
    let caller = screen.find("\"call-screen-name\"").or(screen.find("CallIdentity(")).expect(&out.code);
    assert!(backdrop < caller, "{}", out.code);
    assert!(screen.contains("ZStack("), "{}", out.code);
    assert!(screen.contains("m$allowsHitTesting("), "{}", out.code);
    assert!(screen.contains("m$accessibilityHidden("), "{}", out.code);
    // The callee's colour seeds the stage's roles, under its dark scope.
    assert!(screen.contains("m$seed("), "{}", out.code);
    assert!(screen.contains("m$colorScope("), "{}", out.code);
}

#[test]
fn the_controls_row_draws_the_calls_sound_and_keeps_a_disabled_control_in_its_place() {
    let out = compiled("CallScreen.bloom");
    in_flow("CallScreen.bloom", &out);
    let row = &out.code[out.code.find("export function CallControlsRow(").expect(&out.code)..];
    let mute = row.find("\"call-control-mute\"").expect(&out.code);
    let speaker = row.find("\"call-control-speaker\"").expect(&out.code);
    let sound = row.find("\"call-control-sound\"").expect(&out.code);
    let end = row.find("\"call-control-end\"").expect(&out.code);
    assert!(mute < speaker && speaker < sound && sound < end, "{}", out.code);
    // Each control hands its disabled state to Bloom's Button rather than leaving the row.
    for state in ["muteDisabled", "speakerDisabled", "outputMuteDisabled", "endDisabled"] {
        assert!(row.contains(state), "{state}: {}", out.code);
    }
    let parts = compiled("CallParts.bloom");
    in_flow("CallParts.bloom", &parts);
    let control = &parts.code[parts.code.find("function CallControl(").expect(&parts.code)..];
    assert_eq!(control.matches("m$disabled(").count(), 3, "{}", parts.code);
}

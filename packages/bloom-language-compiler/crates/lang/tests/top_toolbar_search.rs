use bloom_lang::{Options, Platform, Renderer, compile};
use std::{fs, path::Path};

#[test]
fn inline_search_and_the_optional_leading_control_reach_both_web_hosts() {
    let fixture = Path::new(env!("CARGO_MANIFEST_DIR"))
        .join("../native/tests/top-toolbar-search/Sources/Screen/Find.bloom");
    let source = fs::read_to_string(&fixture).unwrap();
    for renderer in [Renderer::React, Renderer::Dom] {
        let opts = Options { renderer, platform: Some(Platform::Web), ..Options::default() };
        let compiled = compile(&source, &fixture.to_string_lossy(), &opts);
        assert!(compiled.diagnostics.is_empty(), "{:?}", compiled.diagnostics);
        for name in ["Search(", "toolbarLeading", "search", "collapsible", "Find"] {
            assert!(compiled.code.contains(name), "missing {name}: {}", compiled.code);
        }
    }
}

#[test]
fn a_bound_bottom_bar_uses_its_own_action_slot_for_each_destination() {
    let fixture = Path::new(env!("CARGO_MANIFEST_DIR"))
        .join("tests/fixtures/chrome/fab/Sources/Screen/ContextBar.bloom");
    let source = fs::read_to_string(&fixture).unwrap();
    for renderer in [Renderer::React, Renderer::Dom] {
        let opts = Options { renderer, platform: Some(Platform::Web), ..Options::default() };
        let compiled = compile(&source, &fixture.to_string_lossy(), &opts);
        assert!(compiled.diagnostics.is_empty(), "{:?}", compiled.diagnostics);
        for node in ["BottomBar(", "selection", "action", "Create", "Mark read", "markRead()", "create()"] {
            assert!(compiled.code.contains(node), "missing {node}: {}", compiled.code);
        }
        assert_eq!(compiled.code.matches("BottomBar(").count(), 1);
    }
}

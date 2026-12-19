//! BloomUI's `CategoryBar` and a screen action shown only while its panel is alone (`ScreenPrimaryAction(…, visibility: .alone)`), on
//! the Kotlin backend: one source with the web's. The strip is Bloom's `ChipRow` as a named tablist whose items are tabs, each selected
//! or not, the strip's one stop focusable, the arrows choosing; the panel's foot hides an action shown only while alone from `lg`.

mod scratch;

fn kotlin() -> Vec<String> {
    let ui = scratch::fixture("../../../../ui");
    let program = bloom_native::load(&ui).unwrap_or_else(|p| panic!("{}", p[0].message));
    let (files, _problems) = bloom_native::kotlin::emit_all(&program);
    files.into_iter().map(|f| f.text).collect()
}

fn function<'a>(files: &'a [String], name: &str) -> &'a str {
    let head = format!("fun {name}(");
    let text = files
        .iter()
        .find(|text| text.contains(&head))
        .unwrap_or_else(|| panic!("no {name} among {} files", files.len()));
    let start = text.find(&head).expect("head");
    let end = text[start..].find("\n}\n").map_or(text.len(), |e| start + e);
    &text[start..end]
}

#[test]
fn the_category_bar_is_a_named_tablist_of_tabs_on_chip_row() {
    let files = kotlin();
    let bar = function(&files, "CategoryBar");
    assert!(bar.contains("ChipRow(spacing = spacing, ringInset = Space.none"), "{bar}");
    assert!(bar.contains(".bloomLabel(label, group = true).bloomRole(AccessibilityRole.tablist)"), "{bar}");
    assert!(bar.contains(".bloomRole(AccessibilityRole.tab)"), "{bar}");
    assert!(bar.contains(".bloomAccessibilityState(selected = item.key == selection.value)"), "{bar}");
    // The strip's one stop: only the chosen item (the first while none is) is focusable, and the arrows choose.
    assert!(bar.contains(".bloomFocusable(item.key == stop)"), "{bar}");
    assert!(bar.contains("val stop = categoryBarStop(items, selection.value)"), "{bar}");
    assert!(bar.contains("MoveCommandDirection.left") && bar.contains("MoveCommandDirection.right"), "{bar}");
    assert!(bar.contains("selection.set(item.key)"), "{bar}");
}

#[test]
fn a_screen_action_shown_only_while_alone_is_hidden_at_the_foot_from_lg() {
    let files = kotlin();
    let row = function(&files, "ShellActionRow");
    assert!(row.contains("shellActionWindows(from, action.alone)"), "{row}");
    // Below lg only (a shell with no bar): hidden from 1024.
    assert!(row.contains("ShellActionWindows.belowLg"), "{row}");
    assert!(row.contains(".bloomHidden(if (Environment.windowWidthDp >= 1024) true else (false))"), "{row}");
    // From md and below lg (a compact shell whose bar is drawn below md).
    assert!(
        row.contains(
            ".bloomHidden(if (Environment.windowWidthDp >= 1024) true else (if (Environment.windowWidthDp >= 768) false else (true)))"
        ),
        "{row}"
    );
    // The foot draws no row at all when the action has no window left (`never`).
    let main = function(&files, "ShellMain");
    assert!(main.contains("ShellActionWindows.never"), "{main}");
}

#[test]
fn a_shell_of_the_screen_alone_draws_the_main_panels_foot_for_a_screens_action() {
    let files = kotlin();
    let shell = function(&files, "AppShell");
    // The bare branch (no sidebar, no context, not framed) asks whether there is a foot to draw (`shellDrawsBareFoot`: a screen's
    // action or the shell's footer), and draws the screen in ShellMain with the slot's action, as every other shape does.
    assert!(shell.contains("shellDrawsBareFoot(slot.current()"), "{shell}");
    let bare =
        &shell[shell.find("if (bareFoot())").unwrap_or_else(|| panic!("no bare foot branch: {shell}"))..];
    let branch = &bare[..bare.find("} else {").expect("the bare screen after it")];
    assert!(branch.contains("ShellMain(screen, footer, footerBar, slot.current()"), "{branch}");
}

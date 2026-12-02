//! A border along one side takes its width in layout on Kotlin, as Yoga gives `borderBottomWidth`
//! room inside the view: Mention's trend rows, each over a 0.5 rule, sat 1.3 px a row higher than
//! React Native's on the Pixel 8a (the fifth row 9 px).

use std::path::Path;

fn modifiers() -> String {
    std::fs::read_to_string(
        Path::new(env!("CARGO_MANIFEST_DIR")).join("runtime/android/so/oxy/bloom/ui/Modifiers.kt"),
    )
    .unwrap()
}

/// The text of `<signature>` up to the next top-level `}`.
fn function<'a>(text: &'a str, signature: &str) -> &'a str {
    let start = text.find(signature).unwrap_or_else(|| panic!("no `{signature}`"));
    let rest = &text[start..];
    &rest[..rest.find("\n}\n").map_or(rest.len(), |i| i + 2)]
}

#[test]
fn a_border_along_one_side_takes_its_width() {
    let text = modifiers();
    let border = function(&text, "fun Modifier.bloomBorder(");
    // After the line is drawn, so the line sits on the view's outer edge and the room is inside it.
    assert!(border.contains("  }.then(edgeRoom(edge, width))\n}"), "{border}");
    let room = function(&text, "private fun edgeRoom(");
    assert!(room.contains("if (width == Dp.Hairline || width <= 0.dp) return Modifier"), "{room}");
    // On the pixel grid, as Yoga rounds it with the paddings around it.
    assert!(room.contains("BorderEdge.bottom -> Modifier.gridPadding(0.dp, 0.dp, 0.dp, width)"), "{room}");
    assert!(room.contains("BorderEdge.top -> Modifier.gridPadding(0.dp, width, 0.dp, 0.dp)"), "{room}");
    assert!(room.contains("BorderEdge.leading -> Modifier.gridPadding(width, 0.dp, 0.dp, 0.dp)"), "{room}");
    assert!(room.contains("BorderEdge.trailing -> Modifier.gridPadding(0.dp, 0.dp, width, 0.dp)"), "{room}");
    assert!(room.contains("BorderEdge.left -> Modifier.absolutePadding(left = width)"), "{room}");
    assert!(room.contains("BorderEdge.right -> Modifier.absolutePadding(right = width)"), "{room}");
}

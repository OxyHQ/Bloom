use crate::compile;

const IMPORTS: &str =
    "import { HStack, Icon, Image, Text, VStack, view, defineTokens, regular, TopToolbar, Menu, Item } from '@oxy.so/bloom-language';
import { GlyphMetaMorehorizontalpano } from '@oxy.so/bloom/icons/GlyphMetaMorehorizontalpano';
";

fn compiled(body: &str) -> crate::Output {
    compile(&format!("{IMPORTS}{body}"), "row.tsx")
}

#[test]
fn a_static_chain_inside_a_function_is_hoisted_to_module_scope() {
    let output =
        compiled("export function Hello() {\n  return HStack(Text('x').font('body')).padding('md');\n}\n");
    assert!(output.changed && output.diagnostics.is_empty());
    assert_eq!(output.hoisted, 1);
    let code = output.code;
    assert!(
        code.contains("const _bloomStatic0 = HStack(Text(\"x\").font(\"body\")).padding(\"md\");"),
        "{code}"
    );
    assert!(code.contains("return _bloomStatic0;"), "{code}");
    assert!(output.map.is_some());
}

#[test]
fn a_node_imported_from_its_family_entry_is_a_language_view() {
    let source = "import { HStack, Text } from '@oxy.so/bloom-language';\nimport { Rating } from '@oxy.so/bloom-language/rating';\nexport function Stars() {\n  return HStack(Text('x'), Rating(4)).padding('md');\n}\n";
    let output = compile(source, "row.tsx");
    assert!(
        output.changed && output.diagnostics.is_empty(),
        "{:?}",
        output.diagnostics.first().map(|d| &d.message)
    );
    assert!(
        output.code.contains("const _bloomStatic0 = HStack(Text(\"x\"), Rating(4)).padding(\"md\");"),
        "{}",
        output.code
    );
    let unknown = compile(&source.replace("/rating'", "/not-an-entry'"), "row.tsx");
    assert!(!unknown.code.contains("_bloomStatic0 = HStack(Text(\"x\"), Rating(4))"), "{}", unknown.code);
}

#[test]
fn module_scope_chains_already_run_once_and_are_left_alone() {
    let output = compiled("export const Row = HStack(Text('x'));\n");
    assert!(!output.changed);
}

#[test]
fn a_dynamic_chain_keeps_its_runtime_parts_and_hoists_its_static_ones() {
    let output = compiled(
        "export function Row(label) {\n  return VStack(Text(label), Icon(GlyphMetaMorehorizontalpano).size('md')).spacing('sm');\n}\n",
    );
    let code = output.code;
    assert!(code.contains("const _bloomStatic0 = Icon(GlyphMetaMorehorizontalpano).size(\"md\");"), "{code}");
    assert!(code.contains("return VStack(Text(label), _bloomStatic0).spacing(\"sm\");"), "{code}");
}

#[test]
fn a_static_prefix_of_a_dynamic_chain_is_hoisted() {
    let code =
        compiled("export function Row(gap) {\n  return HStack(Text('a')).padding('md').spacing(gap);\n}\n")
            .code;
    assert!(code.contains("const _bloomStatic0 = HStack(Text(\"a\")).padding(\"md\");"), "{code}");
    assert!(code.contains("return _bloomStatic0.spacing(gap);"), "{code}");
}

#[test]
fn a_frozen_token_table_is_static_and_the_hoist_follows_its_declaration() {
    let source = "export function Menu() {\n  return Icon(GlyphMetaMorehorizontalpano).size(row.iconSize.menu);\n}\nconst row = defineTokens({ iconSize: { menu: 18 } });\n";
    let code = compiled(source).code;
    let table = code.find("const row = defineTokens").unwrap();
    let hoist = code
        .find("const _bloomStatic0 = Icon(GlyphMetaMorehorizontalpano).size(row.iconSize.menu);")
        .expect(&code);
    assert!(hoist > table, "declared after the table it reads:\n{code}");
}

#[test]
fn an_app_colour_is_a_static_token_where_a_role_goes() {
    let source = "const brand = defineTokens({ color: { blue: '#1877f2' } });\nexport function Row() {\n  return HStack(Text('a')).background(brand.color.blue).foreground(brand.color.blue);\n}\n";
    let output = compiled(source);
    assert!(output.diagnostics.is_empty(), "{:?}", output.diagnostics.first().map(|d| &d.message));
    assert!(
        output.code.contains(
            "const _bloomStatic0 = HStack(Text(\"a\")).background(brand.color.blue).foreground(brand.color.blue);"
        ),
        "{}",
        output.code
    );
}

#[test]
fn a_local_that_shadows_an_import_is_not_the_import() {
    let code = compiled("export function Row(Text) {\n  return Text('x').font('body');\n}\n").code;
    assert!(!code.contains("_bloomStatic"), "{code}");
}

#[test]
fn a_mutable_or_later_value_is_never_hoisted() {
    // Only the static prefix moves; the modifier reading a `let` stays where it runs.
    let code =
        compiled("let size = 'md';\nexport function Row() {\n  return Text('x').font(size);\n}\n").code;
    assert!(
        code.contains("const _bloomStatic0 = Text(\"x\");")
            && code.contains("return _bloomStatic0.font(size);"),
        "{code}"
    );
    let code =
        compiled("const style = { a: 1 };\nexport function Row() {\n  return Text('x').label(style.a);\n}\n")
            .code;
    assert!(
        code.contains("return _bloomStatic0.label(style.a);"),
        "a plain object can change after module init:\n{code}"
    );
}

#[test]
fn view_bodies_opt_in_to_the_react_compiler() {
    let source = "export const Name = view((props) => Text(props.name).font('body'));
function PostRow(props) {
  return Text(props.title);
}
export const PostRowView = view(PostRow);
export function helper(text) {
  return Text(text);
}
";
    let code = compiled(source).code;
    assert!(
        code.contains(
            "view((props) => {\n\t\"use memo\";\n\treturn () => Text(props.name).font(\"body\");\n})"
        ),
        "{code}"
    );
    assert!(code.contains("function PostRow(props) {\n\t\"use memo\";"), "{code}");
    assert!(code.contains("function helper(text) {\n\treturn"), "not a view body:\n{code}");
}

#[test]
fn a_wrong_token_is_a_readable_error() {
    let output = compiled("export function Hello() {\n  return HStack(Text('x')).padding('mdd');\n}\n");
    assert!(!output.changed);
    let [diagnostic] = output.diagnostics.as_slice() else { panic!("one diagnostic") };
    assert_eq!((diagnostic.line, diagnostic.column), (4, 36));
    assert!(
        diagnostic
            .rendered
            .starts_with("error[bloom]: Unknown padding token 'mdd' for .padding()\n --> row.tsx:4:36"),
        "{}",
        diagnostic.rendered
    );
    assert!(diagnostic.rendered.contains("= help: did you mean 'md'?"), "{}", diagnostic.rendered);
}

#[test]
fn a_wrong_modifier_names_the_valid_ones() {
    let output = compiled("export const x = () => Text('x').fnt('body');\n");
    let diagnostic = &output.diagnostics[0];
    assert_eq!(diagnostic.message, "Text has no modifier .fnt()");
    assert!(diagnostic.help.as_deref().unwrap().starts_with("did you mean 'font'? Text modifiers: padding,"));
}

#[test]
fn image_options_are_checked_against_the_spec() {
    let valid = compiled(
        "export const x = (src) => Image(src).contentFit('contain').tint('primary').crossFade('fast');\n",
    );
    assert!(valid.diagnostics.is_empty());
    let fit = compiled("export const x = (src) => Image(src).contentFit('stretch');\n");
    assert_eq!(fit.diagnostics[0].message, "Unknown contentFit token 'stretch' for .contentFit()");
    let tint = compiled("export const x = (src) => Image(src).tint('neutral');\n");
    assert_eq!(tint.diagnostics[0].message, "Unknown colorRole token 'neutral' for .tint()");
    let size = compiled("export const x = (src) => Image(src).size('lg');\n");
    assert_eq!(size.diagnostics[0].message, "Image has no modifier .size()");
}

#[test]
fn a_modifier_from_another_node_is_rejected() {
    let output = compiled("export const x = () => HStack().lines(2);\n");
    assert_eq!(output.diagnostics[0].message, "HStack has no modifier .lines()");
}

#[test]
fn per_node_scales_and_glass_are_checked() {
    let output = compiled("export const x = () => Icon(GlyphMetaMorehorizontalpano).size('huge');\n");
    assert_eq!(output.diagnostics[0].message, "Unknown iconSize token 'huge' for .size()");
    let output = compiled("export const x = () => HStack().glass(regular.tint('primary', 'loud'));\n");
    assert_eq!(output.diagnostics[0].message, "Unknown glassOpacity token 'loud' for .tint()");
    let output = compiled("export const x = () => HStack().glass(regular.tint('primary', 'subtle'));\n");
    assert!(output.diagnostics.is_empty() && output.hoisted == 1);
}

#[test]
fn frame_keys_and_values_are_checked() {
    let output = compiled("export const x = () => HStack().frame({ hieght: 'md' });\n");
    assert_eq!(output.diagnostics[0].message, ".frame() has no 'hieght'");
    let output = compiled("export const x = () => HStack().frame({ height: 'mdd' });\n");
    assert_eq!(output.diagnostics[0].message, "Unknown length token 'mdd' for .frame()");
    let output = compiled("export const x = () => HStack().frame({ width: 'full', maxWidth: '1/2' });\n");
    assert!(output.diagnostics.is_empty());
}

#[test]
fn an_avatar_takes_a_diameter_past_its_rungs() {
    // The kit's Avatar took any number: an application's 64 logo, a group's 56, written out.
    let names = "Avatar, AvatarGroup, VStack";
    let output = compiled_with(
        names,
        "export const x = (f, m) => VStack(Avatar(f).size(64), AvatarGroup(m).size(56));\n",
    );
    assert!(output.diagnostics.is_empty(), "{:?}", output.diagnostics);
    let output = compiled_with(names, "export const x = (f) => Avatar(f).size('xxl');\n");
    assert_eq!(output.diagnostics[0].message, "Unknown avatarSize token 'xxl' for .size()");
    // Another node's size written out is still its token.
    let output = compiled("export const x = () => Icon(GlyphMetaMorehorizontalpano).size(64);\n");
    assert_eq!(output.diagnostics[0].message, ".size() takes iconSize tokens, not the number 64");
}

#[test]
fn placement_keys_and_tokens_are_checked() {
    let output = compiled("export const x = () => HStack().position({ top: 'none', trailing: '-sm' });\n");
    assert!(output.diagnostics.is_empty());
    // A physical side is a placement key too (`right-0`, as NativeWind writes it).
    let output = compiled("export const x = () => HStack().position({ right: 'sm', left: 'none' });\n");
    assert!(output.diagnostics.is_empty(), "{:?}", output.diagnostics);
    let output = compiled("export const x = () => HStack().position({ rihgt: 'sm' });\n");
    assert_eq!(output.diagnostics[0].message, ".position() has no 'rihgt'");
    let output = compiled("export const x = () => HStack().offset({ x: '2xs', y: 'big' });\n");
    assert_eq!(output.diagnostics[0].message, "Unknown padding token 'big' for .offset()");
    // A level written out is a token; points are a stacking order computed at render.
    let output = compiled("export const x = () => HStack().zIndex(10);\n");
    assert_eq!(output.diagnostics[0].message, ".zIndex() takes zIndex tokens, not the number 10");
    let output = compiled("export const x = () => HStack().zIndex('top');\n");
    assert_eq!(output.diagnostics[0].message, "Unknown zIndex token 'top' for .zIndex()");
    let output = compiled("export const x = () => HStack().justify('middle');\n");
    assert_eq!(output.diagnostics[0].message, "Unknown justify token 'middle' for .justify()");
    let output = compiled("export const x = () => Text('a').justify('center');\n");
    assert_eq!(output.diagnostics[0].message, "Text has no modifier .justify()");
    // Hit testing is a boolean, or what alone takes touches: the content or the view.
    let output = compiled(
        "export const x = () => HStack().allowsHitTesting(false).when('md', (v) => v.allowsHitTesting('children'));\n",
    );
    assert!(output.diagnostics.is_empty(), "{:?}", output.diagnostics);
    let output = compiled("export const x = () => HStack().allowsHitTesting('box-none');\n");
    assert_eq!(output.diagnostics[0].message, "Unknown hitTesting token 'box-none' for .allowsHitTesting()");
}

#[test]
fn elevation_rings_and_overlays_are_checked() {
    let ok = compiled(
        "export const x = () => HStack().shadow('m').ring('primary', 'thick', '2xs').overlay(Text('x'), 'top-trailing').background(Text('y'), 'bottom');\n",
    );
    assert!(ok.diagnostics.is_empty());
    let output = compiled("export const x = () => HStack().shadow('lg');\n");
    assert_eq!(output.diagnostics[0].message, "Unknown shadow token 'lg' for .shadow()");
    let output = compiled("export const x = () => HStack().ring('none');\n");
    assert!(output.diagnostics.is_empty());
    let output = compiled("export const x = () => HStack().overlay(Text('x'), 'top-right');\n");
    assert_eq!(output.diagnostics[0].message, "Unknown overlayAlignment token 'top-right' for .overlay()");
}

#[test]
fn mentions_host_props_text_shadow_and_inline_insets_are_checked() {
    let ok = compiled(
        "export const x = (f) => VStack(Text('a').textShadow('0 1px 3px rgb(0 0 0 / 0.8)').position({ horizontal: 'none' })).onPress(f).onLongPress(f, '500').accessibilityElement(false).focusable(false).collapsable(false).sticky().position({ vertical: 'sm' });\n",
    );
    assert!(ok.diagnostics.is_empty(), "{:?}", ok.diagnostics);
    let ok =
        compiled_with("TextField", "export const x = (v) => TextField(v, 'Link').textContentType('URL');\n");
    assert!(ok.diagnostics.is_empty(), "{:?}", ok.diagnostics);
    let output = compiled("export const x = () => Text('a').textShadow('0 1px 3px rgb(0 0 0 / 0.5)');\n");
    assert_eq!(
        output.diagnostics[0].message,
        "Unknown textShadow token '0 1px 3px rgb(0 0 0 / 0.5)' for .textShadow()"
    );
    let output = compiled("export const x = () => HStack().textShadow('0 1px 3px rgb(0 0 0 / 0.8)');\n");
    assert_eq!(output.diagnostics[0].message, "HStack has no modifier .textShadow()");
    let output = compiled("export const x = () => HStack().sticky('leading');\n");
    assert_eq!(output.diagnostics[0].message, "Unknown stickyEdge token 'leading' for .sticky()");
    let output = compiled("export const x = (f) => HStack().onLongPress(f, '600');\n");
    assert_eq!(output.diagnostics[0].message, "Unknown duration token '600' for .onLongPress()");
    let output =
        compiled_with("TextField", "export const x = (v) => TextField(v, 'Link').textContentType('url');\n");
    assert_eq!(output.diagnostics[0].message, "Unknown textContentType token 'url' for .textContentType()");
}

#[test]
fn a_keyboard_region_is_checked_against_the_spec() {
    let ok = compiled(
        "export const x = (header) => VStack(VStack(Text('a')).grow(), HStack(Text('b')).avoidsKeyboard('height', header)).flex('1').avoidsKeyboard('padding');\n",
    );
    assert!(ok.diagnostics.is_empty(), "{:?}", ok.diagnostics);
    let output = compiled("export const x = () => VStack().avoidsKeyboard('resize');\n");
    assert_eq!(
        output.diagnostics[0].message,
        "Unknown keyboardBehavior token 'resize' for .avoidsKeyboard()"
    );
    let output = compiled("export const x = () => VStack().avoidsKeyboard('padding', 'tall');\n");
    assert_eq!(output.diagnostics[0].message, "Unknown padding token 'tall' for .avoidsKeyboard()");
    let output = compiled("export const x = () => VStack().avoidsKeyboard('padding', 44);\n");
    assert_eq!(output.diagnostics[0].message, ".avoidsKeyboard() takes padding tokens, not the number 44");
    // A region is a stack's: a text is no region.
    let output = compiled("export const x = () => Text('a').avoidsKeyboard('padding');\n");
    assert_eq!(output.diagnostics[0].message, "Text has no modifier .avoidsKeyboard()");
}

#[test]
fn bloom_component_props_mention_writes_are_checked() {
    let names = "Dialog, Avatar, AvatarGroup, Search, ScrollView, Text";
    let ok = compiled_with(
        names,
        "export const x = (c, m, s, f) => ScrollView(Dialog(Text('a')).presentAt('bottom').detached().panelFrame({ maxWidth: '540' }).padding('none').control(c), Avatar(f).size('lg').cornerRadius('md'), AvatarGroup(m).ringColor('background').variant('small').itemAction((item) => Text('Follow')), Search(s).editable(false)).stickyIndices([0]);\n",
    );
    assert!(ok.diagnostics.is_empty(), "{:?}", ok.diagnostics);
    let output = compiled_with(names, "export const x = (m) => AvatarGroup(m).ringColor('backdrop');\n");
    assert_eq!(output.diagnostics[0].message, "Unknown color token 'backdrop' for .ringColor()");
    let output = compiled_with(names, "export const x = (f) => Avatar(f).cornerRadius('concentric');\n");
    assert_eq!(output.diagnostics[0].message, "Unknown cornerRadius token 'concentric' for .cornerRadius()");
    let output =
        compiled_with(names, "export const x = () => Dialog(Text('a')).panelFrame({ maxWidth: '541' });\n");
    assert_eq!(output.diagnostics[0].message, "Unknown length token '541' for .panelFrame()");
    let output = compiled_with(names, "export const x = (f) => Text('a').cornerRadius('md');\n");
    assert_eq!(output.diagnostics[0].message, "Text has no modifier .cornerRadius()");
}

#[test]
fn the_tokens_and_tints_mention_writes_are_checked() {
    let names = "SpinnerIcon, Text, VStack, defineTokens";
    let ok = compiled_with(
        names,
        "const APP = defineTokens({ color: { onVideo: '#FFFFFF' } });\nexport const x = () => VStack(Text('spam').font('system-mono'), SpinnerIcon().size('2xl').tint(APP.color.onVideo)).background('primary/5').border('primary/25', 'thin').opacity('25').frame({ width: '120', height: '120' });\n",
    );
    assert!(ok.diagnostics.is_empty(), "{:?}", ok.diagnostics);
    let output = compiled_with(names, "export const x = () => VStack().opacity('15');\n");
    assert_eq!(output.diagnostics[0].message, "Unknown opacity token '15' for .opacity()");
    let output = compiled_with(names, "export const x = () => Text('a').font('monospace');\n");
    assert_eq!(output.diagnostics[0].message, "Unknown font token 'monospace' for .font()");
}

#[test]
fn the_small_modifiers_and_numeric_tokens_are_checked() {
    let ok = compiled(
        "export const x = () => VStack(Text('1').monospacedDigit().wordBreak('all')).corner('3xl', 'top').corner('sm', 'bottom-trailing').basis('none').scale('105').allowsHitTesting(false).accessibilityOnly().zIndex('50').shadow('0 1px 3px 0 rgb(0 0 0 / 0.1), 0 1px 2px -1px rgb(0 0 0 / 0.1)').ring('primary', '3').frame({ width: 'fit' }).listMarker('disc');\n",
    );
    assert!(ok.diagnostics.is_empty(), "{:?}", ok.diagnostics);
    // A physical corner is a corner side too (`rounded-tl-lg`).
    let output = compiled("export const x = () => HStack().corner('lg', 'top-left');\n");
    assert!(output.diagnostics.is_empty(), "{:?}", output.diagnostics);
    let output = compiled("export const x = () => HStack().corner('lg', 'top-lft');\n");
    assert_eq!(output.diagnostics[0].message, "Unknown cornerSide token 'top-lft' for .corner()");
    let output = compiled("export const x = () => HStack().scale('1.05');\n");
    assert_eq!(output.diagnostics[0].message, "Unknown scale token '1.05' for .scale()");
    let output = compiled("export const x = () => HStack().shadow('0 1px 3px 0 rgb(0 0 0 / 0.2)');\n");
    assert_eq!(
        output.diagnostics[0].message,
        "Unknown shadow token '0 1px 3px 0 rgb(0 0 0 / 0.2)' for .shadow()"
    );
    // The leftovers apps write in two or more places are numeric tokens; a level no app uses is not.
    let ok = compiled(
        "export const x = () => HStack().zIndex('60').border('border', '4').opacity('45').rotation('45');\n",
    );
    assert!(ok.diagnostics.is_empty(), "{:?}", ok.diagnostics);
    let output = compiled("export const x = () => HStack().zIndex('61');\n");
    assert_eq!(output.diagnostics[0].message, "Unknown zIndex token '61' for .zIndex()");
    let output = compiled("export const x = () => HStack().monospacedDigit();\n");
    assert_eq!(output.diagnostics[0].message, "HStack has no modifier .monospacedDigit()");
    let output = compiled("export const x = () => Text('a').wordBreak('anywhere');\n");
    assert_eq!(output.diagnostics[0].message, "Unknown wordBreak token 'anywhere' for .wordBreak()");
    let output = compiled("export const x = () => Text('a').listMarker('disc');\n");
    assert_eq!(output.diagnostics[0].message, "Text has no modifier .listMarker()");
}

#[test]
fn geometry_takes_points_computed_at_render_and_never_a_number_written_out() {
    // A frame's lengths, a pinned view's edges and its stacking order take points the view computes.
    let ok = compiled(
        "export function Cell({ size, top, order }) {\n  return VStack(Text('a')).frame({ width: size, height: size, maxWidth: 'full' }).position({ top: top + 8, right: 'lg' }).zIndex(order);\n}\n",
    );
    assert!(ok.diagnostics.is_empty(), "{:?}", ok.diagnostics);
    // A number written out is a token.
    let output = compiled("export const x = () => VStack().frame({ width: 44 });\n");
    assert_eq!(output.diagnostics[0].message, ".frame() takes length tokens, not the number 44");
    let output = compiled("export const x = () => VStack().position({ top: -8 });\n");
    assert_eq!(output.diagnostics[0].message, ".position() takes edgeDistance tokens, not the number -8");
    let output = compiled("export const x = () => VStack().zIndex(2);\n");
    assert_eq!(output.diagnostics[0].message, ".zIndex() takes zIndex tokens, not the number 2");
    // Spacing, type and colour stay tokens: a number is never theirs.
    assert_eq!(
        output.diagnostics[0].help.as_deref(),
        Some("a number written out is a token ('2'); points are a value the view computes as it renders")
    );
    // A padding takes points too: a row's indent times its depth, a measured bar and a gap.
    let ok = compiled(
        "export function Row({ depth, bar }) {\n  return VStack(Text('a')).padding('leading', depth * 12).padding('bottom', bar + 20);\n}\n",
    );
    assert!(ok.diagnostics.is_empty(), "{:?}", ok.diagnostics);
    let output = compiled("export const x = () => VStack().padding(12);\n");
    assert_eq!(output.diagnostics[0].message, ".padding() takes padding tokens, not the number 12");
    let output = compiled("export const x = () => VStack().spacing(12);\n");
    assert_eq!(
        output.diagnostics[0].help.as_deref(),
        Some("write the token ('12'); .spacing() takes tokens only")
    );
    // The content's safe area, a full edge, a shrink rank and a web pointer are tokens.
    let ok = compiled(
        "export const x = () => HStack(VStack().safeAreaPadding('top', 'content').position({ bottom: '100%' }).shrink('20').cursor('grab'));\n",
    );
    assert!(ok.diagnostics.is_empty(), "{:?}", ok.diagnostics);
    let output = compiled("export const x = () => VStack().cursor('hand');\n");
    assert_eq!(output.diagnostics[0].message, "Unknown cursor token 'hand' for .cursor()");
    let output = compiled("export const x = () => Text('a').font(15);\n");
    assert_eq!(output.diagnostics[0].message, ".font() takes font tokens, not the number 15");
    // An offset takes points too (a glyph nudged by its size's amount), and a ratio is a number either way.
    let ok = compiled(
        "export function Badge({ nudge, aspect }) {\n  return VStack(Text('a')).offset({ y: nudge }).aspectRatio(aspect).frame({ width: 'auto' }).zIndex('1000');\n}\n",
    );
    assert!(ok.diagnostics.is_empty(), "{:?}", ok.diagnostics);
    let output = compiled("export const x = () => VStack().offset({ y: 2 });\n");
    assert_eq!(output.diagnostics[0].message, ".offset() takes padding tokens, not the number 2");
    assert_eq!(
        output.diagnostics[0].help.as_deref(),
        Some("a number written out is a token ('2'); points are a value the view computes as it renders")
    );
}

#[test]
fn an_app_colour_takes_an_opacity_and_a_spinner_and_a_scrim_take_an_app_colour() {
    let ok = compiled(
        "const severity = defineTokens({ color: { low: '#6b7280', white: '#fff' } });\nexport const x = () => VStack(Text('Low').foreground(severity.color.low), Loading().tint(severity.color.white), TopToolbar('Videos').scrimColor(severity.color.white)).background(severity.color.low.opacity('12.5')).border('primary/31.4', 'thin');\n",
    );
    assert!(ok.diagnostics.is_empty(), "{:?}", ok.diagnostics.iter().map(|d| &d.message).collect::<Vec<_>>());
    let output = compiled("export const x = () => VStack().background('primary/12');\n");
    assert_eq!(output.diagnostics[0].message, "Unknown opacity token '12' for .background()");
}

#[test]
fn files_without_the_language_are_untouched() {
    let source = "import { View } from 'react-native';\nexport const x = 1;\n";
    let output = compile(source, "plain.ts");
    assert!(!output.changed);
    assert_eq!(output.code, source);
}

#[test]
fn the_platform_components_are_checked_against_the_spec() {
    let header = compiled("export const H = () => TopToolbar('Home').titleDisplay('huge');\n");
    assert_eq!(header.diagnostics[0].message, "Unknown titleDisplay token 'huge' for .titleDisplay()");
    // A menu row is not a view: it takes no box modifier.
    let row = compiled(
        "export const M = (copy) => Menu(Icon(GlyphMetaMorehorizontalpano), Item('Copy').padding('md').onPress(copy));\n",
    );
    assert_eq!(row.diagnostics[0].message, "Item has no modifier .padding()");
    let fine = compiled(
        "export const M = (copy) => Menu(Icon(GlyphMetaMorehorizontalpano), Item('Copy').icon(GlyphMetaMorehorizontalpano).onPress(copy)).label('More');\n",
    );
    assert!(fine.diagnostics.is_empty(), "{:?}", fine.diagnostics.first().map(|d| &d.message));
}

#[test]
fn chains_nested_in_a_hoisted_chain_are_checked() {
    // The whole chain is static, so it is hoisted; the chain inside it is still checked.
    let modifier =
        compiled("export function Row() {\n  return HStack(Text('x').fnt('body')).padding('md');\n}\n");
    assert!(!modifier.changed);
    assert_eq!(modifier.diagnostics[0].message, "Text has no modifier .fnt()");
    // Only the static prefix is hoisted; the chain inside that prefix is still checked.
    let token = compiled(
        "export function Row(gap) {\n  return HStack(Text('x').font('bodyy')).padding('md').spacing(gap);\n}\n",
    );
    assert!(!token.changed);
    assert_eq!(token.diagnostics[0].message, "Unknown font token 'bodyy' for .font()");
}

#[test]
fn text_styles_truncation_and_links_are_checked() {
    let valid = compiled(
        "export const x = (href) => Text('x').textStyle('h2').lines(2).truncation('middle').selectable().link(href).textAlign('center').italic().underline().strikethrough().textCase('uppercase');\n",
    );
    assert!(valid.diagnostics.is_empty(), "{:?}", valid.diagnostics.first().map(|d| &d.message));
    let style = compiled("export const x = () => Text('x').textStyle('h7');\n");
    assert_eq!(style.diagnostics[0].message, "Unknown textStyle token 'h7' for .textStyle()");
    let cut = compiled("export const x = () => Text('x').truncation('end');\n");
    assert_eq!(cut.diagnostics[0].message, "Unknown truncation token 'end' for .truncation()");
    // A physical alignment is a text alignment too (`text-left`, as NativeWind writes it).
    let align = compiled("export const x = () => Text('x').textAlign('left');\n");
    assert!(align.diagnostics.is_empty(), "{:?}", align.diagnostics);
    let align = compiled("export const x = () => Text('x').textAlign('middle');\n");
    assert_eq!(align.diagnostics[0].message, "Unknown textAlign token 'middle' for .textAlign()");
    // Text's own modifiers stay on text.
    let stack = compiled("export const x = () => VStack().italic();\n");
    assert_eq!(stack.diagnostics[0].message, "VStack has no modifier .italic()");
    let arity = compiled("export const x = () => Text('x').underline('double');\n");
    assert_eq!(arity.diagnostics[0].message, ".underline() takes 0 argument(s), not 1");
}

#[test]
fn material_avatar_and_small_piece_modifiers_are_checked() {
    let imports = "import { Avatar, AvatarGroup, Badge, Divider, Grid, Loading, VStack } from '@oxy.so/bloom-language';\n";
    let check = |body: &str| compile(&format!("{imports}{body}"), "row.tsx");
    let valid = check(
        "export const x = (src, items) => VStack(Divider().lineStyle('double').tint('border'), Grid().flow('columns').columns(3), Avatar(src).size('lg').tint('lime').shape('squircle').presence('busy').badge(Badge(3).style('onMedia').size('label-small').placement('bottom-left')), AvatarGroup(items).layout('cluster').shape('heart'), Loading().style('inline').size('sm').tint('accent')).corner('concentric').cornerCurve('smooth');\n",
    );
    assert!(valid.diagnostics.is_empty(), "{:?}", valid.diagnostics.first().map(|d| &d.message));
    let cases = [
        ("Divider().lineStyle('dashed')", "Unknown dividerStyle token 'dashed' for .lineStyle()"),
        ("VStack().corner('concentrik')", "Unknown corner token 'concentrik' for .corner()"),
        ("VStack().cornerCurve('squircle')", "Unknown cornerCurve token 'squircle' for .cornerCurve()"),
        ("Avatar(null).tint('primary')", "Unknown avatarColor token 'primary' for .tint()"),
        ("Avatar(null).shape('pill-ish')", "Unknown shapeName token 'pill-ish' for .shape()"),
        ("Avatar(null).presence('away')", "Unknown presence token 'away' for .presence()"),
        ("Badge(1).style('outline')", "Unknown badgeStyle token 'outline' for .style()"),
        ("Badge(1).size('label-large')", "Unknown badgeSize token 'label-large' for .size()"),
        ("Loading().style('bar')", "Unknown loadingStyle token 'bar' for .style()"),
        ("Grid().flow('masonry')", "Unknown gridFlow token 'masonry' for .flow()"),
    ];
    for (chain, message) in cases {
        let output = check(&format!("export const x = () => {chain};\n"));
        assert_eq!(output.diagnostics[0].message, message, "{chain}");
    }
}

#[test]
fn a_colour_at_a_named_opacity_checks_both_halves() {
    let valid = compiled(
        "export const x = () => HStack().background('primary/10').border('border/60').foreground('muted/70').blur();\n",
    );
    assert!(valid.diagnostics.is_empty() && valid.hoisted == 1);
    let opacity = compiled("export const x = () => HStack().foreground('muted/65');\n");
    assert_eq!(opacity.diagnostics[0].message, "Unknown opacity token '65' for .foreground()");
    let ring = compiled("export const x = () => HStack().ring('primary/40', 'thin');\n");
    assert!(ring.diagnostics.is_empty(), "{:?}", ring.diagnostics.first().map(|d| &d.rendered));
    let role = compiled("export const x = () => HStack().background('grey/faint');\n");
    assert_eq!(role.diagnostics[0].message, "Unknown color token 'grey/faint' for .background()");
}

#[test]
fn a_section_of_choices_holds_tagged_items() {
    const CHOICE_NAMES: &str = "Menu, Item, Section, Divider, Text";
    let ok = compiled_with(
        CHOICE_NAMES,
        "export const x = (a, set) => Menu(Text('a'), Section(Item('A').tag('a'), Item('B').tag('b').keepOpen()).title('Who').selection([a, set]));\n",
    );
    assert!(ok.diagnostics.is_empty(), "{:?}", ok.diagnostics.first().map(|d| &d.message));
    let untagged = compiled_with(
        CHOICE_NAMES,
        "export const x = (a, set) => Menu(Text('a'), Section(Item('A').tag('a'), Item('B')).selection([a, set]));\n",
    );
    assert_eq!(untagged.diagnostics[0].message, "a Section with a .selection() holds its choices only");
    let divider = compiled_with(
        CHOICE_NAMES,
        "export const x = (a, set) => Menu(Text('a'), Section(Divider()).selection([a, set]));\n",
    );
    assert_eq!(divider.diagnostics[0].message, "a Section with a .selection() holds its choices only");
    let plain = compiled_with(
        CHOICE_NAMES,
        "export const x = () => Menu(Text('a'), Section(Item('B'), Divider()).title('t'));\n",
    );
    assert!(plain.diagnostics.is_empty());
    let presented = compiled_with(
        CHOICE_NAMES,
        "export const x = (open, set) => Menu(Text('a'), Item('B')).presented([open, set]);\n",
    );
    assert!(presented.diagnostics.is_empty());
    let unpresented = compiled_with(CHOICE_NAMES, "export const x = () => Item('B').presented(true);\n");
    assert_eq!(unpresented.diagnostics[0].message, "Item has no modifier .presented()");
}

#[test]
fn a_scroll_s_content_grows() {
    let ok = compiled_with(
        "ScrollView, VirtualList, Text",
        "export const x = (items, row) => [ScrollView(Text('a')).contentGrows(), VirtualList(items, row).contentGrows(items.length === 0)];\n",
    );
    assert!(ok.diagnostics.is_empty(), "{:?}", ok.diagnostics.first().map(|d| &d.message));
    let text = compiled("export const x = () => Text('a').contentGrows();\n");
    assert_eq!(text.diagnostics[0].message, "Text has no modifier .contentGrows()");
}

#[test]
fn a_grid_list_spans_its_rows_and_keeps_its_header_to_its_content() {
    let ok = compiled_with(
        "VirtualList, Text",
        "export const x = (items, row, span) => VirtualList(items, row).columns(3).itemLayout(span).headerContent(Text('a')).headerFitsContent();\n",
    );
    assert!(ok.diagnostics.is_empty(), "{:?}", ok.diagnostics.first().map(|d| &d.message));
    let text = compiled("export const x = () => Text('a').headerFitsContent();\n");
    assert_eq!(text.diagnostics[0].message, "Text has no modifier .headerFitsContent()");
    let fits = compiled_with(
        "VirtualList",
        "export const x = (items, row) => VirtualList(items, row).headerFitsContent(true);\n",
    );
    assert!(!fits.diagnostics.is_empty(), "a modifier of no parameters takes no argument");
}

#[test]
fn a_tab_sizes_its_box_and_label() {
    let ok = compiled_with(
        "Tabs, TabItem",
        "export const x = (b, open) => Tabs(b, TabItem('a', 'A').frame({ height: '38', minWidth: '76' }).padding('left', 'md').font('md').leading('18px').weight(open ? 'bold' : 'medium'));\n",
    );
    assert!(ok.diagnostics.is_empty(), "{:?}", ok.diagnostics.first().map(|d| &d.message));
    let ink = compiled_with("TabItem", "export const x = () => TabItem('a', 'A').foreground('muted');\n");
    assert_eq!(ink.diagnostics[0].message, "TabItem has no modifier .foreground()");
    let height =
        compiled_with("TabItem", "export const x = () => TabItem('a', 'A').frame({ height: '37' });\n");
    assert!(height.diagnostics[0].message.contains("'37'"), "{}", height.diagnostics[0].message);
}

#[test]
fn a_chip_s_tone_is_chosen_at_render() {
    let ok = compiled_with(
        "Chip, Text",
        "export const x = (on) => Chip(Text('a')).tint(on ? 'danger' : undefined);\n",
    );
    assert!(ok.diagnostics.is_empty(), "{:?}", ok.diagnostics.first().map(|d| &d.message));
    let bad = compiled_with("Chip, Text", "export const x = () => Chip(Text('a')).tint('red');\n");
    assert!(bad.diagnostics[0].message.contains("'red'"), "{}", bad.diagnostics[0].message);
}

#[test]
fn a_border_width_keeps_the_platform_s_colour() {
    let ok = compiled(
        "export const x = (on) => VStack(VStack().border(undefined, 'thin'), VStack().border(on ? 'border' : undefined, 'thick', 'bottom'));\n",
    );
    assert!(ok.diagnostics.is_empty(), "{:?}", ok.diagnostics.first().map(|d| &d.message));
    let width = compiled("export const x = () => VStack().border(undefined, 'wide');\n");
    assert!(width.diagnostics[0].message.contains("'wide'"), "{}", width.diagnostics[0].message);
    let alone = compiled("export const x = () => VStack().border();\n");
    assert!(alone.diagnostics[0].message.contains(".border() takes"), "{}", alone.diagnostics[0].message);
}

#[test]
fn a_hit_testing_is_chosen_at_render() {
    let ok =
        compiled("export const x = (split) => VStack().allowsHitTesting(split ? 'children' : undefined);\n");
    assert!(ok.diagnostics.is_empty(), "{:?}", ok.diagnostics.first().map(|d| &d.message));
    let bad = compiled("export const x = () => VStack().allowsHitTesting('box-none');\n");
    assert!(bad.diagnostics[0].message.contains("'box-none'"), "{}", bad.diagnostics[0].message);
}

#[test]
fn a_divider_runs_either_way() {
    let ok = compiled_with("Divider, VStack", "export const x = () => VStack(Divider().axis('vertical'));\n");
    assert!(ok.diagnostics.is_empty(), "{:?}", ok.diagnostics.first().map(|d| &d.message));
    let bad = compiled_with("Divider", "export const x = () => Divider().axis('across');\n");
    assert!(bad.diagnostics[0].message.contains("'across'"), "{}", bad.diagnostics[0].message);
}

#[test]
fn a_clip_is_turned_on_or_off() {
    let ok = compiled("export const x = () => VStack().clipped().padding('md').clipped(false);\n");
    assert!(ok.diagnostics.is_empty(), "{:?}", ok.diagnostics.first().map(|d| &d.message));
    let two = compiled("export const x = () => VStack().clipped(false, true);\n");
    assert_eq!(two.diagnostics[0].message, ".clipped() takes 0 to 1 argument(s), not 2");
}

#[test]
fn tracking_and_the_faces_are_checked() {
    let valid =
        compiled("export const x = () => Text('x').font('mono').font('caption-1').tracking('wider');\n");
    assert!(valid.diagnostics.is_empty() && valid.hoisted == 1);
    let display = compiled("export const x = () => Text('3').font('96').font('display').weight('bold');\n");
    assert!(display.diagnostics.is_empty() && display.hoisted == 1);
    let tracking = compiled("export const x = () => Text('x').tracking('loose');\n");
    assert_eq!(tracking.diagnostics[0].message, "Unknown tracking token 'loose' for .tracking()");
    let font = compiled("export const x = () => Text('x').font('serif');\n");
    assert_eq!(font.diagnostics[0].message, "Unknown font token 'serif' for .font()");
}

#[test]
fn a_content_view_takes_the_layout_of_one_view() {
    let ok = chrome(
        "export const x = () => ScrollView(Text('a')).contentView((v) => v.padding('horizontal', 'lg').spacing('md').flex('1').align('center'));\n",
    );
    assert!(ok.diagnostics.is_empty(), "{:?}", ok.diagnostics.iter().map(|d| &d.message).collect::<Vec<_>>());
    let output =
        chrome("export const x = () => ScrollView(Text('a')).contentView((v) => v.padding('huge'));\n");
    assert_eq!(output.diagnostics[0].message, "Unknown padding token 'huge' for .padding()");
    let output =
        chrome("export const x = () => ScrollView(Text('a')).contentView((v) => v.background('surface'));\n");
    assert_eq!(output.diagnostics[0].message, "A content view cannot take .background()");
    let output = chrome(
        "export const x = () => ScrollView(Text('a')).contentView((v) => v.when('md', (w) => w.padding('lg')));\n",
    );
    assert_eq!(output.diagnostics[0].message, "A content view cannot take .when()");
    let output = chrome("export const x = () => Sidebar(Text('a')).contentView((v) => v.padding('lg'));\n");
    assert!(!output.diagnostics.is_empty());
}

#[test]
fn a_variant_is_checked_against_what_a_variant_changes() {
    let ok = compiled(
        "export const x = () => HStack().padding('sm').when('md', (v) => v.padding('lg').justify('center')).when('dark', v => { return v.background('surface'); });\n",
    );
    assert!(ok.diagnostics.is_empty(), "{:?}", ok.diagnostics.iter().map(|d| &d.message).collect::<Vec<_>>());
    let output = compiled("export const x = () => HStack().when('tablet', (v) => v.padding('lg'));\n");
    assert_eq!(output.diagnostics[0].message, "Unknown condition token 'tablet' for .when()");
    let output = compiled("export const x = () => HStack().when('md', (v) => v.padding('huge'));\n");
    assert_eq!(output.diagnostics[0].message, "Unknown padding token 'huge' for .padding()");
    let output = compiled("export const x = () => HStack().when('hovered', (v) => v.onPress(go));\n");
    assert_eq!(output.diagnostics[0].message, "A variant cannot change .onPress()");
    let output = compiled("export const x = () => Text('a').when('md', (v) => v.justify('center'));\n");
    assert_eq!(output.diagnostics[0].message, "A variant cannot change .justify()");
    // The app's own boolean is a condition too: its variant is checked the same.
    let output = compiled(
        "export const x = (active) => HStack().padding('sm').when(active, (v) => v.padding('lg').background('primary')).when(!active && wide, (v) => v.opacity('half'));\n",
    );
    assert!(output.diagnostics.is_empty(), "{:?}", output.diagnostics);
    let output = compiled("export const x = (active) => HStack().when(active, (v) => v.padding('huge'));\n");
    assert_eq!(output.diagnostics[0].message, "Unknown padding token 'huge' for .padding()");
    // A variant inside a variant is checked as one.
    let output = compiled(
        "export const x = () => HStack().when('md', (v) => v.when('hovered', (h) => h.padding('lg')));\n",
    );
    assert!(output.diagnostics.is_empty(), "{:?}", output.diagnostics);
    let output = compiled(
        "export const x = () => HStack().when('md', (v) => v.when('hover', (h) => h.padding('lg')));\n",
    );
    assert_eq!(output.diagnostics[0].message, "Unknown condition token 'hover' for .when()");
    let output = compiled(
        "export const x = () => HStack().when('md', (v) => v.when('dark', (d) => d.onPress(go)));\n",
    );
    assert_eq!(output.diagnostics[0].message, "A variant cannot change .onPress()");
}

#[test]
fn a_variant_under_a_settled_condition_takes_what_the_chain_does() {
    // A platform, `disabled` or the app's boolean is settled as the view renders: the
    // runtime makes a modifier no live variant changes the chain's own.
    let ok = compiled(
        "export const x = (hide) => HStack().when('native', (v) => v.accessibilityHidden()).when(hide, (v) => v.focusable(false));\n",
    );
    assert!(ok.diagnostics.is_empty(), "{:?}", ok.diagnostics.iter().map(|d| &d.message).collect::<Vec<_>>());
    // A live condition changes style only.
    let output =
        compiled("export const x = () => HStack().when('hovered', (v) => v.accessibilityHidden());\n");
    assert_eq!(output.diagnostics[0].message, "A variant cannot change .accessibilityHidden()");
    // A press, a name and motion are the view's own fields: no condition sets them.
    let output = compiled("export const x = () => HStack().when('native', (v) => v.onPress(go));\n");
    assert_eq!(output.diagnostics[0].message, "A variant cannot change .onPress()");
    let output = compiled("export const x = () => HStack().when('web', (v) => v.label('a'));\n");
    assert_eq!(output.diagnostics[0].message, "A variant cannot change .label()");
    // Inside a live variant, a settled one holds only while both do: style alone, in either order.
    let output = compiled(
        "export const x = () => HStack().when('md', (v) => v.when('native', (n) => n.accessibilityHidden()));\n",
    );
    assert_eq!(output.diagnostics[0].message, "A variant cannot change .accessibilityHidden()");
    let output = compiled(
        "export const x = () => HStack().when('native', (n) => n.when('md', (v) => v.accessibilityHidden()));\n",
    );
    assert_eq!(output.diagnostics[0].message, "A variant cannot change .accessibilityHidden()");
    let ok = compiled(
        "export const x = () => HStack().when('md', (v) => v.when('native', (n) => n.padding('lg'))).when('native', (n) => n.when(true, (b) => b.focusable(false)));\n",
    );
    assert!(ok.diagnostics.is_empty(), "{:?}", ok.diagnostics.iter().map(|d| &d.message).collect::<Vec<_>>());
}

#[test]
fn the_button_leftovers_are_checked() {
    let check = |body: &str| {
        compile(&format!("import {{ Button, Text }} from '@oxy.so/bloom-language';\n{body}"), "row.tsx")
    };
    let ok = check(
        "export const x = () => Button(Text('a')).colors('primary', 'onPrimary/70').linkTone('text').inverted().density('compact').shape('fit');\n",
    );
    assert!(ok.diagnostics.is_empty());
    let output = check("export const x = () => Button(Text('a')).linkTone('accent');\n");
    assert_eq!(output.diagnostics[0].message, "Unknown linkTone token 'accent' for .linkTone()");
    let output = check("export const x = () => Button(Text('a')).colors('#1877f2', 'white');\n");
    assert_eq!(output.diagnostics[0].message, "Unknown color token '#1877f2' for .colors()");
    // A button's densities are Bloom's control densities, not a row's content ones.
    let output = check("export const x = () => Button(Text('a')).density('comfortable');\n");
    assert_eq!(output.diagnostics[0].message, "Unknown density token 'comfortable' for .density()");
    assert_eq!(
        output.diagnostics[0].help.as_deref(),
        Some(
            "'comfortable' is a density of Row, GroupedSection, ListItem and 1 more; density tokens: default, compact"
        )
    );
}

#[test]
fn a_shape_is_checked() {
    let check = |body: &str| {
        compile(&format!("import {{ Shape }} from '@oxy.so/bloom-language';\n{body}"), "row.tsx")
    };
    let ok = check(
        "export const x = () => Shape('heart').size('4xl').stroke('primary', 'thick').fill('muted/70');\n",
    );
    assert!(ok.diagnostics.is_empty());
    let output = check("export const x = () => Shape('heart').size('huge');\n");
    assert_eq!(output.diagnostics[0].message, "Unknown space token 'huge' for .size()");
    let output = check("export const x = () => Shape('heart').tint('primary');\n");
    assert_eq!(output.diagnostics[0].message, "Shape has no modifier .tint()");
}

#[test]
fn a_zstack_takes_an_alignment_and_only_a_zstack_does() {
    let check = |body: &str| {
        compile(&format!("import {{ HStack, Text, ZStack }} from '@oxy.so/bloom-language';\n{body}"), "z.tsx")
    };
    let ok = check(
        "export const x = () => ZStack(Text('a'), Text('b')).alignment('top-leading').padding('md');\n",
    );
    assert!(ok.diagnostics.is_empty(), "{:?}", ok.diagnostics.first().map(|d| &d.message));
    let output = check("export const x = () => ZStack(Text('a')).alignment('top-left');\n");
    assert_eq!(output.diagnostics[0].message, "Unknown overlayAlignment token 'top-left' for .alignment()");
    let output = check("export const x = () => HStack(Text('a')).alignment('top');\n");
    assert_eq!(output.diagnostics[0].message, "HStack has no modifier .alignment()");
    // A ZStack has no axis to space or justify along.
    let output = check("export const x = () => ZStack(Text('a')).spacing('md');\n");
    assert_eq!(output.diagnostics[0].message, "ZStack has no modifier .spacing()");
}

const MOTION_IMPORTS: &str = "import { HStack, Text, VStack, opacity, move, asymmetric, defineKeyframes, regular } from '@oxy.so/bloom-language';\n";

fn motion(body: &str) -> crate::Output {
    compile(&format!("{MOTION_IMPORTS}{body}"), "motion.tsx")
}

#[test]
fn a_static_transition_is_a_static_value_and_its_chain_hoists() {
    let output = motion(
        "export function Toast(id) {\n  return Text('Saved').transition(asymmetric(move('top', 'xl').combined(opacity), opacity)).id(id);\n}\n",
    );
    assert!(output.diagnostics.is_empty());
    let code = output.code;
    assert!(
        code.contains(
            "const _bloomStatic0 = Text(\"Saved\").transition(asymmetric(move(\"top\", \"xl\").combined(opacity), opacity));"
        ),
        "{code}"
    );
    assert!(code.contains("return _bloomStatic0.id(id);"), "{code}");
}

#[test]
fn module_constants_holding_motion_values_are_static() {
    let source = "const pop = defineKeyframes([{ at: 0, scale: 1 }, { at: 1, scale: 1.2 }], 'pop');\nexport function Glyph(on) {\n  return Text('x').keyframes(pop, on);\n}\n";
    let code = motion(source).code;
    assert!(code.contains("const _bloomStatic0 = Text(\"x\");"), "{code}");
    assert!(
        code.contains("return _bloomStatic0.keyframes(pop, on);"),
        "the trigger is a runtime value:\n{code}"
    );
}

#[test]
fn motion_tokens_and_offsets_are_checked() {
    let output = motion("export const x = () => Text('x').animation('slid');\n");
    assert_eq!(output.diagnostics[0].message, "Unknown motion token 'slid' for .animation()");
    assert!(output.diagnostics[0].help.as_deref().unwrap().starts_with("did you mean 'slide'?"));
    let output = motion("export const x = () => Text('x').offset({ z: 'md' });\n");
    assert_eq!(output.diagnostics[0].message, ".offset() has no 'z'");
    let output = motion("export const x = () => Text('x').offset({ y: '-mdd' });\n");
    assert_eq!(output.diagnostics[0].message, "Unknown padding token '-mdd' for .offset()");
    let output = motion("export const x = () => Text('x').scale('tiny');\n");
    assert_eq!(output.diagnostics[0].message, "Unknown scale token 'tiny' for .scale()");
    let output =
        motion("export const x = (n) => Text(n).contentTransition('numeric', n).animation('roll', n);\n");
    assert!(output.diagnostics.is_empty());
    let output = motion("export const x = () => Text('x').contentTransition('flip');\n");
    assert_eq!(
        output.diagnostics[0].message,
        "Unknown contentTransition token 'flip' for .contentTransition()"
    );
}

#[test]
fn a_transition_is_a_value_not_a_name() {
    let output = motion("export const x = () => Text('x').transition('opacity');\n");
    assert_eq!(output.diagnostics[0].message, ".transition() takes a transition value, not 'opacity'");
}

#[test]
fn fading_a_view_that_holds_glass_is_an_error() {
    let output =
        motion("export const x = (id) => VStack(Text('t').glass(regular)).transition(opacity).id(id);\n");
    assert_eq!(output.diagnostics[0].message, ".transition() fades a view that holds glass");
    let output = motion(
        "export const x = () => VStack(HStack(Text('t').glass())).keyframes(defineKeyframes([{ at: 0, opacity: 0 }, { at: 1, opacity: 1 }]), 1);\n",
    );
    assert_eq!(output.diagnostics[0].message, ".keyframes() fades a view that holds glass");
    let output = motion("export const x = () => VStack(Text('t').glass()).opacity('half');\n");
    assert_eq!(output.diagnostics[0].message, ".opacity() fades a view that holds glass");
    // On the glass view itself the renderer routes the fade through the material.
    let output =
        motion("export const x = (id) => VStack(Text('t')).glass(regular).transition(opacity).id(id);\n");
    assert!(output.diagnostics.is_empty());
    // A move is not a fade.
    let output =
        motion("export const x = (id) => VStack(Text('t').glass()).transition(move('top', 'xl')).id(id);\n");
    assert!(output.diagnostics.is_empty());
}

const GESTURE_IMPORTS: &str =
    "import { Text, VStack, useMappedValue, useMotionValue } from '@oxy.so/bloom-language';
";

fn gesture(body: &str) -> crate::Output {
    compile(&format!("{GESTURE_IMPORTS}{body}"), "gesture.tsx")
}

#[test]
fn geometry_follows_a_motion_value_and_gestures_take_one() {
    let output = gesture(
        "export function Sheet() {\n  const y = useMotionValue(0);\n  const r = useMotionValue(0);\n  return VStack(Text('t')).offset({ x: 'md', y }).rotation(r).scale(y).drag(y, { axis: 'y', min: 0 }).swipe('down', () => {});\n}\n",
    );
    assert!(output.diagnostics.is_empty(), "{:?}", output.diagnostics.first().map(|d| &d.message));
}

#[test]
fn a_pinch_moves_a_motion_value_and_two_taps_take_an_action() {
    let output = gesture(
        "export function Photo(open) {\n  const s = useMotionValue(1);\n  return VStack(Text('t')).scale(s).pinch(s, { min: 1, max: 4 }).onDoubleTap(open);\n}\n",
    );
    assert!(output.diagnostics.is_empty(), "{:?}", output.diagnostics.first().map(|d| &d.message));
    let output = gesture("export const x = () => VStack(Text('t')).pinch(2);\n");
    assert_eq!(output.diagnostics[0].message, ".pinch() takes a MotionValue");
    let output = gesture("export const x = (f) => VStack(Text('t')).onDoubleTap(f, 2);\n");
    assert_eq!(output.diagnostics[0].message, ".onDoubleTap() takes 1 argument(s), not 2");
}

#[test]
fn a_mapped_value_is_followed_and_never_driven() {
    let output = gesture(
        "export function Sheet() {\n  const y = useMotionValue(0);\n  const s = useMappedValue(y, [0, 300], [1, 0.9]);\n  return VStack(Text('t')).offset({ y }).scale(s).drag(y);\n}\n",
    );
    assert!(output.diagnostics.is_empty(), "{:?}", output.diagnostics.first().map(|d| &d.message));
    let output = gesture(
        "export function Sheet() {\n  const y = useMotionValue(0);\n  const s = useMappedValue(y, [0, 300], [1, 0.9]);\n  return VStack(Text('t')).scale(s).drag(s);\n}\n",
    );
    assert_eq!(
        output.diagnostics[0].message,
        ".drag() moves a MotionValue; a mapped one only follows another"
    );
    let output = gesture(
        "export function Sheet() {\n  const y = useMotionValue(0);\n  const s = useMappedValue(y, [0, 300], [1, 0.9]);\n  return Text('t').padding(s);\n}\n",
    );
    assert_eq!(output.diagnostics[0].message, ".padding() takes padding tokens, not a MotionValue");
}

#[test]
fn a_motion_value_where_a_token_goes_is_an_error() {
    let output = gesture(
        "export function Row() {\n  const y = useMotionValue(0);\n  return Text('t').padding(y);\n}\n",
    );
    assert_eq!(output.diagnostics[0].message, ".padding() takes padding tokens, not a MotionValue");
    let output = gesture(
        "export function Row() {\n  const y = useMotionValue(0);\n  return Text('t').opacity(y);\n}\n",
    );
    assert_eq!(output.diagnostics[0].message, ".opacity() takes opacity tokens, not a MotionValue");
}

#[test]
fn geometry_varies_by_token_never_by_a_motion_value() {
    let output = gesture(
        "export const x = () => Text('t').when('pressed', (v) => v.scale('95').offset({ y: '-xs' }).rotation('45'));\n",
    );
    assert!(output.diagnostics.is_empty(), "{:?}", output.diagnostics.first().map(|d| &d.message));
    let output = gesture("export const x = () => Text('t').when('hovered', (v) => v.scale('104'));\n");
    assert_eq!(output.diagnostics[0].message, "Unknown scale token '104' for .scale()");
    let output = gesture(
        "export function Row() {\n  const y = useMotionValue(0);\n  return Text('t').when('pressed', (v) => v.offset({ y }));\n}\n",
    );
    assert_eq!(output.diagnostics[0].message, ".offset() inside when() takes tokens, not a MotionValue");
    let output = gesture(
        "export function Row() {\n  const s = useMotionValue(1);\n  return Text('t').when('md', (v) => v.scale(s));\n}\n",
    );
    assert_eq!(output.diagnostics[0].message, ".scale() inside when() takes tokens, not a MotionValue");
}

#[test]
fn colours_animate_only_by_name() {
    let output =
        motion("export const x = () => Text('t').foreground('accent').animation('fade').animatesColors();\n");
    assert!(output.diagnostics.is_empty(), "{:?}", output.diagnostics.first().map(|d| &d.message));
    // One way to say it: the modifier takes nothing, and .animation() takes no colour switch.
    let output = motion("export const x = () => Text('t').animation('fade').animatesColors(true);\n");
    assert_eq!(output.diagnostics[0].message, ".animatesColors() takes 0 argument(s), not 1");
    let output = motion("export const x = () => Text('t').animation('fade', 1, true);\n");
    assert_eq!(output.diagnostics[0].message, ".animation() takes 1 to 2 argument(s), not 3");
    // It is the view's own, never a variant's.
    let output = motion("export const x = () => Text('t').when('hovered', (v) => v.animatesColors());\n");
    assert_eq!(output.diagnostics[0].message, "A variant cannot change .animatesColors()");
}

#[test]
fn loops_delays_and_anchors_are_tokens() {
    let output = motion(
        "export const x = () => Text('t').repeatForever('spin').delay('fast').anchor('top-leading');\n",
    );
    assert!(output.diagnostics.is_empty(), "{:?}", output.diagnostics.first().map(|d| &d.message));
    let output = motion("export const x = () => Text('t').delay('slow').repeatForever('pulse');\n");
    assert!(output.diagnostics.is_empty(), "{:?}", output.diagnostics.first().map(|d| &d.message));
    // A delay is one of Bloom's durations: no app writes Tailwind's others (delay-75, delay-700…).
    let output = motion("export const x = () => Text('t').delay('700');\n");
    assert_eq!(output.diagnostics[0].message, "Unknown duration token '700' for .delay()");
    let output = motion("export const x = () => Text('t').repeatForever('spinn');\n");
    assert_eq!(output.diagnostics[0].message, "Unknown loop token 'spinn' for .repeatForever()");
    assert!(output.diagnostics[0].help.as_deref().unwrap().starts_with("did you mean 'spin'?"));
    let output = motion("export const x = () => Text('t').delay('150');\n");
    assert_eq!(output.diagnostics[0].message, "Unknown duration token '150' for .delay()");
    let output = motion("export const x = () => Text('t').anchor('top-left');\n");
    assert_eq!(output.diagnostics[0].message, "Unknown anchor token 'top-left' for .anchor()");
    // Keyframes of the app's own loop too; a pulse above glass fades it.
    let output = motion(
        "const wobble = defineKeyframes([{ at: 0, rotate: 0 }, { at: 1, rotate: 45 }], 'spin');\nexport const x = () => Text('t').repeatForever(wobble);\n",
    );
    assert!(output.diagnostics.is_empty(), "{:?}", output.diagnostics.first().map(|d| &d.message));
    let output = motion("export const x = () => VStack(Text('t').glass()).repeatForever('pulse');\n");
    assert_eq!(output.diagnostics[0].message, ".repeatForever() fades a view that holds glass");
    let output = motion("export const x = () => VStack(Text('t').glass()).repeatForever('spin');\n");
    assert!(output.diagnostics.is_empty());
}

#[test]
fn a_drag_takes_a_motion_value_and_a_swipe_a_direction() {
    let output = gesture("export const x = () => Text('t').drag(0);\n");
    assert_eq!(output.diagnostics[0].message, ".drag() takes a MotionValue");
    let output = gesture("export const x = () => Text('t').swipe('sideways', () => {});\n");
    assert_eq!(output.diagnostics[0].message, "Unknown swipeDirection token 'sideways' for .swipe()");
}

#[test]
fn wave_two_controls_are_checked() {
    let imports = "import { Chip, ChipRow, Dialog, GroupedSectionIcon, Option, Popover, RadioGroup, Row, TextField, VStack } from '@oxy.so/bloom-language';\n";
    let check = |body: &str| compile(&format!("{imports}{body}"), "row.tsx");
    let valid = check(
        "export const x = (text, open, on) => VStack(TextField(text, 'Name').trailingIcon(I).completion('so').focused(on), RadioGroup(on, Option('a', 'A').tint('success').foreground('white')).style('swatch'), ChipRow(Chip().style('inverted').role('radio')).role('radiogroup').spacing('xs').contentInset('lg').ringInset('2xs').keyboardTaps('always'), Row('Ana').density('compact'), GroupedSectionIcon(I).tint('vivid')).dialog(open, Dialog().presentAt('bottom', { lg: 'end' }).frame({ width: '560', maxWidth: '720' }).padding('none').sideGutter('none').maxHeightRatio(0.9)).popover(open, Popover().sideOffset('xs').alignOffset('-sm'));\n",
    );
    assert!(valid.diagnostics.is_empty(), "{:?}", valid.diagnostics.first().map(|d| &d.message));
    let cases = [
        ("RadioGroup(on).style('grid')", "Unknown radioStyle token 'grid' for .style()"),
        ("Option('a', 'A').tint('lime')", "Unknown colorRole token 'lime' for .tint()"),
        ("Chip().style('ghost')", "Unknown chipStyle token 'ghost' for .style()"),
        ("Chip().role('switch')", "Unknown role token 'switch' for .role()"),
        ("GroupedSectionIcon(I).tint('lime')", "Unknown accentTone token 'lime' for .tint()"),
        ("Row('Ana').density('cozy')", "Unknown density token 'cozy' for .density()"),
        // A row's densities are Bloom's content densities, not a button's control ones.
        ("Row('Ana').density('default')", "Unknown density token 'default' for .density()"),
        (
            "Dialog().presentAt('bottom', { lg: 'top' })",
            "Unknown dialogPlacement token 'top' for .presentAt()",
        ),
        ("Popover().sideOffset('huge')", "Unknown space token 'huge' for .sideOffset()"),
        ("ChipRow().keyboardTaps('sometimes')", "Unknown keyboardTaps token 'sometimes' for .keyboardTaps()"),
        ("Dialog().sideGutter('wide')", "Unknown space token 'wide' for .sideGutter()"),
        ("Dialog().frame({ maxWidth: '561' })", "Unknown length token '561' for .frame()"),
    ];
    for (chain, message) in cases {
        let output = check(&format!("export const x = (on) => {chain};\n"));
        assert_eq!(output.diagnostics.first().map(|d| d.message.as_str()), Some(message), "{chain}");
    }
}

#[test]
fn a_presented_dialog_is_checked_against_the_spec() {
    let imports = "import { Dialog, Text } from '@oxy.so/bloom-language';\n";
    let check = |body: &str| compile(&format!("{imports}{body}"), "dialog.tsx");
    let fine = check(
        "export const D = (open, close) => Dialog(Text('a')).title('Edit').label('Edit').frame({ maxWidth: '400' }).padding('none').presentAt('bottom', { md: 'center' }).presented([open, close]);\n",
    );
    assert!(fine.diagnostics.is_empty(), "{:?}", first_message(&fine));
    let bare = check("export const D = () => Dialog(Text('a')).presented();\n");
    assert_eq!(first_message(&bare), Some(".presented() takes 1 argument(s), not 0"));
    // A dialog's modifiers are its own: a box modifier of a view is none of them.
    let box_ = check("export const D = (b) => Dialog(Text('a')).background('card').presented(b);\n");
    assert_eq!(first_message(&box_), Some("Dialog has no modifier .background()"));
}

#[test]
fn a_group_takes_the_screen_s_chrome_and_no_box() {
    let imports = "import { Group, Text } from '@oxy.so/bloom-language';\n";
    let check = |body: &str| compile(&format!("{imports}{body}"), "group.tsx");
    let fine = check(
        "export const G = (reply) => Group(Text('a'), Text('b')).title('Home').topToolbar(false).bottomToolbar(reply, { placement: 'overlay' }).screenScroll('content').testID('home').id('g');\n",
    );
    assert!(fine.diagnostics.is_empty(), "{:?}", first_message(&fine));
    // A group draws no view of its own, so nothing boxes it.
    let padded = check("export const G = () => Group(Text('a')).padding('lg');\n");
    assert_eq!(first_message(&padded), Some("Group has no modifier .padding()"));
    let scroll = check("export const G = () => Group(Text('a')).screenScroll('page');\n");
    assert_eq!(first_message(&scroll), Some("Unknown screenScroll token 'page' for .screenScroll()"));
}

/// The app chrome's constructors, imported as a screen file imports them.
const CHROME: &str = "import { SettingsSection, SettingsValue, SettingsSelect, ResizeHandle, ScrollArea, Stack, BottomSheet, Command, CommandGroup, CommandItem, BottomToolbar, ScrollView, Sidebar, Text, TreeSection } from '@oxy.so/bloom-language';\n";

fn chrome(body: &str) -> crate::Output {
    compile(&format!("{CHROME}{body}"), "chrome.tsx")
}

fn first_message(output: &crate::Output) -> Option<&str> {
    output.diagnostics.first().map(|d| d.message.as_str())
}

#[test]
fn a_refresh_tint_is_one_colour_or_each_platform_s() {
    for tint in
        ["'primary'", "'muted/70'", "{ ios: 'primary' }", "{ ios: 'primary', android: 'muted' }", "color"]
    {
        let fine = chrome(&format!(
            "export const S = (r, color) => ScrollView(Text('a')).refreshable(r, {tint});\n"
        ));
        assert!(fine.diagnostics.is_empty(), "{tint}: {:?}", first_message(&fine));
    }
    let token = chrome("export const S = (r) => ScrollView(Text('a')).refreshable(r, 'blue');\n");
    assert_eq!(first_message(&token), Some("Unknown color token 'blue' for .refreshable()"));
    let value = chrome("export const S = (r) => ScrollView(Text('a')).refreshable(r, { ios: 'blue' });\n");
    assert_eq!(first_message(&value), Some("Unknown color token 'blue' for .refreshable()"));
    let key = chrome("export const S = (r) => ScrollView(Text('a')).refreshable(r, { web: 'primary' });\n");
    assert_eq!(first_message(&key), Some(".refreshable() has no 'web'"));
}

#[test]
fn the_screen_and_its_scroll_view_are_checked_against_the_spec() {
    let fine = chrome(
        "export const S = (more, refresh) => ScrollView(Text('a')).contentMargins('horizontal', 'lg').contentMargins('md').spacing('md').keyboardTaps('handled').scrollDismissesKeyboard('interactively').scrollIndicators('hidden').onEndReached(more, 3).refreshable([false, refresh]).padding('sm').title('Feed').scrollEdge('always').screenKind('collection').screenScroll('content').documentScroll().topToolbarPlacement('overlay').contentClearance('2xl').navigationScope('isolated');\n",
    );
    assert!(fine.diagnostics.is_empty(), "{:?}", first_message(&fine));
    let indicators = chrome("export const S = () => ScrollView(Text('a')).scrollIndicators('never');\n");
    assert_eq!(
        first_message(&indicators),
        Some("Unknown scrollIndicators token 'never' for .scrollIndicators()")
    );
    let wrapped = chrome(
        "export const S = (dark, Dock) => Text('a').colorScope(dark ? 'dark' : undefined).keyboardAvoiding().provider(Dock);\n",
    );
    assert!(wrapped.diagnostics.is_empty(), "{:?}", first_message(&wrapped));
    let scope = chrome("export const S = () => Text('a').colorScope('dim');\n");
    assert_eq!(first_message(&scope), Some("Unknown colorScopeMode token 'dim' for .colorScope()"));
    let scroll = chrome("export const S = () => Text('a').screenScroll('page');\n");
    assert_eq!(first_message(&scroll), Some("Unknown screenScroll token 'page' for .screenScroll()"));
    let margin = chrome("export const S = () => ScrollView(Text('a')).contentMargins('sideways', 'md');\n");
    assert_eq!(first_message(&margin), Some("Unknown edge token 'sideways' for .contentMargins()"));
    // A scroll view's own modifiers stay on it.
    let stack = chrome("export const S = () => Text('a').keyboardTaps('handled');\n");
    assert_eq!(first_message(&stack), Some("Text has no modifier .keyboardTaps()"));
    // Pull to refresh is one binding and an optional tint, a colour token.
    let tinted = chrome("export const S = (r) => ScrollView(Text('a')).refreshable(r, 'primary');\n");
    assert!(tinted.diagnostics.is_empty(), "{:?}", first_message(&tinted));
    let tint = chrome("export const S = (r) => ScrollView(Text('a')).refreshable(r, 'red');\n");
    assert_eq!(first_message(&tint), Some("Unknown color token 'red' for .refreshable()"));
    let three = chrome("export const S = (r) => ScrollView(Text('a')).refreshable(false, r, 'primary');\n");
    assert_eq!(first_message(&three), Some(".refreshable() takes 1 to 2 argument(s), not 3"));
    // Scroll indicators on one axis.
    let axis =
        chrome("export const S = () => ScrollView(Text('a')).scrollIndicators('hidden', 'sideways');\n");
    assert_eq!(first_message(&axis), Some("Unknown axis token 'sideways' for .scrollIndicators()"));
}

#[test]
fn a_nodes_other_editable_values_are_binding_modifiers() {
    let check = |body: &str| {
        compile(
            &format!("import {{ AvailabilityFilter, Sidebar }} from '@oxy.so/bloom-language';\n{body}"),
            "row.tsx",
        )
    };
    let valid = check(
        "export const x = (r, t, now, day, open, liked, mode, I) => [AvailabilityFilter(now).date(day), Sidebar().mode(mode).collapsed(open)];\n",
    );
    assert!(valid.diagnostics.is_empty(), "{:?}", valid.diagnostics.first().map(|d| &d.message));
    let cases = [
        // The value and its handler are one binding, not two modifiers.
        ("Sidebar().onModeChange(f)", "Sidebar has no modifier .onModeChange()"),
        ("Sidebar().onCollapsedChange(f)", "Sidebar has no modifier .onCollapsedChange()"),
    ];
    for (chain, message) in cases {
        let output = check(&format!("export const x = (r, f, I) => {chain};\n"));
        assert_eq!(output.diagnostics[0].message, message, "{chain}");
    }
}

#[test]
fn a_bottom_sheet_is_checked_against_the_spec() {
    let fine = chrome(
        "export const S = (open, keep, apply) => Text('a').sheet(open, () => BottomSheet(Text('b')).detached().dragIndicator('hidden').material('flat').scrollable(false).sizing('fill').interactiveDismissDisabled().onDismissAttempt(keep).manualActivation().bottomToolbar(apply, { behavior: 'viewport' }).label('Filters'));\n",
    );
    assert!(fine.diagnostics.is_empty(), "{:?}", first_message(&fine));
    let sizing = chrome("export const S = () => BottomSheet(Text('b')).sizing('half');\n");
    assert_eq!(first_message(&sizing), Some("Unknown sheetSizing token 'half' for .sizing()"));
    // A sheet is not a view: it takes no box modifier.
    let padded = chrome("export const S = () => BottomSheet(Text('b')).padding('md');\n");
    assert_eq!(first_message(&padded), Some("BottomSheet has no modifier .padding()"));
}

#[test]
fn the_sidebar_and_bottom_toolbar_are_checked_against_the_spec() {
    let fine = chrome(
        "export const S = (Home, select) => Sidebar(TreeSection('Projects').collapsible().loading().emptyLabel('None')).selection(['home', select]).variant('rail').surface('docked').size('lg').collapsed().searchable(false).themeToggle(false).label('Navigation');\n",
    );
    assert!(fine.diagnostics.is_empty(), "{:?}", first_message(&fine));
    let footer = chrome(
        "export const F = () => BottomToolbar(Text('a')).toolbar(Text('b')).pinning('sticky').scrollEdge('auto').ignoresSafeArea();\n",
    );
    assert!(footer.diagnostics.is_empty(), "{:?}", first_message(&footer));
    let size = chrome("export const S = () => Sidebar().size('xl');\n");
    assert_eq!(first_message(&size), Some("Unknown sidebarSize token 'xl' for .size()"));
    let surface = chrome("export const S = () => Sidebar().surface('glass');\n");
    assert_eq!(first_message(&surface), Some("Unknown sidebarSurface token 'glass' for .surface()"));
    let pinning = chrome("export const F = () => BottomToolbar().pinning('fixed');\n");
    assert_eq!(first_message(&pinning), Some("Unknown bottomToolbarPinning token 'fixed' for .pinning()"));
    // A selection is one binding: no handler of its own beside it.
    let handler = chrome("export const S = (select) => Sidebar().onSelect(select);\n");
    assert_eq!(first_message(&handler), Some("Sidebar has no modifier .onSelect()"));
}

#[test]
fn the_command_palette_is_checked_against_the_spec() {
    let fine = chrome(
        "export const C = (open, set, q, onQ, run, Icon, page) => [Command(CommandItem('New').icon(Icon).subtitle('a').keywords('x', 'y').shortcut('⌘N').disabled().onPress(run), CommandGroup('Go', CommandItem('B'))).presented([open, set]).placeholder('Search').emptyLabel('None').query([q, onQ]).testID('c')];\n",
    );
    assert!(fine.diagnostics.is_empty(), "{:?}", first_message(&fine));
    let group = chrome("export const C = () => CommandGroup('Go').title('x');\n");
    assert_eq!(first_message(&group), Some("CommandGroup has no modifier .title()"));
}

#[test]
fn a_screen_s_colour_activity_and_starting_heights_are_checked_against_the_spec() {
    let fine = chrome(
        "export const S = (seed) => Text('a').colorPreset('rose').seed(seed).screenActive(false).screenActive().initialTopToolbarHeight('64').initialBottomToolbarHeight('96');\n",
    );
    assert!(fine.diagnostics.is_empty(), "{:?}", first_message(&fine));
    let preset = chrome("export const S = () => Text('a').colorPreset('magenta');\n");
    assert_eq!(first_message(&preset), Some("Unknown colorPreset token 'magenta' for .colorPreset()"));
    let height = chrome("export const S = () => Text('a').initialTopToolbarHeight('65');\n");
    assert_eq!(first_message(&height), Some("Unknown space token '65' for .initialTopToolbarHeight()"));
}

#[test]
fn percentages_of_the_parent_are_tokens_of_a_frame_and_an_edge() {
    let fine = chrome(
        "export const P = () => Text('a').frame({ width: '31%', maxHeight: '90%' }).position({ left: '25%', right: '25%' });\n",
    );
    assert!(fine.diagnostics.is_empty(), "{:?}", first_message(&fine));
    let any = chrome("export const P = () => Text('a').frame({ width: '48%', minWidth: '12.5%' });\n");
    assert!(any.diagnostics.is_empty(), "{:?}", first_message(&any));
    let over = chrome("export const P = () => Text('a').frame({ width: '145%' });\n");
    assert!(first_message(&over).is_some_and(|m| m.contains("'145%'")), "{:?}", first_message(&over));
    let edge = chrome("export const P = () => Text('a').position({ top: '90%' });\n");
    assert!(first_message(&edge).is_some_and(|m| m.contains("'90%'")), "{:?}", first_message(&edge));
}

#[test]
fn a_screen_s_fill_and_its_own_top_are_checked_against_the_spec() {
    let fine = chrome(
        "export const S = (atTop, toTop, black) => Text('a').background('surfaceFill').screenBackground('background').screenBackground('primary/10').screenBackground(black).reselectTop(atTop, toTop);\n",
    );
    assert!(fine.diagnostics.is_empty(), "{:?}", first_message(&fine));
    let fill = chrome("export const S = () => Text('a').screenBackground('#000000');\n");
    assert_eq!(first_message(&fill), Some("Unknown color token '#000000' for .screenBackground()"));
}

#[test]
fn the_rest_of_the_layout_family_is_checked_against_the_spec() {
    let fine = chrome(
        "export const L = (reveal, resize) => [ScrollArea(Text('a')).contentMargins('horizontal', 'lg').spacing('sm').axis('horizontal').scrollbar('hover').scrollbarSide('start').size('md').keyboardTaps('handled').frame({ height: '48' }), ResizeHandle(resize).axis('horizontal').style('pill').thickness('14').onResizeStart(reveal).onResizeEnd(reveal).onNudge(resize).label('Resize').testID('r')];\n",
    );
    assert!(fine.diagnostics.is_empty(), "{:?}", first_message(&fine));
    let bar = chrome("export const L = () => ScrollArea(Text('a')).scrollbar('auto');\n");
    assert_eq!(first_message(&bar), Some("Unknown scrollbarVisibility token 'auto' for .scrollbar()"));
    let size = chrome("export const L = () => ScrollArea(Text('a')).size('lg');\n");
    assert_eq!(first_message(&size), Some("Unknown scrollbarSize token 'lg' for .size()"));
    let handle = chrome("export const L = (r) => ResizeHandle(r).style('bar');\n");
    assert_eq!(first_message(&handle), Some("Unknown resizeHandleStyle token 'bar' for .style()"));
    // A bar and a handle take only their own modifiers.
    let boxed = chrome("export const L = (r) => ResizeHandle(r).padding('md');\n");
    assert!(first_message(&boxed).is_some_and(|m| m.contains(".padding()")), "{:?}", first_message(&boxed));
}

#[test]
fn the_sidebar_s_modes_identities_search_and_drops_are_checked_against_the_spec() {
    let fine = chrome(
        "export const S = (Glyph, choose, team, plan, typed, dropped) => Sidebar(TreeSection('Private').droppable(false)).mode(['search', choose]).modePresentation('toggle').modesLabel('Mode').team(team).teamPlacement('topToolbar').plan(plan).onboarding({ title: 'Start', steps: [] }).query(['ho', typed]).onDrop(dropped);\n",
    );
    assert!(fine.diagnostics.is_empty(), "{:?}", first_message(&fine));
    let presentation = chrome("export const S = () => Sidebar().modePresentation('tabs');\n");
    assert_eq!(
        first_message(&presentation),
        Some("Unknown modePresentation token 'tabs' for .modePresentation()")
    );
    let placement = chrome("export const S = () => Sidebar().teamPlacement('top');\n");
    assert_eq!(first_message(&placement), Some("Unknown teamPlacement token 'top' for .teamPlacement()"));
}

#[test]
fn the_settings_pages_rows_are_checked_against_the_spec() {
    let fine = chrome(
        "export const S = (Glyph, choice, text, date, items, low, high, format) => SettingsSection('Account', SettingsValue('Ana').icon(Glyph).muted(), SettingsSelect('Autoplay', choice, items).compact(false).size('sm').disabled().width('200').frame({ maxWidth: '160' })).description('Yours').trailing(Text('Manage')).inset('sm').padding('md');\n",
    );
    assert!(fine.diagnostics.is_empty(), "{:?}", first_message(&fine));
    let size = chrome("export const S = (c, i) => SettingsSelect('A', c, i).size('2xl');\n");
    assert_eq!(first_message(&size), Some("Unknown controlSize token '2xl' for .size()"));
}

#[test]
fn date_and_time_pickers_are_checked() {
    let imports = "import { DatePicker, TimeField, VStack } from '@oxy.so/bloom-language';\n";
    let check = |body: &str| compile(&format!("{imports}{body}"), "row.tsx");
    let valid = check(
        "export const x = (day, range, time, set) => VStack(DatePicker([day, set]).bounds(day, null).weekStart(1).locale('fr').placeholder('Day').presented([true, set]).labels({}), TimeField([time, set]).bounds('09:00', '18:00').step(15).hourFormat('12h').size('sm'));\n",
    );
    assert!(valid.diagnostics.is_empty(), "{:?}", valid.diagnostics.first().map(|d| &d.message));
    let cases = [
        ("TimeField([t, s]).hourFormat('am')", "Unknown hourFormat token 'am' for .hourFormat()"),
        ("TimeField([t, s]).size('lg')", "Unknown timeFieldSize token 'lg' for .size()"),
        ("DatePicker([t, s]).months(2)", "DatePicker has no modifier .months()"),
    ];
    for (chain, message) in cases {
        let output = check(&format!("export const x = (t, s) => {chain};\n"));
        assert_eq!(output.diagnostics[0].message, message, "{chain}");
    }
}

#[test]
fn ratings_are_checked() {
    let imports = "import { Rating, RatingSummary, VStack } from '@oxy.so/bloom-language';\n";
    let check = |body: &str| compile(&format!("{imports}{body}"), "row.tsx");
    let valid = check(
        "export const x = (r, set) => VStack(Rating(4.5).count('1.2k').countStyle('reviews').size('sm').style('stars').showsValue(false).starSize('xl').tint('white').starTint('warning').countTint('muted/half').emptyTint('border').fillValue(4.5).labels({}), RatingSummary(4.4, 128, {}).labels({}));\n",
    );
    assert!(valid.diagnostics.is_empty(), "{:?}", valid.diagnostics.first().map(|d| &d.message));
    let cases = [
        ("Rating(4).style('row')", "Unknown ratingStyle token 'row' for .style()"),
        ("Rating(4).size('lg')", "Unknown ratingSize token 'lg' for .size()"),
        ("Rating(4).countStyle('brackets')", "Unknown ratingCountStyle token 'brackets' for .countStyle()"),
        ("Rating(4).starTint('gold')", "Unknown color token 'gold' for .starTint()"),
    ];
    for (chain, message) in cases {
        let output = check(&format!("export const x = (s) => {chain};\n"));
        assert_eq!(output.diagnostics[0].message, message, "{chain}");
    }
}

#[test]
fn meters_and_progress_bars_are_checked() {
    let imports = "import { Meter, ProgressBar, MeterRing, ProgressRing, ProgressOutline, StatBar, SplitBar, Text, VStack } from '@oxy.so/bloom-language';\n";
    let check = |body: &str| compile(&format!("{imports}{body}"), "row.tsx");
    let valid = check(
        "export const x = (stop, share) => VStack(Meter(3, 5).valueText('3 of 5').tint('success').trackTint('muted/20').thickness('10').barCorner('2xs').fillDuration('slow').reveal({ visible: true, delay: 'fast' }).revealMotion('slide'), ProgressBar(0).indeterminate().decorative(), MeterRing(0.9).size('80').cap('butt').backdrop('black/half').content(Text('9')), ProgressRing(0.3).onStop(stop, 'Stop').progress(share), StatBar('Level', 40, 100).rangeLabels('0', '100').trailing(Text('!')), SplitBar('Wins', 30, '3', '7').tint('info'), ProgressOutline(42, 100).tint('primary').thickness('2xs').cornerRadius('lg'));\n",
    );
    assert!(valid.diagnostics.is_empty(), "{:?}", valid.diagnostics.first().map(|d| &d.message));
    let cases = [
        ("MeterRing(1).cap('square')", "Unknown meterCap token 'square' for .cap()"),
        ("Meter(1).fillDuration('slower')", "Unknown duration token 'slower' for .fillDuration()"),
        ("Meter(1).thickness('thick')", "Unknown space token 'thick' for .thickness()"),
        ("MeterRing(1).backdrop('scrim')", "Unknown color token 'scrim' for .backdrop()"),
        ("Meter(1).onStop(s, 'Stop')", "Meter has no modifier .onStop()"),
        ("StatBar('a', 1, 2).barCorner('xs')", "StatBar has no modifier .barCorner()"),
        (
            "ProgressOutline(1).cornerRadius('concentric')",
            "Unknown cornerRadius token 'concentric' for .cornerRadius()",
        ),
        ("ProgressOutline(1).size('lg')", "ProgressOutline has no modifier .size()"),
    ];
    for (chain, message) in cases {
        let output = check(&format!("export const x = (s) => {chain};\n"));
        assert_eq!(output.diagnostics[0].message, message, "{chain}");
    }
}

#[test]
fn a_sticker_is_checked() {
    let imports = "import { Lottie, Image } from '@oxy.so/bloom-language';\n";
    let check = |body: &str| compile(&format!("{imports}{body}"), "row.tsx");
    let valid = check(
        "export const x = (u, s) => Lottie(u).loop().paused(false).fallback(Image(s, 'Party')).frame({ width: '96' }).decorative();\n",
    );
    assert!(valid.diagnostics.is_empty(), "{:?}", valid.diagnostics.first().map(|d| &d.message));
    let output = check("export const x = (u) => Lottie(u).decorative(true);\n");
    assert_eq!(output.diagnostics[0].message, ".decorative() takes 0 argument(s), not 1");
}

#[test]
fn tables_are_checked() {
    let imports = "import { Table, TableHeader, TableColumn, TableBody, TableRow, TableCell, Text } from '@oxy.so/bloom-language';\n";
    let check = |body: &str| compile(&format!("{imports}{body}"), "row.tsx");
    let valid = check(
        "export const x = (sort, box, w) => Table(TableHeader(TableColumn('Name').width('160').minWidth(w).sort('ascending', sort).prefix(box), TableColumn('Score').share(2).align('end'), TableColumn('').width('fit')), TableBody(TableRow(TableCell('Ana'), TableCell(42).align('center').width(w)).selected(true)).emptyState(Text('None'))).size('sm').minWidth('640').style('inset');\n",
    );
    assert!(valid.diagnostics.is_empty(), "{:?}", valid.diagnostics.first().map(|d| &d.message));
    let cases = [
        ("Table().size('lg')", "Unknown tableSize token 'lg' for .size()"),
        ("TableColumn('a').sort('up', s)", "Unknown tableSort token 'up' for .sort()"),
        ("TableColumn('a').width('auto')", "Unknown tableWidth token 'auto' for .width()"),
        ("Table().style('grid')", "Unknown tableStyle token 'grid' for .style()"),
        ("TableCell('a').sort('none', s)", "TableCell has no modifier .sort()"),
        ("TableRow().emptyState('x')", "TableRow has no modifier .emptyState()"),
    ];
    for (chain, message) in cases {
        let output = check(&format!("export const x = (s) => {chain};\n"));
        assert_eq!(output.diagnostics[0].message, message, "{chain}");
    }
}

#[test]
fn rows_and_lists_are_checked() {
    let imports = "import { ListItem, List, VirtualList, Text, VStack } from '@oxy.so/bloom-language';\n";
    let check = |body: &str| compile(&format!("{imports}{body}"), "row.tsx");
    let valid = check(
        "export const x = (p, items, sections, data, row, set, actions) => VStack(ListItem('Ana').supporting('Design').supportingLines(2).prefix(Text('A')).trailing(Text('>')).footnote(Text('f')).attachments(Text('a')).density('compact').compactPadding('xs').active(true).disabled().link('/a').onPrefetch(set).checkable([true, set]).selecting(true).selectionLabel('Select').rowActions(actions, set).swipeActions({}, undefined).swipeEnabled(false).contextMenu(Text('m')), List(items).separator('line').scrollable().scrollHeight('320').stickyHeaders().headerContent(Text('h')).footerContent(Text('f')).emptyState(Text('e')).loading().loadingRows(3), VirtualList(data, row).itemKey(String).itemType(String).estimatedItemSize(56).columns(2).onEndReached(set, 0.5).refreshable([false, set]).stickyIndices([0]).restorationKey('k').tuning({}));\n",
    );
    assert!(valid.diagnostics.is_empty(), "{:?}", valid.diagnostics.first().map(|d| &d.message));
    let cases = [
        ("List([]).separator('dashed')", "Unknown listSeparator token 'dashed' for .separator()"),
        ("ListItem('a').compactPadding('tight')", "Unknown space token 'tight' for .compactPadding()"),
        ("ListItem('a').density('cozy')", "Unknown density token 'cozy' for .density()"),
        ("ListItem('a').density('default')", "Unknown density token 'default' for .density()"),
        ("ListItem('a').tuning({})", "ListItem has no modifier .tuning()"),
        ("VirtualList([], s).separator('line')", "VirtualList has no modifier .separator()"),
    ];
    for (chain, message) in cases {
        let output = check(&format!("export const x = (s) => {chain};\n"));
        assert_eq!(output.diagnostics[0].message, message, "{chain}");
    }
}

#[test]
fn carousels_are_checked() {
    let imports = "import { CarouselItem, Text } from '@oxy.so/bloom-language';\n";
    let check = |body: &str| compile(&format!("{imports}{body}"), "row.tsx");
    let valid = check("export const x = () => [CarouselItem(Text('a')).width('256')];\n");
    assert!(valid.diagnostics.is_empty(), "{:?}", valid.diagnostics.first().map(|d| &d.message));
    let output = check("export const x = () => CarouselItem().loop();\n");
    assert_eq!(output.diagnostics[0].message, "CarouselItem has no modifier .loop()");
}

#[test]
fn markdown_is_checked() {
    let imports = "import { Markdown, Text } from '@oxy.so/bloom-language';\n";
    let check = |body: &str| compile(&format!("{imports}{body}"), "row.tsx");
    let valid = check(
        "export const x = (s, open) => Markdown(s).streaming().size('lg').onLinkPress(open).codeBlock((code) => Text(code));\n",
    );
    assert!(valid.diagnostics.is_empty(), "{:?}", valid.diagnostics.first().map(|d| &d.message));
    let output = check("export const x = (s) => Markdown(s).size('xl');\n");
    assert_eq!(output.diagnostics[0].message, "Unknown markdownSize token 'xl' for .size()");
}

#[test]
fn sliders_are_checked() {
    let imports = "import { Slider } from '@oxy.so/bloom-language';\n";
    let check = |body: &str| compile(&format!("{imports}{body}"), "row.tsx");
    let valid = check(
        "export const x = (v, r, f) => [Slider(v, 'Volume').size('sm').tint('accent').bounds(0, 100).step(5).keyboardStep(10).disabled().thickness('6').thumbSize('xl').fillTint('success').trackTint('muted/20').thumbTint('white').showsValue(false).onCommit(f).valueFormat(f)];\n",
    );
    assert!(valid.diagnostics.is_empty(), "{:?}", valid.diagnostics.first().map(|d| &d.message));
    let cases = [
        ("Slider(v).tint('primary')", "Unknown tone token 'primary' for .tint()"),
        ("Slider(v).thumbTint('gold')", "Unknown color token 'gold' for .thumbTint()"),
        ("Slider(v).labels({})", "Slider has no modifier .labels()"),
    ];
    for (chain, message) in cases {
        let output = check(&format!("export const x = (v) => {chain};\n"));
        assert_eq!(output.diagnostics[0].message, message, "{chain}");
    }
}

#[test]
fn accordions_are_checked() {
    let imports = "import { Accordion, AccordionItem, AccordionTrigger, AccordionContent, Text } from '@oxy.so/bloom-language';\n";
    let check = |body: &str| compile(&format!("{imports}{body}"), "row.tsx");
    let valid = check(
        "export const x = (open) => Accordion(open, AccordionItem('a', AccordionTrigger('A').indicator(Text('+')), AccordionContent(Text('more'))).disabled()).size('sm').allowsMultiple().revealMotion('slide');\n",
    );
    assert!(valid.diagnostics.is_empty(), "{:?}", valid.diagnostics.first().map(|d| &d.message));
    let cases = [
        ("Accordion(o).size('2xl')", "Unknown controlSize token '2xl' for .size()"),
        ("Accordion(o).allowsMultiple(true)", ".allowsMultiple() takes 0 argument(s), not 1"),
        ("AccordionContent().indicator(o)", "AccordionContent has no modifier .indicator()"),
    ];
    for (chain, message) in cases {
        let output = check(&format!("export const x = (o) => {chain};\n"));
        assert_eq!(output.diagnostics[0].message, message, "{chain}");
    }
}

#[test]
fn tooltips_breadcrumbs_and_heatmaps_are_checked() {
    let imports = "import { Tooltip, Breadcrumb, BreadcrumbItem, ActivityHeatmap, Text, VStack } from '@oxy.so/bloom-language';\n";
    let check = |body: &str| compile(&format!("{imports}{body}"), "row.tsx");
    let valid = check(
        "export const x = (open, icon, data, f, menu) => VStack(Tooltip(Text('i'), 'About').presented(open).side('top').openDelay('0').size('md'), Breadcrumb(BreadcrumbItem('Home').link('/').icon(icon).prefix(Text('a')).active(true).disabled().hoverMenu(menu).size('sm')).size('sm').collapses().separatorView(Text('/')).labels({}), ActivityHeatmap(data).days(56).endDate('2026-11-21').levels([1]).emptyTint('mutedFill').cellSize('10').spacing('2xs').weekStart(1).labels({}).onPressDay(f));\n",
    );
    assert!(valid.diagnostics.is_empty(), "{:?}", valid.diagnostics.first().map(|d| &d.message));
    let cases = [
        ("Tooltip(t, 'a').side('middle')", "Unknown tooltipSide token 'middle' for .side()"),
        ("Tooltip(t, 'a').size('lg')", "Unknown tooltipSize token 'lg' for .size()"),
        ("ActivityHeatmap(t).cellSize('big')", "Unknown space token 'big' for .cellSize()"),
        ("Breadcrumb().side('top')", "Breadcrumb has no modifier .side()"),
    ];
    for (chain, message) in cases {
        let output = check(&format!("export const x = (t) => {chain};\n"));
        assert_eq!(output.diagnostics[0].message, message, "{chain}");
    }
}

#[test]
fn videos_are_checked() {
    let imports = "import { Video, VStack } from '@oxy.so/bloom-language';\n";
    let check = |body: &str| compile(&format!("{imports}{body}"), "row.tsx");
    let valid = check(
        "export const x = (player) => VStack(Video(player).contentFit('contain').nativeControls(true).allowsPictureInPicture(false));\n",
    );
    assert!(valid.diagnostics.is_empty(), "{:?}", valid.diagnostics.first().map(|d| &d.message));
    let cases = [("Video(t).contentFit('stretch')", "Unknown contentFit token 'stretch' for .contentFit()")];
    for (chain, message) in cases {
        let output = check(&format!("export const x = (t) => {chain};\n"));
        assert_eq!(output.diagnostics[0].message, message, "{chain}");
    }
}

#[test]
fn one_time_codes_are_checked() {
    let imports = "import { InputOtp } from '@oxy.so/bloom-language';\n";
    let check = |body: &str| compile(&format!("{imports}{body}"), "row.tsx");
    let valid = check(
        "export const x = (code, f) => InputOtp(code).length(4).characters('alphanumeric').onComplete(f).invalid().disabled().groupSize(3).autoFocus();\n",
    );
    assert!(valid.diagnostics.is_empty(), "{:?}", valid.diagnostics.first().map(|d| &d.message));
    let cases = [
        ("InputOtp(t).characters('hex')", "Unknown otpCharacters token 'hex' for .characters()"),
        ("InputOtp(t).placeholder('0')", "InputOtp has no modifier .placeholder()"),
    ];
    for (chain, message) in cases {
        let output = check(&format!("export const x = (t) => {chain};\n"));
        assert_eq!(output.diagnostics[0].message, message, "{chain}");
    }
}

#[test]
fn context_menus_are_checked() {
    let imports = "import { ContextMenu, Item, Divider, Text } from '@oxy.so/bloom-language';\n";
    let check = |body: &str| compile(&format!("{imports}{body}"), "row.tsx");
    let valid = check(
        "export const x = (at, acts, f) => ContextMenu(Text('Hold'), Item('Copy').onPress(f), Divider(), Item('Delete').tag('remove')).actions(acts).presentedAt(at).disabled(false).label('Options').padding('md');\n",
    );
    assert!(valid.diagnostics.is_empty(), "{:?}", valid.diagnostics.first().map(|d| &d.message));
    let cases = [
        ("ContextMenu(Text('a')).presentedAt()", ".presentedAt() takes 1 argument(s), not 0"),
        ("ContextMenu(Text('a')).side('top')", "ContextMenu has no modifier .side()"),
    ];
    for (chain, message) in cases {
        let output = check(&format!("export const x = (t) => {chain};\n"));
        assert_eq!(output.diagnostics[0].message, message, "{chain}");
    }
}

#[test]
fn collapsibles_are_checked() {
    let imports = "import { Collapsible, Text } from '@oxy.so/bloom-language';\n";
    let check = |body: &str| compile(&format!("{imports}{body}"), "row.tsx");
    let valid = check(
        "export const x = (open, motion) => Collapsible(open, Text('a')).revealMotion(motion).revealsOnAppear().keepsMounted(false).padding('md');\n",
    );
    assert!(valid.diagnostics.is_empty(), "{:?}", valid.diagnostics.first().map(|d| &d.message));
    let cases = [
        ("Collapsible(t).keepsMounted()", ".keepsMounted() takes 1 argument(s), not 0"),
        ("Collapsible(t).collapses()", "Collapsible has no modifier .collapses()"),
    ];
    for (chain, message) in cases {
        let output = check(&format!("export const x = (t) => {chain};\n"));
        assert_eq!(output.diagnostics[0].message, message, "{chain}");
    }
}

#[test]
fn a_reveal_takes_a_timed_motion_token() {
    let imports = "import { Accordion, Collapsible, Meter, Text, VStack } from '@oxy.so/bloom-language';\n";
    let check = |body: &str| compile(&format!("{imports}{body}"), "row.tsx");
    // Bloom's timed motions by name, an app's own by its token; a bar's wait is a duration token.
    let valid = check(
        "export const x = (open, app, seen) => VStack(Accordion(open).revealMotion('fade'), Collapsible(true, Text('a')).revealMotion(app), Meter(1).reveal({ visible: seen, once: true, delay: '0' }).revealMotion('pop'), Meter(2).reveal({ visible: seen }).revealMotion(app));\n",
    );
    assert!(valid.diagnostics.is_empty(), "{:?}", valid.diagnostics.first().map(|d| &d.message));
    let cases = [
        // A reveal eases and never springs: Bloom's springs are not timed motions.
        (
            "Collapsible(t).revealMotion('expand')",
            "Unknown timedMotion token 'expand' for .revealMotion()",
            None,
        ),
        (
            "Accordion(t).revealMotion('spring')",
            "Unknown timedMotion token 'spring' for .revealMotion()",
            None,
        ),
        (
            "Meter(1).revealMotion('slid')",
            "Unknown timedMotion token 'slid' for .revealMotion()",
            Some("slide"),
        ),
        ("Meter(1).reveal({ visible: t, duration: 600 })", ".reveal() has no 'duration'", None),
        (
            "Meter(1).reveal({ visible: t, delay: 'fsat' })",
            "Unknown duration token 'fsat' for .reveal()",
            Some("fast"),
        ),
    ];
    for (chain, message, suggestion) in cases {
        let output = check(&format!("export const x = (t) => {chain};\n"));
        assert_eq!(output.diagnostics[0].message, message, "{chain}");
        if let Some(token) = suggestion {
            let help = output.diagnostics[0].help.as_deref().unwrap();
            assert!(help.starts_with(&format!("did you mean '{token}'?")), "{help}");
        }
    }
}

#[test]
fn hover_cards_are_checked() {
    let imports = "import { HoverCard, Text } from '@oxy.so/bloom-language';\n";
    let check = |body: &str| compile(&format!("{imports}{body}"), "row.tsx");
    let valid = check(
        "export const x = (open) => HoverCard(Text('@nate'), Text('Card')).presented(open).openDelay('0').closeDelay('slow').side('top').align('end').padded(false).disabled().label('Nate').padding('xs');\n",
    );
    assert!(valid.diagnostics.is_empty(), "{:?}", valid.diagnostics.first().map(|d| &d.message));
    let cases = [
        ("HoverCard(Text('a'), Text('b')).side('middle')", "Unknown tooltipSide token 'middle' for .side()"),
        ("HoverCard(Text('a'), Text('b')).actions(t)", "HoverCard has no modifier .actions()"),
    ];
    for (chain, message) in cases {
        let output = check(&format!("export const x = (t) => {chain};\n"));
        assert_eq!(output.diagnostics[0].message, message, "{chain}");
    }
}

#[test]
fn a_components_waits_are_duration_tokens() {
    let imports = "import { HoverCard, Text, Tooltip } from '@oxy.so/bloom-language';\n";
    let check = |body: &str| compile(&format!("{imports}{body}"), "row.tsx");
    let valid = check(
        "export const x = [HoverCard(Text('a'), Text('b')).openDelay('400').closeDelay('fast'), Tooltip(Text('i'), 'About').openDelay('1000')];\n",
    );
    assert!(valid.diagnostics.is_empty(), "{:?}", valid.diagnostics.first().map(|d| &d.message));
    let cases = [
        (
            "HoverCard(Text('a'), Text('b')).openDelay('later')",
            "Unknown duration token 'later' for .openDelay()",
            None,
        ),
        (
            "HoverCard(Text('a'), Text('b')).closeDelay('fats')",
            "Unknown duration token 'fats' for .closeDelay()",
            Some("fast"),
        ),
        (
            "Tooltip(Text('i'), 'a').openDelay('1200')",
            "Unknown duration token '1200' for .openDelay()",
            Some("1000"),
        ),
    ];
    for (chain, message, suggestion) in cases {
        let output = check(&format!("export const x = {chain};\n"));
        assert_eq!(output.diagnostics[0].message, message, "{chain}");
        let help = output.diagnostics[0].help.as_deref().unwrap();
        match suggestion {
            Some(token) => assert!(help.starts_with(&format!("did you mean '{token}'?")), "{help}"),
            None => assert!(help.starts_with("duration tokens: 0,"), "{help}"),
        }
    }
}

#[test]
fn a_heatmaps_colour_scale_is_checked() {
    let imports = "import { ActivityHeatmap } from '@oxy.so/bloom-language';\n";
    let check = |body: &str| compile(&format!("{imports}{body}"), "row.tsx");
    let valid = check(
        "export const x = (days) => ActivityHeatmap(days).levels([2, 5]).colorScale(['info', 'warning', 'error']);\n",
    );
    assert!(valid.diagnostics.is_empty(), "{:?}", valid.diagnostics.first().map(|d| &d.message));
    let output = check("export const x = (days) => ActivityHeatmap(days).colorScale();\n");
    assert_eq!(output.diagnostics[0].message, ".colorScale() takes 1 argument(s), not 0");
}

#[test]
fn phone_inputs_are_checked() {
    let imports = "import { PhoneInput } from '@oxy.so/bloom-language';\n";
    let check = |body: &str| compile(&format!("{imports}{body}"), "row.tsx");
    let valid = check(
        "export const x = (phone, country, list, icon) => PhoneInput(phone, 'Phone').country(country).countries(list).placeholder('5').description('d').required().showsInfo().size('sm').invalid().disabled().trailingIcon(icon).labels({});\n",
    );
    assert!(valid.diagnostics.is_empty(), "{:?}", valid.diagnostics.first().map(|d| &d.message));
    let cases = [
        ("PhoneInput(t).size('2xl')", "Unknown controlSize token '2xl' for .size()"),
        ("PhoneInput(t).showsInfo(true)", ".showsInfo() takes 0 argument(s), not 1"),
        ("PhoneInput(t).keyboard('numeric')", "PhoneInput has no modifier .keyboard()"),
    ];
    for (chain, message) in cases {
        let output = check(&format!("export const x = (t) => {chain};\n"));
        assert_eq!(output.diagnostics[0].message, message, "{chain}");
    }
}

#[test]
fn input_groups_are_checked() {
    let imports = "import { InputGroup, InputGroupAddon, TextField } from '@oxy.so/bloom-language';\n";
    let check = |body: &str| compile(&format!("{imports}{body}"), "row.tsx");
    let valid = check(
        "export const x = (text) => InputGroup(InputGroupAddon('https://').divider().flush(false), TextField(text, 'Domain')).size('sm').invalid().disabled();\n",
    );
    assert!(valid.diagnostics.is_empty(), "{:?}", valid.diagnostics.first().map(|d| &d.message));
    let cases = [
        ("InputGroup().size('2xl')", "Unknown controlSize token '2xl' for .size()"),
        ("InputGroupAddon('@').size('sm')", "InputGroupAddon has no modifier .size()"),
        ("InputGroup().divider()", "InputGroup has no modifier .divider()"),
    ];
    for (chain, message) in cases {
        let output = check(&format!("export const x = () => {chain};\n"));
        assert_eq!(output.diagnostics[0].message, message, "{chain}");
    }
}

#[test]
fn social_buttons_are_checked() {
    let imports = "import { SocialButton } from '@oxy.so/bloom-language';\n";
    let check = |body: &str| compile(&format!("{imports}{body}"), "row.tsx");
    let valid = check(
        "export const x = (f) => SocialButton('google', 'Use Google').size('sm').style('white').iconOnly().fullWidth().intent('signUp').link('/oauth').disabled().onPress(f);\n",
    );
    assert!(valid.diagnostics.is_empty(), "{:?}", valid.diagnostics.first().map(|d| &d.message));
    let cases = [
        ("SocialButton('oxy').style('solid')", "Unknown socialButtonStyle token 'solid' for .style()"),
        ("SocialButton('oxy').size('lg')", "Unknown socialButtonSize token 'lg' for .size()"),
        ("SocialButton('oxy').intent('login')", "Unknown socialIntent token 'login' for .intent()"),
    ];
    for (chain, message) in cases {
        let output = check(&format!("export const x = () => {chain};\n"));
        assert_eq!(output.diagnostics[0].message, message, "{chain}");
    }
}

#[test]
fn media_galleries_are_checked() {
    let imports = "import { Gallery, Image, Text } from '@oxy.so/bloom-language';\n";
    let check = |body: &str| compile(&format!("{imports}{body}"), "row.tsx");
    let valid = check(
        "export const x = (open, page, items, f) => Image('a').fullScreenCover(open, Gallery(items).page(page).style('page').pageIndicator('thumbnails').mediaCorner('full').nativeControls(true).videoOverlay(() => Text('v')).sourceAnchors(['a']).labels({}));\n",
    );
    assert!(valid.diagnostics.is_empty(), "{:?}", valid.diagnostics.first().map(|d| &d.message));
    let cases = [
        ("Gallery(t).style('sheet')", "Unknown galleryStyle token 'sheet' for .style()"),
        ("Gallery(t).pageIndicator('bars')", "Unknown galleryIndicator token 'bars' for .pageIndicator()"),
        ("Gallery(t).padding('md')", "Gallery has no modifier .padding()"),
        ("Text('a').fullScreenCover(t)", ".fullScreenCover() takes 2 argument(s), not 1"),
    ];
    for (chain, message) in cases {
        let output = check(&format!("export const x = (t) => {chain};\n"));
        assert_eq!(output.diagnostics[0].message, message, "{chain}");
    }
}

#[test]
fn inline_markdown_is_checked() {
    let imports = "import { InlineMarkdown, Text } from '@oxy.so/bloom-language';\n";
    let check = |body: &str| compile(&format!("{imports}{body}"), "row.tsx");
    let valid = check(
        "export const x = (s, f, g, h) => Text(InlineMarkdown(s).streaming().onLinkPress(f).plainRun(g).linkView(h).suffix(Text(' more')));\n",
    );
    assert!(valid.diagnostics.is_empty(), "{:?}", valid.diagnostics.first().map(|d| &d.message));
    let output = check("export const x = (s) => InlineMarkdown(s).codeBlock(s);\n");
    assert_eq!(output.diagnostics[0].message, "InlineMarkdown has no modifier .codeBlock()");
}

#[test]
fn pressable_spans_and_element_runs_compile() {
    // A span with a press, an element run whose render function hands `Link asChild` a span,
    // and inline markdown whose plain runs are strings beside spans: the runtime draws each.
    let imports = "import { Embed, InlineMarkdown, RawText, Text } from '@oxy.so/bloom-language';\nimport { Link } from 'expo-router';\n";
    let check = |body: &str| compile(&format!("{imports}{body}"), "row.tsx");
    let valid = check(concat!(
        "export const x = (s, f) => RawText('Hi ', Embed((render) => <Link href=\"/@b\" push asChild>{render(Text('@b').foreground('primary'))}</Link>), ', see ', Text('oxy.so').foreground('primary').onPress(f), '.').onLongPress(f);\n",
        "export const y = (s, f) => RawText(InlineMarkdown(s).plainRun((t) => [t, Text('@b').onPress(f)]).suffix([Text(' more').onPress(f), ' 1/2']));\n",
    ));
    assert!(valid.diagnostics.is_empty(), "{:?}", valid.diagnostics.first().map(|d| &d.message));
    // A span is a text: its modifiers are still the spec's.
    let output = check("export const x = (f) => Text('a ', Text('b').onPress(f).spacing('md'));\n");
    assert_eq!(output.diagnostics[0].message, "Text has no modifier .spacing()");
}

#[test]
fn own_screens_and_providers_with_props_compile() {
    // A screen() branch that is a surface of its own, and a provider with props or none.
    let imports = "import { CallScreen, Embed, Text } from '@oxy.so/bloom-language';\n";
    let check = |body: &str| compile(&format!("{imports}{body}"), "call.tsx");
    let valid = check(concat!(
        "export const x = (end, P) => CallScreen('Ana', 'active', { controls: { onEndCall: end } }).colorScope('dark').ownScreen();\n",
        "export const y = (on, P) => Embed(<Viewer />).ownScreen(on);\n",
        "export const z = (s, P) => Text('a').title('Chats').provider(s ? undefined : P, { context: 'unread' });\n",
    ));
    assert!(valid.diagnostics.is_empty(), "{:?}", valid.diagnostics.first().map(|d| &d.message));
    // A provider takes its component and its props, no more.
    let output = check("export const x = (P) => Text('a').provider(P, {}, 1);\n");
    assert!(!output.diagnostics.is_empty());
}

#[test]
fn a_role_may_be_none() {
    // A role chosen at render that may be none (Mention's suggested profile tile).
    let imports = "import { Text, VStack } from '@oxy.so/bloom-language';\n";
    let check = |body: &str| compile(&format!("{imports}{body}"), "tile.tsx");
    let valid = check(concat!(
        "export const x = (go) => VStack(Text('a')).onPress(go).pressScale().role(go ? 'link' : undefined);\n",
        "export const y = () => VStack(Text('a')).role(undefined);\n",
    ));
    assert!(valid.diagnostics.is_empty(), "{:?}", valid.diagnostics.first().map(|d| &d.message));
    let output = check("export const x = () => VStack(Text('a')).role('linky');\n");
    assert!(!output.diagnostics.is_empty());
}

#[test]
fn sortable_chip_rows_are_checked() {
    let imports = "import { SortableChipRow, SortableChip, Text, Button } from '@oxy.so/bloom-language';\n";
    let check = |body: &str| compile(&format!("{imports}{body}"), "row.tsx");
    let valid = check(
        "export const x = (f, g) => SortableChipRow(SortableChip('a', 'A', Text('A'))).onReorder(f).onDragChange(g).trailing(Button(Text('Add'))).disabled().label('Links');\n",
    );
    assert!(valid.diagnostics.is_empty(), "{:?}", valid.diagnostics.first().map(|d| &d.message));
    let cases = [
        ("SortableChipRow().columns(2)", "SortableChipRow has no modifier .columns()"),
        ("SortableChip('a', 'A', Text('A')).padding('md')", "SortableChip has no modifier .padding()"),
    ];
    for (chain, message) in cases {
        let output = check(&format!("export const x = () => {chain};\n"));
        assert_eq!(output.diagnostics[0].message, message, "{chain}");
    }
}

#[test]
fn viewports_are_checked() {
    let imports = "import { Viewport, Text } from '@oxy.so/bloom-language';\n";
    let check = |body: &str| compile(&format!("{imports}{body}"), "row.tsx");
    let valid = check("export const x = () => Viewport(Viewport(Text('A')).root());\n");
    assert!(valid.diagnostics.is_empty(), "{:?}", valid.diagnostics.first().map(|d| &d.message));
    let cases = [
        ("Viewport(Text('A')).padding('md')", "Viewport has no modifier .padding()"),
        ("Viewport(Text('A')).root(true)", ".root() takes 0 argument(s), not 1"),
    ];
    for (chain, message) in cases {
        let output = check(&format!("export const x = () => {chain};\n"));
        assert_eq!(output.diagnostics[0].message, message, "{chain}");
    }
}

#[test]
fn agent_avatars_are_checked() {
    let imports = "import { AgentAvatar } from '@oxy.so/bloom-language';\n";
    let check = |body: &str| compile(&format!("{imports}{body}"), "row.tsx");
    let valid = check(
        "export const x = (c) => AgentAvatar(c, { reactionKey: 1 }).size('xl').mood('sad').paused(true).interactive().portrait(false).label('Ana');\n",
    );
    assert!(valid.diagnostics.is_empty(), "{:?}", valid.diagnostics.first().map(|d| &d.message));
    let cases = [
        ("AgentAvatar(c).mood('happy')", "Unknown agentMood token 'happy' for .mood()"),
        ("AgentAvatar(c).size('huge')", "Unknown avatarSize token 'huge' for .size()"),
        ("AgentAvatar(c).tint('lime')", "AgentAvatar has no modifier .tint()"),
    ];
    for (chain, message) in cases {
        let output = check(&format!("export const x = (c) => {chain};\n"));
        assert_eq!(output.diagnostics[0].message, message, "{chain}");
    }
}

#[test]
fn the_chat_composer_family_is_checked() {
    let imports =
        "import { ChatComposer, ComposerBanner, SuggestionList, VStack } from '@oxy.so/bloom-language';\n";
    let check = |body: &str| compile(&format!("{imports}{body}"), "row.tsx");
    let valid = check(
        "export const x = (t, i, s, g, m) => VStack(ChatComposer(t).disabled(), ComposerBanner('reply', 'Ana').tint('success/half'), SuggestionList('mention', s).size('sm').loading());\n",
    );
    assert!(valid.diagnostics.is_empty(), "{:?}", valid.diagnostics.first().map(|d| &d.message));
    let cases = [
        ("ComposerBanner('reply', 'a').tint('gold')", "Unknown color token 'gold' for .tint()"),
        ("SuggestionList('mention', i).size('2xl')", "Unknown controlSize token '2xl' for .size()"),
        ("ChatComposer(i).tint('accent')", "ChatComposer has no modifier .tint()"),
    ];
    for (chain, message) in cases {
        let output = check(&format!("export const x = (i) => {chain};\n"));
        assert_eq!(output.diagnostics[0].message, message, "{chain}");
    }
}

#[test]
fn chart_cards_are_checked() {
    let imports =
        "import { ChartCardSurface, ChartPlot, Sparkline, VStack } from '@oxy.so/bloom-language';\n";
    let check = |body: &str| compile(&format!("{imports}{body}"), "row.tsx");
    let valid = check(
        "export const x = (d) => VStack(ChartPlot(d).style('overlap').shape('sharp').gridLines([0, 1]).palette(6).tint('positive').referenceLine(0.5).bars([0.1]).labels(['a']), ChartCardSurface(d).spacing('sm'), Sparkline(d).tint('negative'));\n",
    );
    assert!(valid.diagnostics.is_empty(), "{:?}", valid.diagnostics.first().map(|d| &d.message));
    let cases = [
        ("ChartPlot(d).style('percent')", "Unknown chartPlotStyle token 'percent' for .style()"),
        ("ChartPlot(d).shape('step')", "Unknown chartShape token 'step' for .shape()"),
        ("ChartPlot(d).tint('primary')", "Unknown sparklineTone token 'primary' for .tint()"),
        ("ChartPlot(d).filled()", "ChartPlot has no modifier .filled()"),
        ("Sparkline(d).tint('primary')", "Unknown sparklineTone token 'primary' for .tint()"),
        ("ChartCardSurface(d).spacing('roomy')", "Unknown space token 'roomy' for .spacing()"),
    ];
    for (chain, message) in cases {
        let output = check(&format!("export const x = (d) => {chain};\n"));
        assert_eq!(output.diagnostics[0].message, message, "{chain}");
    }
}

#[test]
fn the_ai_chat_is_checked() {
    let imports = "import { AiChatAssistantMessage, AiChatMessageLine, AiChatUserMessage, VStack } from '@oxy.so/bloom-language';\n";
    let check = |body: &str| compile(&format!("{imports}{body}"), "row.tsx");
    let valid = check(
        "export const x = (t) => VStack(AiChatUserMessage(AiChatMessageLine(t)).id('u'), AiChatAssistantMessage(AiChatMessageLine(t).tint('secondary').selectable(false)).id('a'));\n",
    );
    assert!(valid.diagnostics.is_empty(), "{:?}", valid.diagnostics.first().map(|d| &d.message));
    let cases = [
        ("AiChatMessageLine(t).tint('muted')", "Unknown aiChatLineTone token 'muted' for .tint()"),
        ("AiChatUserMessage(t).tint('primary')", "AiChatUserMessage has no modifier .tint()"),
    ];
    for (chain, message) in cases {
        let output = check(&format!("export const x = (t) => {chain};\n"));
        assert_eq!(output.diagnostics[0].message, message, "{chain}");
    }
}

#[test]
fn the_chat_media_is_checked() {
    let imports = "import { ImageMessage, VStack } from '@oxy.so/bloom-language';\n";
    let check = |body: &str| compile(&format!("{imports}{body}"), "row.tsx");
    let valid = check("export const x = (s) => VStack(ImageMessage(s).placeholderTint('mutedFill'));\n");
    assert!(valid.diagnostics.is_empty(), "{:?}", valid.diagnostics.first().map(|d| &d.message));
    let cases = [("ImageMessage(s).bubbleTint('blue')", "Unknown color token 'blue' for .bubbleTint()")];
    for (chain, message) in cases {
        let output = check(&format!("export const x = (s) => {chain};\n"));
        assert_eq!(output.diagnostics[0].message, message, "{chain}");
    }
}

#[test]
fn listings_and_media_are_checked() {
    let imports = "import { FollowButton, ListingHeader, ListingPhotoGrid, MapPriceMarker, VStack } from '@oxy.so/bloom-language';\n";
    let check = |body: &str| compile(&format!("{imports}{body}"), "row.tsx");
    let valid = check(
        "export const x = (b, p) => VStack(FollowButton(b).style('outline').tint('neutral').size('lg').loading(), ListingHeader('a').size('medium'), ListingPhotoGrid(p).style('carousel'), MapPriceMarker('€1').style('visited').size('compact'));\n",
    );
    assert!(valid.diagnostics.is_empty(), "{:?}", valid.diagnostics.first().map(|d| &d.message));
    let cases = [
        ("FollowButton(b).size('xl')", "Unknown followButtonSize token 'xl' for .size()"),
        ("ListingHeader('a').size('small')", "Unknown listingHeaderSize token 'small' for .size()"),
        ("ListingPhotoGrid(b).style('mosaic')", "Unknown listingPhotoLayout token 'mosaic' for .style()"),
        ("MapPriceMarker('a').style('selected')", "Unknown mapMarkerState token 'selected' for .style()"),
        ("MapPriceMarker('a').size('large')", "Unknown mapPriceMarkerSize token 'large' for .size()"),
    ];
    for (chain, message) in cases {
        let output = check(&format!("export const x = (b) => {chain};\n"));
        assert_eq!(output.diagnostics[0].message, message, "{chain}");
    }
}

#[test]
fn the_checkout_sheet_is_checked() {
    let imports = "import { CheckoutSheet } from '@oxy.so/bloom-language';\n";
    let check = |body: &str| compile(&format!("{imports}{body}"), "row.tsx");
    let valid = check("export const x = (o) => CheckoutSheet(o).label('Checkout');\n");
    assert!(valid.diagnostics.is_empty(), "{:?}", valid.diagnostics.first().map(|d| &d.message));
    let output = check("export const x = (o) => CheckoutSheet(o).style('solid');\n");
    assert_eq!(output.diagnostics[0].message, "CheckoutSheet has no modifier .style()");
}

#[test]
fn the_stay_filters_are_checked() {
    let imports =
        "import { FeatureFilter, FilterTriggerButton, PriceRangeFilter } from '@oxy.so/bloom-language';\n";
    let check = |body: &str| compile(&format!("{imports}{body}"), "row.tsx");
    let valid = check(
        "export const x = (s, r) => [FeatureFilter(s).style('checkboxes'), \
         FilterTriggerButton(2).size('lg').disabled(), PriceRangeFilter(r, { min: 0, max: 9 }).style('log')];\n",
    );
    assert!(valid.diagnostics.is_empty(), "{:?}", valid.diagnostics.first().map(|d| &d.message));
    let output = check("export const x = (s) => FeatureFilter(s).style('grid');\n");
    assert_eq!(output.diagnostics[0].message, "Unknown featureFilterStyle token 'grid' for .style()");
    let output = check("export const x = () => FilterTriggerButton(1).size('xl');\n");
    assert_eq!(output.diagnostics[0].message, "Unknown filterTriggerSize token 'xl' for .size()");
    let output = check("export const x = (r) => PriceRangeFilter(r, {}).tint('accent');\n");
    assert_eq!(output.diagnostics[0].message, "PriceRangeFilter has no modifier .tint()");
}

#[test]
fn the_call_screens_are_checked() {
    let imports = "import { CallScreen } from '@oxy.so/bloom-language';\n";
    let check = |body: &str| compile(&format!("{imports}{body}"), "row.tsx");
    let valid =
        check("export const x = (n) => CallScreen(n, 'active').style('video').size('md').tint('primary');\n");
    assert!(valid.diagnostics.is_empty(), "{:?}", valid.diagnostics.first().map(|d| &d.message));
    let output = check("export const x = (n) => CallScreen(n, 'active').style('audio');\n");
    assert_eq!(output.diagnostics[0].message, "Unknown callMode token 'audio' for .style()");
}

#[test]
fn the_story_viewer_is_checked() {
    let imports = "import { StoryViewer, VStack } from '@oxy.so/bloom-language';\n";
    let check = |body: &str| compile(&format!("{imports}{body}"), "row.tsx");
    let valid = check(
        "export const x = (p, s, n) => VStack(StoryViewer(s, 0, { name: 'Ana', time: '2h' }).label('Story'));\n",
    );
    assert!(valid.diagnostics.is_empty(), "{:?}", valid.diagnostics.first().map(|d| &d.message));
}

#[test]
fn the_message_bubbles_are_checked() {
    let imports = "import { MessageBubble, TypingBubble, VStack } from '@oxy.so/bloom-language';\n";
    let check = |body: &str| compile(&format!("{imports}{body}"), "row.tsx");
    let valid = check(
        "export const x = (t, items) => VStack(MessageBubble('outgoing', t).groupPosition('last').mediaFit('inset').tail().metaOverlay(false).senderTint('success/half'), TypingBubble().label('Ana is typing'));\n",
    );
    assert!(valid.diagnostics.is_empty(), "{:?}", valid.diagnostics.first().map(|d| &d.message));
    for (call, message) in [
        (
            "MessageBubble('incoming', t).groupPosition('top')",
            "Unknown messagePosition token 'top' for .groupPosition()",
        ),
        (
            "MessageBubble('incoming', t).mediaFit('cover')",
            "Unknown messageMediaFit token 'cover' for .mediaFit()",
        ),
        ("MessageBubble('incoming', t).senderTint('pink')", "Unknown color token 'pink' for .senderTint()"),
        ("TypingBubble().tail()", "TypingBubble has no modifier .tail()"),
    ] {
        let output = check(&format!("export const x = (t) => {call};\n"));
        assert_eq!(output.diagnostics.first().map(|d| d.message.as_str()), Some(message), "{call}");
    }
}

#[test]
fn the_map_chrome_is_checked() {
    let imports = "import { MapControls } from '@oxy.so/bloom-language';\n";
    let check = |body: &str| compile(&format!("{imports}{body}"), "row.tsx");
    let valid = check("export const x = (s, o) => [MapControls(o).axis('horizontal').align('start')];\n");
    assert!(valid.diagnostics.is_empty(), "{:?}", valid.diagnostics.first().map(|d| &d.message));
}

#[test]
fn the_listing_actions_are_checked() {
    let imports = "import { ListingActionBar, MortgageCalculator, RentalActionCard, SaleActionCard, VStack } from '@oxy.so/bloom-language';\n";
    let check = |body: &str| compile(&format!("{imports}{body}"), "row.tsx");
    let valid = check(
        "export const x = () => VStack(ListingActionBar('$1', 'Apply').loading().disabled(), MortgageCalculator().style('split'), RentalActionCard('$1').loading(), SaleActionCard('$1').loading());\n",
    );
    assert!(valid.diagnostics.is_empty(), "{:?}", valid.diagnostics.first().map(|d| &d.message));
    let cases = [
        ("MortgageCalculator().style('wide')", "Unknown mortgageLayout token 'wide' for .style()"),
        ("RentalActionCard('a').pressed(true)", "RentalActionCard has no modifier .pressed()"),
        ("ListingActionBar('a', 'b').style('auto')", "ListingActionBar has no modifier .style()"),
    ];
    for (chain, message) in cases {
        let output = check(&format!("export const x = () => {chain};\n"));
        assert_eq!(output.diagnostics[0].message, message, "{chain}");
    }
}

#[test]
fn the_listing_editor_is_checked() {
    let imports = "import { ListingPreviewPane, VStack } from '@oxy.so/bloom-language';\n";
    let check = |body: &str| compile(&format!("{imports}{body}"), "row.tsx");
    let valid = check("export const x = (l) => VStack(ListingPreviewPane(l));\n");
    assert!(valid.diagnostics.is_empty(), "{:?}", valid.diagnostics.first().map(|d| &d.message));
}

#[test]
fn the_price_insights_are_checked() {
    let imports = "import { PriceEstimate, PricePerAreaComparison, VStack } from '@oxy.so/bloom-language';\n";
    let check = |body: &str| compile(&format!("{imports}{body}"), "row.tsx");
    let valid = check(
        "export const x = (r) => VStack(PriceEstimate(1, 2, 'high').padding('md'), PricePerAreaComparison(r).label('Price per m²'));\n",
    );
    assert!(valid.diagnostics.is_empty(), "{:?}", valid.diagnostics.first().map(|d| &d.message));
    let output = check("export const x = (r) => PricePerAreaComparison(r).style('bars');\n");
    assert_eq!(output.diagnostics[0].message, "PricePerAreaComparison has no modifier .style()");
}

#[test]
fn the_action_bars_orientation_and_tone_are_checked() {
    let imports = "import { Action, ActionBar } from '@oxy.so/bloom-language';\n";
    let check = |body: &str| compile(&format!("{imports}{body}"), "row.tsx");
    let valid = check(
        "export const x = (i) => ActionBar(Action(i, 'Like')).axis('vertical').size('lg').tint('onImage').showZeroCounts();\n",
    );
    assert!(valid.diagnostics.is_empty(), "{:?}", valid.diagnostics.first().map(|d| &d.message));
    let output = check("export const x = (i) => ActionBar(Action(i, 'Like')).tint('accent');\n");
    assert_eq!(output.diagnostics[0].message, "Unknown engagementBarTone token 'accent' for .tint()");
    let output = check("export const x = (i) => Action(i, 'Like').showZeroCounts();\n");
    assert_eq!(output.diagnostics[0].message, "Action has no modifier .showZeroCounts()");
}

#[test]
fn the_other_secondary_looks_are_checked() {
    let imports = "import { AiChatShell, CheckoutSheet, FollowButton, ListingHeaderAction, Sparkline, VStack } from '@oxy.so/bloom-language';\n";
    let check = |body: &str| compile(&format!("{imports}{body}"), "row.tsx");
    let valid = check(
        "export const x = (b, c, o, s) => VStack(FollowButton(b).material('lens').iconOnly(), ListingHeaderAction('Save').iconOnly(), AiChatShell(c, s).sidebarSurface('docked').sidebarScrollbarSide('start').surface(false), Sparkline(s).shape('sharp').filled(), CheckoutSheet(o).methodTitleAlign('center').methodTitleVariant('title-2-bold'));\n",
    );
    assert!(valid.diagnostics.is_empty(), "{:?}", valid.diagnostics.first().map(|d| &d.message));
    let cases = [
        ("FollowButton(b).material('glass')", "Unknown buttonMaterial token 'glass' for .material()"),
        ("Sparkline(b).shape('round')", "Unknown chartShape token 'round' for .shape()"),
        (
            "CheckoutSheet(b).methodTitleAlign('start')",
            "Unknown methodTitleAlign token 'start' for .methodTitleAlign()",
        ),
        (
            "CheckoutSheet(b).methodTitleVariant('title-2')",
            "Unknown typeRamp token 'title-2' for .methodTitleVariant()",
        ),
        (
            "AiChatShell(b, {}).sidebarScrollbarSide('left')",
            "Unknown scrollbarSide token 'left' for .sidebarScrollbarSide()",
        ),
    ];
    for (chain, message) in cases {
        let output = check(&format!("export const x = (b) => {chain};\n"));
        assert_eq!(output.diagnostics[0].message, message, "{chain}");
    }
}

#[test]
fn a_border_width_near_miss_names_the_width_it_meant() {
    let output = compile(
        "import { Shape } from '@oxy.so/bloom-language';\nexport const x = Shape('heart').stroke('primary', 'thickk');\n",
        "row.tsx",
    );
    assert!(output.diagnostics[0].help.as_deref().unwrap().starts_with("did you mean 'thick'?"));
}

#[test]
fn values_inside_blooms_own_data_are_bindings() {
    let imports =
        "import { CallScreen, ListItem, MailRow, MapControls, VStack } from '@oxy.so/bloom-language';\n";
    let check = |body: &str| compile(&format!("{imports}{body}"), "row.tsx");
    let valid = check(
        "export const x = (v, s, c, d) => VStack(CallScreen('a', 'active').muted([v, s]).speaker([v, s]).videoOn([v, s]).screenSharing([v, s]).localVideoCorner([v, s]), MailRow(d).starred([v, s]), MapControls().tilted([v, s]));\n",
    );
    assert!(valid.diagnostics.is_empty(), "{:?}", valid.diagnostics.first().map(|d| &d.message));
    let cases = [("ListItem('a').starred([v, s])", "ListItem has no modifier .starred()")];
    for (chain, message) in cases {
        let output = check(&format!("export const x = (v, s, c) => {chain};\n"));
        assert_eq!(output.diagnostics[0].message, message, "{chain}");
    }
}

const GLASS_IMPORTS: &str = "import { Button, FAB, HStack, Icon, ScrollView, Text, VStack, regular, identity, useNamespace } from '@oxy.so/bloom-language';
import { GlyphIosShare } from '@oxy.so/bloom/icons/GlyphIosShare';
";

fn glass(body: &str) -> crate::Output {
    compile(&format!("{GLASS_IMPORTS}{body}"), "glass.tsx")
}

fn messages(diagnostics: &[crate::Diagnostic]) -> Vec<&str> {
    diagnostics.iter().map(|d| d.message.as_str()).collect()
}

#[test]
fn glass_on_glass_is_an_error() {
    let output = glass("export const x = () => VStack(HStack(Text('a')).glass()).glass();\n");
    assert_eq!(messages(&output.diagnostics), ["glass on glass: this glass is inside another glass"]);
    assert!(output.diagnostics[0].rendered.starts_with("error[bloom]"));
    // `identity` draws no glass, and a glass beside another is not on it.
    let fine = glass("export const x = () => VStack(HStack(Text('a')).glass()).glass(identity);\n");
    assert!(fine.diagnostics.is_empty());
    // A FAB is always on glass.
    let fab = glass("export const x = () => HStack(FAB(Icon(GlyphIosShare)).label('Share')).glass();\n");
    assert_eq!(messages(&fab.diagnostics), ["glass on glass: this glass is inside another glass"]);
}

#[test]
fn glass_in_scrolling_content_is_a_warning_unless_it_says_so() {
    let output = glass("export const x = () => ScrollView(HStack(Text('a')).glass());\n");
    assert!(output.diagnostics.is_empty());
    assert_eq!(
        messages(&output.warnings),
        ["glass in scrolling content: glass belongs to the navigation layer"]
    );
    assert!(output.warnings[0].rendered.starts_with("warning[bloom]"));
    let opted = glass("export const x = () => ScrollView(HStack(Text('a')).glass().inContent());\n");
    assert!(opted.warnings.is_empty());
}

#[test]
fn an_icon_only_control_needs_a_label() {
    let output = glass("export const x = () => Button(Icon(GlyphIosShare)).style('subtle');\n");
    assert_eq!(messages(&output.diagnostics), ["an icon-only Button has no .label()"]);
    let fab = glass("export const x = () => FAB(Icon(GlyphIosShare));\n");
    assert_eq!(messages(&fab.diagnostics), ["an icon-only FAB has no .label()"]);
    let labelled = glass("export const x = () => Button(Icon(GlyphIosShare)).label('Share');\n");
    assert!(labelled.diagnostics.is_empty());
    let worded = glass("export const x = () => Button(Icon(GlyphIosShare), Text('Share'));\n");
    assert!(worded.diagnostics.is_empty());
}

#[test]
fn a_glass_value_is_checked_through_its_methods_and_hoists() {
    let output = glass(
        "export function X() {\n  return HStack(Text('a')).glass(regular.interactive(false).tint('primary', 'subtle'));\n}\n",
    );
    assert!(output.diagnostics.is_empty(), "{:?}", messages(&output.diagnostics));
    assert_eq!(output.hoisted, 1);
    let wrong = glass("export const x = () => HStack().glass(regular.interactive(false).tint('blue'));\n");
    assert_eq!(messages(&wrong.diagnostics), ["Unknown colorRole token 'blue' for .tint()"]);
}

const ENVIRONMENT_IMPORTS: &str =
    "import { Button, HStack, Text, VStack, defineEnvironment } from '@oxy.so/bloom-language';
";

fn environment(body: &str) -> crate::Output {
    compile(&format!("{ENVIRONMENT_IMPORTS}{body}"), "environment.tsx")
}

#[test]
fn environment_values_are_checked() {
    let fine = environment(
        "const Compact = defineEnvironment('compact', false);\nexport const x = () => VStack(Text('a')).environment(Compact, true).disabled().controlSize('sm').buttonStyle('glass');\n",
    );
    assert!(fine.diagnostics.is_empty(), "{:?}", messages(&fine.diagnostics));
    let wrong = environment(
        "const Compact = defineEnvironment('compact', false);\nexport const x = () => VStack().environment(Compact, 'yes');\n",
    );
    assert_eq!(messages(&wrong.diagnostics), [".environment() sets a boolean value to a string"]);
    let named = environment("const name = 'c';\nexport const Compact = defineEnvironment(name, false);\n");
    assert_eq!(messages(&named.diagnostics), ["defineEnvironment() takes its name as a string literal"]);
    let object = environment("export const Theme = defineEnvironment('theme', { dark: true });\n");
    assert_eq!(
        messages(&object.diagnostics),
        ["defineEnvironment() takes a literal default: a string, a number, a boolean, null or undefined"]
    );
    let size = environment("export const x = () => HStack().controlSize('xxl');\n");
    assert_eq!(messages(&size.diagnostics), ["Unknown controlSize token 'xxl' for .controlSize()"]);
    let style = environment("export const x = () => HStack().buttonStyle('shiny');\n");
    assert_eq!(messages(&style.diagnostics), ["Unknown buttonStyle token 'shiny' for .buttonStyle()"]);
}

#[test]
fn a_glass_button_style_is_glass() {
    let fine = environment("export const x = () => Button(Text('Done')).style('glassProminent');\n");
    assert!(fine.diagnostics.is_empty(), "{:?}", messages(&fine.diagnostics));
    let nested = environment("export const x = () => HStack(Button(Text('Done')).style('glass')).glass();\n");
    assert_eq!(messages(&nested.diagnostics), ["glass on glass: this glass is inside another glass"]);
}

#[test]
fn an_environment_key_is_static() {
    let output = environment(
        "const Compact = defineEnvironment('compact', false);\nexport function X() {\n  return VStack(Text('a')).environment(Compact, true);\n}\n",
    );
    assert!(output.diagnostics.is_empty(), "{:?}", messages(&output.diagnostics));
    assert_eq!(output.hoisted, 1);
}

const MODIFIER_IMPORTS: &str =
    "import { HStack, Text, VStack, defineModifier } from '@oxy.so/bloom-language';
";

fn modifier(body: &str) -> crate::Output {
    compile(&format!("{MODIFIER_IMPORTS}{body}"), "modifier.tsx")
}

#[test]
fn a_custom_modifier_is_checked_where_it_is_defined() {
    let fine = modifier(
        "export const card = defineModifier((v) => v.padding('md').background('card').corner('lg').when('md', (w) => w.padding('lg')));\nexport const tag = defineModifier((v, tone) => v.padding('horizontal', 'xs').background(tone));\n",
    );
    assert!(fine.diagnostics.is_empty(), "{:?}", messages(&fine.diagnostics));
    let token = modifier("export const card = defineModifier((v) => v.padding('mdd'));\n");
    assert_eq!(messages(&token.diagnostics), ["Unknown padding token 'mdd' for .padding()"]);
    let text = modifier("export const two = defineModifier((v) => v.padding('md').lines(2));\n");
    assert_eq!(messages(&text.diagnostics), ["A modifier cannot chain .lines(): it applies to any view"]);
}

#[test]
fn a_chain_that_applies_a_custom_modifier_hoists_like_the_chain_it_stands_for() {
    let output = modifier(
        "const card = defineModifier((v) => v.padding('md').corner('lg'));\nexport function Storage() {\n  return VStack(Text('Storage')).modifier(card);\n}\n",
    );
    assert!(output.diagnostics.is_empty(), "{:?}", messages(&output.diagnostics));
    assert_eq!(output.hoisted, 1);
    assert!(
        output.code.contains("const _bloomStatic0 = VStack(Text(\"Storage\")).modifier(card);"),
        "{}",
        output.code
    );
}

const TOOLBAR_IMPORTS: &str =
    "import { Button, TopToolbar, Icon, Text, ToolbarGroup, ToolbarSpacer } from '@oxy.so/bloom-language';
import { GlyphIosShare } from '@oxy.so/bloom/icons/GlyphIosShare';
";

fn toolbar(body: &str) -> crate::Output {
    compile(&format!("{TOOLBAR_IMPORTS}{body}"), "toolbar.tsx")
}

#[test]
fn toolbar_groups_follow_apples_limits() {
    let fine = toolbar(
        "const S = Button(Icon(GlyphIosShare)).label('Share');\nexport const x = () => TopToolbar('Edit').toolbar(ToolbarGroup(S, S), ToolbarSpacer('fixed'), ToolbarGroup(S), ToolbarSpacer(), Button(Text('Done')).style('glassProminent'));\n",
    );
    assert!(fine.diagnostics.is_empty() && fine.warnings.is_empty(), "{:?}", messages(&fine.warnings));
    let many = toolbar(
        "const S = Button(Icon(GlyphIosShare)).label('Share');\nexport const x = () => TopToolbar('Edit').toolbar(ToolbarGroup(S), ToolbarGroup(S), ToolbarGroup(S), ToolbarGroup(S));\n",
    );
    assert_eq!(messages(&many.warnings), ["4 toolbar groups: a toolbar has at most three"]);
    let mixed = toolbar(
        "export const x = () => ToolbarGroup(Button(Icon(GlyphIosShare)).label('Share'), Button(Text('Done')));\n",
    );
    assert_eq!(messages(&mixed.warnings), ["a toolbar group mixes text and icon buttons"]);
}

const PHASE_IMPORTS: &str = "import { HStack, Icon, Text, defineKeyframes } from '@oxy.so/bloom-language';
import { GlyphIosShare } from '@oxy.so/bloom/icons/GlyphIosShare';
";

fn phases(body: &str) -> crate::Output {
    compile(&format!("{PHASE_IMPORTS}{body}"), "phases.tsx")
}

#[test]
fn a_phase_sets_geometry_and_opacity_only() {
    let fine = phases(
        "export const x = (n) => Icon(GlyphIosShare).phases(['rest', 'lift'], n, (v, p) => v.offset({ y: p === 'lift' ? '-sm' : 'none' }).scale('swell'), (p) => (p === 'lift' ? 'pop' : 'select'));\n",
    );
    assert!(fine.diagnostics.is_empty(), "{:?}", messages(&fine.diagnostics));
    let padded = phases("export const x = (n) => Text('a').phases(['a', 'b'], n, (v) => v.padding('md'));\n");
    assert_eq!(messages(&padded.diagnostics), ["A phase cannot change .padding()"]);
    let token = phases("export const x = (n) => Text('a').phases(['a', 'b'], n, (v) => v.scale('huge'));\n");
    assert_eq!(messages(&token.diagnostics), ["Unknown scale token 'huge' for .scale()"]);
}

#[test]
fn keyframe_tracks_are_static() {
    let output = phases(
        "const bounce = defineKeyframes({ y: [{ to: '-lg', motion: 'pop' }, { to: 'none', motion: 'select' }], scale: [{ to: 1.2, ms: 120 }, { to: 1, ms: 180 }] });\nexport function X({ n }) {\n  return Text('a').keyframes(bounce, n);\n}\n",
    );
    assert!(output.diagnostics.is_empty(), "{:?}", messages(&output.diagnostics));
}

const RULE_IMPORTS: &str =
    "import { Button, HStack, Text, TopToolbar, VStack, clear, regular } from '@oxy.so/bloom-language';
";

fn rules(body: &str) -> crate::Output {
    compile(&format!("{RULE_IMPORTS}{body}"), "rules.tsx")
}

#[test]
fn there_is_no_clear_glass() {
    for glass in ["clear", "clear.dimmed()", "clear.tint('primary')", "regular.dimmed()"] {
        let out = rules(&format!("export const x = () => VStack(Text('a')).glass({glass});\n"));
        assert_eq!(messages(&out.diagnostics), ["there is no clear glass"], "{glass}");
    }
    let regular = rules("export const x = () => VStack(Text('a')).glass(regular.tint('primary'));\n");
    assert!(regular.diagnostics.is_empty() && regular.warnings.is_empty());
}

#[test]
fn one_tinted_control_per_group() {
    let two = rules(
        "export const x = () => TopToolbar('Edit').toolbar(HStack(Button(Text('Done')).style('glassProminent'), Button(Text('Save')).glass(regular.tint('primary'))));\n",
    );
    assert_eq!(messages(&two.warnings), ["2 tinted glasses in one group: tint one, the primary action"]);
    let one = rules(
        "export const x = () => TopToolbar('Edit').toolbar(HStack(Button(Text('Done')).style('glassProminent'), Button(Text('Save')).style('glass')));\n",
    );
    assert!(one.warnings.is_empty(), "{:?}", messages(&one.warnings));
}

#[test]
fn the_lens_budget_and_a_glass_per_item() {
    let glasses = (0..13)
        .map(|i| format!("export const g{i} = () => VStack(Text('a')).glass();\n"))
        .collect::<String>();
    let many = rules(&glasses);
    assert_eq!(messages(&many.warnings), ["13 glasses in one module: past the budget of 12"]);
    let list = rules("export const x = (items) => VStack(items.map((item) => Text(item).glass()));\n");
    assert_eq!(messages(&list.warnings), ["a glass per item of a list"]);
}

// ── Doc links: every problem points at the section that explains it ──────

/// A diagnostic's links, without the docs folder in front.
fn links(diagnostic: &crate::Diagnostic) -> Vec<&str> {
    diagnostic
        .docs
        .iter()
        .map(|url| url.strip_prefix(crate::DOCS_BASE).expect("a link into the docs"))
        .collect()
}

#[test]
fn a_wrong_token_links_its_modifier_and_its_token_set() {
    let output = compiled("export const x = () => Text('a').weight('heavy');\n");
    let diagnostic = &output.diagnostics[0];
    assert_eq!(
        links(diagnostic),
        ["bloom-language-modifiers.mdx#weight", "bloom-language-tokens.mdx#weight"]
    );
    assert!(
        diagnostic.rendered.ends_with(
            "= docs: https://github.com/OxyHQ/Bloom/blob/main/docs/bloom-language-modifiers.mdx#weight\n  = docs: https://github.com/OxyHQ/Bloom/blob/main/docs/bloom-language-tokens.mdx#weight"
        ),
        "{}",
        diagnostic.rendered
    );
    // A set the compiler composes (`padding`'s: the space scale and its negatives) has its own section.
    let padding = compiled("export const x = () => HStack().padding('mdd');\n");
    assert_eq!(
        links(&padding.diagnostics[0]),
        ["bloom-language-modifiers.mdx#padding", "bloom-language-tokens.mdx#padding"]
    );
    // A node's own set (a button's styles) is a token set of its own.
    let style = compile(
        "import { Button, Text } from '@oxy.so/bloom-language';\nexport const x = () => Button(Text('a')).style('shiny');\n",
        "row.tsx",
    );
    assert_eq!(
        links(&style.diagnostics[0]),
        ["bloom-language-modifiers.mdx#style", "bloom-language-tokens.mdx#buttonstyle"]
    );
}

#[test]
fn a_token_of_another_set_names_the_modifiers_that_take_it() {
    let output = compiled("export const x = () => Text('a').weight('primary');\n");
    let help = output.diagnostics[0].help.as_deref().unwrap();
    assert!(
        help.starts_with(
            "'primary' is one of the color tokens, for .background(), .borderColor(), .border() and "
        ),
        "{help}"
    );
    assert!(help.contains("; weight tokens: light, regular,"), "{help}");
}

#[test]
fn a_name_in_another_case_or_spelling_is_suggested() {
    use crate::diagnostics::suggest;
    let ramp = ["large-title-regular", "body-regular"];
    assert_eq!(suggest("largeTitleRegular", &ramp).as_deref(), Some("did you mean 'large-title-regular'?"));
    assert_eq!(suggest("large_title_regular", &ramp).as_deref(), Some("did you mean 'large-title-regular'?"));
    assert_eq!(suggest("CHILDSPACING", &["childSpacing"]).as_deref(), Some("did you mean 'childSpacing'?"));
    assert_eq!(suggest("nothing", &ramp), None);
}

#[test]
fn an_unknown_modifier_links_its_node_and_names_the_nodes_that_take_it() {
    let output = compiled("export const x = () => Text('a').childSpacing('md');\n");
    let diagnostic = &output.diagnostics[0];
    assert_eq!(diagnostic.message, "Text has no modifier .childSpacing()");
    let help = diagnostic.help.as_deref().unwrap();
    assert!(help.contains(" take .childSpacing(); Text modifiers: "), "{help}");
    assert_eq!(
        links(diagnostic),
        ["bloom-language-nodes.mdx#text", "bloom-language-modifiers.mdx#childspacing"]
    );
    // A name no node takes links the node alone.
    let unknown = compiled("export const x = () => HStack().sparkle();\n");
    assert_eq!(links(&unknown.diagnostics[0]), ["bloom-language-nodes.mdx#stack"]);
}

#[test]
fn an_arity_error_shows_the_signature() {
    let output = compiled("export const x = () => HStack().padding('horizontal', 'md', 'lg');\n");
    let diagnostic = &output.diagnostics[0];
    assert_eq!(diagnostic.message, ".padding() takes 1 to 2 argument(s), not 3");
    assert_eq!(
        diagnostic.help.as_deref(),
        Some("write it .padding(edge?, padding): a parameter marked ? is optional")
    );
    assert_eq!(links(diagnostic), ["bloom-language-modifiers.mdx#padding"]);
}

#[test]
fn liquid_glass_problems_link_the_rules() {
    let on_glass = glass("export const x = () => VStack(HStack(Text('a')).glass()).glass();\n");
    assert_eq!(links(&on_glass.diagnostics[0]), ["bloom-language-tour.mdx#liquid-glass-rules"]);
    let scrolling = glass("export const x = () => ScrollView(HStack(Text('a')).glass());\n");
    assert_eq!(
        links(&scrolling.warnings[0]),
        ["bloom-language-tour.mdx#liquid-glass-rules", "bloom-language-modifiers.mdx#incontent"]
    );
    assert!(scrolling.warnings[0].rendered.contains("= docs: https://"));
    let label = glass("export const x = () => Button(Icon(GlyphIosShare));\n");
    assert_eq!(
        links(&label.diagnostics[0]),
        ["bloom-language-tour.mdx#accessibility", "bloom-language-modifiers.mdx#label"]
    );
}

#[test]
fn toolbar_layout_environment_and_motion_problems_link_their_tour_section() {
    let many = toolbar(
        "const S = Button(Icon(GlyphIosShare)).label('Share');\nexport const x = () => TopToolbar('Edit').toolbar(ToolbarGroup(S), ToolbarGroup(S), ToolbarGroup(S), ToolbarGroup(S));\n",
    );
    assert_eq!(links(&many.warnings[0])[0], "bloom-language-tour.mdx#navigation");
    let wrong = environment(
        "const Compact = defineEnvironment('compact', false);\nexport const x = () => VStack().environment(Compact, 'yes');\n",
    );
    assert_eq!(links(&wrong.diagnostics[0])[0], "bloom-language-tour.mdx#environment");
    assert!(wrong.diagnostics[0].help.as_deref().unwrap().ends_with("pass a boolean"));
    let named = environment("const name = 'c';\nexport const Compact = defineEnvironment(name, false);\n");
    assert_eq!(links(&named.diagnostics[0]), ["bloom-language-tour.mdx#environment"]);
    let motion = gesture(
        "export function Row() {\n  const y = useMotionValue(0);\n  return Text('t').padding(y);\n}\n",
    );
    assert_eq!(
        links(&motion.diagnostics[0]),
        ["bloom-language-tour.mdx#animation-and-gestures", "bloom-language-modifiers.mdx#padding"]
    );
}

#[test]
fn a_build_function_s_refusal_links_what_it_may_set() {
    let variant = compiled("export const x = () => Text('a').when('md', (v) => v.onPress(() => {}));\n");
    assert_eq!(links(&variant.diagnostics[0]), ["bloom-language-tour.mdx#variants"]);
    let custom = modifier("export const two = defineModifier((v) => v.padding('md').lines(2));\n");
    assert_eq!(links(&custom.diagnostics[0]), ["bloom-language-tour.mdx#custom-modifiers"]);
}

#[test]
fn every_link_is_to_a_reference_or_tour_section() {
    let all = crate::doc_links();
    assert!(all.iter().all(|url| url.starts_with(crate::DOCS_BASE) && url.contains(".mdx#")));
    for expected in [
        "bloom-language-nodes.mdx#stack",
        "bloom-language-modifiers.mdx#childspacing",
        "bloom-language-tokens.mdx#controlsize",
        "bloom-language-tour.mdx#liquid-glass-rules",
    ] {
        assert!(all.contains(&format!("{}{expected}", crate::DOCS_BASE)), "{expected}");
    }
}

/// The statements of `source` (each starting at an offset of `starts`) the
/// checker refuses.
fn refused_statements(source: &str, starts: &[usize]) -> std::collections::HashSet<usize> {
    let allocator = oxc_allocator::Allocator::default();
    let parsed = oxc_parser::Parser::new(&allocator, source, oxc_span::SourceType::tsx()).parse();
    assert!(!parsed.diagnostics.has_errors(), "the probe parses");
    let program = parsed.program;
    let scoping = oxc_semantic::SemanticBuilder::new().build(&program).semantic.into_scoping();
    let module = crate::module::Module::read(&program, &scoping).expect("the probe imports the language");
    crate::check::check_program(&program, &module, &scoping)
        .errors
        .iter()
        .map(|problem| starts.partition_point(|&start| start <= problem.span.start as usize) - 1)
        .collect()
}

/// For every token parameter the runtime's types are checked against (each
/// node's own, the universal modifiers', a glass value's methods), the
/// compiler accepts exactly the literals the types take. The table is
/// generated with the type checks (`generate-type-checks.mjs`), from the one
/// spec, so neither side can drift from the other.
///
/// Each parameter is probed with every literal it takes, and with a witness of
/// every other set: a token of that set the parameter does not take, and a
/// colour role at an opacity. The compiler takes or refuses a written token by
/// the set it reads for the parameter, so a refused witness is that whole
/// set refused.
#[test]
fn every_token_parameter_takes_exactly_what_the_runtime_types_take() {
    use std::collections::{BTreeSet, HashSet};

    use crate::spec::TOKEN_SETS;
    use crate::token_params::{TOKEN_PARAMS, TokenParam};

    let set = |name: &str| -> &'static [&'static str] {
        TOKEN_SETS.iter().find(|(set, _)| *set == name).map(|(_, tokens)| *tokens).expect("a token set")
    };
    let at_opacity: Vec<String> = set("color")
        .iter()
        .flat_map(|role| set("opacity").iter().map(move |o| format!("{role}/{o}")))
        .collect();
    let constructors: BTreeSet<&str> = TOKEN_PARAMS.iter().map(|param| param.constructor).collect();
    let imports = format!(
        "import {{ {}, regular }} from '@oxy.so/bloom-language';\n",
        constructors.into_iter().collect::<Vec<_>>().join(", ")
    );
    let probe = |param: &TokenParam| -> Vec<String> {
        let mut expected: HashSet<&str> =
            param.sets.iter().flat_map(|name| set(name).iter().copied()).collect();
        expected.extend(param.tokens.iter().copied());
        if param.opacity {
            expected.extend(at_opacity.iter().map(String::as_str));
        }
        let mut candidates: BTreeSet<&str> = expected.iter().copied().collect();
        candidates.extend(
            TOKEN_SETS
                .iter()
                .filter_map(|(_, tokens)| tokens.iter().copied().find(|token| !expected.contains(token))),
        );
        candidates.extend(["primary/40", "primary/nope", "nope"]);
        // A length takes every percentage of the parent, listed or not (`'25%'`, an edge's).
        if param.sets.contains(&"length") {
            expected.extend(candidates.iter().copied().filter(|c| crate::length_percent(c)));
        }
        let mut source = imports.clone();
        let mut starts = vec![0];
        for candidate in &candidates {
            starts.push(source.len());
            source.push_str(&param.call.replace('@', &format!("{candidate:?}")));
            source.push_str(";\n");
        }
        let refused = refused_statements(&source, &starts);
        let mut mismatches = Vec::new();
        for (index, candidate) in candidates.iter().enumerate() {
            let accepted = !refused.contains(&(index + 1));
            if accepted != expected.contains(candidate) {
                let verdict =
                    if accepted { "accepted; the types refuse it" } else { "refused; the types take it" };
                mismatches.push(format!("{} `{}`: '{candidate}' {verdict}", param.label, param.call));
            }
        }
        mismatches
    };
    // Four threads: each parameter is a module of its own.
    let chunk = TOKEN_PARAMS.len().div_ceil(4);
    let mismatches: Vec<String> = std::thread::scope(|scope| {
        let probe = &probe;
        let workers: Vec<_> = TOKEN_PARAMS
            .chunks(chunk)
            .map(|params| scope.spawn(move || params.iter().flat_map(probe).collect::<Vec<_>>()))
            .collect();
        workers.into_iter().flat_map(|worker| worker.join().expect("a probe thread")).collect()
    });
    assert!(
        mismatches.is_empty(),
        "{} literals the compiler and the runtime's types disagree on:\n{}",
        mismatches.len(),
        mismatches.iter().take(60).cloned().collect::<Vec<_>>().join("\n")
    );
}

#[test]
fn a_node_takes_its_own_narrower_parameters_as_the_runtime_does() {
    let imports = "import { AccordionTrigger, Dialog, Divider, HStack, Image, Tooltip, VirtualList, regular } from '@oxy.so/bloom-language';\n";
    let check = |body: &str| compile(&format!("{imports}{body}"), "row.tsx");
    let valid = check(
        "export const x = (t, b, f) => [Image(t).tint('primary'), Divider().align('end').tint('border'), Tooltip(t, 'a').side('bottom'), Dialog().padding('lg'), HStack().glass(regular.tint('primary', 'subtle').interactive(false)), VirtualList(t).refreshable(b)];\n",
    );
    assert!(valid.diagnostics.is_empty(), "{:?}", valid.diagnostics.first().map(|d| &d.message));
    let cases = [
        // Painted by the role's name alone: no opacity.
        ("Image(t).tint('primary/40')", "Unknown colorRole token 'primary/40' for .tint()"),
        ("HStack().glass(regular.tint('primary/40'))", "Unknown colorRole token 'primary/40' for .tint()"),
        ("HStack().glass(regular.tint('primary', 'subtle', 'x'))", ".tint() takes 1 to 2 argument(s), not 3"),
        ("HStack().glass(regular.interactive('yes'))", ".interactive() takes a boolean here, not 'yes'"),
        ("Divider().align('stretch')", "Unknown dividerAlign token 'stretch' for .align()"),
        ("Tooltip(t, 'a').side('left')", "Unknown tooltipSide token 'left' for .side()"),
        ("Tooltip(t, 'a').side('top', 'start')", ".side() takes 1 argument(s), not 2"),
        ("Dialog().padding('horizontal', 'lg')", ".padding() takes 1 argument(s), not 2"),
        ("Dialog().padding('-lg')", "Unknown space token '-lg' for .padding()"),
        ("AccordionTrigger(t).indicator('check')", ".indicator() takes a view here, not 'check'"),
        ("VirtualList(t).refreshable(t, 'primary')", ".refreshable() takes 1 argument(s), not 2"),
    ];
    for (chain, message) in cases {
        let output = check(&format!("export const x = (t) => {chain};\n"));
        assert_eq!(output.diagnostics.first().map(|d| d.message.as_str()), Some(message), "{chain}");
    }
}

#[test]
fn a_border_colour_on_every_edge_is_checked() {
    // Every edge's colour beside widths on some (Mention's reply elbow).
    let ok = compiled(
        "export const x = () => VStack().borderColor('border').border(undefined, 'thick', 'left').border(undefined, 'thick', 'bottom').corner('sm', 'bottom-left');\n",
    );
    assert!(ok.diagnostics.is_empty(), "{:?}", ok.diagnostics);
    let output = compiled("export const x = () => VStack().borderColor('nope');\n");
    assert!(!output.diagnostics.is_empty());
}

#[test]
fn the_layout_apps_write_is_checked() {
    // Auto margins, a gap per axis, a border's line, and the numeric tokens Mention writes.
    let ok = compiled(
        "export const x = () => HStack(Text('a').font('12.5'), VStack().margin('leading', 'auto').margin('auto')).horizontalSpacing('lg').verticalSpacing('6').border('border', '0.5').borderStyle('dashed').opacity('85');\n",
    );
    assert!(ok.diagnostics.is_empty(), "{:?}", ok.diagnostics);
    // `auto` is a margin's alone: a padding has no free space to take.
    let output = compiled("export const x = () => HStack().padding('auto');\n");
    assert_eq!(output.diagnostics[0].message, "Unknown padding token 'auto' for .padding()");
    let output = compiled("export const x = () => HStack().borderStyle('double');\n");
    assert_eq!(output.diagnostics[0].message, "Unknown borderStyle token 'double' for .borderStyle()");
    let output = compiled("export const x = () => Text('a').horizontalSpacing('lg');\n");
    assert_eq!(output.diagnostics[0].message, "Text has no modifier .horizontalSpacing()");
    let output = compiled("export const x = () => Text('a').font('12.4');\n");
    assert_eq!(output.diagnostics[0].message, "Unknown font token '12.4' for .font()");
}

#[test]
fn the_accessibility_modifiers_are_checked() {
    let ok = compiled(
        "export const x = (on: boolean) => VStack(Text('a').liveRegion('polite')).accessibilityState({ selected: on, checked: 'mixed', busy: false }).accessibilityHidden().accessibilityHidden(on);\n",
    );
    assert!(ok.diagnostics.is_empty(), "{:?}", ok.diagnostics);
    let output = compiled("export const x = () => VStack().accessibilityState({ pressed: true });\n");
    assert_eq!(output.diagnostics[0].message, ".accessibilityState() has no 'pressed'");
    let output = compiled("export const x = () => VStack().accessibilityState({ checked: 'partly' });\n");
    assert_eq!(
        output.diagnostics[0].message,
        "Unknown accessibilityChecked token 'partly' for .accessibilityState()"
    );
    let output = compiled("export const x = () => VStack().liveRegion('loud');\n");
    assert_eq!(output.diagnostics[0].message, "Unknown liveRegion token 'loud' for .liveRegion()");
}

#[test]
fn a_press_fade_takes_an_opacity_token() {
    let ok = compiled(
        "export const x = (f: () => void) => HStack(Text('a')).onPress(f).pressFade('70').pressFade();\n",
    );
    assert!(ok.diagnostics.is_empty(), "{:?}", ok.diagnostics);
    let output = compiled("export const x = () => HStack().pressFade('0.7');\n");
    assert_eq!(output.diagnostics[0].message, "Unknown opacity token '0.7' for .pressFade()");
}

#[test]
fn a_virtual_list_takes_content_margins_and_a_gap() {
    let ok = compiled(
        "import { VirtualList } from '@oxy.so/bloom-language';\nexport const x = (row: never) => VirtualList([], row).contentMargins('horizontal', 'lg').contentMargins('6').spacing('sm');\n",
    );
    assert!(ok.diagnostics.is_empty(), "{:?}", ok.diagnostics);
    let output = compiled(
        "import { VirtualList } from '@oxy.so/bloom-language';\nexport const x = (row: never) => VirtualList([], row).contentMargins('bottom', '-lg');\n",
    );
    assert_eq!(output.diagnostics[0].message, "Unknown space token '-lg' for .contentMargins()");
}

#[test]
fn a_dialog_hears_it_has_finished_closing() {
    let ok = compiled(
        "import { Dialog } from '@oxy.so/bloom-language';\nexport const x = (open: boolean, set: (v: boolean) => void, gone: () => void) => Dialog(Text('a')).onDismissed(gone).presented([open, set]);\n",
    );
    assert!(ok.diagnostics.is_empty(), "{:?}", ok.diagnostics);
    let output = compiled("export const x = (gone: () => void) => VStack().onDismissed(gone);\n");
    assert_eq!(output.diagnostics[0].message, "VStack has no modifier .onDismissed()");
}

#[test]
fn a_menu_row_sizes_and_inks_its_own_glyph() {
    let ok = compiled(
        "export const x = () => Menu(Text('More'), Item('Copy').icon(GlyphMetaMorehorizontalpano).iconSize('22').iconForeground('primary'));\n",
    );
    assert!(ok.diagnostics.is_empty(), "{:?}", ok.diagnostics);
    let output = compiled("export const x = () => Item('Copy').iconSize('23');\n");
    assert_eq!(output.diagnostics[0].message, "Unknown iconSize token '23' for .iconSize()");
    let output = compiled("export const x = () => Item('Copy').iconForeground('#fff');\n");
    assert_eq!(output.diagnostics[0].message, "Unknown color token '#fff' for .iconForeground()");
}

/// `body` compiled with `names` imported from the language (and the icons it names).
fn compiled_with(names: &str, body: &str) -> crate::Output {
    compile(
        &format!(
            "import {{ {names} }} from '@oxy.so/bloom-language';\nimport {{ GlyphIosShare }} from '@oxy.so/bloom/icons/GlyphIosShare';\n{body}"
        ),
        "row.tsx",
    )
}

#[test]
fn a_submenu_sizes_and_inks_its_own_glyph() {
    let names = "Menu, Submenu, Item, Text";
    let ok = compiled_with(
        names,
        "export const x = () => Menu(Text('More'), Submenu('Share', Item('Email')).icon(GlyphIosShare).iconSize('22').iconForeground('primary'));\n",
    );
    assert!(ok.diagnostics.is_empty(), "{:?}", ok.diagnostics);
    let output = compiled_with(names, "export const x = () => Submenu('Share').iconSize('23');\n");
    assert_eq!(output.diagnostics[0].message, "Unknown iconSize token '23' for .iconSize()");
    let output = compiled_with(names, "export const x = () => Submenu('Share').iconForeground('#fff');\n");
    assert_eq!(output.diagnostics[0].message, "Unknown color token '#fff' for .iconForeground()");
}

#[test]
fn a_search_takes_a_most_characters() {
    let ok =
        compiled_with("Search", "export const x = (t) => Search(t).placeholder('Find').maxLength(50);\n");
    assert!(ok.diagnostics.is_empty(), "{:?}", ok.diagnostics);
    let output = compiled_with("Search", "export const x = (t) => Search(t).maxLength(50, 2);\n");
    assert_eq!(output.diagnostics[0].message, ".maxLength() takes 1 argument(s), not 2");
}

#[test]
fn views_are_content_where_a_component_draws_them() {
    let ok = compiled_with(
        "TopToolbar, Text, Button, Loading, Group, Icon, TextField",
        "export const x = (t) => [TopToolbar(Text('Home')).subtitle(Text('3 new')), Button(Loading().style('inline')).label('Ana'), Button(Group(Icon(GlyphIosShare).size('22'))).label('Share'), TextField(t, 'Name').placeholder(null)];\n",
    );
    assert!(ok.diagnostics.is_empty(), "{:?}", ok.diagnostics);
}

#[test]
fn stacking_levels_and_an_aspect_ratio_anywhere() {
    let ok = compiled(
        "export const x = (f) => [VStack(Text('a')).zIndex('-1'), HStack(Text('b')).zIndex('7').frame({ width: '1/4' }).aspectRatio(1).onPress(f)];\n",
    );
    assert!(ok.diagnostics.is_empty(), "{:?}", ok.diagnostics);
    let output = compiled("export const x = () => VStack(Text('a')).zIndex('-2');\n");
    assert_eq!(output.diagnostics[0].message, "Unknown zIndex token '-2' for .zIndex()");
}

#[test]
fn a_view_is_padded_by_the_safe_area() {
    let ok = compiled(
        "export const x = () => [VStack(Text('a')).safeAreaPadding(), VStack(Text('b')).safeAreaPadding('top').padding('top', '2xl')];\n",
    );
    assert!(ok.diagnostics.is_empty(), "{:?}", ok.diagnostics);
    let output = compiled("export const x = () => VStack(Text('a')).safeAreaPadding('leading');\n");
    assert_eq!(output.diagnostics[0].message, "Unknown physicalEdge token 'leading' for .safeAreaPadding()");
}

#[test]
fn a_hit_slop_reaches_each_side_its_own_way() {
    let ok = compiled(
        "export const x = (f) => [VStack(Text('a')).onPress(f).hitSlop('md'), VStack(Text('b')).onPress(f).hitSlop('vertical', '5').hitSlop('right', 'none')];\n",
    );
    assert!(ok.diagnostics.is_empty(), "{:?}", ok.diagnostics);
    let output = compiled("export const x = (f) => VStack(Text('a')).onPress(f).hitSlop('leading', 'md');\n");
    assert_eq!(output.diagnostics[0].message, "Unknown physicalEdge token 'leading' for .hitSlop()");
    let output = compiled("export const x = (f) => VStack(Text('a')).onPress(f).hitSlop('10');\n");
    assert_eq!(output.diagnostics[0].message, "Unknown hitSlop token '10' for .hitSlop()");
}

#[test]
fn an_accessibility_value_is_checked() {
    let ok = compiled(
        "export const x = (p) => [Text('a').role('progressbar').accessibilityValue({ min: 0, max: 100, now: p }), VStack(Text('b')).accessibilityValue({ text: 'Verifying' })];\n",
    );
    assert!(ok.diagnostics.is_empty(), "{:?}", ok.diagnostics);
    let output = compiled("export const x = () => Text('a').accessibilityValue({ current: 4 });\n");
    assert_eq!(output.diagnostics[0].message, ".accessibilityValue() has no 'current'");
}

#[test]
fn the_escape_hatches_take_a_ref_and_a_layout_handler() {
    let ok = compiled("export const x = (r, f) => VStack(Text('a')).ref(r).onLayout(f);\n");
    assert!(ok.diagnostics.is_empty(), "{:?}", ok.diagnostics);
    let output = compiled("export const x = (r) => VStack(Text('a')).ref(r, r);\n");
    assert_eq!(output.diagnostics[0].message, ".ref() takes 1 argument(s), not 2");
}

#[test]
fn a_refresh_is_a_binding_or_its_value_and_action() {
    let names = "ScrollView, VirtualList, Text";
    let ok = compiled_with(
        names,
        "export const x = (q, b, rows, row) => [ScrollView(Text('a')).refreshable(b, 'primary'), ScrollView(Text('a')).refreshable({ refreshing: q.isRefetching, onRefresh: q.refetch }), VirtualList(rows, row).refreshable({ refreshing: q.isRefetching, onRefresh: q.refetch, onPull: q.pulled })];\n",
    );
    assert!(ok.diagnostics.is_empty(), "{:?}", ok.diagnostics);
    let output = compiled_with(
        names,
        "export const x = (q) => ScrollView(Text('a')).refreshable({ refreshing: q.isRefetching, onPulled: q.refetch });\n",
    );
    assert_eq!(output.diagnostics[0].message, ".refreshable() has no 'onPulled'");
    let output =
        compiled_with(names, "export const x = (b) => ScrollView(Text('a')).refreshable(b, 'teal');\n");
    assert_eq!(output.diagnostics[0].message, "Unknown color token 'teal' for .refreshable()");
}

#[test]
fn the_component_props_mention_writes_are_checked() {
    let names = "Button, Card, Chip, Field, Icon, Text, Toggle, Badge";
    let ok = compiled_with(
        names,
        "export const x = (t, f) => [Button(Icon(GlyphIosShare)).shape('circle').iconSize('xl').stopPropagation().label('Share').onPress(f), Card(Text('a'), Text('b')).axis('horizontal').align('center').justify('between').spacing('md'), Chip(Icon(GlyphIosShare).size('sm').foreground('primary'), Text('Share'), Badge(1)).size('xl').style('subtle'), Field('Type', Toggle(t), Toggle(t)).multiple()];\n",
    );
    assert!(ok.diagnostics.is_empty(), "{:?}", ok.diagnostics);
    let output = compiled_with(names, "export const x = () => Button(Text('a')).iconSize('28');\n");
    assert_eq!(output.diagnostics[0].message, "Unknown iconSize token '28' for .iconSize()");
    let output = compiled_with(names, "export const x = () => Card(Text('a')).axis('row');\n");
    assert_eq!(output.diagnostics[0].message, "Unknown axis token 'row' for .axis()");
}

#[test]
fn a_buttons_inks_spinner_and_a_fields_lines_are_checked() {
    let names = "Button, Icon, Text, Badge, TextField";
    let ok = compiled_with(
        names,
        "export const x = (t, busy) => [Button(Icon(GlyphIosShare)).shape('circle').label('Share').foreground('error').hoverForeground('error').loading(busy).loadingIndicator(null), Button(Badge(1), Text('Ask')), TextField(t, 'Bio').multiline().editable(false)];\n",
    );
    assert!(ok.diagnostics.is_empty(), "{:?}", ok.diagnostics);
    let output = compiled_with(names, "export const x = () => Button(Text('a')).hoverForeground('#f00');\n");
    assert_eq!(output.diagnostics[0].message, "Unknown color token '#f00' for .hoverForeground()");
}

#[test]
fn a_tab_strips_open_tab_press_is_checked() {
    let names = "Tabs, TabItem";
    let ok = compiled_with(
        names,
        "export const x = (b) => Tabs(b, TabItem('a', 'A')).pressOpenTab('reselect');\n",
    );
    assert!(ok.diagnostics.is_empty(), "{:?}", ok.diagnostics);
    let output =
        compiled_with(names, "export const x = (b) => Tabs(b, TabItem('a', 'A')).pressOpenTab('top');\n");
    assert_eq!(output.diagnostics[0].message, "Unknown pressOpenTab token 'top' for .pressOpenTab()");
}

#[test]
fn a_tab_strips_baseline_is_checked() {
    let names = "Tabs, TabItem";
    let ok = compiled_with(names, "export const x = (b) => Tabs(b, TabItem('a', 'A')).separator('none');\n");
    assert!(ok.diagnostics.is_empty(), "{:?}", ok.diagnostics);
    let output =
        compiled_with(names, "export const x = (b) => Tabs(b, TabItem('a', 'A')).separator('inset');\n");
    assert_eq!(output.diagnostics[0].message, "Unknown groupedSeparator token 'inset' for .separator()");
}

#[test]
fn a_menu_can_be_blooms_dropdown_everywhere() {
    let names = "Menu, Item, Text";
    let ok = compiled_with(
        names,
        "export const x = () => Menu(Text('More'), Item('Copy')).menuStyle('dropdown');\n",
    );
    assert!(ok.diagnostics.is_empty(), "{:?}", ok.diagnostics);
    let output = compiled_with(
        names,
        "export const x = () => Menu(Text('More'), Item('Copy')).menuStyle('inline');\n",
    );
    assert_eq!(output.diagnostics[0].message, "Unknown menuStyle token 'inline' for .menuStyle()");
}

#[test]
fn a_runtime_chain_into_jsx_becomes_a_root_that_builds_it() {
    let source = "import { toElement } from '@oxy.so/bloom-language';
const Row = view((props) => Text('row').onPress(props.onTap));
export function Controls({ onTap, onSeek, bar, items }) {
  return <View>
    {toElement(VStack(Text('x')).ref(bar).onPress(onSeek))}
    {items.map((item) => toElement(Text(item).onPress(onTap), item))}
    {toElement(Text('static'))}
    {toElement(Row({ onTap }))}
  </View>;
}
";
    let output = compile(&format!("{IMPORTS}{source}"), "controls.tsx");
    assert!(output.changed && output.diagnostics.is_empty(), "{:?}", output.diagnostics);
    let code = output.code;
    assert!(
        code.starts_with("import { LanguageRoot as _BloomRoot } from \"@oxy.so/bloom-language\";"),
        "{code}"
    );
    assert!(code.contains("<_BloomRoot build={() => _bloomStatic1.ref(bar).onPress(onSeek)} />"), "{code}");
    assert!(code.contains("<_BloomRoot build={() => Text(item).onPress(onTap)} key={item} />"), "{code}");
    assert!(code.contains("toElement(_bloomStatic"), "a static chain stays hoisted:\n{code}");
    assert!(code.contains("toElement(Row({ onTap }))"), "a bare view mounts itself:\n{code}");
    // A module without JSX keeps its calls.
    let plain =
        compile(&format!("{IMPORTS}{}", source.replace("<View>", "[").replace("</View>", "]")), "c.ts");
    assert!(!plain.code.contains("_BloomRoot"), "{}", plain.code);
}

#[test]
fn a_runtime_chain_of_host_views_that_reads_nothing_stays_a_to_element() {
    let source = "import { Spacer, toElement } from '@oxy.so/bloom-language';
export function Cell({ size, label, onLayout, bar }) {
  return <View>
    {toElement(HStack(VStack().frame({ width: size, height: size }), Spacer(), null).padding('md'))}
    {toElement(VStack().frame({ width: size }).label(label))}
    {toElement(VStack().frame({ width: size }).onLayout(onLayout))}
    {toElement(VStack().frame({ width: size }).ref(bar))}
    {toElement(VStack(Text(label)).frame({ width: size }))}
    {toElement(VStack().frame({ width: size }).background('surface'))}
    {toElement(VStack().frame({ width: size }).position({}).allowsHitTesting(false))}
  </View>;
}
";
    let output = compile(&format!("{IMPORTS}{source}"), "cell.tsx");
    assert!(output.changed && output.diagnostics.is_empty(), "{:?}", output.diagnostics);
    let code = output.code;
    // The runtime draws these as their views, with no boundary.
    assert!(code.contains("toElement(HStack(_bloomStatic0.frame({"), "{code}");
    assert!(code.contains("toElement(_bloomStatic2.frame({ width: size }).label(label))"), "{code}");
    // A handler or a ref reaches the React Compiler as a JSX prop of the boundary that builds it.
    assert!(
        code.contains("<_BloomRoot build={() => _bloomStatic3.frame({ width: size }).onLayout(onLayout)} />"),
        "{code}"
    );
    assert!(
        code.contains("<_BloomRoot build={() => _bloomStatic4.frame({ width: size }).ref(bar)} />"),
        "{code}"
    );
    assert!(
        code.contains("toElement(_bloomStatic6.frame({ width: size }).position({}).allowsHitTesting(false))"),
        "{code}"
    );
    // A text, or a role, reads where the tree starts: a boundary reads it.
    assert!(
        code.contains("<_BloomRoot build={() => VStack(Text(label)).frame({ width: size })} />"),
        "{code}"
    );
    assert!(
        code.contains(
            "<_BloomRoot build={() => _bloomStatic5.frame({ width: size }).background(\"surface\")} />"
        ),
        "{code}"
    );
}

#[test]
fn a_view_body_returns_a_function_that_builds_its_runtime_chain() {
    let source = "export const Bar = view(function Bar({ bar, onSeek, label }) {
  if (!label) return Text('none');
  const seek = () => bar.current.measure(onSeek);
  return VStack(Text(label)).ref(bar).onPress(seek);
});
export const Inline = view(({ onSeek }) => Text('x').onPress(onSeek));
";
    let code = compiled(source).code;
    assert!(code.contains("if (!label) return _bloomStatic0;"), "a static return is hoisted:\n{code}");
    assert!(code.contains("return () => VStack(Text(label)).ref(bar).onPress(seek);"), "{code}");
    assert!(
        code.contains("const seek = () => bar.current.measure(onSeek);"),
        "a nested function keeps its own return:\n{code}"
    );
    assert!(code.contains("\"use memo\";\n\treturn () => _bloomStatic1.onPress(onSeek);"), "{code}");
}

/// What the chat line's nodes need of the generated tables survives a regeneration: the tables are written from the spec and the
/// TypeScript authoring (`AmbientField`'s constructor in `controls/ambient-field.tsx`, `ComposerFocusLayout`'s signature on its
/// node), so none of it has to be edited in the generated file by hand.
#[test]
fn the_chat_nodes_survive_regeneration() {
    use crate::spec::{MODIFIERS, NODES, SIGNATURES};
    let signature = |name: &str| SIGNATURES.iter().find(|(n, _)| *n == name).map(|(_, s)| *s);
    assert_eq!(signature("AmbientField"), Some(&["value?"][..]));
    assert_eq!(signature("ComposerFocusLayout"), Some(&["view", "view", "view", "view?"][..]));
    assert!(NODES.iter().any(|n| n.kind == "ambientField"
        && n.constructors == ["AmbientField"]
        && n.modifiers.contains(&"paused")));
    for title in ["titleVisual", "titleAction", "titleLayout", "titleAppearance", "titleAlign"] {
        assert!(
            MODIFIERS.iter().any(|(name, _)| *name == title),
            "{title} is not in the generated modifiers"
        );
    }
    assert!(
        MODIFIERS.iter().any(|(name, params)| *name == "aliaLight" && *params == ["corner?", "value?"]),
        "aliaLight is not generated"
    );
    let top = NODES.iter().find(|n| n.kind == "topToolbar").expect("topToolbar");
    for title in ["titleVisual", "titleAction", "titleLayout", "titleAppearance", "titleAlign"] {
        assert!(top.modifiers.contains(&title), "topToolbar does not take .{title}");
    }
}

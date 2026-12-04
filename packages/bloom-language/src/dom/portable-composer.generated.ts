// Generated from packages/bloom-ui/Sources/ChatComposer/PortableComposer.bloom by generate-portable-composer.mjs.
import { $derive, $r, $switch, $v, Button, HStack, Icon, TextEditor, m$align, m$autoResize, m$background, m$corner, m$disabled, m$frame, m$glass, m$grow, m$label, m$onPress, m$padding, m$placeholder, m$rows, m$shape, m$shrink, m$spacing, m$style } from "./index";
import type { Node, Value } from "./index";
import { RiArrowUpLine } from "./glyphs.generated";
export interface PortableMessageEditorProps {
	readonly draft: readonly [Value<string>, (value: string) => void];
	readonly placeholder: string;
	readonly lineLimit: number;
}
export function PortableMessageEditor(props: PortableMessageEditorProps): Node {
	const $view = m$background(m$autoResize(m$rows(m$placeholder(TextEditor(props.draft, $r(() => props.placeholder)), $r(() => props.placeholder)), 1), $r(() => props.lineLimit)), "transparent");
	return $view;
}
export interface PortableMessageActionProps {
	readonly message: string;
	readonly sendLabel: string;
	readonly stopLabel: string;
	readonly disabled: boolean;
	readonly busy: boolean;
	readonly onSubmit: ((p0: string) => void) | undefined;
	readonly onStop: (() => void) | undefined;
}
export function PortableMessageAction(props: PortableMessageActionProps): Node {
	const $t0 = $derive(() => props.busy ? props.onStop : undefined);
	const $t1 = $derive(() => props.onSubmit);
	const $view = $switch(() => props.busy && $t0() != null ? 0 : $t1() != null ? 1 : 2, [() => m$onPress(m$label(m$shape(m$style(Button(m$corner(m$background(m$frame(HStack(), {
		width: "14",
		height: "14"
	}), "foreground"), "xs")), "glass"), "circle"), $r(() => props.stopLabel)), () => $t0()!()), () => m$onPress(m$disabled(m$label(m$shape(m$style(Button(Icon(RiArrowUpLine)), "glass"), "circle"), $r(() => props.sendLabel)), $r(() => props.disabled || props.busy || props.message.length === 0)), () => $t1()!(props.message))]);
	return $view;
}
export interface PortableComposerProps {
	readonly draft: readonly [Value<string>, (value: string) => void];
	readonly layout: string;
	readonly autoGrow: boolean;
	readonly maxLines: number;
	readonly placeholder: string;
	readonly sendLabel: string;
	readonly stopLabel: string;
	readonly disabled: boolean;
	readonly busy: boolean;
	readonly onSubmit: ((p0: string) => void) | undefined;
	readonly onStop: (() => void) | undefined;
}
export function PortableComposer(props: PortableComposerProps): Node {
	const $view = $switch(() => props.layout === "pill" ? 0 : 1, [() => m$frame(m$glass(m$corner(m$padding(m$spacing(m$align(HStack(m$shrink(m$grow(PortableMessageEditor({
		get draft() {
			return props.draft;
		},
		get placeholder() {
			return props.placeholder;
		},
		get lineLimit() {
			return props.autoGrow && props.maxLines > 1 ? props.maxLines : 1;
		}
	})), "normal"), PortableMessageAction({
		get message() {
			return $v(props.draft[0]);
		},
		get sendLabel() {
			return props.sendLabel;
		},
		get stopLabel() {
			return props.stopLabel;
		},
		get disabled() {
			return props.disabled;
		},
		get busy() {
			return props.busy;
		},
		get onSubmit() {
			return props.onSubmit;
		},
		get onStop() {
			return props.onStop;
		}
	})), "end"), "xs"), "all", "xs"), "full")), { width: "full" }), () => m$frame(m$spacing(m$align(HStack(m$shrink(m$grow(m$glass(m$corner(m$padding(HStack(m$shrink(m$grow(PortableMessageEditor({
		get draft() {
			return props.draft;
		},
		get placeholder() {
			return props.placeholder;
		},
		get lineLimit() {
			return props.autoGrow && props.maxLines > 1 ? props.maxLines : 1;
		}
	})), "normal")), "all", "xs"), "full"))), "normal"), PortableMessageAction({
		get message() {
			return $v(props.draft[0]);
		},
		get sendLabel() {
			return props.sendLabel;
		},
		get stopLabel() {
			return props.stopLabel;
		},
		get disabled() {
			return props.disabled;
		},
		get busy() {
			return props.busy;
		},
		get onSubmit() {
			return props.onSubmit;
		},
		get onStop() {
			return props.onStop;
		}
	})), "end"), "xs"), { width: "full" })]);
	return $view;
}

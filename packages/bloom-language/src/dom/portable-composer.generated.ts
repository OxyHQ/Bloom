// Generated from packages/bloom-ui/Sources/ChatComposer/PortableComposer.bloom by generate-portable-composer.mjs.
import { $derive, $r, $switch, $v, Button, ComposerFocusLayout, HStack, Icon, Spacer, TextEditor, VStack, m$align, m$autoResize, m$background, m$corner, m$disabled, m$frame, m$glass, m$grow, m$label, m$onPress, m$padding, m$placeholder, m$rows, m$shape, m$shrink, m$spacing, m$style } from "./index";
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
	readonly expandOnFocus: boolean;
	readonly maxLines: number;
	readonly placeholder: string;
	readonly sendLabel: string;
	readonly stopLabel: string;
	readonly disabled: boolean;
	readonly busy: boolean;
	readonly onSubmit: ((p0: string) => void) | undefined;
	readonly onStop: (() => void) | undefined;
	readonly accessoryLabel: string;
	readonly onAccessory: (() => void) | undefined;
}
export function PortableComposer(props: PortableComposerProps): Node {
	const $t3 = $derive(() => props.layout === "pill" ? props.onAccessory : undefined);
	const $view = $switch(() => props.layout === "pill" && props.expandOnFocus ? 0 : props.layout === "pill" && $t3() != null ? 1 : props.layout === "pill" ? 2 : 3, [
		() => {
			const $t2 = $derive(() => props.onAccessory);
			return m$frame(m$glass(m$corner(m$padding(ComposerFocusLayout(PortableMessageEditor({
				get draft() {
					return props.draft;
				},
				get placeholder() {
					return props.placeholder;
				},
				get lineLimit() {
					return props.autoGrow && props.maxLines > 1 ? props.maxLines : 1;
				}
			}), HStack($switch(() => $t2() != null ? 0 : 1, [() => m$onPress(m$style(Button($r(() => props.accessoryLabel)), "plain"), () => $t2()!())])), PortableMessageAction({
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
			})), "all", "xs"), "xl")), { width: "full" });
		},
		() => m$frame(m$glass(m$corner(m$padding(m$spacing(m$align(VStack(m$frame(PortableMessageEditor({
			get draft() {
				return props.draft;
			},
			get placeholder() {
				return props.placeholder;
			},
			get lineLimit() {
				return props.autoGrow && props.maxLines > 1 ? props.maxLines : 1;
			}
		}), { width: "full" }), m$frame(m$spacing(m$align(HStack(m$onPress(m$style(Button($r(() => props.accessoryLabel)), "plain"), () => $t3()!()), Spacer(), PortableMessageAction({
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
		})), "center"), "xs"), { width: "full" })), "start"), "none"), "all", "xs"), "xl")), { width: "full" }),
		() => m$frame(m$glass(m$corner(m$padding(m$spacing(m$align(HStack(m$shrink(m$grow(PortableMessageEditor({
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
		})), "end"), "xs"), "all", "xs"), "full")), { width: "full" }),
		() => m$frame(m$spacing(m$align(HStack(m$shrink(m$grow(m$glass(m$corner(m$padding(HStack(m$shrink(m$grow(PortableMessageEditor({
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
		})), "end"), "xs"), { width: "full" })
	]);
	return $view;
}

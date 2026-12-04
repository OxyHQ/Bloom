// Generated from packages/bloom-ui/Sources/ChatComposer/PortableComposer.bloom by generate-portable-composer.mjs.
import { $derive, $r, $switch, $v, Button, ComposerFocusLayout, HStack, Icon, Spacer, TextEditor, VStack, m$align, m$autoResize, m$background, m$corner, m$disabled, m$frame, m$glass, m$grow, m$label, m$onPress, m$padding, m$placeholder, m$rows, m$shape, m$shrink, m$spacing, m$style } from "./index";
import type { Node, Value } from "./index";
import { RiArrowUpLine } from "./glyphs.generated";
import { RiMicLine } from "./glyphs.generated";
import { controlEdge, outerDiscEdge } from "./composer-bar.generated";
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
	readonly microphoneLabel: string;
	readonly disabled: boolean;
	readonly busy: boolean;
	readonly edge: number;
	readonly onSubmit: ((p0: string) => void) | undefined;
	readonly onStop: (() => void) | undefined;
	readonly onMicrophone: (() => void) | undefined;
}
export function PortableMessageAction(props: PortableMessageActionProps): Node {
	const $t0 = $derive(() => props.busy ? props.onStop : undefined);
	const $t1 = $derive(() => props.message.length === 0 ? props.onMicrophone : undefined);
	const $t2 = $derive(() => props.onSubmit);
	const $view = $switch(() => props.busy && $t0() != null ? 0 : props.message.length === 0 && $t1() != null ? 1 : $t2() != null ? 2 : 3, [
		() => m$onPress(m$frame(m$label(m$shape(m$style(Button(m$corner(m$background(m$frame(HStack(), {
			width: "14",
			height: "14"
		}), "foreground"), "xs")), "glass"), "circle"), $r(() => props.stopLabel)), $r(() => ({
			width: props.edge,
			height: props.edge
		}))), () => $t0()!()),
		() => m$onPress(m$frame(m$disabled(m$label(m$shape(m$style(Button(Icon(RiMicLine)), "glass"), "circle"), $r(() => props.microphoneLabel)), $r(() => props.disabled || props.busy)), $r(() => ({
			width: props.edge,
			height: props.edge
		}))), () => $t1()!()),
		() => m$onPress(m$frame(m$disabled(m$label(m$shape(m$style(Button(Icon(RiArrowUpLine)), "glass"), "circle"), $r(() => props.sendLabel)), $r(() => props.disabled || props.busy || props.message.length === 0)), $r(() => ({
			width: props.edge,
			height: props.edge
		}))), () => $t2()!(props.message))
	]);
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
	readonly microphoneLabel: string;
	readonly onMicrophone: (() => void) | undefined;
}
export function PortableComposer(props: PortableComposerProps): Node {
	const $t4 = $derive(() => props.layout === "pill" ? props.onAccessory : undefined);
	const $view = $switch(() => props.layout === "pill" && props.expandOnFocus ? 0 : props.layout === "pill" && $t4() != null ? 1 : props.layout === "pill" ? 2 : 3, [
		() => {
			const $t3 = $derive(() => props.onAccessory);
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
			}), HStack($switch(() => $t3() != null ? 0 : 1, [() => m$onPress(m$style(Button($r(() => props.accessoryLabel)), "plain"), () => $t3()!())])), PortableMessageAction({
				get message() {
					return $v(props.draft[0]);
				},
				get sendLabel() {
					return props.sendLabel;
				},
				get stopLabel() {
					return props.stopLabel;
				},
				get microphoneLabel() {
					return props.microphoneLabel;
				},
				get disabled() {
					return props.disabled;
				},
				get busy() {
					return props.busy;
				},
				edge: controlEdge,
				get onSubmit() {
					return props.onSubmit;
				},
				get onStop() {
					return props.onStop;
				},
				get onMicrophone() {
					return props.onMicrophone;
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
		}), { width: "full" }), m$frame(m$spacing(m$align(HStack(m$onPress(m$style(Button($r(() => props.accessoryLabel)), "plain"), () => $t4()!()), Spacer(), PortableMessageAction({
			get message() {
				return $v(props.draft[0]);
			},
			get sendLabel() {
				return props.sendLabel;
			},
			get stopLabel() {
				return props.stopLabel;
			},
			get microphoneLabel() {
				return props.microphoneLabel;
			},
			get disabled() {
				return props.disabled;
			},
			get busy() {
				return props.busy;
			},
			edge: controlEdge,
			get onSubmit() {
				return props.onSubmit;
			},
			get onStop() {
				return props.onStop;
			},
			get onMicrophone() {
				return props.onMicrophone;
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
			get microphoneLabel() {
				return props.microphoneLabel;
			},
			get disabled() {
				return props.disabled;
			},
			get busy() {
				return props.busy;
			},
			edge: controlEdge,
			get onSubmit() {
				return props.onSubmit;
			},
			get onStop() {
				return props.onStop;
			},
			get onMicrophone() {
				return props.onMicrophone;
			}
		})), "end"), "xs"), "all", "xs"), "full")), { width: "full" }),
		() => m$frame(m$spacing(m$align(HStack(m$shrink(m$grow(m$frame(m$glass(m$corner(m$padding(HStack(m$shrink(m$grow(PortableMessageEditor({
			get draft() {
				return props.draft;
			},
			get placeholder() {
				return props.placeholder;
			},
			get lineLimit() {
				return props.autoGrow && props.maxLines > 1 ? props.maxLines : 1;
			}
		})), "normal")), "all", "xs"), "full")), { minHeight: outerDiscEdge })), "normal"), PortableMessageAction({
			get message() {
				return $v(props.draft[0]);
			},
			get sendLabel() {
				return props.sendLabel;
			},
			get stopLabel() {
				return props.stopLabel;
			},
			get microphoneLabel() {
				return props.microphoneLabel;
			},
			get disabled() {
				return props.disabled;
			},
			get busy() {
				return props.busy;
			},
			edge: outerDiscEdge,
			get onSubmit() {
				return props.onSubmit;
			},
			get onStop() {
				return props.onStop;
			},
			get onMicrophone() {
				return props.onMicrophone;
			}
		})), "end"), "xs"), { width: "full" })
	]);
	return $view;
}

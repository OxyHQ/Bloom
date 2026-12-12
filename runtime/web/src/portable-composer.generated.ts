// Generated from ui/Sources/ChatComposer/PortableComposer.bloom by generate-portable-composer.mjs.
const RiArrowUpLine = "M13.0001 7.82843V20H11.0001V7.82843L5.63614 13.1924L4.22192 11.7782L12.0001 4L19.7783 11.7782L18.3641 13.1924L13.0001 7.82843Z";
const RiMicLine = "M11.9998 3C10.3429 3 8.99976 4.34315 8.99976 6V10C8.99976 11.6569 10.3429 13 11.9998 13C13.6566 13 14.9998 11.6569 14.9998 10V6C14.9998 4.34315 13.6566 3 11.9998 3ZM11.9998 1C14.7612 1 16.9998 3.23858 16.9998 6V10C16.9998 12.7614 14.7612 15 11.9998 15C9.23833 15 6.99976 12.7614 6.99976 10V6C6.99976 3.23858 9.23833 1 11.9998 1ZM3.05469 11H5.07065C5.55588 14.3923 8.47329 17 11.9998 17C15.5262 17 18.4436 14.3923 18.9289 11H20.9448C20.4837 15.1716 17.1714 18.4839 12.9998 18.9451V23H10.9998V18.9451C6.82814 18.4839 3.51584 15.1716 3.05469 11Z";
import { $derive, $nodes, $r, $switch, $unwrapped, $v, Button, ComposerFocusLayout, HStack, Icon, Spacer, TextEditor, VStack, m$aliaLight, m$align, m$autoResize, m$background, m$corner, m$disabled, m$frame, m$glass, m$grow, m$label, m$onPress, m$padding, m$placeholder, m$rows, m$shape, m$shrink, m$spacing, m$style } from "./index";
import type { Node } from "./index";
import { controlEdge, pillInset, compactInputHeight, islandEdge } from "./composer-bar.generated";
export interface PortableMessageEditorProps {
	readonly draft: readonly [string, (value: string) => void];
	readonly placeholder: string;
	readonly lineLimit: number;
}
export function PortableMessageEditor(props: PortableMessageEditorProps): Node {
	const $view = m$background(m$autoResize(m$rows(m$placeholder(TextEditor(props.draft, $r(() => props.placeholder)), $r(() => props.placeholder)), 1), $r(() => props.lineLimit)), "transparent");
	return $view;
}
export interface PortableMicrophoneProps {
	readonly label: string;
	readonly disabled: boolean;
	readonly edge: number;
	readonly onPress: () => void;
}
export function PortableMicrophone(props: PortableMicrophoneProps): Node {
	const $view = m$onPress(m$frame(m$disabled(m$label(m$shape(m$style(Button(Icon(RiMicLine)), "glass"), "circle"), $r(() => props.label)), $r(() => props.disabled)), $r(() => ({
		width: props.edge,
		height: props.edge
	}))), () => props.onPress());
	return $view;
}
export interface PortableMessageActionProps {
	readonly message: string;
	readonly hasAttachments: boolean;
	readonly sendLabel: string;
	readonly stopLabel: string;
	readonly microphoneLabel: string;
	readonly disabled: boolean;
	readonly busy: boolean;
	readonly edge: number;
	readonly onSubmit: ((p0: string) => void) | undefined;
	readonly onStop: (() => void) | undefined;
	readonly onMicrophone: (() => void) | undefined;
	readonly emptyAction: Node | undefined;
}
export function PortableMessageAction(props: PortableMessageActionProps): Node {
	const $t0 = $derive(() => props.busy ? props.onStop : undefined);
	const $t0$ = $unwrapped($t0);
	const $t1 = $derive(() => props.message.length === 0 && !props.hasAttachments ? props.emptyAction : undefined);
	const $t1$ = $unwrapped($t1);
	const $t3 = $derive(() => props.message.length === 0 && !props.hasAttachments ? props.onMicrophone : undefined);
	const $t3$ = $unwrapped($t3);
	const $t4 = $derive(() => props.onSubmit);
	const $t4$ = $unwrapped($t4);
	const $view = $switch(() => props.busy && $t0() != null ? 0 : props.message.length === 0 && !props.hasAttachments && $t1() != null ? 1 : props.message.length === 0 && !props.hasAttachments && $t3() != null ? 2 : $t4() != null ? 3 : 4, [
		() => m$onPress(m$frame(m$label(m$shape(m$style(Button(m$corner(m$background(m$frame(HStack(), {
			width: "14",
			height: "14"
		}), "foreground"), "xs")), "glass"), "circle"), $r(() => props.stopLabel)), $r(() => ({
			width: props.edge,
			height: props.edge
		}))), () => $t0$()()),
		() => {
			const $t2 = $derive(() => props.onMicrophone);
			const $t2$ = $unwrapped($t2);
			return m$spacing(m$align(HStack($switch(() => $t2() != null ? 0 : 1, [() => PortableMicrophone({
				get label() {
					return props.microphoneLabel;
				},
				get disabled() {
					return props.disabled || props.busy;
				},
				get edge() {
					return props.edge;
				},
				get onPress() {
					return $t2$();
				}
			})]), $r(() => $t1$())), "center"), "xs");
		},
		() => PortableMicrophone({
			get label() {
				return props.microphoneLabel;
			},
			get disabled() {
				return props.disabled || props.busy;
			},
			get edge() {
				return props.edge;
			},
			get onPress() {
				return $t3$();
			}
		}),
		() => m$onPress(m$frame(m$disabled(m$label(m$shape(m$style(Button(Icon(RiArrowUpLine)), "glass"), "circle"), $r(() => props.sendLabel)), $r(() => props.disabled || props.busy || props.message.length === 0 && !props.hasAttachments)), $r(() => ({
			width: props.edge,
			height: props.edge
		}))), () => $t4$()(props.message))
	]);
	return $view;
}
export interface PortableComposerProps {
	readonly draft: readonly [string, (value: string) => void];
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
	readonly leading: Node | undefined;
	readonly modeControl: Node | undefined;
	readonly compactModeControl: Node | undefined;
	readonly trailing: Node | undefined;
	readonly emptyAction: Node | undefined;
	readonly above: Node | undefined;
	readonly outside: Node | undefined;
	readonly recordingRow: Node | undefined;
	readonly hasAttachments: boolean;
	readonly lit?: boolean;
	readonly litPaused?: boolean;
}
export function PortableComposer(props: PortableComposerProps): Node {
	const $view = $switch(() => props.layout === "pill" && props.expandOnFocus ? 0 : props.layout === "pill" && (props.onAccessory != null || props.leading != null || props.modeControl != null) ? 1 : props.layout === "pill" ? 2 : 3, [
		() => {
			const $t5 = $derive(() => props.outside);
			const $t5$ = $unwrapped($t5);
			const $t6 = $derive(() => props.above);
			const $t6$ = $unwrapped($t6);
			const $t7 = $derive(() => props.recordingRow);
			const $t7$ = $unwrapped($t7);
			return m$frame(m$spacing(m$align(VStack($switch(() => $t5() != null ? 0 : 1, [() => $r(() => $t5$())]), m$frame(m$aliaLight(m$glass(m$corner(m$padding(m$spacing(m$align(VStack($switch(() => $t6() != null ? 0 : 1, [() => $r(() => $t6$())]), $switch(() => $t7() != null ? 0 : 1, [() => $r(() => $t7$()), () => {
				const $t8 = $derive(() => props.modeControl);
				const $t8$ = $unwrapped($t8);
				const $t9 = $derive(() => props.leading);
				const $t9$ = $unwrapped($t9);
				const $t10 = $derive(() => props.onAccessory);
				const $t10$ = $unwrapped($t10);
				return ComposerFocusLayout(PortableMessageEditor({
					get draft() {
						return props.draft;
					},
					get placeholder() {
						return props.placeholder;
					},
					get lineLimit() {
						return props.autoGrow && props.maxLines > 1 ? props.maxLines : 1;
					}
				}), m$spacing(m$align(HStack($switch(() => $t8() != null ? 0 : 1, [() => $r(() => $t8$())])), "center"), "xs"), PortableMessageAction({
					get message() {
						return $v(props.draft[0]);
					},
					get hasAttachments() {
						return props.hasAttachments;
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
					},
					get emptyAction() {
						return props.emptyAction;
					}
				}), m$spacing(m$align(HStack($switch(() => $t9() != null ? 0 : $t10() != null ? 1 : 2, [() => $r(() => $t9$()), () => m$onPress(m$style(Button($r(() => props.accessoryLabel)), "plain"), () => $t10$()())])), "center"), "xs"));
			}])), "start"), "none"), "all", pillInset), "3xl")), $r(() => props.lit ?? false ? "3xl" : undefined), $r(() => props.litPaused ?? false)), {
				width: "full",
				minHeight: compactInputHeight
			})), "start"), "xs"), { width: "full" });
		},
		() => {
			const $t11 = $derive(() => props.outside);
			const $t11$ = $unwrapped($t11);
			const $t12 = $derive(() => props.above);
			const $t12$ = $unwrapped($t12);
			const $t13 = $derive(() => props.recordingRow);
			const $t13$ = $unwrapped($t13);
			return m$frame(m$spacing(m$align(VStack($switch(() => $t11() != null ? 0 : 1, [() => $r(() => $t11$())]), m$frame(m$aliaLight(m$glass(m$corner(m$padding(m$spacing(m$align(VStack($switch(() => $t12() != null ? 0 : 1, [() => $r(() => $t12$())]), $switch(() => $t13() != null ? 0 : 1, [() => $r(() => $t13$()), () => {
				const $t14 = $derive(() => props.leading);
				const $t14$ = $unwrapped($t14);
				const $t15 = $derive(() => props.onAccessory);
				const $t15$ = $unwrapped($t15);
				const $t16 = $derive(() => props.modeControl);
				const $t16$ = $unwrapped($t16);
				const $t17 = $derive(() => props.trailing);
				const $t17$ = $unwrapped($t17);
				return [m$frame(PortableMessageEditor({
					get draft() {
						return props.draft;
					},
					get placeholder() {
						return props.placeholder;
					},
					get lineLimit() {
						return props.autoGrow && props.maxLines > 1 ? props.maxLines : 1;
					}
				}), { width: "full" }), m$frame(m$spacing(m$align(HStack($switch(() => $t14() != null ? 0 : $t15() != null ? 1 : 2, [() => $r(() => $t14$()), () => m$onPress(m$style(Button($r(() => props.accessoryLabel)), "plain"), () => $t15$()())]), $switch(() => $t16() != null ? 0 : 1, [() => $r(() => $t16$())]), Spacer(), $switch(() => $t17() != null ? 0 : 1, [() => $r(() => $t17$())]), PortableMessageAction({
					get message() {
						return $v(props.draft[0]);
					},
					get hasAttachments() {
						return props.hasAttachments;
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
					},
					get emptyAction() {
						return props.emptyAction;
					}
				})), "center"), "xs"), { width: "full" })];
			}])), "start"), "none"), "all", pillInset), "3xl")), $r(() => props.lit ?? false ? "3xl" : undefined), $r(() => props.litPaused ?? false)), {
				width: "full",
				minHeight: compactInputHeight
			})), "start"), "xs"), { width: "full" });
		},
		() => {
			const $t18 = $derive(() => props.trailing);
			const $t18$ = $unwrapped($t18);
			return m$frame(m$aliaLight(m$glass(m$corner(m$padding(m$spacing(m$align(HStack(m$shrink(m$grow(PortableMessageEditor({
				get draft() {
					return props.draft;
				},
				get placeholder() {
					return props.placeholder;
				},
				get lineLimit() {
					return props.autoGrow && props.maxLines > 1 ? props.maxLines : 1;
				}
			})), "normal"), $switch(() => $t18() != null ? 0 : 1, [() => $r(() => $t18$())]), PortableMessageAction({
				get message() {
					return $v(props.draft[0]);
				},
				get hasAttachments() {
					return props.hasAttachments;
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
				},
				get emptyAction() {
					return props.emptyAction;
				}
			})), "end"), "xs"), "all", pillInset), "3xl")), $r(() => props.lit ?? false ? "3xl" : undefined), $r(() => props.litPaused ?? false)), {
				width: "full",
				minHeight: compactInputHeight
			});
		},
		() => {
			const $t19 = $derive(() => props.outside);
			const $t19$ = $unwrapped($t19);
			const $t20 = $derive(() => props.recordingRow);
			const $t20$ = $unwrapped($t20);
			return m$frame(m$spacing(m$align(VStack($switch(() => $t19() != null ? 0 : 1, [() => $r(() => $t19$())]), $switch(() => $t20() != null ? 0 : 1, [() => m$frame(m$aliaLight(m$glass(m$corner(m$padding($nodes($r(() => $t20$())), "all", pillInset), "3xl")), $r(() => props.lit ?? false ? "3xl" : undefined), $r(() => props.litPaused ?? false)), {
				width: "full",
				minHeight: compactInputHeight
			}), () => {
				const $t21 = $derive(() => props.above);
				const $t21$ = $unwrapped($t21);
				const $t22 = $derive(() => props.leading);
				const $t22$ = $unwrapped($t22);
				const $t23 = $derive(() => props.trailing);
				const $t23$ = $unwrapped($t23);
				return m$frame(m$spacing(m$align(HStack(m$shrink(m$grow(m$frame(m$aliaLight(m$glass(m$corner(m$padding(m$spacing(m$align(VStack($switch(() => $t21() != null ? 0 : 1, [() => $r(() => $t21$())]), m$spacing(m$align(HStack($switch(() => $t22() != null ? 0 : 1, [() => $r(() => $t22$())]), m$shrink(m$grow(PortableMessageEditor({
					get draft() {
						return props.draft;
					},
					get placeholder() {
						return props.placeholder;
					},
					get lineLimit() {
						return props.autoGrow && props.maxLines > 1 ? props.maxLines : 1;
					}
				})), "normal"), $switch(() => $t23() != null ? 0 : 1, [() => $r(() => $t23$())])), "end"), "xs")), "start"), "none"), "all", pillInset), "3xl")), $r(() => props.lit ?? false ? "3xl" : undefined), $r(() => props.litPaused ?? false)), { minHeight: compactInputHeight })), "normal"), PortableMessageAction({
					get message() {
						return $v(props.draft[0]);
					},
					get hasAttachments() {
						return props.hasAttachments;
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
					edge: islandEdge,
					get onSubmit() {
						return props.onSubmit;
					},
					get onStop() {
						return props.onStop;
					},
					get onMicrophone() {
						return props.onMicrophone;
					},
					get emptyAction() {
						return props.emptyAction;
					}
				})), "end"), "xs"), { width: "full" });
			}])), "start"), "xs"), { width: "full" });
		}
	]);
	return $view;
}

// Generated from ui/Sources/ChatComposer/PortableComposer.bloom by generate-portable-composer.mjs.
const GlyphArrowCircleUpFill = "M11 16h2v-4.2l1.6 1.6l1.4-1.4l-4-4l-4 4l1.4 1.4l1.6-1.6v4.2Zm1 6q-2.075 0-3.9-.7875T4.925 19.075q-1.35-1.35-2.1375-3.175T2 12q0-2.075.7875-3.9T4.925 4.925q1.35-1.35 3.175-2.1375T12 2q2.075 0 3.9.7875T19.075 4.925q1.35 1.35 2.1375 3.175T22 12q0 2.075-.7875 3.9T19.075 19.075q-1.35 1.35-3.175 2.1375T12 22Z";
const GlyphArrowUpward = "M11 20v-12.175L5.4 13.425l-1.4-1.425l8-8l8 8l-1.4 1.425l-5.6-5.6v12.175h-2Z";
const GlyphMetaMicrophonepano = "M17.91 10.79a.91.91 0 0 1 1.82 0l-.06 1.79l-.18.95l-.3.92l-.42.88l-.52.82l-.62.75l-.7.66l-.79.57l-.85.47l-.9.36l-.94.24l-.96.12h-.98l-.96-.12l-.94-.24l-.9-.36l-.85-.47l-.79-.57l-.7-.66l-.62-.75l-.52-.82l-.42-.88l-.3-.92l-.18-.95l-.06-1.79a.91.91 0 0 1 1.82 0l.05 1.56l.14.73l.23.7l.31.67l.4.63l.47.57l.54.51l.6.43l.65.36l.69.28l.72.18l.74.09h.74l.74-.09l.72-.18l.69-.28l.65-.36l.6-.43l.54-.51l.47-.57l.4-.63l.31-.67l.23-.7l.14-.73l.05-1.56zM11.09 18.43h1.82v2.66h-1.82v-2.66zM9.01 22a.91.91 0 0 1 0-1.82h5.81a.91.91 0 0 1 0 1.82h-5.81zM12 14.49l.36-.02l.68-.18l.32-.16l.57-.43l.43-.57l.27-.66l.1-.73v-5.17l-.03-.37l-.17-.66l-.33-.6l-.21-.26l-.53-.44l-.62-.29l-.67-.12h-.34l-.67.12l-.32.13l-.58.37l-.46.49l-.19.29l-.25.64l-.09.7v5.17l.03.38l.18.69l.36.62l.23.27l.57.43l.32.16l.33.11l.71.09zM12 16.32l-.59-.04l-.59-.12l-.56-.19l-.53-.26l-.5-.33l-.45-.4l-.39-.44l-.33-.5l-.26-.53l-.19-.56l-.12-.59l-.04-.56v-5.28l.04-.54l.11-.57l.17-.54l.25-.52l.3-.48l.37-.44l.41-.39l.46-.33l.5-.28l.53-.21l.56-.14l.56-.07h.58l.56.07l.56.14l.53.21l.5.28l.46.33l.41.39l.37.44l.3.48l.25.52l.17.54l.11.57l.04.54v5.28l-.04.56l-.12.59l-.19.56l-.26.53l-.33.5l-.39.44l-.45.4l-.5.33l-.53.26l-.56.19l-.59.12z";
import { $derive, $nodes, $r, $switch, $unwrapped, $v, Button, ComposerFocusLayout, HStack, Icon, Spacer, TextEditor, VStack, m$aliaLight, m$align, m$autoResize, m$background, m$corner, m$disabled, m$focusWhenPresented, m$frame, m$glass, m$grow, m$label, m$onFocusChange, m$onPress, m$padding, m$placeholder, m$rows, m$shape, m$shrink, m$size, m$spacing, m$style, m$when } from "./index";
import type { Node, Value } from "./index";
import { outerDiscEdge, controlEdge, islandEdge } from "./composer-bar.generated";
export interface PortableMessageEditorProps {
	readonly draft: readonly [Value<string>, (value: string) => void];
	readonly placeholder: string;
	readonly lineLimit: number;
	readonly autoFocus?: boolean;
	readonly onEditorFocus?: ((p0: boolean) => void) | undefined;
}
export function PortableMessageEditor(props: PortableMessageEditorProps): Node {
	const reportFocus: (active: boolean) => void = (active: boolean): void => {
		const $t0 = props.onEditorFocus;
		if ($t0 != null) {
			$t0(active);
		}
	};
	const $view = $switch(() => props.autoFocus ?? false ? 0 : 1, [() => m$focusWhenPresented(m$onFocusChange(m$background(m$autoResize(m$rows(m$placeholder(TextEditor(props.draft, $r(() => props.placeholder)), $r(() => props.placeholder)), 1), $r(() => props.lineLimit)), "transparent"), (active: boolean) => reportFocus(active))), () => m$onFocusChange(m$background(m$autoResize(m$rows(m$placeholder(TextEditor(props.draft, $r(() => props.placeholder)), $r(() => props.placeholder)), 1), $r(() => props.lineLimit)), "transparent"), (active: boolean) => reportFocus(active))]);
	return $view;
}
export interface PortableMicrophoneProps {
	readonly label: string;
	readonly disabled: boolean;
	readonly edge: number;
	readonly onPress: () => void;
	readonly joined?: boolean;
}
export function PortableMicrophone(props: PortableMicrophoneProps): Node {
	const $view = m$onPress(m$frame(m$disabled(m$label(m$shape(m$style(Button(Icon(GlyphMetaMicrophonepano)), $r(() => props.joined ?? false ? "plain" : "glass")), "circle"), $r(() => props.label)), $r(() => props.disabled)), $r(() => ({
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
	readonly joined?: boolean;
}
export function PortableMessageAction(props: PortableMessageActionProps): Node {
	const $t1 = $derive(() => props.busy ? props.onStop : undefined);
	const $t1$ = $unwrapped($t1);
	const $t2 = $derive(() => props.message.length === 0 && !props.hasAttachments ? props.emptyAction : undefined);
	const $t2$ = $unwrapped($t2);
	const $t4 = $derive(() => props.message.length === 0 && !props.hasAttachments ? props.onMicrophone : undefined);
	const $t4$ = $unwrapped($t4);
	const $t5 = $derive(() => props.onSubmit);
	const $t5$ = $unwrapped($t5);
	const $view = $switch(() => props.busy && $t1() != null ? 0 : props.message.length === 0 && !props.hasAttachments && $t2() != null ? 1 : props.message.length === 0 && !props.hasAttachments && $t4() != null ? 2 : $t5() != null ? 3 : 4, [
		() => m$onPress(m$frame(m$label(m$shape(m$style(Button(m$corner(m$background(m$frame(HStack(), {
			width: "14",
			height: "14"
		}), "foreground"), "xs")), $r(() => props.joined ?? false ? "plain" : "glass")), "circle"), $r(() => props.stopLabel)), $r(() => ({
			width: props.edge,
			height: props.edge
		}))), () => $t1$()()),
		() => {
			const $t3 = $derive(() => props.onMicrophone);
			const $t3$ = $unwrapped($t3);
			return m$spacing(m$align(HStack($switch(() => $t3() != null ? 0 : 1, [() => PortableMicrophone({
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
				},
				get joined() {
					return props.joined ?? false;
				}
			})]), $r(() => $t2$())), "center"), "xs");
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
				return $t4$();
			},
			get joined() {
				return props.joined ?? false;
			}
		}),
		() => m$onPress(m$frame(m$disabled(m$label(m$shape(m$style(Button($switch(() => props.joined ?? false ? 0 : 1, [() => m$size(Icon(GlyphArrowCircleUpFill), "2xl"), () => Icon(GlyphArrowUpward)])), $r(() => props.joined ?? false ? "plain" : "glass")), "circle"), $r(() => props.sendLabel)), $r(() => props.disabled || props.busy || props.message.length === 0 && !props.hasAttachments)), $r(() => ({
			width: props.edge,
			height: props.edge
		}))), () => $t5$()(props.message))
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
	readonly inDock?: boolean;
	readonly dockEdge?: number;
	readonly dockActionEdge?: number;
	readonly autoFocus?: boolean;
	readonly onEditorFocus?: ((p0: boolean) => void) | undefined;
}
export function PortableComposer(props: PortableComposerProps): Node {
	const barEdge = $derive(() => props.inDock ?? false ? props.dockEdge ?? outerDiscEdge : islandEdge);
	const actionEdge = $derive(() => (props.inDock ?? false) && props.layout === "pill" && !props.expandOnFocus ? props.dockActionEdge ?? controlEdge : controlEdge);
	const barInset = $derive(() => (barEdge() - actionEdge()) / 2);
	const editorInset = $derive(() => (actionEdge() - controlEdge) / 2);
	const $view = $switch(() => props.layout === "pill" && props.expandOnFocus ? 0 : props.layout === "pill" && (props.onAccessory != null || props.leading != null || props.modeControl != null) ? 1 : props.layout === "pill" ? 2 : 3, [
		() => {
			const $t6 = $derive(() => props.outside);
			const $t6$ = $unwrapped($t6);
			const $t7 = $derive(() => props.above);
			const $t7$ = $unwrapped($t7);
			const $t8 = $derive(() => props.recordingRow);
			const $t8$ = $unwrapped($t8);
			return m$frame(m$spacing(m$align(VStack($switch(() => $t6() != null ? 0 : 1, [() => $r(() => $t6$())]), m$frame(m$aliaLight(m$glass(m$corner(m$padding(m$spacing(m$align(VStack($switch(() => $t7() != null ? 0 : 1, [() => $r(() => $t7$())]), $switch(() => $t8() != null ? 0 : 1, [() => $r(() => $t8$()), () => {
				const $t9 = $derive(() => props.modeControl);
				const $t9$ = $unwrapped($t9);
				const $t10 = $derive(() => props.leading);
				const $t10$ = $unwrapped($t10);
				const $t11 = $derive(() => props.onAccessory);
				const $t11$ = $unwrapped($t11);
				return ComposerFocusLayout(PortableMessageEditor({
					get draft() {
						return props.draft;
					},
					get placeholder() {
						return props.placeholder;
					},
					get lineLimit() {
						return props.autoGrow && props.maxLines > 1 ? props.maxLines : 1;
					},
					get autoFocus() {
						return props.autoFocus ?? false;
					},
					get onEditorFocus() {
						return props.onEditorFocus;
					}
				}), m$spacing(m$align(HStack($switch(() => $t9() != null ? 0 : 1, [() => $r(() => $t9$())])), "center"), "xs"), PortableMessageAction({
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
				}), m$spacing(m$align(HStack($switch(() => $t10() != null ? 0 : $t11() != null ? 1 : 2, [() => $r(() => $t10$()), () => m$onPress(m$style(Button($r(() => props.accessoryLabel)), "plain"), () => $t11$()())])), "center"), "xs"));
			}])), "start"), "none"), "all", $r(() => barInset())), "3xl")), $r(() => props.lit ?? false ? "3xl" : undefined), $r(() => props.litPaused ?? false)), $r(() => ({
				width: "full",
				minHeight: barEdge()
			})))), "start"), "xs"), { width: "full" });
		},
		() => {
			const $t12 = $derive(() => props.outside);
			const $t12$ = $unwrapped($t12);
			const $t13 = $derive(() => props.above);
			const $t13$ = $unwrapped($t13);
			const $t14 = $derive(() => props.recordingRow);
			const $t14$ = $unwrapped($t14);
			return m$frame(m$spacing(m$align(VStack($switch(() => $t12() != null ? 0 : 1, [() => $r(() => $t12$())]), m$frame(m$aliaLight(m$glass(m$corner(m$padding(m$spacing(m$align(VStack($switch(() => $t13() != null ? 0 : 1, [() => $r(() => $t13$())]), $switch(() => $t14() != null ? 0 : 1, [() => $r(() => $t14$()), () => {
				const $t15 = $derive(() => props.leading);
				const $t15$ = $unwrapped($t15);
				const $t16 = $derive(() => props.onAccessory);
				const $t16$ = $unwrapped($t16);
				const $t17 = $derive(() => props.modeControl);
				const $t17$ = $unwrapped($t17);
				const $t18 = $derive(() => props.trailing);
				const $t18$ = $unwrapped($t18);
				return [m$frame(PortableMessageEditor({
					get draft() {
						return props.draft;
					},
					get placeholder() {
						return props.placeholder;
					},
					get lineLimit() {
						return props.autoGrow && props.maxLines > 1 ? props.maxLines : 1;
					},
					get autoFocus() {
						return props.autoFocus ?? false;
					},
					get onEditorFocus() {
						return props.onEditorFocus;
					}
				}), { width: "full" }), m$frame(m$spacing(m$align(HStack($switch(() => $t15() != null ? 0 : $t16() != null ? 1 : 2, [() => $r(() => $t15$()), () => m$onPress(m$style(Button($r(() => props.accessoryLabel)), "plain"), () => $t16$()())]), $switch(() => $t17() != null ? 0 : 1, [() => $r(() => $t17$())]), Spacer(), $switch(() => $t18() != null ? 0 : 1, [() => $r(() => $t18$())]), PortableMessageAction({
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
			}])), "start"), "none"), "all", $r(() => barInset())), "3xl")), $r(() => props.lit ?? false ? "3xl" : undefined), $r(() => props.litPaused ?? false)), $r(() => ({
				width: "full",
				minHeight: barEdge()
			})))), "start"), "xs"), { width: "full" });
		},
		() => {
			const $t19 = $derive(() => props.above);
			const $t19$ = $unwrapped($t19);
			const $t20 = $derive(() => props.trailing);
			const $t20$ = $unwrapped($t20);
			return m$frame(m$aliaLight(m$glass(m$corner(m$padding(m$spacing(m$align(VStack($switch(() => $t19() != null ? 0 : 1, [() => $r(() => $t19$())]), m$frame(m$spacing(m$align(HStack(m$shrink(m$grow(m$when(m$padding(PortableMessageEditor({
				get draft() {
					return props.draft;
				},
				get placeholder() {
					return props.placeholder;
				},
				get lineLimit() {
					return props.autoGrow && props.maxLines > 1 ? props.maxLines : 1;
				},
				get autoFocus() {
					return props.autoFocus ?? false;
				},
				get onEditorFocus() {
					return props.onEditorFocus;
				}
			}), "leading", $r(() => editorInset())), "web", (v) => v.frame({ minHeight: actionEdge() }))), "normal"), $switch(() => $t20() != null ? 0 : 1, [() => $r(() => $t20$())]), PortableMessageAction({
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
				get edge() {
					return actionEdge();
				},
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
				},
				get joined() {
					return props.inDock ?? false;
				}
			})), $r(() => props.inDock ?? false ? "end" : "center")), "xs"), { width: "full" })), "start"), "none"), "all", $r(() => barInset())), "3xl")), $r(() => props.lit ?? false ? "3xl" : undefined), $r(() => props.litPaused ?? false)), $r(() => ({
				width: "full",
				minHeight: barEdge()
			})));
		},
		() => {
			const $t21 = $derive(() => props.outside);
			const $t21$ = $unwrapped($t21);
			const $t22 = $derive(() => props.recordingRow);
			const $t22$ = $unwrapped($t22);
			return m$frame(m$spacing(m$align(VStack($switch(() => $t21() != null ? 0 : 1, [() => $r(() => $t21$())]), $switch(() => $t22() != null ? 0 : 1, [() => m$frame(m$aliaLight(m$glass(m$corner(m$padding($nodes($r(() => $t22$())), "all", $r(() => barInset())), "3xl")), $r(() => props.lit ?? false ? "3xl" : undefined), $r(() => props.litPaused ?? false)), $r(() => ({
				width: "full",
				minHeight: barEdge()
			}))), () => {
				const $t23 = $derive(() => props.above);
				const $t23$ = $unwrapped($t23);
				const $t24 = $derive(() => props.leading);
				const $t24$ = $unwrapped($t24);
				const $t25 = $derive(() => props.trailing);
				const $t25$ = $unwrapped($t25);
				return m$frame(m$spacing(m$align(HStack(m$shrink(m$grow(m$frame(m$aliaLight(m$glass(m$corner(m$padding(m$spacing(m$align(VStack($switch(() => $t23() != null ? 0 : 1, [() => $r(() => $t23$())]), m$spacing(m$align(HStack($switch(() => $t24() != null ? 0 : 1, [() => $r(() => $t24$())]), m$shrink(m$grow(PortableMessageEditor({
					get draft() {
						return props.draft;
					},
					get placeholder() {
						return props.placeholder;
					},
					get lineLimit() {
						return props.autoGrow && props.maxLines > 1 ? props.maxLines : 1;
					},
					get autoFocus() {
						return props.autoFocus ?? false;
					},
					get onEditorFocus() {
						return props.onEditorFocus;
					}
				})), "normal"), $switch(() => $t25() != null ? 0 : 1, [() => $r(() => $t25$())])), "end"), "xs")), "start"), "none"), "all", $r(() => barInset())), "3xl")), $r(() => props.lit ?? false ? "3xl" : undefined), $r(() => props.litPaused ?? false)), $r(() => ({ minHeight: barEdge() })))), "normal"), PortableMessageAction({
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
					get edge() {
						return barEdge();
					},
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
				})), "end"), $r(() => props.inDock ?? false ? "sm" : "xs")), { width: "full" });
			}])), "start"), "xs"), { width: "full" });
		}
	]);
	return $view;
}

// Generated from packages/bloom-ui/Sources/ChatComposer/ComposerBar.bloom by generate-portable-composer.mjs.
export const controlSize = 36;
export const capsuleInset = 4;
export const outerDiscSize = controlSize + 2 * capsuleInset;
export const controlEdge: number = controlSize;
export const outerDiscEdge: number = outerDiscSize;
export const compactInputHeight = 52;
export const pillInset: number = Math.trunc((compactInputHeight - controlSize) / 2);
export const islandEdge: number = compactInputHeight;
export const inlineInputLineHeight = 20;
export const inlineInputInset = 8;
export const inlineInputGap = 10;
export const innerGap = 2;
export const outerGap = 6;
export const actionTransitionMS = 220;
export function composerLineLimit(autoGrow: boolean, lines: number): number {
	if (!autoGrow || lines < 1) {
		return 1;
	}
	return lines;
}
export type ComposerAction = "send" | "microphone" | "empty" | "emptyWithMicrophone" | "stop";
export const ComposerAction = {
	send: "send",
	microphone: "microphone",
	empty: "empty",
	emptyWithMicrophone: "emptyWithMicrophone",
	stop: "stop"
} as const;
export function composerAction(hasContent: boolean, hasMicrophone: boolean, voiceActive: boolean, stopping: boolean, hasEmptyAction: boolean): ComposerAction {
	if (stopping) {
		return "stop";
	}
	const microphone = hasMicrophone && (!hasContent || voiceActive);
	if (!hasContent && hasEmptyAction) {
		return microphone ? "emptyWithMicrophone" : "empty";
	}
	return microphone ? "microphone" : "send";
}

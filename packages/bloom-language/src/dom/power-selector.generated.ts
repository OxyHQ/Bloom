// Generated from packages/bloom-ui/Sources/PowerSelector/PowerSelector.bloom by generate-portable-composer.mjs.
import { $r, $switch, $v, DetentTrack, HStack, Text, VStack, m$align, m$font, m$foreground, m$frame, m$label, m$padding, m$spacing, m$weight } from "./index";
import type { Node, Value } from "./index";
export interface PortablePowerSelectorProps {
	readonly level: readonly [Value<number>, (value: number) => void];
	readonly labels: readonly string[];
	readonly title: string;
	readonly onCommit: () => void;
}
export function PortablePowerSelector(props: PortablePowerSelectorProps): Node {
	const $view = m$frame(m$padding(m$spacing(m$align(VStack($switch(() => !(props.labels.length === 0) ? 0 : 1, [() => m$spacing(m$align(HStack($switch(() => !(props.title.length === 0) ? 0 : 1, [() => m$foreground(m$weight(m$font(Text($r(() => props.title)), "title-1"), "semibold"), "foreground")]), m$foreground(m$weight(m$font(Text($r(() => props.labels[Math.min(Math.max($v(props.level[0]), 0), props.labels.length - 1)]!)), "title-1"), "semibold"), "muted")), "center"), "xs")]), m$label(m$foreground(DetentTrack(props.level, $r(() => props.labels), props.onCommit), "primary"), $r(() => props.title))), "center"), "30"), "horizontal", "28"), { width: "full" });
	return $view;
}

// Generated from TypingWave.bloom by scripts/generate-typing-wave.mjs.

export const typingDotCount = 3;

export const typingDurationMS = 900;

export const typingStaggerMS = 150;

export const typingLift = 0.55;

export const typingRestOpacity = 0.45;

export function typingDotGap(diameter: number): number {
return Math.max(2.0, Math.round((diameter * 0.5)));
}

export function typingWidth(diameter: number): number {
const gaps = typingDotCount - 1;
return (diameter * typingDotCount) + (typingDotGap(diameter) * gaps);
}

export function typingHeight(diameter: number): number {
return Math.ceil((diameter * (1.0 + typingLift)));
}

export function typingProgress(elapsedMS: number, dot: number): number {
const delay = dot * typingStaggerMS;
const shifted = elapsedMS - delay;
if (shifted <= 0.0) {
return 0.0;
}
const phase = ((shifted % typingDurationMS) * 3.0) / typingDurationMS;
if (phase >= 2.0) {
return 0.0;
}
const leg = (phase <= 1.0) ? phase : (2.0 - phase);
return (leg <= 0.5) ? ((2.0 * leg) * leg) : (1.0 - ((2.0 * (1.0 - leg)) * (1.0 - leg)));
}

export const typingKeyframesCSS = "@keyframes bloom-typing-wave {\n0% { transform: translateY(0%); opacity: 0.45; animation-timing-function: cubic-bezier(.333333,0,.666667,0.333333); }\n16.666667% { transform: translateY(-27.5%); opacity: 0.725; animation-timing-function: cubic-bezier(.333333,0.666667,.666667,1); }\n33.333333% { transform: translateY(-55%); opacity: 1; animation-timing-function: cubic-bezier(.333333,0,.666667,0.333333); }\n50% { transform: translateY(-27.5%); opacity: 0.725; animation-timing-function: cubic-bezier(.333333,0.666667,.666667,1); }\n66.666667% { transform: translateY(0%); opacity: 0.45; animation-timing-function: linear; }\n83.333333% { transform: translateY(0%); opacity: 0.45; animation-timing-function: linear; }\n100% { transform: translateY(0%); opacity: 0.45; animation-timing-function: cubic-bezier(.333333,0,.666667,0.333333); }\n}";

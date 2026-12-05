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

export const typingSamples = [0,0.00125,0.005,0.01125,0.02,0.03125,0.045,0.06125,0.08,0.10125,0.125,0.15125,0.18,0.21125,0.245,0.28125,0.32,0.36125,0.405,0.45125,0.5,0.54875,0.595,0.63875,0.68,0.71875,0.755,0.78875,0.82,0.84875,0.875,0.89875,0.92,0.93875,0.955,0.96875,0.98,0.98875,0.995,0.99875,1,0.99875,0.995,0.98875,0.98,0.96875,0.955,0.93875,0.92,0.89875,0.875,0.84875,0.82,0.78875,0.755,0.71875,0.68,0.63875,0.595,0.54875,0.5,0.45125,0.405,0.36125,0.32,0.28125,0.245,0.21125,0.18,0.15125,0.125,0.10125,0.08,0.06125,0.045,0.03125,0.02,0.01125,0.005,0.00125,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0];

export const typingKeyframesCSS = "@keyframes bloom-typing-wave {\n0% { transform: translateY(0%); opacity: 0.45; animation-timing-function: cubic-bezier(.333333,0,.666667,0.333333); }\n16.666667% { transform: translateY(-27.5%); opacity: 0.725; animation-timing-function: cubic-bezier(.333333,0.666667,.666667,1); }\n33.333333% { transform: translateY(-55%); opacity: 1; animation-timing-function: cubic-bezier(.333333,0,.666667,0.333333); }\n50% { transform: translateY(-27.5%); opacity: 0.725; animation-timing-function: cubic-bezier(.333333,0.666667,.666667,1); }\n66.666667% { transform: translateY(0%); opacity: 0.45; animation-timing-function: linear; }\n83.333333% { transform: translateY(0%); opacity: 0.45; animation-timing-function: linear; }\n100% { transform: translateY(0%); opacity: 0.45; animation-timing-function: cubic-bezier(.333333,0,.666667,0.333333); }\n}";

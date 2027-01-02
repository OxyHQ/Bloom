import { mixColors, contrastRatio, AA_TEXT_CONTRAST } from '../../styles/color-contrast';
import { withAlpha } from '../../theme/color-utils';

export const BREATH = 4600;

/** A session breathes on a 4.6s cycle. In a launcher the level is intentionally
 * synthetic: it needs neither a microphone nor a subscription to audio frames. */
export function signal(progress: number, still: boolean) {
  'worklet';
  const phase = progress * 2 * Math.PI;
  const breath = (1 - Math.cos(phase)) / 2;
  const voice = still ? 0 : 0.48 + 0.22 * Math.sin(phase * 4) + 0.15 * Math.sin(phase * 7);
  return { breath, voice };
}

type Signal = ReturnType<typeof signal>;

export function lip(width: number, height: number, { breath, voice }: Signal) {
  'worklet';
  const left = Math.max(0, width - height * 2.2);
  const shoulder = width - height * (0.51 - breath * 0.045 + voice * 0.13);
  const tip = width + height * (-0.041 + breath * 0.037 + voice * 0.13);
  const top = height * (0.069 - breath * 0.05 - voice * 0.119);
  const bottom = height * (0.949 + breath * 0.023 + voice * 0.083);
  const middle = height * (0.51 - breath * 0.047 - voice * 0.076);
  const lower = width - height * (0.48 - voice * 0.16);
  return `M ${left} 0 C ${left + (shoulder - left) * 0.53} 0 ${shoulder - height * 0.22} ${top} ${shoulder} ${top} C ${tip - height * 0.14} ${top} ${tip} ${middle - height * 0.24} ${tip} ${middle} C ${tip} ${middle + height * 0.25} ${tip - height * 0.12} ${bottom} ${lower} ${bottom} C ${lower - height * 0.27} ${bottom} ${left + (shoulder - left) * 0.47} ${height} ${left} ${height} Z`;
}

export function crest(width: number, height: number, { breath, voice }: Signal) {
  'worklet';
  return {
    cx: width - height * (0.73 - 0.39 * breath - 0.22 * voice),
    cy: height * (0.14 + 0.28 * breath + 0.14 * voice),
    rx: height * (0.73 - 0.24 * breath + 0.19 * voice),
    ry: height * (0.26 + 0.14 * breath + 0.14 * voice),
    opacity: 0.31 + 0.11 * breath + 0.49 * voice,
  };
}

export function voicePalette(accent: string, dark: boolean, surface: string, ink: string) {
  const shade = withAlpha(mixColors(accent, '#000000', dark ? 0.28 : 0.15), 1);
  const light = withAlpha(mixColors(accent, '#ffffff', dark ? 0.31 : 0.22), 1);
  const body = dark ? 0.23 : 0.13;
  // The crest passes under the last words. In particular a yellow tertiary
  // can wash out light ink. Bound the entire layer, including overlapping
  // stops, once per palette instead of sampling it as the speaker talks.
  const peak = dark ? light : shade;
  let opacity = 1;
  while (opacity > 0 && contrastRatio(ink, mixColors(surface, peak, opacity)) < AA_TEXT_CONTRAST) {
    opacity = Math.max(0, opacity - 0.05);
  }
  return {
    opacity,
    body: [
      [0, shade, body],
      [0.56, shade, body * 1.16],
      [1, accent, 0],
    ],
    volume: [
      [0, shade, 0],
      [0.24, shade, 0.065],
      [0.53, shade, 0.22],
      [0.76, accent, 0.43],
      [0.9, light, 0.66],
      [1, light, 0.84],
    ],
    crest: [
      [0, light, 0.68],
      [0.27, light, 0.56],
      [0.55, accent, 0.29],
      [0.82, accent, 0.052],
      [1, accent, 0],
    ],
  } as const;
}

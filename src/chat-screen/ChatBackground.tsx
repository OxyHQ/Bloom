import type React from 'react';
import { memo } from 'react';
import { StyleSheet, useWindowDimensions, View } from 'react-native';
import { EdgeScrim } from '../page-header/EdgeScrim';
import { BloomImage } from '../image';
import { useSvgIdPrefix } from '../styles/svg-id';
import Svg, { Defs, LinearGradient, Path, Pattern, Rect, Stop } from 'react-native-svg';

import {
  CHAT_PATTERN_GLYPHS,
  CHAT_PATTERN_TILE,
  DEFAULT_PATTERN_OPACITY,
  useChatScreenPaint,
  useResolvedImageSource,
  type ChatScreenPaint,
} from './shared';
import type { ChatBackgroundPatternImage, ChatBackgroundProps } from './types';

/**
 * The repeated-glyph wallpaper, as ONE `<Pattern>` tile the renderer repeats.
 *
 * The glyphs are stroked, not filled, and written directly in tile coordinates —
 * `react-native-svg`'s per-element transform props are deprecated and the string
 * form has to agree across two renderers, so nothing here is placed by a
 * transform.
 *
 * The ink is a neutral ramp step, never the accent: an accent-tinted wallpaper
 * competes with the outgoing bubble, which IS the accent.
 */
function PatternLayer({
  paint,
  tint,
  opacity,
}: {
  paint: ChatScreenPaint;
  tint?: string;
  opacity: number;
}) {
  // One id per instance. Two wallpapers on one page (a split layout showing two
  // conversations) would otherwise both resolve `url(#chat-pattern)` to whichever
  // `<Defs>` the document happened to parse last.
  const id = `${useSvgIdPrefix('chat-pattern')}pattern`;
  const ink = tint ?? paint.patternTint;
  return (
    // The `testID` sits on a View, not on the `<Svg>`: an SVG host element is not
    // a react-native-web View, so `testID` reaches it as a lowercase DOM
    // attribute and never becomes `data-testid`.
    <View pointerEvents="none" testID="chat-background-pattern" style={StyleSheet.absoluteFill}>
      <Svg style={StyleSheet.absoluteFill} width="100%" height="100%">
        <Defs>
          <Pattern
            id={id}
            x={0}
            y={0}
            width={CHAT_PATTERN_TILE}
            height={CHAT_PATTERN_TILE}
            patternUnits="userSpaceOnUse"
          >
            {CHAT_PATTERN_GLYPHS.map((d, i) => (
              <Path
                key={i}
                d={d}
                fill="none"
                stroke={ink}
                strokeOpacity={opacity}
                strokeWidth={2}
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            ))}
          </Pattern>
        </Defs>
        <Rect x={0} y={0} width="100%" height="100%" fill={`url(#${id})`} />
      </Svg>
    </View>
  );
}

/**
 * A caller's own wallpaper tile, repeated, with the SAME ink and opacity as the
 * glyph pattern: the image contributes only its alpha (`tintColor`), so the
 * extremes `chatBackgroundExtremes` proves for `pattern` hold for any tile.
 *
 * The tiles are laid out as a fixed grid rather than `resizeMode="repeat"`,
 * because "repeat" repeats at the image's NATURAL size — pixels on web, points at
 * the asset's scale on native — so one file drew a different density per
 * platform. The grid covers the WINDOW, which no transcript pane can outgrow, so
 * nothing has to be measured first and nothing flashes in after a layout pass.
 */
function PatternImageLayer({
  paint,
  tint,
  opacity,
  image,
}: {
  paint: ChatScreenPaint;
  tint?: string;
  opacity: number;
  image: ChatBackgroundPatternImage;
}) {
  const window = useWindowDimensions();
  const source = useResolvedImageSource(image.source);
  if (!source || !(image.width > 0) || !(image.height > 0)) return null;
  const columns = Math.max(1, Math.ceil(window.width / image.width));
  const rows = Math.max(1, Math.ceil(window.height / image.height));
  const ink = tint ?? paint.patternTint;
  const tiles: React.ReactNode[] = [];
  for (let row = 0; row < rows; row += 1) {
    for (let column = 0; column < columns; column += 1) {
      tiles.push(
        <BloomImage
          key={`${row}:${column}`}
          source={source}
          tintColor={ink}
          contentFit="fill"
          style={{
            position: 'absolute',
            left: column * image.width,
            top: row * image.height,
            width: image.width,
            height: image.height,
          }}
        />,
      );
    }
  }
  return (
    <View
      pointerEvents="none"
      testID="chat-background-pattern"
      aria-hidden
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={[StyleSheet.absoluteFill, { opacity }]}
    >
      {tiles}
    </View>
  );
}

function GradientLayer({ colors }: { colors: string[] }) {
  const id = `${useSvgIdPrefix('chat-gradient')}gradient`;
  const last = colors.length - 1;
  return (
    <View pointerEvents="none" testID="chat-background-gradient" style={StyleSheet.absoluteFill}>
      <Svg style={StyleSheet.absoluteFill} width="100%" height="100%">
        <Defs>
          <LinearGradient id={id} x1="0" y1="0" x2="0.35" y2="1">
            {colors.map((color, i) => (
              // Opaque stops only: react-native-svg DISCARDS the alpha inside
              // `stopColor`, so an `rgba()` token here renders correctly on web
              // and opaque on native — the wallpaper would differ per platform
              // with nothing to say so.
              <Stop key={i} offset={last === 0 ? 0 : i / last} stopColor={color} />
            ))}
          </LinearGradient>
        </Defs>
        <Rect x={0} y={0} width="100%" height="100%" fill={`url(#${id})`} />
      </Svg>
    </View>
  );
}

/**
 * The wallpaper behind the transcript, and the container the transcript sits in.
 *
 * Four variants, all of them OPAQUE from the page colour up, so a bubble drawn
 * over any of them is composited over a known colour rather than over whatever
 * the app's own background happens to be.
 *
 * WHY THE IMAGE DIM IS NOT OPTIONAL: a consumer photo has no knowable extremes,
 * so nothing can be proven about a bubble's separation from it. Dimming toward a
 * fixed neutral (a mid-light step in light, near-black in dark) at a fixed
 * opacity gives the wallpaper a measurable lightest and darkest pixel — see
 * `chatBackgroundExtremes` and the measured table in `docs/chat-screen.mdx`.
 * Dimming toward pure WHITE was the first attempt and it is the bug: the
 * wallpaper's brightest reachable pixel then lands exactly on the card colour, so
 * a white incoming bubble over a bright photo separates by 1.00. Lowering
 * `overlayOpacity` is a legibility decision, not a taste one.
 *
 * Bubble text is unaffected by any of this: a bubble is an opaque fill, so its
 * own label contrast is a property of the bubble, not of what is behind it. What
 * the wallpaper CAN do is stop the bubble being told apart from the page.
 */
function ChatBackgroundComponent({
  variant = 'plain',
  edgeFade,
  source,
  overlayOpacity,
  tint,
  patternOpacity = DEFAULT_PATTERN_OPACITY,
  patternImage,
  colors,
  children,
  style,
  testID,
}: ChatBackgroundProps) {
  const paint = useChatScreenPaint();
  const image = useResolvedImageSource(source, 'large');
  const dim = overlayOpacity ?? paint.imageDimOpacity;
  const gradientColors = colors ?? [...paint.gradient];

  return (
    <View
      testID={testID}
      style={[{ flex: 1, overflow: 'hidden', backgroundColor: paint.page }, style]}
    >
      {variant === 'pattern' && patternImage ? (
        <PatternImageLayer
          paint={paint}
          tint={tint}
          opacity={patternOpacity}
          image={patternImage}
        />
      ) : null}
      {variant === 'pattern' && !patternImage ? (
        <PatternLayer paint={paint} tint={tint} opacity={patternOpacity} />
      ) : null}
      {variant === 'gradient' ? <GradientLayer colors={gradientColors} /> : null}
      {variant === 'image' && image ? (
        <>
          <BloomImage
            source={image}
            contentFit="cover"
            accessibilityIgnoresInvertColors
            aria-hidden
            accessibilityElementsHidden
            importantForAccessibility="no-hide-descendants"
            testID="chat-background-image"
            style={StyleSheet.absoluteFill}
          />
          <View
            pointerEvents="none"
            testID="chat-background-dim"
            style={[StyleSheet.absoluteFill, { backgroundColor: paint.imageDim, opacity: dim }]}
          />
        </>
      ) : null}
      {children}
      {edgeFade &&
        (['top', 'bottom'] as const).map((edge) =>
          edgeFade === 'both' || edgeFade === edge ? (
            <View
              key={edge}
              pointerEvents="none"
              aria-hidden
              testID={testID ? `${testID}-edge-${edge}` : undefined}
              style={{ position: 'absolute', [edge]: 0, left: 0, right: 0, height: 16 }}
            >
              <EdgeScrim edge={edge} color={paint.page} />
            </View>
          ) : null,
        )}
    </View>
  );
}

export const ChatBackground = memo(ChatBackgroundComponent);
ChatBackground.displayName = 'ChatBackground';

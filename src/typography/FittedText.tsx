import { useMemo, useState } from 'react';
import { StyleSheet, Text, useWindowDimensions, type TextProps } from 'react-native';

/** Fit the visible paragraph to its native line fragments after Yoga chooses the wrap points. */
export function NativeFittedText({
  constraintWidth,
  children,
  style,
  onTextLayout,
  ...props
}: TextProps & { constraintWidth: number }) {
  const { width: windowWidth, scale, fontScale } = useWindowDimensions();
  // A change of content, type or available room starts from the natural (unfitted) layout.
  const layout = useMemo(
    () => ({
      children,
      style,
      constraintWidth,
      windowWidth,
      scale,
      fontScale,
      numberOfLines: props.numberOfLines,
      allowFontScaling: props.allowFontScaling,
      maxFontSizeMultiplier: props.maxFontSizeMultiplier,
      textBreakStrategy: props.textBreakStrategy,
      lineBreakStrategyIOS: props.lineBreakStrategyIOS,
    }),
    [
      children,
      style,
      constraintWidth,
      windowWidth,
      scale,
      fontScale,
      props.numberOfLines,
      props.allowFontScaling,
      props.maxFontSizeMultiplier,
      props.textBreakStrategy,
      props.lineBreakStrategyIOS,
    ],
  );
  const [fit, setFit] = useState<{ layout: typeof layout; width: number } | null>(null);
  const explicitWidth = StyleSheet.flatten(style)?.width != null;
  const fitted = !explicitWidth && fit?.layout === layout;
  return (
    <Text
      {...props}
      style={fitted ? [style, { width: fit.width, boxSizing: 'content-box' }] : style}
      onTextLayout={
        fitted || explicitWidth
          ? onTextLayout
          : (event) => {
              const { lines } = event.nativeEvent;
              // A single line already has its intrinsic width in Yoga.
              let longest = 0;
              if (lines.length > 1) {
                for (const line of lines) longest = Math.max(longest, line.width);
              }
              if (longest > 0 && Number.isFinite(longest)) {
                // Round outwards: rounding down a fraction can push the last glyph onto another line.
                const width = Math.ceil(longest * scale) / scale;
                setFit({
                  layout,
                  width: constraintWidth > 0 ? Math.min(width, constraintWidth) : width,
                });
              }
              onTextLayout?.(event);
            }
      }
    >
      {children}
    </Text>
  );
}

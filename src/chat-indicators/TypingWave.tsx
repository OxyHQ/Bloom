import { useInsertionEffect } from 'react';
import { View } from 'react-native';
import { adoptStyleSheet } from '../styles/adopt-style-sheet';
import type { WebCssStyle } from '../styles/web-view-style';
import {
  typingDotCount,
  typingDotGap,
  typingDurationMS,
  typingHeight,
  typingKeyframesCSS,
  typingStaggerMS,
} from './typing-wave.generated';
import type { TypingWaveProps } from './types';

const indices = Array.from({ length: typingDotCount }, (_, i) => i);

/** After these elements mount, the browser compositor owns the entire wave. */
export function TypingWave({ size, color, animate }: TypingWaveProps) {
  useInsertionEffect(() => {
    adoptStyleSheet('bloom-typing-wave', typingKeyframesCSS);
  }, []);
  return (
    <View
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        height: typingHeight(size),
        gap: typingDotGap(size),
      }}
    >
      {indices.map((index) => {
        const motion: WebCssStyle = animate
          ? {
              animation: `bloom-typing-wave ${typingDurationMS}ms linear ${index * typingStaggerMS}ms infinite both`,
            }
          : {};
        return (
          <View
            key={index}
            style={[
              { width: size, height: size, borderRadius: size / 2, backgroundColor: color },
              motion,
            ]}
          />
        );
      })}
    </View>
  );
}

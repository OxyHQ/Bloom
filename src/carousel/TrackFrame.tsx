import type { ReactNode } from 'react';
import { View, type StyleProp, type ViewStyle } from 'react-native';
import { webDataSet } from '../styles/web-data';
import type { CarouselProps } from './types';

/** The controls are siblings of the viewport. They never widen or clip its scrollable content. */
export function TrackFrame({
  children,
  controls,
  inset = 8,
  mediaHeight,
  style,
  testID,
}: {
  children: ReactNode;
  controls: ReactNode;
  inset?: CarouselProps['arrowsInset'];
  mediaHeight?: number;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}) {
  return (
    <View
      style={[{ position: 'relative' }, style]}
      {...webDataSet({ bloomTrackFrame: '' })}
      testID={testID ? `${testID}-track-frame` : undefined}
    >
      {children}
      {controls != null ? (
        <View
          pointerEvents="box-none"
          {...webDataSet({ bloomTrackControls: '' })}
          testID={testID ? `${testID}-overlay-arrows` : undefined}
          style={{
            position: 'absolute',
            top: 0,
            ...(mediaHeight === undefined
              ? { bottom: 0 }
              : { height: mediaHeight, maxHeight: '100%' }),
            insetInlineStart: typeof inset === 'number' ? inset : (inset.start ?? 8),
            insetInlineEnd: typeof inset === 'number' ? inset : (inset.end ?? 8),
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'space-between',
          }}
        >
          {controls}
        </View>
      ) : null}
    </View>
  );
}

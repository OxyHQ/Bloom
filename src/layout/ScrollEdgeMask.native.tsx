import { StyleSheet, View } from 'react-native';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';
import { OptionalMaskedView } from '../styles/optional-masked-view.native';
import { useSvgIdPrefix } from '../styles/svg-id';
import { svgA11yProps } from '../styles/svg-a11y';
import { SCROLL_EDGE_FADE_WIDTH, type ScrollEdgeMaskProps } from './ScrollEdgeFade';

function Edge({ end = false }: { end?: boolean }) {
  const id = useSvgIdPrefix('scroll-mask');
  return (
    <Svg width={SCROLL_EDGE_FADE_WIDTH} height="100%" {...svgA11yProps()}>
      <Defs>
        <LinearGradient id={id} x1={end ? '100%' : '0%'} y1="0%" x2={end ? '0%' : '100%'} y2="0%">
          <Stop offset="0" stopColor="black" stopOpacity={0} />
          <Stop offset="1" stopColor="black" />
        </LinearGradient>
      </Defs>
      <Rect width="100%" height="100%" fill={`url(#${id})`} />
    </Svg>
  );
}

export function ScrollEdgeMask({ start, end, children, ...props }: ScrollEdgeMaskProps) {
  if (!OptionalMaskedView) return <View {...props}>{children}</View>;
  return (
    <OptionalMaskedView
      {...props}
      maskElement={
        <View style={[StyleSheet.absoluteFill, { flexDirection: 'row', direction: 'ltr' }]}>
          {start ? <Edge /> : null}
          <View style={{ flex: 1, backgroundColor: 'black' }} />
          {end ? <Edge end /> : null}
        </View>
      }
    >
      {children}
    </OptionalMaskedView>
  );
}

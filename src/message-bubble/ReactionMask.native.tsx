import Svg, { Path, Rect } from 'react-native-svg';
import { View, type ViewProps } from 'react-native';
import { svgA11yProps } from '../styles/svg-a11y';

import { OptionalMaskedView as MaskedView } from '../styles/optional-masked-view.native';

export const supportsReactionMask = MaskedView !== undefined;

/** Path holes are alpha zero. The native mask clips media as well as a solid bubble fill. */
export function ReactionMask({ path, children, ...props }: ViewProps & { path?: string }) {
  if (!MaskedView) return <View {...props}>{children}</View>;
  return (
    <MaskedView
      {...props}
      maskElement={
        <Svg width="100%" height="100%" {...svgA11yProps()}>
          {path ? (
            <Path d={path} fill="white" fillRule="evenodd" />
          ) : (
            <Rect width="100%" height="100%" fill="white" />
          )}
        </Svg>
      }
    >
      {children}
    </MaskedView>
  );
}

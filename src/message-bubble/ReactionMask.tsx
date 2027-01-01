import { View, type ViewProps } from 'react-native';
import type { WebCssStyle } from '../styles/web-view-style';

export const supportsReactionMask = true;

export interface ReactionMaskProps extends ViewProps {
  path?: string;
}

/** CSS cuts through the complete composited bubble, including an image or any custom content. */
export function ReactionMask({ path, children, style, ...props }: ReactionMaskProps) {
  const clip: WebCssStyle | undefined = path ? { clipPath: `path(evenodd, "${path}")` } : undefined;
  return (
    <View {...props} style={[style, clip]}>
      {children}
    </View>
  );
}

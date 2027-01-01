import { StyleSheet, type StyleProp, type ViewStyle } from 'react-native';

const BORDER = /^border.*(?:Width|Color)$/;
const SHADOW = /^(?:elevation|boxShadow|shadowColor|shadowOffset|shadowOpacity|shadowRadius)$/;

/**
 * A zero width or a transparent colour is an explicit request too. Only
 * inspect the author's style, before reserving any transparent layout border.
 */
export function hasOverlayBorder(style?: ViewStyle | null): boolean {
  if (!style) return false;
  for (const key of Object.keys(style)) {
    if (BORDER.test(key) && style[key as keyof ViewStyle] !== undefined) return true;
  }
  return false;
}

/**
 * Some sheets apply their style to the content as well as the panel. Only the
 * outer panel paints borders and shadows, so they stay outside the scroll clip.
 * Keep corner radii, padding, backgrounds and theme variables on the content.
 */
export function splitOverlayStyle(style: StyleProp<ViewStyle>) {
  const flat = StyleSheet.flatten(style);
  if (!flat) return { body: undefined, edge: undefined };
  let body = flat;
  let edge: ViewStyle | undefined;
  for (const key of Object.keys(flat) as Array<keyof ViewStyle>) {
    if (!BORDER.test(key) && key !== 'borderStyle' && !SHADOW.test(key)) continue;
    if (!edge) {
      body = { ...flat };
      edge = {};
    }
    Object.assign(edge, { [key]: flat[key] });
    delete body[key];
  }
  return { body, edge };
}

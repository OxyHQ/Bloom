/**
 * Native has no web classes: every caller reads them on the web only
 * (`IS_WEB`, `Platform.OS === 'web'`), so Android and iOS carry neither the
 * table nor its expansion (web-classes.ts).
 */
export const GEOMETRY_VAR = {
  translateX: '--bl-tx',
  translateY: '--bl-ty',
  rotate: '--bl-r',
  scale: '--bl-s',
} as const;

export function webClass(_key: string): string | undefined {
  return undefined;
}

export function webClasses(): ReadonlyMap<string, string> {
  return new Map();
}

export function webSheet(): string {
  return '';
}

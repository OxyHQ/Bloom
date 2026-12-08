// A module only development builds load, as TS writes the boundary (React Native's development
// flag choosing a lazy module or nothing, drawn as `X ? <X /> : alt`): Swift's compile-time
// conditional, `#if DEBUG` around the import and the view, so a release build never reads the
// module (#1152).
import type { ComponentType } from 'react';
import { Text, toElement } from '@oxy.so/bloom-language';

// Production must not ship developer fixtures.
const Playground: ComponentType | null = __DEV__ ? require('./playground').default : null;

export default function PlaygroundRoute() {
  return Playground ? <Playground /> : toElement(Text('Not available'));
}

import { View } from 'react-native';

import { Node, type ViewModifiers } from '../node';
import { type ControlRenderer, defineControls } from './draw';

/** The colour field behind a welcome or a chat: three blobs drifting over a warm glow, filling their parent. */
export type AmbientFieldKind = 'ambientField';

/** `AmbientField`'s options (all optional): see the native hosts' `AmbientField`. */
export interface AmbientFieldOptions {
  /** Plays the staggered entrance (the intro's); without it the blobs start at rest. */
  readonly entrance?: boolean;
  /** Stops the endless drift (a route pushed over the field keeps it mounted). */
  readonly paused?: boolean;
  /** The field's opacity, 0 to 1. */
  readonly intensity?: number;
  /** A screen's field, or a short card's, whose blobs keep a phone screen's size and spread wider. */
  readonly layout?: 'screen' | 'sheet';
  /** The hue of each blob; `thinking` and `speaking` are the voice visualiser's. */
  readonly state?: 'idle' | 'listening' | 'thinking' | 'speaking';
}

/** The ambient field: a layer under the screen's content that takes no touch. */
export type AmbientFieldView = ViewModifiers<AmbientFieldView>;

/**
 * The colour field behind the welcome and the chat (Gemies' `AmbientField`). The native hosts draw it; the DOM and React
 * renderers draw an empty, untouchable box in its place for now.
 */
export function AmbientField(options?: AmbientFieldOptions): AmbientFieldView {
  return new Node('ambientField', { options: options ?? {} }, []);
}

const AMBIENT_FIELD: Record<AmbientFieldKind, ControlRenderer> = {
  ambientField: (d) =>
    d.component(View, {
      ...d.props(),
      pointerEvents: 'none',
      style: { position: 'absolute', inset: 0 },
    }),
};
defineControls(AMBIENT_FIELD);

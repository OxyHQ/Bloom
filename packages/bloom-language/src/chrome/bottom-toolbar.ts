/**
 * A page's foot (Bloom `BottomToolbar`), and its host.
 *
 * The host registers here, beside the constructors (chrome-renderer.ts): it
 * loads with them, and an app that makes none of these nodes carries neither.
 */
import { defineControls } from '../controls/draw';
import { Node, type Child, type BottomToolbarView } from '../node';
import { chromeRenderer } from './chrome-renderer';
import { BottomToolbarHost } from './bottom-toolbar-host';

defineControls({ bottomToolbar: chromeRenderer(BottomToolbarHost, true) });

/** A page's foot (Bloom `BottomToolbar`): its content, then its actions (`.toolbar`), on a scrim. */
export function BottomToolbar(...children: Child[]): BottomToolbarView {
  return new Node('bottomToolbar', null, children);
}

/**
 * The rail's nodes (Bloom `Rail`), and its host.
 *
 * The host registers here, beside the constructors (chrome-renderer.ts): it
 * loads with them, and an app that makes none of these nodes carries neither.
 */
import { defineControls } from '../controls/draw';
import { Node, type Child, type RailItemView, type RailView, type ViewNode } from '../node';
import { chromeRenderer } from './chrome-renderer';
import { RailHost } from './rail-host';

const NO_CHILDREN: readonly Child[] = [];

defineControls({ rail: chromeRenderer(RailHost) });

/** A narrow column of destinations (Bloom `Rail`). */
export function Rail(
  ...items: (RailItemView | false | null | undefined | readonly RailItemView[])[]
): RailView {
  return new Node('rail', null, items as Child[]);
}

/** A destination of a rail: its label and its glyph, a view the app draws (an `Icon` in its ink). */
export function RailItem(label: string, icon: ViewNode): RailItemView {
  return new Node('railItem', { label, icon }, NO_CHILDREN);
}

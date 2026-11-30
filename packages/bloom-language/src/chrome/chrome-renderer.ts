/**
 * A chrome host as a control's renderer (controls/draw.ts): the node, its
 * draw and press in the environment where it is placed, and the palette, as
 * the core renderer handed them to the host when it drew the kind itself.
 * `withChildren`: the node's children drawn as a stack's are, after the props.
 *
 * Each chrome family registers its host from the module that makes its nodes
 * (`chrome/command.ts`…), so a host and the Bloom component it draws load
 * with the constructor: an app that makes no such node carries neither.
 */
import { type ComponentType, createElement } from 'react';

import type { ControlRenderer } from '../controls/draw';
import type { NodeHostProps } from '../platform/host.types';

export function chromeRenderer(
  host: ComponentType<NodeHostProps>,
  withChildren = false,
): ControlRenderer {
  return (draw) =>
    createElement(
      host,
      {
        key: draw.key,
        node: draw.node,
        render: draw.render,
        press: draw.press,
        palette: draw.palette,
      },
      ...(withChildren ? draw.children(draw.node.children) : []),
    );
}

import { createElement, type ComponentType, type ReactNode } from 'react';

import { isNode, type Child, type Node } from '../node';
import { toElement } from '../render';

/** A navigator's host: what draws its node (`AppLayout`, `Stack`, `TabView`). */
export type NavigatorHost = ComponentType<{ node: Node }>;

/** Each navigator kind's host, declared by the constructor that makes its node (nodes.ts). */
const hosts = new Map<string, NavigatorHost>();

/**
 * Declares a navigator's host from the constructor that makes its node, as an input declares its
 * renderer (`defineControl`): a layout that draws a `Stack`, or no navigator at all, carries no
 * `AppShell`, tab pager or bottom bar (Mention's boot chunk, `__tests__/boot-chunk.test.ts`).
 */
export function defineNavigator(kind: string, host: NavigatorHost): void {
  if (hosts.get(kind) !== host) hosts.set(kind, host);
}

/** What a layout draws: its navigator, or any view (an `Embed` of a layout of the app's own). */
export function drawNavigation(child: Child): ReactNode {
  if (isNode(child)) {
    const host = hosts.get(child.kind);
    if (host !== undefined) return createElement(host, { node: child });
  }
  return toElement(child);
}

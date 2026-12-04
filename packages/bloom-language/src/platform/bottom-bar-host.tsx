/**
 * A `BottomBar` as Bloom's `BottomBar`, on every platform: its capsule of tabs
 * with the sliding selection, the fold as the page scrolls, and the action
 * beside it. On Android and OxyOS Bloom draws the capsule with the lens; on
 * iOS and the web, with its floating material (the system blur on iOS).
 *
 * Its action is the shell's: while the screen in front shows a primary action
 * of its own, the bar's steps aside, as the shell's own FAB does.
 */
import { createContext, createElement, useContext } from 'react';
import { useScreenActionClaimed } from '@oxy.so/bloom/app-shell/hooks';
import { BottomBar } from '@oxy.so/bloom/bottom-bar';

import { resolveIconSize } from '../tokens';
import type { Binding } from '../binding';
import type { Child, IconComponent, Node, Progress, TabProps } from '../node';
import { nodesOf, valuesOf } from './values';
import type { NodeHostProps } from './host.types';

/** A tab's glyph: Bloom's 24pt rung, which the bar tints. */
const GLYPH = resolveIconSize('lg');

function glyphOf(icon: IconComponent, size: number) {
  return createElement(icon, { width: size, height: size });
}

function itemsOf(node: Node, size: number) {
  return nodesOf(node.children)
    .filter((tab) => tab.kind === 'tab')
    .map((tab) => {
      const { label, icon } = tab.props as TabProps;
      const values = valuesOf(tab);
      const activeIcon = values.activeIcon as IconComponent | undefined;
      return {
        name: String(values.id ?? label),
        label,
        icon: glyphOf(icon, size),
        activeIcon: activeIcon ? glyphOf(activeIcon, size) : undefined,
        badge: values.badge as number | undefined,
      };
    });
}

const NOOP = () => {};

/**
 * Press-in on a tab, from what draws the bar rather than from the language: the
 * shell's destination bar hands its pager's `prepareDestination` down here
 * when a destination prepares (`router/bar.tsx`). Internal: no modifier spells
 * it, and without a provider a bar arms nothing extra.
 */
export const BottomBarPressInContext = createContext<((value: string) => void) | undefined>(
  undefined,
);

export function BottomBarHost({ node, render }: NodeHostProps) {
  const values = valuesOf(node);
  const items = itemsOf(node, values.style === 'bare' ? resolveIconSize('21') : GLYPH);
  const selection = values.selection as Binding<string> | undefined;
  const action = useScreenActionClaimed() ? undefined : values.action;
  const onValuePressIn = useContext(BottomBarPressInContext);
  return (
    <BottomBar
      items={items}
      appearance={values.style as 'bare' | 'glass' | undefined}
      value={selection?.[0] ?? ''}
      onValueChange={selection?.[1] ?? NOOP}
      onValuePressIn={onValuePressIn}
      action={action ? render(action as Child) : undefined}
      minimizeProgress={values.minimize as Progress | undefined}
      activeProgress={values.progress as Progress | undefined}
      hideProgress={values.hide as Progress | undefined}
      testID={values.testID as string | undefined}
    />
  );
}

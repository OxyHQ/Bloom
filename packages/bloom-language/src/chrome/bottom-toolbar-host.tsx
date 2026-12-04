/**
 * A `BottomToolbar` as Bloom's `BottomToolbar`, on every platform: its children
 * before its actions (`.toolbar`), on its scrim, its row's padding its
 * `.contentMargins()` (Bloom's `contentContainerStyle`).
 */
import type { ReactNode } from 'react';
import { BottomToolbar, type BottomToolbarProps } from '@oxy.so/bloom/bottom-toolbar';

import type { Child } from '../node';
import { valuesOf } from '../platform/values';
import type { NodeHostProps } from '../platform/host.types';
import type { BottomToolbarPinning, ScrollEdge } from '../tokens';
import { defined } from './defined';
import { containerStyle } from './scroll-view-host';

export function BottomToolbarHost({
  node,
  render,
  children,
}: NodeHostProps & { children?: ReactNode }) {
  const values = valuesOf(node);
  const toolbar = values.toolbar as readonly Child[] | undefined;
  const ignores = values.ignoresSafeArea as boolean | undefined;
  const props: BottomToolbarProps = defined({
    variant: values.presentation === 'floating' ? 'floating' : undefined,
    actions: toolbar && toolbar.length > 0 ? render(toolbar) : undefined,
    position: values.pinning as BottomToolbarPinning | undefined,
    scrim: values.scrollEdge as ScrollEdge | undefined,
    safeArea: ignores === undefined ? undefined : !ignores,
    contentContainerStyle: containerStyle(node, undefined),
    testID: values.testID as string | undefined,
  });
  return <BottomToolbar {...props}>{children}</BottomToolbar>;
}

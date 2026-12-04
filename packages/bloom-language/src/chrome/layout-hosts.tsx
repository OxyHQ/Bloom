/**
 * The layout family's chrome as Bloom's, on every platform: a `Toolbar` its
 * tools before its actions (`.trailing`) and accessory row, a `StickySection`
 * its children docked under the top toolbar, an `AutoHideBar` its bar over its
 * body, a `ResizeHandle` the separator a drag resizes. Each passes only what
 * the chain names, so Bloom's defaults hold. Registered by `chrome/layout.ts`
 * beside their constructors; the scrolls are `scroll-area-hosts.tsx`'s.
 */
import type { ReactNode } from 'react';
import type { BloomSize } from '@oxy.so/bloom/appearance';
import type { MotionSpec } from '@oxy.so/bloom/motion';
import {
  AutoHideBar,
  ResizeHandle,
  StickySection,
  Toolbar,
  type AutoHideBarProps,
  type ResizeHandleProps,
  type ToolbarProps,
} from '@oxy.so/bloom/layout';

import type { Child, Node } from '../node';
import { valuesOf } from '../platform/values';
import { type InsetRoom, withRoom } from './safe-area-inset';
import type { NodeHostProps } from '../platform/host.types';
import {
  resolveDuration,
  resolveSpace,
  type Axis,
  type DurationName,
  type InkToken,
  type KeyboardDismiss,
  type KeyboardTaps,
  type ResizeHandleStyle,
  type ScrollbarSide,
  type ScrollbarSize,
  type ScrollbarVisibility,
  type ScrollSurfaceStyle,
  type SpaceToken,
} from '../tokens';
import { resolveMotion, type MotionToken } from '../motion/tokens';
import { paintedHost } from '../painted-host';
import { defined } from './defined';
import { space } from './scroll-area-hosts';

type HostProps = NodeHostProps & { children?: ReactNode };

export function ToolbarHost({ node, render, children }: HostProps) {
  const values = valuesOf(node);
  const trailing = values.trailing as readonly Child[] | undefined;
  const accessory = values.accessory as Child;
  const props: ToolbarProps = defined({
    actions: trailing && trailing.length > 0 ? render(trailing) : undefined,
    accessory: accessory ? render(accessory) : undefined,
    size: values.size as BloomSize | undefined,
    testID: values.testID as string | undefined,
  });
  return <Toolbar {...props}>{children}</Toolbar>;
}

export function StickySectionHost({ node, children }: HostProps) {
  const testID = valuesOf(node).testID as string | undefined;
  return <StickySection {...defined({ testID })}>{children}</StickySection>;
}

/** A motion token as Bloom's spec; none when the chain names none. */
function motion(value: unknown): MotionSpec | undefined {
  return value === undefined ? undefined : resolveMotion(value as MotionToken);
}

export function AutoHideBarHost({ node, render, palette, children }: HostProps) {
  const values = valuesOf(node);
  const summary = values.summary as Child | string;
  const band = values.band as InkToken | undefined;
  const hide = motion(values.hideMotion);
  const show = motion(values.showMotion);
  const props: AutoHideBarProps = {
    bar: render((node.props as { bar: Child }).bar),
    collapsed: values.collapsed === true,
    ...defined({
      summary: typeof summary === 'string' || !summary ? summary : render(summary),
      onReveal: values.onReveal as (() => void) | undefined,
      peek: values.peek as boolean | undefined,
      height: space(values.barHeight),
      collapsedHeight: space(values.collapsedHeight),
      peekDelay: resolveDuration(values.peekDelay as DurationName | undefined),
      unpeekDelay: resolveDuration(values.unpeekDelay as DurationName | undefined),
      motion: hide === undefined && show === undefined ? undefined : defined({ hide, show }),
      revealLabel: values.label as string | undefined,
      testID: values.testID as string | undefined,
    }),
  };
  if (band === undefined) return <AutoHideBar {...props}>{children}</AutoHideBar>;
  const Host = paintedHost(AutoHideBar, 'background', band);
  return (
    <Host {...props} palette={palette}>
      {children}
    </Host>
  );
}

export function ResizeHandleHost({ node }: HostProps) {
  const values = valuesOf(node);
  const axis = values.axis as Axis | undefined;
  const props: ResizeHandleProps = {
    onResize: (node.props as { onResize: (distance: number) => void }).onResize,
    ...defined({
      orientation: axis,
      variant: values.style as ResizeHandleStyle | undefined,
      thickness: space(values.thickness),
      onResizeStart: values.onResizeStart as (() => void) | undefined,
      onResizeEnd: values.onResizeEnd as (() => void) | undefined,
      onNudge: values.onNudge as ((distance: number) => void) | undefined,
      label: values.label as string | undefined,
      testID: values.testID as string | undefined,
    }),
  };
  return <ResizeHandle {...props} />;
}

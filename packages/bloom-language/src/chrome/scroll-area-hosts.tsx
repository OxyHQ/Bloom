/**
 * The layout family's scrolls as Bloom's, on every platform: a `ScrollArea`
 * and a `ScrollSurface` their content in Bloom's scroll. Drawn by the core
 * renderer, beside a `ScrollView` (the views pinned at their edges make room
 * as a scroll view's do), so they stay apart from the rest of the layout
 * family's chrome (layout-hosts.tsx), which loads only with its constructors.
 */
import type { ReactNode } from 'react';
import {
  ScrollArea,
  ScrollSurface,
  type ScrollAreaProps,
  type ScrollSurfaceProps,
} from '@oxy.so/bloom/layout';

import type { Child, Node } from '../node';
import { valuesOf } from '../platform/values';
import { type InsetRoom, withRoom } from './safe-area-inset';
import type { NodeHostProps } from '../platform/host.types';
import {
  resolveSpace,
  type Axis,
  type InkToken,
  type KeyboardDismiss,
  type KeyboardTaps,
  type ScrollbarSide,
  type ScrollbarSize,
  type ScrollbarVisibility,
  type ScrollSurfaceStyle,
  type SpaceToken,
} from '../tokens';
import { paintedHost } from '../painted-host';
import { defined } from './defined';
import { containerStyle, DISMISS_MODE } from './scroll-view-host';

type HostProps = NodeHostProps & { children?: ReactNode };

/** A space token as Bloom's number; none when the chain names none. */
export function space(value: unknown): number | undefined {
  return value === undefined ? undefined : resolveSpace(value as SpaceToken);
}

/** What a `ScrollArea` and a `ScrollSurface` both take: the scroll, its bar and the keyboard. */
function scrollAreaProps(node: Node, room: InsetRoom | undefined): ScrollAreaProps {
  const values = valuesOf(node);
  const dismiss = values.scrollDismissesKeyboard as KeyboardDismiss | undefined;
  return defined({
    contentContainerStyle: withRoom(
      containerStyle(node, values.spacing as SpaceToken | undefined),
      room,
    ),
    horizontal:
      (values.axis as Axis | undefined) === undefined ? undefined : values.axis === 'horizontal',
    scrollbar: values.scrollbar as ScrollbarVisibility | undefined,
    scrollbarSide: values.scrollbarSide as ScrollbarSide | undefined,
    size: values.size as ScrollbarSize | undefined,
    keyboardDismissMode: dismiss ? DISMISS_MODE[dismiss] : undefined,
    keyboardShouldPersistTaps: values.keyboardTaps as KeyboardTaps | undefined,
    testID: values.testID as string | undefined,
  });
}

export function ScrollAreaHost({ node, room, children }: HostProps & { room?: InsetRoom }) {
  return <ScrollArea {...scrollAreaProps(node, room)}>{children}</ScrollArea>;
}

export function ScrollSurfaceHost({
  node,
  render,
  palette,
  room,
  children,
}: HostProps & { room?: InsetRoom }) {
  const values = valuesOf(node);
  const fade = values.fade as InkToken | undefined;
  const header = values.stickyHeader as Child;
  const footer = values.stickyFooter as Child;
  const props: ScrollSurfaceProps = {
    ...scrollAreaProps(node, room),
    ...defined({
      stickyHeader: header ? render(header) : undefined,
      stickyFooter: footer ? render(footer) : undefined,
      fadeHeight: space(values.fadeHeight),
      fadeBottom: values.fadeBottom as boolean | undefined,
      matchSurfacePaint: values.matchSurfacePaint as boolean | undefined,
      surface: values.style as ScrollSurfaceStyle | undefined,
      label: values.label as string | undefined,
    }),
  };
  if (fade === undefined) return <ScrollSurface {...props}>{children}</ScrollSurface>;
  const Host = paintedHost(ScrollSurface, 'fadeColor', fade);
  return (
    <Host {...props} palette={palette}>
      {children}
    </Host>
  );
}

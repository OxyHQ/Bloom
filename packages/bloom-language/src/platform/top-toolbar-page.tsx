/**
 * A `TopToolbar` as Bloom's `TopToolbar`: Android and OxyOS, the web, and iOS
 * outside a native stack (or `.inPage()`). On Android a floating top toolbar's
 * controls take the lens (Bloom gives its islands the lens material); on the
 * web, Bloom's frosted islands.
 */
import type { ComponentType } from 'react';
import { TopToolbar } from '@oxy.so/bloom/top-toolbar';

import { type Child, type HeadingLevel, isNode, type Node, type ScrollOffset } from '../node';
import { drawLeaf, type Paint, paintedLeaf } from '../paint';
import { isAppColor, role } from '../style';
import type {
  AppToken,
  ColorToken,
  TopToolbarPresentation,
  TopToolbarTone,
  ScrimFalloff,
  ScrollEdge,
  TitleAlign,
  TitleAppearance,
  TitleDisplay,
  TitleLayout,
  TitleReveal,
} from '../tokens';
import { valuesOf } from './values';
import type { NodeHostProps } from './host.types';

/** The large title: the ramp's first title step, as Bloom draws a screen's own heading. */
const LARGE_TITLE = 'title-1-bold' as const;

export function readTopToolbar(node: Node) {
  const values = valuesOf(node);
  return {
    title: (node.props as { title?: string | Node }).title,
    display: (values.titleDisplay as TitleDisplay | undefined) ?? 'inline',
    subtitle: values.subtitle as string | Node | undefined,
    toolbar: (values.toolbar as readonly Child[] | undefined) ?? [],
    leading: (values.toolbarLeading as readonly Child[] | undefined) ?? [],
    onBack: values.onBack as (() => void) | null | undefined,
    backLabel: values.backLabel as string | undefined,
    headingLevel: values.headingLevel as HeadingLevel | undefined,
    scrollEdge: values.scrollEdge as ScrollEdge | undefined,
    scrollY: values.scrollY as ScrollOffset | undefined,
    presentation: values.presentation as TopToolbarPresentation | undefined,
    testID: values.testID as string | undefined,
    inPage: values.inPage as boolean | undefined,
    safeArea: values.safeArea as boolean | undefined,
    titleAlign: values.titleAlign as TitleAlign | undefined,
    titleVisual: (values.titleVisual as readonly Child[] | undefined) ?? [],
    titleLayout: values.titleLayout as TitleLayout | undefined,
    titleAppearance: values.titleAppearance as TitleAppearance | undefined,
    search: values.search as Child | undefined,
    accessory: values.accessory as Child | undefined,
    tone: values.tone as TopToolbarTone | undefined,
    scrimColor: values.scrimColor as ColorToken | AppToken<'color'> | undefined,
    scrimFalloff: values.scrimFalloff as ScrimFalloff | undefined,
    titleReveal: values.titleReveal as TitleReveal | undefined,
  };
}

/** `TopToolbar` as a painted host (which types its host's props loosely). */
const PAINTED_TOP_TOOLBAR = TopToolbar as unknown as ComponentType<Record<string, unknown>>;

const scrimPaints = new Map<ColorToken, Paint>();

/** A scrim colour painted from its role, from the theme: one paint per token. */
function scrimPaint(color: ColorToken): Paint {
  let paint = scrimPaints.get(color);
  if (paint === undefined) {
    const { role: name, opacity } = role(color);
    paint = {
      style: undefined,
      styleRoles: [],
      propRoles: [opacity === undefined ? ['scrimColor', name] : ['scrimColor', name, opacity]],
    };
    scrimPaints.set(color, paint);
  }
  return paint;
}

export function TopToolbarPageHost({ node, render, palette }: NodeHostProps) {
  const topToolbar = readTopToolbar(node);
  const props = {
    // A title or subtitle that is a view is drawn in its place as it is.
    title: isNode(topToolbar.title) ? render(topToolbar.title) : topToolbar.title,
    titleVariant: topToolbar.display === 'large' ? LARGE_TITLE : undefined,
    subtitle: isNode(topToolbar.subtitle) ? render(topToolbar.subtitle) : topToolbar.subtitle,
    // The React kit has no `content` presentation (an app view across the row): it draws that bar floating.
    presentation: topToolbar.presentation === 'content' ? 'floating' : topToolbar.presentation,
    scrim: topToolbar.scrollEdge,
    scrollY: topToolbar.scrollY,
    onBack: topToolbar.onBack,
    backLabel: topToolbar.backLabel,
    headingLevel: topToolbar.headingLevel,
    leading: topToolbar.leading.length > 0 ? render(topToolbar.leading) : undefined,
    actions: topToolbar.toolbar.length > 0 ? render(topToolbar.toolbar) : undefined,
    safeArea: topToolbar.safeArea,
    titleAlign: topToolbar.titleAlign,
    titleVisual: topToolbar.titleVisual.length > 0 ? render(topToolbar.titleVisual) : undefined,
    titleLayout: topToolbar.titleLayout,
    titleAppearance: topToolbar.titleAppearance,
    search: topToolbar.search === undefined ? undefined : render(topToolbar.search),
    accessory: topToolbar.accessory === undefined ? undefined : render(topToolbar.accessory),
    tone: topToolbar.tone,
    scrimFalloff: topToolbar.scrimFalloff,
    titleReveal: topToolbar.titleReveal,
    testID: topToolbar.testID,
  };
  // An app's own colour is the scrim's as written, in both schemes.
  if (isAppColor(topToolbar.scrimColor))
    return <TopToolbar {...props} scrimColor={topToolbar.scrimColor.value} />;
  if (topToolbar.scrimColor !== undefined) {
    return drawLeaf(
      paintedLeaf(palette, {
        ...props,
        host: PAINTED_TOP_TOOLBAR,
        paint: scrimPaint(topToolbar.scrimColor),
      }),
    );
  }
  return <TopToolbar {...props} />;
}

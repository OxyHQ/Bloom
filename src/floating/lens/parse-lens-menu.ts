/**
 * Reads a menu's rows as data for the native lens menu.
 *
 * The native overlay draws its own rows, so it takes a CLOSED vocabulary: a
 * title, subtitle, icon, check, destructive or disabled state, separator, heading or submenu.
 * A custom body or swatch row still needs the sheet. Returning `null` keeps the
 * entire menu together in that renderer.
 */
import { Children, Fragment, isValidElement, type ReactElement, type ReactNode } from 'react';

import { MenuRowCopy, type MenuRowCopyProps } from '../menu-row-copy';
import type { LensRow } from './native-lens';
import type {
  MenuCheckboxRowProps,
  MenuGroupProps,
  MenuLabelProps,
  MenuRadioGroupProps,
  MenuRadioRowProps,
  MenuRowProps,
  MenuSubContentProps,
  MenuSubProps,
  MenuSubTriggerProps,
} from '../types';

/** The part components of one menu family, by role. */
export interface LensMenuParts {
  Item: unknown;
  CheckboxItem: unknown;
  RadioGroup: unknown;
  RadioItem: unknown;
  Label: unknown;
  Separator: unknown;
  Group: unknown;
  Sub: unknown;
  SubTrigger: unknown;
  SubContent: unknown;
}

export interface ParsedLensMenu {
  /** The rows, each item with its leading node and what choosing it does. */
  rows: LensRow[];
}

function walk(children: ReactNode, visit: (element: ReactElement) => boolean): boolean {
  for (const child of Children.toArray(children)) {
    if (!isValidElement(child)) {
      if (typeof child === 'string' && child.trim() === '') continue;
      return false;
    }
    if (child.type === Fragment) {
      if (!walk((child.props as { children?: ReactNode }).children, visit)) return false;
    } else if (!visit(child)) {
      return false;
    }
  }
  return true;
}

export function parseLensMenu(children: ReactNode, parts: LensMenuParts): ParsedLensMenu | null {
  const items: LensRow[] = [];
  // Where the rows being read go: the menu, or the sub-menu being read (the native menu nests one level).
  let out = items;
  let next = 0;

  const row = (
    id: string,
    body: ReactNode,
    leading: ReactNode,
    flags: { checked?: boolean; destructive?: boolean; disabled?: boolean; keepOpen?: boolean },
    run: () => void,
  ): boolean => {
    const copy =
      isValidElement<MenuRowCopyProps>(body) && body.type === MenuRowCopy ? body.props : undefined;
    const title = copy?.title ?? body;
    if (typeof title !== 'string') return false;
    const icon = leading != null && leading !== false ? leading : undefined;
    out.push({ kind: 'item', id, title, subtitle: copy?.subtitle, icon, ...flags, onSelect: run });
    return true;
  };

  const visitRows = (group: { value?: string; onValueChange?: (value: string) => void }) =>
    function visit(element: ReactElement): boolean {
      const id = `row-${next++}`;
      if (element.type === parts.Item) {
        const p = element.props as MenuRowProps;
        if (p.href != null || p.trailing != null) return false;
        return row(
          id,
          p.children,
          p.leading,
          {
            destructive:
              p.tone === 'danger' || (p.tone === undefined && p.variant === 'destructive'),
            disabled: p.disabled,
            keepOpen: p.keepOpen,
          },
          () => p.onPress?.(),
        );
      }
      if (element.type === parts.CheckboxItem) {
        const p = element.props as MenuCheckboxRowProps;
        if (p.trailing != null || p.indicator !== undefined) return false;
        return row(
          id,
          p.children,
          p.leading,
          { checked: p.checked, disabled: p.disabled, keepOpen: p.keepOpen },
          () => p.onCheckedChange(!p.checked),
        );
      }
      if (element.type === parts.RadioItem) {
        const p = element.props as MenuRadioRowProps;
        if (p.trailing != null || p.indicator !== undefined) return false;
        return row(
          id,
          p.children,
          p.leading,
          { checked: group.value === p.value, disabled: p.disabled, keepOpen: p.keepOpen },
          () => group.onValueChange?.(p.value),
        );
      }
      if (element.type === parts.RadioGroup) {
        const p = element.props as MenuRadioGroupProps;
        return walk(p.children, visitRows({ value: p.value, onValueChange: p.onValueChange }));
      }
      if (element.type === parts.Group) {
        return walk((element.props as MenuGroupProps).children, visitRows(group));
      }
      if (element.type === parts.Label) {
        const title = (element.props as MenuLabelProps).children;
        if (typeof title !== 'string') return false;
        out.push({ kind: 'heading', id, title });
        return true;
      }
      if (element.type === parts.Separator) {
        out.push({ kind: 'separator', id });
        return true;
      }
      if (element.type === parts.Sub) return readSub(element, group, id);
      return false;
    };

  // A sub-menu: its trigger row (a string title, an optional leading icon) and its rows, one level deep.
  const readSub = (
    element: ReactElement,
    group: { value?: string; onValueChange?: (value: string) => void },
    id: string,
  ): boolean => {
    if (out !== items) return false;
    const read: { trigger?: MenuSubTriggerProps; content?: ReactNode } = {};
    const found = walk((element.props as MenuSubProps).children, (part) => {
      if (part.type === parts.SubTrigger) read.trigger = part.props as MenuSubTriggerProps;
      else if (part.type === parts.SubContent)
        read.content = (part.props as MenuSubContentProps).children;
      else return false;
      return true;
    });
    const trigger = read.trigger;
    if (!found || !trigger || typeof trigger.children !== 'string') return false;
    // A disabled submenu remains visible with its glyph.
    if (trigger.disabled) {
      items.push({
        kind: 'item',
        id,
        title: trigger.children,
        icon: trigger.leading,
        disabled: true,
      });
      return true;
    }
    const children: LensRow[] = [];
    out = children;
    const ok = walk(read.content, visitRows(group));
    out = items;
    if (!ok || children.length === 0) return false;
    items.push({
      kind: 'submenu',
      id,
      title: trigger.children,
      icon: trigger.leading,
      rows: children,
    });
    return true;
  };

  if (!walk(children, visitRows({}))) return null;
  return items.length > 0 ? { rows: items } : null;
}

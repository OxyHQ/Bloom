// `AvatarGroup` on the DOM: Bloom's facepile (`src/avatar-group`, `AvatarGroupBase`) with its three
// compact layouts, `stack`, `row` and `conversation`, over photos, initials and characters. Characters are
// drawn by `agent-avatar.ts` with a gap cut round their silhouette (a halo painted in the surface's
// colour, `withHalo`); photos and initials are circles with a ring of the same colour. The gap is
// painted, not transparent: a group over a surface that is not `ringColor` shows it (Bloom's masks, which
// cut the gap out of the members behind, are not drawn on the DOM; `.ringColor` names the surface).

import { bind, doc, el } from './core';
import { Avatar } from './display';
import { AVATAR_SIZES, Face, type FaceMotion, characterOf } from './agent-avatar';
import { AGENT_AVATAR_FILES } from './agent-avatar-files';
import type { BloomElement } from './nodes';
import { onCleanup, type Value } from './reactive';
import * as tokens from './tokens.generated';

/** A member: a picture and the names it is called by, or a character (`preset` and its paint). */
export interface AvatarGroupItem {
  readonly id?: string | null;
  readonly uri?: string | null;
  readonly name?: string | null;
  readonly displayName?: string | null;
  readonly username?: string | null;
  readonly initials?: string | null;
  readonly preset?: string | null;
  readonly color?: string | null;
  readonly bodyColor?: string | null;
  readonly accessory?: string | null;
  readonly accountColor?: string | null;
  readonly character?: { readonly preset?: string | null } | null;
}

/** One bubble of a layout, as fractions of the group's box (`ClusterBubble`). */
export interface Bubble {
  readonly cx: number;
  readonly cy: number;
  readonly d: number;
}

/** The compact chat identity: a diagonal pair, a triangle, then four faces in a square (`computeConversationLayout`). */
export function conversationLayout(count: number, size: number, ring: number): Bubble[] {
  if (count <= 0) return [];
  if (count === 1) return [{ cx: 0.5, cy: 0.5, d: 1 }];
  const positions =
    count === 2
      ? [
          [0, 0],
          [1, 1],
        ]
      : count === 3
        ? [
            [0.5, 0],
            [0, 1],
            [1, 1],
          ]
        : [
            [0, 0],
            [1, 0],
            [0, 1],
            [1, 1],
          ];
  const ratio = count === 2 ? 0.62 : count === 3 ? 0.55 : 0.48;
  const diameter = Math.min(size, Math.round(size * ratio) + ring * 2);
  const free = Math.max(0, size - diameter);
  return positions.map(([x = 0, y = 0]) => ({
    cx: (Math.round(free * x) + diameter / 2) / size,
    cy: (Math.round(free * y) + diameter / 2) / size,
    d: diameter / size,
  }));
}

const firstNonBlank = (...values: (string | null | undefined)[]): string | undefined => {
  for (const v of values) {
    const t = v?.trim();
    if (t) return t;
  }
  return undefined;
};

/** Whether a member is drawn as a character: it names a preset the runtime has a file for. */
function isCharacter(item: AvatarGroupItem): boolean {
  const preset = characterOf(item).preset;
  return !!preset && `${preset}/still` in AGENT_AVATAR_FILES;
}

type GroupLayout = 'stack' | 'row' | 'conversation' | 'cluster';

/** Default ring of a stack member, and a conversation's (`size >= 40 ? 2 : 1.5`). */
const STACK_RING = 1;

interface GroupState {
  layout: GroupLayout;
  size: number;
  max: number | undefined;
  total: number | null | undefined;
  spacing: number | undefined;
  overflow: 'count' | 'truncate' | undefined;
  ring: string;
  initials: boolean;
  motion: FaceMotion;
}

const ringCss = (token: string | null | undefined): string | undefined =>
  token == null ? undefined : (tokens.colors[token] ?? token);

/**
 * `AvatarGroup(members).layout(.conversation).size(.xl).max(4)`: overlapping avatars (`stack`, the default),
 * adjacent ones (`row`), or the compact identity of a chat (`conversation`: one face, two on a diagonal,
 * three in a triangle, four in a square, the first in front, at most four, no `+N` unless `.overflow(.count)`).
 * A member with a `preset` is a character (`color`, `bodyColor`, `accessory` its look); `.motion(.never)` holds
 * it still. `.ringColor` is the surface behind: the gap between faces is drawn in it.
 */
export function AvatarGroup(
  items?: Value<readonly AvatarGroupItem[] | null | undefined>,
): BloomElement {
  const e: BloomElement = el('div', 'bl-avatar-group');
  const state: GroupState = {
    layout: 'stack',
    size: 32,
    max: undefined,
    total: undefined,
    spacing: undefined,
    overflow: undefined,
    ring: 'var(--background)',
    initials: false,
    motion: 'auto',
  };
  let list: readonly AvatarGroupItem[] = [];
  let faces: Face[] = [];
  const draw = () => {
    for (const f of faces) f.dispose();
    faces = [];
    const layout = { gridTemplateColumns: '', gap: '' };
    e.replaceChildren(...build(list, state, faces, layout));
    e.style.gridTemplateColumns = layout.gridTemplateColumns;
    e.style.gap = layout.gap;
    e.dataset.layout = state.layout;
    const conversation = state.layout === 'conversation' || state.layout === 'cluster';
    e.style.width = conversation ? `${state.size}px` : '';
    e.style.height = conversation ? `${state.size}px` : '';
  };
  bind(items as Value<readonly AvatarGroupItem[] | null | undefined>, (value) => {
    list = value ?? [];
    draw();
  });
  const set =
    <K extends keyof GroupState>(key: K, map: (v: never) => GroupState[K]) =>
    (v: Value<unknown>) =>
      bind(v, (x) => {
        state[key] = map(x as never);
        draw();
      });
  onCleanup(() => {
    for (const f of faces) f.dispose();
  });
  e.$own = {
    layout: set('layout', (v: string) =>
      v === 'row' || v === 'conversation' || v === 'cluster' ? v : 'stack',
    ),
    size: set('size', (v: string | number) =>
      typeof v === 'number' ? v : (AVATAR_SIZES[v] ?? (Number(v) || 32)),
    ),
    max: set('max', (v: number) => v),
    total: set('total', (v: number | null | undefined) => v),
    spacing: set('spacing', (v: string | number) => {
      if (typeof v === 'number') return v;
      const token = tokens.space[v];
      return typeof token === 'number' ? token : Number(v) || 0;
    }),
    overflow: set('overflow', (v: string) => (v === 'truncate' ? 'truncate' : 'count')),
    ringColor: set('ring', (v: string) => ringCss(v) ?? 'var(--background)'),
    initials: set('initials', () => true),
    motion: set('motion', (v: string) => (v === 'always' || v === 'never' ? v : 'auto')),
    variant: () => {},
    shape: () => {},
  };
  return e;
}

/** The members of a group as elements, the characters among them recorded in `faces`. */
function build(
  list: readonly AvatarGroupItem[],
  s: GroupState,
  faces: Face[],
  layout: { gridTemplateColumns: string; gap: string },
): HTMLElement[] {
  if (s.layout === 'cluster' && globalThis.console)
    console.warn('Bloom DOM: AvatarGroup `.cluster` is drawn as a stack');
  const conversation = s.layout === 'conversation';
  const row = s.layout === 'row';
  const out: HTMLElement[] = [];
  const total = s.total ?? list.length;

  let shown: readonly AvatarGroupItem[];
  let overflow: number;
  let ring: number;
  let bubbles: Bubble[] = [];
  if (conversation) {
    const cap = Math.max(1, Math.min(4, s.max ?? 4));
    const mode = s.overflow ?? 'truncate';
    const has = mode !== 'truncate' && total > cap;
    shown = list.slice(0, has ? Math.max(0, cap - 1) : cap);
    overflow = has ? Math.max(0, total - shown.length) : 0;
    const count = shown.length + (overflow > 0 ? 1 : 0);
    ring = count === 1 ? 0 : s.size >= 40 ? 2 : 1.5;
    bubbles = conversationLayout(count, s.size, ring);
  } else {
    const cap = Math.max(0, s.max ?? 5);
    shown = list.slice(0, cap);
    overflow = s.overflow === 'truncate' ? 0 : Math.max(0, total - shown.length);
    ring = row ? 0 : STACK_RING;
  }
  const anyCharacter = shown.some(isCharacter);
  const count = shown.length + (overflow > 0 ? 1 : 0);
  const overlap = Math.round(s.size / 3);
  const step = row ? (s.spacing ?? overlap) : -(overlap + ring * 2);

  // Every face is in the flow of the group, never placed by a margin or an absolute position: a
  // stack is a grid whose columns are the step between faces (each face, wider than its column,
  // runs under the next), a row a flex row with a gap, a conversation one grid cell in which each
  // face's slot is padded to its place. The first face is on top (the cells' order in the group's
  // own stacking context).
  const place = (cell: HTMLElement, index: number, diameter: number): HTMLElement => {
    cell.style.width = `${diameter}px`;
    cell.style.height = `${diameter}px`;
    if (conversation) {
      const b = bubbles[index]!;
      const slot = el('div', 'bl-ag-slot');
      slot.style.paddingInlineStart = `${b.cx * s.size - diameter / 2}px`;
      slot.style.paddingTop = `${b.cy * s.size - diameter / 2}px`;
      slot.style.zIndex = String(count - index);
      slot.appendChild(cell);
      return slot;
    }
    if (!row) cell.style.zIndex = String(count - index);
    return cell;
  };

  shown.forEach((item, index) => {
    const diameter = conversation ? bubbles[index]!.d * s.size : s.size;
    const inner = Math.max(1, diameter - ring * 2);
    const cell = el('div', 'bl-ag-cell');
    const placed = place(cell, index, diameter);
    const name = firstNonBlank(item.displayName, item.name, item.username);
    if (isCharacter(item)) {
      const face = new Face('span');
      face.setSize(inner);
      face.setMotion(s.motion);
      if (ring > 0) face.setHalo({ color: s.ring, width: ring });
      face.setCharacter(characterOf(item));
      if (name) face.el.setAttribute('aria-label', name);
      else face.el.setAttribute('aria-hidden', 'true');
      faces.push(face);
      cell.appendChild(face.el);
    } else {
      cell.classList.add('bl-ag-disc');
      if (ring > 0) cell.style.border = `${ring}px solid ${s.ring}`;
      const avatar = Avatar(item.uri ?? '', {
        name: s.initials ? name : undefined,
        initials: item.initials,
      });
      avatar.$own?.size?.(inner as never);
      cell.appendChild(avatar);
    }
    out.push(placed);
  });

  if (overflow > 0) {
    const index = shown.length;
    const diameter = conversation ? bubbles[index]!.d * s.size : s.size;
    const cell = el('div', 'bl-ag-cell bl-ag-more');
    const placed = place(cell, index, diameter);
    const digits = conversation
      ? Math.max(10, Math.round(diameter * 0.34))
      : Math.max(10, Math.round(s.size * 0.36));
    cell.style.fontSize = `${digits}px`;
    cell.setAttribute('role', 'img');
    cell.setAttribute('aria-label', `${overflow} more`);
    if (anyCharacter) cell.classList.add('bl-ag-plain');
    else if (ring > 0) cell.style.border = `${ring}px solid ${s.ring}`;
    const text = doc().createElement('span');
    text.textContent = `+${overflow}`;
    cell.appendChild(text);
    out.push(placed);
  }
  // A stack's columns: the step between faces, and the last face's own width (`step` is negative:
  // the faces overlap by it).
  if (!conversation && !row && count > 1) {
    layout.gridTemplateColumns = `repeat(${count - 1}, ${s.size + step}px) ${s.size}px`;
  } else if (row && count > 1) {
    layout.gap = `${step}px`;
  }
  return out;
}

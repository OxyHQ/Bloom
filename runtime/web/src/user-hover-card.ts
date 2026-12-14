// `UserHoverCard(displayName, options)` on the DOM (ADR 0004): Bloom's `UserHoverCard` (`user-hover-card/UserHoverCard.tsx`), the profile
// a `HoverCard` presents, without React.
//
// ```swift
// HoverCard(Avatar(user.avatar)) {
//   UserHoverCard(user.name, {
//     avatar: user.avatar, username: user.handle, bio: user.bio,
//     stats: [{ label: "Following", value: "461", onPress: openFollowing }],
//     action: FollowButton(user.id),
//   })
// }
// ```
//
// - **What it draws**, top to bottom and 12px apart in the flow: with a `cover`, the account's banner across the top (88px, to the card's
//   edges, clipped to its top corners; `""` is the popover fill; a view, the app's own, fills it) with the avatar overlapping its bottom edge, cut out of the band with a 3px gap the card shows through and the action on the right under it; a row with the 64px avatar at the start and `action` at the far end, the name
//   (18, bold) with the verified tick and `badge` after it, `@username` (muted) under it, the bio (a string, clamped to three lines, or the
//   app's own view: links, mentions and tags as the app draws them), the counts in one row ("461 Following   11M Followers": the value bold,
//   the label muted, 16 apart) and the `footer` (a "Followed by" row, say).
// - **Presses**: with `onPressProfile`, the name and handle are a button named "Name (@handle)" and the avatar takes the same press (it is
//   not a second stop for the keyboard); a count with `onPress` is a button of its own. The action, the bio and the footer are siblings of
//   them, never inside them, so a press on them is their own (the badge sits in the name's button, so it is best an inert marker).
// - **The card is 300px wide** with a 16px inset: inside a `HoverCard` the panel is the surface (border, material, shadow) and has no inset
//   of its own around it; on its own it draws that surface itself.
// - **Loading** draws the skeleton in the same geometry (the avatar disc, the name and handle bars, two bio lines, two counts) with
//   `aria-busy`, so the card does not jump when the person arrives; `action` and `footer` are not drawn while it loads.
// - **Options are read where they change**: a card whose `options` read state is drawn again, in place, when they do.
// - Kotlin and Swift do not draw it: a `HoverCard` is never presented there (`hover-card.ts`).

import { glass } from './glass';
import { type Child, el, insert } from './core';
import { Avatar } from './display';
import { ownCall } from './environment';
import { GlyphMetaVerified } from './glyphs';
import { m$font, m$weight } from './modifiers';
import { type BloomElement, Icon, own, Text } from './nodes';
import { $v, effect, type Value } from './reactive';

/** A count of the counts row: the value, then its label; with `onPress` it is a button (a person's followers, say). */
interface Stat {
  readonly label: string;
  readonly value: string | number;
  readonly onPress?: (() => unknown) | null;
}

/** What a card is given after its name. */
export interface UserHoverCardOptions {
  /** The avatar's picture (an address, as `Avatar` takes it); with none, the initials disc of the name. */
  readonly avatar?: string | null;
  /** The rendition the app's image resolver picks for a bare file id: the app resolves the address, so the page ignores it. */
  readonly variant?: string;
  /**
   * The banner across the top: an address, or the app's own view (a picture per colour scheme, say), which fills the band; `""` draws the
   * band in the popover fill; none: no band.
   */
  readonly cover?: string | Child | null;
  /** The avatar's silhouette (`Avatar`'s `.shape`: `circle`, `squircle`…); none: the circle. */
  readonly avatarShape?: string | null;
  /** The handle without its `@`. */
  readonly username?: string | null;
  /** The bio: text (three lines at most), or the app's own view of it (its links, mentions and tags). */
  readonly bio?: string | Child | null;
  readonly stats?: readonly Stat[] | null;
  /** The verified tick next to the name. */
  readonly verified?: boolean;
  readonly loading?: boolean;
  readonly onPressProfile?: (() => unknown) | null;
  /** The app's follow button (or any action), at the far end of the avatar's row. */
  readonly action?: Child;
  /** A marker after the name: the account's seal, a federation mark. */
  readonly badge?: Child;
  /** The app's own content under the counts (who the reader knows that follows them): a sibling of the identity, never a child. */
  readonly footer?: Child;
}

const AVATAR = 64;

function textOf(content: string | number, role: string, weight: string, cls: string): BloomElement {
  const t = m$weight(m$font(Text(String(content)), role), weight);
  t.classList.add(cls);
  return t;
}

function bar(width: string, height: number): HTMLElement {
  const b = el('div', 'bl-user-card-bar');
  b.style.width = width;
  b.style.height = `${height}px`;
  return b;
}

const drawn = (child: Child | undefined): child is Child =>
  child != null && child !== false && child !== '';

/** The banner band: its picture (or the app's view) over the popover fill, or the fill alone. */
function band(cover: string | Child): HTMLElement {
  // The avatar is cut out of it with its gap (`.bl-cutout`, the geometry `nodes.css` declares for the card).
  const b = el('div', 'bl-user-card-cover bl-cutout');
  if (typeof cover !== 'string') {
    insert(b, cover);
  } else if (cover) {
    const img = el('img');
    img.alt = '';
    img.src = cover;
    img.draggable = false;
    b.appendChild(img);
  }
  return b;
}

/** The skeleton: the card's geometry, drawn while the person loads. */
function skeleton(card: HTMLElement, cover: string | Child | null): void {
  card.setAttribute('aria-busy', 'true');
  const head = el('div', 'bl-user-card-head');
  if (cover !== null) head.appendChild(band(cover));
  const avatar = el('div', 'bl-user-card-avatar');
  avatar.appendChild(el('div', 'bl-user-card-bar bl-user-card-disc'));
  head.appendChild(avatar);
  card.appendChild(head);
  const identity = el('div', 'bl-user-card-identity bl-user-card-skeleton');
  identity.append(bar('136px', 18), bar('88px', 14));
  card.appendChild(identity);
  const bio = el('div', 'bl-user-card-bio bl-user-card-skeleton');
  bio.append(bar('100%', 14), bar('64%', 14));
  card.appendChild(bio);
  const stats = el('div', 'bl-user-card-stats bl-user-card-skeleton');
  stats.append(bar('84px', 14), bar('96px', 14));
  card.appendChild(stats);
}

function draw(card: HTMLElement, displayName: string, o: UserHoverCardOptions): void {
  card.replaceChildren();
  card.removeAttribute('aria-busy');
  const cover = o.cover ?? null;
  card.classList.toggle('bl-user-card-covered', cover !== null);
  if (o.loading) {
    skeleton(card, cover);
    return;
  }
  const press = o.onPressProfile;

  // The avatar's row: the picture at the start, the action at the far end; under a banner, the avatar over its foot and the action under it.
  const head = el('div', 'bl-user-card-head');
  if (cover !== null) head.appendChild(band(cover));
  const avatar = el('div', 'bl-user-card-avatar');
  const picture = Avatar(o.avatar ?? undefined, { name: displayName });
  ownCall(picture, 'size', [AVATAR]);
  if (o.avatarShape) ownCall(picture, 'shape', [o.avatarShape]);
  avatar.appendChild(picture);
  if (press) {
    // The same press as the name's button, which is the one stop for the keyboard and a screen reader.
    avatar.classList.add('bl-user-card-pressable');
    avatar.addEventListener('click', () => void press());
  }
  head.appendChild(avatar);
  if (drawn(o.action)) {
    const action = el('div', 'bl-user-card-action');
    insert(action, o.action);
    head.appendChild(action);
  }
  card.appendChild(head);

  const nameRow = el('div', 'bl-user-card-name');
  nameRow.appendChild(textOf(displayName, '18', 'bold', 'bl-user-card-display'));
  if (o.verified) {
    const tick = Icon(GlyphMetaVerified);
    tick.classList.add('bl-user-card-verified');
    nameRow.appendChild(tick);
  }
  // The badge is a fact about the account: it follows the name, with or without a handle.
  if (drawn(o.badge)) {
    const badge = el('div', 'bl-user-card-badge');
    insert(badge, o.badge);
    nameRow.appendChild(badge);
  }
  const username = o.username ?? '';
  const identity = el(press ? 'button' : 'div', 'bl-user-card-identity');
  identity.appendChild(nameRow);
  if (username)
    identity.appendChild(textOf(`@${username}`, 'body', 'regular', 'bl-user-card-username'));
  if (identity instanceof HTMLButtonElement) {
    identity.type = 'button';
    identity.setAttribute('aria-label', username ? `${displayName} (@${username})` : displayName);
    identity.addEventListener('click', () => void press?.());
  }
  card.appendChild(identity);

  if (typeof o.bio === 'string') {
    if (o.bio) card.appendChild(textOf(o.bio, 'body', 'regular', 'bl-user-card-bio'));
  } else if (drawn(o.bio)) {
    const bio = el('div', 'bl-user-card-bio');
    insert(bio, o.bio);
    card.appendChild(bio);
  }

  if (o.stats && o.stats.length > 0) {
    const row = el('div', 'bl-user-card-stats');
    for (const stat of o.stats) {
      const open = stat.onPress;
      const item = el(open ? 'button' : 'div', 'bl-user-card-stat');
      if (item instanceof HTMLButtonElement) {
        item.type = 'button';
        item.addEventListener('click', () => void open?.());
      }
      item.append(
        textOf(stat.value, 'body', 'bold', 'bl-user-card-stat-value'),
        textOf(stat.label, 'body', 'regular', 'bl-user-card-stat-label'),
      );
      row.appendChild(item);
    }
    card.appendChild(row);
  }

  if (drawn(o.footer)) {
    const footer = el('div', 'bl-user-card-footer');
    insert(footer, o.footer);
    card.appendChild(footer);
  }
}

/** `UserHoverCard(displayName, options)`: see the file's header. */
export function UserHoverCard(
  displayName: Value<string>,
  options?: Value<UserHoverCardOptions | null | undefined>,
): BloomElement {
  // Its own surface is Bloom's glass, as a menu's: inside a surfaced panel it paints none (`nodes.css`).
  const card: BloomElement = el('div', 'bl-user-card');
  glass(card, true, 'overlay');
  effect(() => draw(card, $v(displayName) ?? '', $v(options) ?? {}));
  return own(card, {});
}

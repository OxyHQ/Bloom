// `UserHoverCard(displayName, options)` on the DOM (ADR 0004): Bloom's `UserHoverCard` (`user-hover-card/UserHoverCard.tsx`), the profile
// a `HoverCard` presents, without React.
//
// ```swift
// HoverCard(Avatar(user.avatar)) {
//   UserHoverCard(user.name, {
//     avatar: user.avatar, username: user.handle, bio: user.bio,
//     stats: [{ label: "Followers", value: "1.2K" }],
//     action: FollowButton(user.id),
//   })
// }
// ```
//
// - **What it draws** (the React card's geometry): a 48px avatar, the name (headline, medium) and `@username` (body, secondary) 12px
//   under it, a bio of three lines at most, stat tiles (value over label, radius 10, 10px in, 8px apart) and the `footer`, 12px apart
//   each. `action` is pinned top-right, centred on the avatar (on its visible band under a cover); `badge` sits after the handle (it renders even with no handle: it
//   describes the account); `cover` is an 88px image across the top with the avatar overlapping its bottom edge, in a 3px ring of the
//   panel's colour. The identity area (avatar, name, handle) is a button named "Name (@handle)" when `onPressProfile` is given; the
//   action and the footer are its siblings, never inside it, so a press on them never opens the profile (the badge is inside it, where it
//   has to be to sit beside the handle, so it is best an inert marker).
// - **The card is 256px wide** (`USER_HOVER_CARD_CONTENT_WIDTH`) inside a `HoverCard`, whose panel is the surface (border, material,
//   shadow, 15px inset); on its own it draws that surface itself (286px).
// - **Loading** draws the skeleton in the same geometry (the avatar disc, the name and handle bars, two bio lines, two stat tiles)
//   with `aria-busy`, so the card does not jump when the person arrives; `action` and `footer` are not drawn while it loads.
// - **Options are read where they change**: a card whose `options` read state is drawn again, in place, when they do.
// - Kotlin and Swift do not draw it: a `HoverCard` is never presented there (`hover-card.ts`).

import { type Child, el, insert } from './core';
import { Avatar } from './display';
import { ownCall } from './environment';
import { RiVerifiedBadgeFill } from './glyphs.generated';
import { m$font, m$weight } from './modifiers';
import { type BloomElement, Icon, own, Text } from './nodes';
import { $v, effect, type Value } from './reactive';

/** A labelled metric of the stats row. */
interface Stat {
  readonly label: string;
  readonly value: string | number;
}

/** What a card is given after its name. */
export interface UserHoverCardOptions {
  /** The avatar's picture (an address, as `Avatar` takes it); with none, the initials disc of the name. */
  readonly avatar?: string | null;
  /** The rendition the app's image resolver picks for a bare file id: the app resolves the address, so the page ignores it. */
  readonly variant?: string;
  /** The handle without its `@`. */
  readonly username?: string | null;
  readonly bio?: string | null;
  readonly stats?: readonly Stat[] | null;
  /** The verified tick next to the name. */
  readonly verified?: boolean;
  /** An image across the top of the card; the avatar overlaps its bottom edge. */
  readonly cover?: string | null;
  readonly loading?: boolean;
  readonly onPressProfile?: (() => unknown) | null;
  /** The app's follow button (or any action), pinned top-right. */
  readonly action?: Child;
  /** A marker after the handle: an account kind, a federation mark. */
  readonly badge?: Child;
  /** The app's own content under the stats (a contribution graph): a sibling of the identity, never a child. */
  readonly footer?: Child;
}

const AVATAR = 48;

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

/** The skeleton: the card's geometry, drawn while the person loads. */
function skeleton(card: HTMLElement, cover: boolean): void {
  card.setAttribute('aria-busy', 'true');
  const head = el('div', 'bl-user-card-head');
  if (cover) head.appendChild(el('div', 'bl-user-card-cover'));
  const avatar = el('div', 'bl-user-card-avatar');
  avatar.classList.toggle('bl-user-card-ringed', cover);
  avatar.appendChild(el('div', 'bl-user-card-bar bl-user-card-disc'));
  const identity = el('div', 'bl-user-card-text');
  const name = bar('136px', 16);
  name.classList.add('bl-user-card-line');
  const handle = bar('88px', 14);
  handle.classList.add('bl-user-card-line');
  identity.append(name, handle);
  head.append(avatar, identity);
  card.appendChild(head);
  const bio = el('div', 'bl-user-card-bio bl-user-card-bio-skeleton');
  bio.append(bar('100%', 14), bar('64%', 14));
  card.appendChild(bio);
  const stats = el('div', 'bl-user-card-stats');
  for (let i = 0; i < 2; i++) {
    const tile = el('div', 'bl-user-card-stat');
    const value = bar('40px', 14);
    value.classList.add('bl-user-card-line');
    const label = bar('64px', 12);
    label.classList.add('bl-user-card-line');
    tile.append(value, label);
    stats.appendChild(tile);
  }
  card.appendChild(stats);
}

function draw(card: HTMLElement, displayName: string, o: UserHoverCardOptions): void {
  card.replaceChildren();
  card.removeAttribute('aria-busy');
  const cover = typeof o.cover === 'string' && o.cover.length > 0;
  card.classList.toggle('bl-user-card-covered', cover);
  if (o.loading) {
    skeleton(card, cover);
    return;
  }

  // The head holds what the action is pinned against: the cover, and the identity under it.
  const head = el('div', 'bl-user-card-head');
  if (cover) {
    const band = el('div', 'bl-user-card-cover');
    const img = el('img');
    img.alt = '';
    img.src = o.cover as string;
    img.draggable = false;
    band.appendChild(img);
    head.appendChild(band);
  }

  const avatar = el('div', 'bl-user-card-avatar');
  avatar.classList.toggle('bl-user-card-ringed', cover);
  const picture = Avatar(o.avatar ?? undefined, { name: displayName });
  ownCall(picture, 'size', [AVATAR]);
  avatar.appendChild(picture);

  const text = el('div', 'bl-user-card-text');
  const nameRow = el('div', 'bl-user-card-name');
  nameRow.appendChild(textOf(displayName, 'headline', 'medium', 'bl-user-card-display'));
  if (o.verified) {
    const tick = Icon(RiVerifiedBadgeFill);
    tick.classList.add('bl-user-card-verified');
    nameRow.appendChild(tick);
  }
  text.appendChild(nameRow);
  const username = o.username ?? '';
  const hasBadge = o.badge != null && o.badge !== false;
  if (username || hasBadge) {
    const handleRow = el('div', 'bl-user-card-handle');
    if (username) {
      handleRow.appendChild(textOf(`@${username}`, 'body', 'regular', 'bl-user-card-username'));
    }
    // The badge is a fact about the account, not about the handle: it renders for a person with no handle to sit beside.
    if (hasBadge) {
      const badge = el('div', 'bl-user-card-badge');
      insert(badge, o.badge as Child);
      handleRow.appendChild(badge);
    }
    text.appendChild(handleRow);
  }

  const identity = el(o.onPressProfile ? 'button' : 'div', 'bl-user-card-identity');
  if (identity instanceof HTMLButtonElement) {
    identity.type = 'button';
    identity.setAttribute('aria-label', username ? `${displayName} (@${username})` : displayName);
    const press = o.onPressProfile;
    identity.addEventListener('click', () => void press?.());
  }
  identity.append(avatar, text);
  head.appendChild(identity);

  // After the identity, so it paints above it; a sibling of it, so a press on it is its own.
  if (o.action != null && o.action !== false) {
    const action = el('div', 'bl-user-card-action');
    insert(action, o.action);
    head.appendChild(action);
  }
  card.appendChild(head);

  if (o.bio) {
    const bio = textOf(o.bio, 'body', 'regular', 'bl-user-card-bio');
    card.appendChild(bio);
  }

  if (o.stats && o.stats.length > 0) {
    const row = el('div', 'bl-user-card-stats');
    for (const stat of o.stats) {
      const tile = el('div', 'bl-user-card-stat');
      tile.append(
        textOf(stat.value, 'body', 'medium', 'bl-user-card-stat-value'),
        textOf(stat.label, 'body-2', 'medium', 'bl-user-card-stat-label'),
      );
      row.appendChild(tile);
    }
    card.appendChild(row);
  }

  if (o.footer != null && o.footer !== false) {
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
  const card: BloomElement = el('div', 'bl-user-card');
  effect(() => draw(card, $v(displayName) ?? '', $v(options) ?? {}));
  return own(card, {});
}

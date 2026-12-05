// The display nodes on the DOM (ADR 0004): `Skeleton`, `SkeletonGroup`, `Badge`, `Chip`, `EmptyState` and
// `Avatar`, each drawn as the Kotlin runtime draws it (`ui/Display.kt`, `Views.kt`) and as Bloom's web
// components do, from the theme's variables (`--primary`, `--muted`…), so the page and the Android app
// are one design from one `.bloom`. Their rules are `nodes.css`'s (`/*needs:bl-…*/`, kept by a page that
// draws the node).

import { bind, bindClass, type Child, doc, el, insert, variant } from './core';
import { AGENT_PORTRAITS } from './agent-portraits.generated';
import { RiCloseLine, RiVerifiedBadgeFill } from './glyphs.generated';
import { Icon, type BloomElement } from './nodes';
import { $v, type Value } from './reactive';

function own(e: BloomElement, handlers: Record<string, (...args: never[]) => void>): BloomElement {
  e.$own = { ...e.$own, ...handlers };
  return e;
}

/** A glyph of Bloom's set (its path), drawn `size` across. */
function glyph(path: Value<unknown>, size: string): BloomElement {
  const icon = Icon(path as Value<string>);
  icon.$own?.size?.(size as never);
  return icon;
}

// ---- Skeleton -------------------------------------------------------------------------------------

/** One pulse of the shimmer, in ms (Kotlin: 750 ms down and 750 ms back). */
const SHIMMER = 1500;

/**
 * `Skeleton("circle")`: the shape of what is loading (`text`, `circle`, `pill` or `box`), sized by its
 * frame (a `text` line by its font's line: `.font(…)` names it, `.leading(…)` the line itself).
 * Decorative: a `SkeletonGroup` announces what loads. Every skeleton starts its pulse at the same
 * point of the clock, so the shapes of a group pulse together.
 */
export function Skeleton(shape: Value<string>): BloomElement {
  const e: BloomElement = el('div', 'bl-skeleton');
  e.setAttribute('aria-hidden', 'true');
  bindClass(e, 'bl-skeleton-', shape);
  e.style.animationDelay = `-${Math.round(performance.now() % SHIMMER)}ms`;
  return e;
}

/** `SkeletonGroup { … }`: the shapes of what is loading, announced once (`.label`, "Loading" by default). */
export function SkeletonGroup(...children: Child[]): BloomElement {
  const e: BloomElement = el('div', 'bl-skeleton-group');
  e.setAttribute('role', 'status');
  e.setAttribute('aria-busy', 'true');
  e.setAttribute('aria-label', 'Loading');
  insert(e, children);
  return e;
}

// ---- Badge ----------------------------------------------------------------------------------------

/** A count or a label; a dot with none. A count above `.max` reads `{max}+`. */
export function Badge(content?: Value<unknown>): BloomElement {
  const e: BloomElement = el('span', 'bl-badge');
  const lead = el('span', 'bl-badge-icon');
  lead.hidden = true;
  const label = el('span', 'bl-badge-label');
  e.append(lead, label);
  const setStyle = variant(e, 'bl-badge-', 'solid');
  const setTone = variant(e, 'bl-tone-', 'accent');
  const setSize = variant(e, 'bl-badge-', 'md');
  let max: number | null = null;
  let dot = false;
  let hasIcon = false;
  const draw = () => {
    const value = content === undefined ? null : $v(content);
    let text: string | null = null;
    if (value != null && value !== '') {
      text = typeof value === 'number' && max != null && value > max ? `${max}+` : String(value);
    }
    label.textContent = text ?? '';
    label.hidden = text === null;
    e.classList.toggle('bl-badge-dot', dot || (text === null && !hasIcon));
  };
  bind(content as Value<unknown>, draw);
  return own(e, {
    style: setStyle,
    tint: setTone,
    size: setSize,
    icon: (path: Value<unknown>) => {
      lead.replaceChildren(glyph(path, 'xs'));
      lead.hidden = false;
      hasIcon = true;
      draw();
    },
    dot: (v: Value<boolean> = true) =>
      bind(v, (d) => {
        dot = !!d;
        draw();
      }),
    max: (v: Value<number | null>) =>
      bind(v, (m) => {
        max = m ?? null;
        draw();
      }),
    // Where a badge sits on what it marks, and a colour of its own, are a host's; the page draws neither.
    color: () => {},
    placement: () => {},
  });
}

// ---- Chip -----------------------------------------------------------------------------------------

/**
 * `Chip("Swift")`, `Chip(Text("Swift")).toggle($on)`: a pill with a label and glyphs. `.toggle` makes it a
 * filter chip (on or off through its binding), `.selected` draws it chosen with its state elsewhere,
 * `.onClose` adds a remove button.
 */
export function Chip(...children: Child[]): BloomElement {
  const e: BloomElement = el('div', 'bl-chip');
  const label = el('span', 'bl-chip-label');
  insert(label, children);
  e.appendChild(label);
  const setStyle = variant(e, 'bl-chip-', 'subtle');
  const setSize = variant(e, 'bl-chip-', 'md');
  let on = false;
  let toggle: readonly [Value<boolean>, (on: boolean) => unknown] | null = null;
  const mark = () => {
    e.classList.toggle('bl-chip-on', on);
    if (toggle) e.setAttribute('aria-checked', on ? 'true' : 'false');
    else if (on) e.setAttribute('aria-selected', 'true');
    else e.removeAttribute('aria-selected');
  };
  return own(e, {
    style: setStyle,
    tint: (v: Value<string>) => {
      e.classList.add('bl-chip-tinted');
      variant(e, 'bl-tone-', 'accent')(v);
    },
    size: setSize,
    // A chip's own hue is a host's palette; the DOM's tones are the page's.
    hue: () => {},
    selected: (v: Value<boolean> = true) =>
      bind(v, (s) => {
        on = !!s;
        mark();
      }),
    toggle: (binding: readonly [Value<boolean>, (on: boolean) => unknown]) => {
      toggle = binding;
      e.setAttribute('role', 'checkbox');
      e.tabIndex = 0;
      bind(binding[0], (v) => {
        on = !!v;
        mark();
      });
      const flip = () => {
        if (e.getAttribute('aria-disabled') !== 'true') void binding[1](!on);
      };
      e.addEventListener('click', flip);
      e.addEventListener('keydown', (event) => {
        if (event.key === ' ' || event.key === 'Enter') {
          event.preventDefault();
          flip();
        }
      });
    },
    onClose: (action: () => unknown) => {
      const close = el('button', 'bl-chip-close');
      close.type = 'button';
      close.setAttribute('aria-label', 'Remove');
      close.appendChild(glyph(RiCloseLine, 'xs'));
      close.addEventListener('click', (event) => {
        event.stopPropagation();
        void action();
      });
      e.appendChild(close);
    },
    disabled: (v: Value<boolean> = true) =>
      bind(v, (d) => {
        e.classList.toggle('bl-disabled', !!d);
        e.setAttribute('aria-disabled', d ? 'true' : 'false');
      }),
  });
}

// ---- EmptyState -----------------------------------------------------------------------------------

/**
 * `EmptyState("No messages").icon(.chat3).description("Say hello").action(Button("New"))`: a titled
 * explanation with a glyph, its content between the explanation and the actions. `.illustration` is a
 * view above the title in place of the glyph, `.caption` a view under the actions.
 */
export function EmptyState(
  title?: Value<string | null | undefined> | Child,
  ...children: Child[]
): BloomElement {
  const e: BloomElement = el('div', 'bl-empty');
  const media = el('div', 'bl-empty-media');
  media.hidden = true;
  const heading = el('div', 'bl-empty-title');
  heading.hidden = true;
  // `EmptyState("Title", Text("…"))`; a view first (`EmptyState(Text("…"))`) is content, not a title.
  if (title instanceof globalThis.Node || Array.isArray(title)) children.unshift(title as Child);
  else {
    bind(title as Value<string | null | undefined>, (t) => {
      heading.textContent = t ?? '';
      heading.hidden = t == null || t === '';
    });
  }
  const body = el('div', 'bl-empty-description');
  body.hidden = true;
  const content = el('div', 'bl-empty-content');
  insert(content, children);
  const actions = el('div', 'bl-empty-actions');
  actions.hidden = true;
  const caption = el('div', 'bl-empty-caption');
  caption.hidden = true;
  e.append(media, heading, body, content, actions, caption);
  const setStyle = variant(e, 'bl-empty-', 'comfortable');
  let illustration = false;
  let iconPath: Value<unknown> | null = null;
  let circle = false;
  const drawIcon = () => {
    if (illustration || iconPath === null) return;
    media.className = circle ? 'bl-empty-media bl-empty-circle' : 'bl-empty-media';
    media.replaceChildren(glyph(iconPath, 'md'));
    media.hidden = false;
  };
  const action = (view: Child) => {
    insert(actions, view);
    actions.hidden = false;
  };
  return own(e, {
    icon: (path: Value<unknown>) => {
      iconPath = path;
      drawIcon();
    },
    description: (v: Value<string | null | undefined>) =>
      bind(v, (d) => {
        body.textContent = d ?? '';
        body.hidden = d == null || d === '';
      }),
    style: setStyle,
    media: (v: Value<string>) =>
      bind(v, (m) => {
        circle = m === 'circle';
        drawIcon();
      }),
    action,
    secondaryAction: action,
    illustration: (view: Child) => {
      illustration = true;
      media.className = 'bl-empty-media bl-empty-art';
      media.replaceChildren();
      insert(media, view);
      media.hidden = false;
    },
    caption: (view: Child) => {
      insert(caption, view);
      caption.hidden = false;
    },
    // Suggestions are chips a host lays out under the caption; the page draws them as the content's.
    suggestions: () => {},
    suggestionsLabel: () => {},
  });
}

// ---- Avatar ---------------------------------------------------------------------------------------

/** The rungs of Bloom's avatar (`AVATAR_SIZES`), in px. */
const AVATAR_SIZES: Readonly<Record<string, number>> = { xs: 20, sm: 24, md: 32, lg: 36, xl: 40 };

/** The tint a name draws (`avatarTintForName`): JS's 32-bit string hash over UTF-16 units. */
export function avatarTintForName(name: string): string {
  let hash = 0;
  for (let i = 0; i < name.length; i++) hash = (Math.imul(hash, 31) + name.charCodeAt(i)) | 0;
  return ['blue', 'lime', 'pink', 'neutral'][Math.abs(hash) % 4]!;
}

/** The first code point of a name, upper-cased (`getInitial`); `?` for a blank one. */
export function avatarInitial(name: string): string {
  const trimmed = name.trim();
  if (trimmed === '') return '?';
  return String.fromCodePoint(trimmed.codePointAt(0)!).toUpperCase();
}

/** What an `Avatar` is given after its picture: the fallback disc's name and initials. */
interface AvatarOptions {
  readonly name?: string | null;
  readonly initials?: string | null;
}

/**
 * `Avatar(source, { name: n, initials: i })`: a picture (an `https:`, `data:` or `blob:` address, or a path;
 * an id of an Oxy file needs the app's resolver, which the page has none), or with none the initials disc
 * of the name (tinted by it unless `.tint` says), else the plain fill. `.size` is a rung or a diameter,
 * `.shape` the circle or the squircle, `.verified()` Bloom's tick at the corner and `.presence(…)` its dot.
 */
export function Avatar(
  source?: Value<string | null | undefined>,
  options?: Value<AvatarOptions | null | undefined>,
): BloomElement {
  const e: BloomElement = el('span', 'bl-avatar');
  e.setAttribute('role', 'img');
  const disc = el('span', 'bl-avatar-disc');
  e.appendChild(disc);
  const setShape = variant(e, 'bl-avatar-', 'circle');
  let tint: string | null = null;
  let diameter = 40;
  const draw = () => {
    const src = source === undefined ? '' : ($v(source) ?? '');
    const given = (options === undefined ? undefined : $v(options)) ?? {};
    const name = (given.name ?? '').trim();
    const initials = (given.initials ?? '').trim();
    const label = name || initials;
    if (label) e.setAttribute('aria-label', label);
    else e.removeAttribute('aria-label');
    if (src && /^(https?:|data:|blob:|\/)/.test(src)) {
      const img = doc().createElement('img');
      img.alt = '';
      img.src = src;
      img.draggable = false;
      disc.replaceChildren(img);
      disc.className = 'bl-avatar-disc';
      return;
    }
    if (label) {
      // The tint follows the name unless initials were given (`avatarTint`'s rule on Android too).
      const hue = tint ?? (initials === '' && name !== '' ? avatarTintForName(name) : 'neutral');
      disc.className = `bl-avatar-disc bl-avatar-initials bl-avatar-${hue}`;
      disc.textContent = initials || avatarInitial(name);
      disc.style.fontSize = initialsSize(diameter);
      return;
    }
    disc.className = 'bl-avatar-disc bl-avatar-empty';
    disc.replaceChildren();
  };
  bind(source as Value<string | null | undefined>, draw);
  bind(options as Value<AvatarOptions | null | undefined>, draw);
  const size = (v: Value<string | number>) =>
    bind(v, (s) => {
      diameter = typeof s === 'number' ? s : (AVATAR_SIZES[s] ?? (Number(s) || 40));
      e.style.setProperty('--bl-avatar', `${diameter}px`);
      draw();
    });
  size(40);
  return own(e, {
    size,
    tint: (v: Value<string>) =>
      bind(v, (t) => {
        tint = t ?? null;
        draw();
      }),
    shape: setShape,
    cornerRadius: (v: Value<number>) =>
      bind(v, (r) => e.style.setProperty('--bl-avatar-radius', `${r}px`)),
    verified: (v: Value<boolean> = true) =>
      bind(v, (on) => {
        e.querySelector(':scope > .bl-avatar-verified')?.remove();
        if (!on) return;
        const badge = el('span', 'bl-avatar-verified');
        badge.appendChild(glyph(RiVerifiedBadgeFill, 'xs'));
        e.appendChild(badge);
      }),
    presence: (v: Value<string | null | undefined>) =>
      bind(v, (state) => {
        e.querySelector(':scope > .bl-avatar-presence')?.remove();
        if (!state) return;
        const dot = el('span', `bl-avatar-presence bl-avatar-presence-${state}`);
        e.appendChild(dot);
      }),
    // A character's motion and live badge belong to the agent's avatar; the page draws the still one.
    motion: () => {},
    live: () => {},
    liveBadge: () => {},
  });
}

/** The initials' size for a diameter (`avatarInitialsType`). */
function initialsSize(d: number): string {
  if (d <= 20) return '10px';
  if (d <= 24) return '12px';
  if (d <= 32) return '16px';
  if (d <= 40) return '18px';
  return `${Math.round(d * 0.45)}px`;
}

// ---- AgentAvatar ----------------------------------------------------------------------------------

const SVG_NS = 'http://www.w3.org/2000/svg';
let portraits = 0;

/** What `AgentAvatar` is given: the preset of its character (a character that paints a part is not drawn). */
interface AgentCharacter {
  readonly preset?: string | null;
}

/**
 * `AgentAvatar({ preset: "blue_beret" }).size(.xl).label("Alia")`: the still portrait of a preset, Bloom's
 * own renderer's paths (`agent-portraits.generated.ts`, the Kotlin runtime's copy) at 64 px unless
 * `.size` says. A preset the runtime has no portrait for draws an empty box; `.mood`, `.paused` and
 * `.interactive` are the live character's, which the web draws as its portrait.
 */
export function AgentAvatar(character?: Value<AgentCharacter | null | undefined>): BloomElement {
  const e: BloomElement = el('span', 'bl-agent-avatar');
  e.setAttribute('role', 'img');
  bind(character as Value<AgentCharacter | null | undefined>, (given) => {
    const portrait = AGENT_PORTRAITS[given?.preset ?? ''];
    if (!portrait) {
      e.replaceChildren();
      return;
    }
    const id = `bl-ap${portraits++}`;
    const svg = doc().createElementNS(SVG_NS, 'svg');
    const [x, y, w, h] = portrait.box;
    svg.setAttribute('viewBox', `${x} ${y} ${w} ${h}`);
    svg.setAttribute('width', '100%');
    svg.setAttribute('height', '100%');
    svg.setAttribute('aria-hidden', 'true');
    if (portrait.clips.length > 0) {
      const defs = doc().createElementNS(SVG_NS, 'defs');
      portrait.clips.forEach((d, i) => {
        const clip = doc().createElementNS(SVG_NS, 'clipPath');
        clip.setAttribute('id', `${id}-${i}`);
        const path = doc().createElementNS(SVG_NS, 'path');
        path.setAttribute('d', d);
        clip.appendChild(path);
        defs.appendChild(clip);
      });
      svg.appendChild(defs);
    }
    for (const [d, fill, opacity, evenOdd, clip] of portrait.layers) {
      const path = doc().createElementNS(SVG_NS, 'path');
      path.setAttribute('d', d);
      path.setAttribute('fill', fill);
      if (opacity !== 1) path.setAttribute('fill-opacity', String(opacity));
      if (evenOdd) path.setAttribute('fill-rule', 'evenodd');
      if (clip >= 0) path.setAttribute('clip-path', `url(#${id}-${clip})`);
      svg.appendChild(path);
    }
    e.replaceChildren(svg);
  });
  return own(e, {
    size: (v: Value<string | number>) =>
      bind(v, (s) => {
        const px = typeof s === 'number' ? s : (AVATAR_SIZES[s] ?? (Number(s) || 64));
        e.style.setProperty('--bl-avatar', `${px}px`);
      }),
    mood: () => {},
    paused: () => {},
    interactive: () => {},
    portrait: () => {},
  });
}

// ---- Card -----------------------------------------------------------------------------------------

/**
 * `Card { … }`: a raised surface, its content a column (or a row with `.axis(.horizontal)`) stretched as a
 * React Native view's children are. `.style` is `solid` (raised), `outline` (a hairline), `subtle` or
 * `plain` (no fill); `.radius`, `.elevation`, `.outline` and `.clipped` override the style's defaults.
 */
export function Card(...children: Child[]): BloomElement {
  const e: BloomElement = el('div', 'bl-card');
  insert(e, children);
  const setStyle = variant(e, 'bl-card-', 'solid');
  return own(e, {
    style: setStyle,
    radius: (v: Value<string | number>) =>
      bind(v, (r) => {
        const px = typeof r === 'number' ? r : (CARD_RADII[r] ?? (Number(r) || 20));
        e.style.setProperty('--bl-card-radius', `${px}px`);
      }),
    elevation: (v: Value<string>) => bind(v, (x) => (e.dataset.elevation = x ?? '')),
    outline: (v: Value<string>) => bind(v, (x) => (e.dataset.outline = x ?? '')),
    clipped: (v: Value<boolean> = true) =>
      bind(v, (c) => e.classList.toggle('bl-card-clipped', !!c)),
    axis: (v: Value<string>) =>
      bind(v, (a) => e.classList.toggle('bl-card-row', a === 'horizontal')),
    // A card's tone is neutral; the others are not drawn (Kotlin reports them too).
    tint: () => {},
  });
}

/** The corner rungs of a card (`radius`), in px. */
const CARD_RADII: Readonly<Record<string, number>> = {
  none: 0,
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 20,
  '2xl': 24,
  full: 9999,
};

// ---- Image ----------------------------------------------------------------------------------------

/**
 * What `Image(…)` loads: a URL or a path as it is, and a bare name (`"gemies-welcome"`) the picture the app packs under it
 * (`App(resources:)`, the build's `__bloomApp.resources`).
 */
function pictureURL(src: string | null | undefined): string {
  if (!src) return '';
  if (/[/:.]/.test(src)) return src;
  const packed = (globalThis as { __bloomApp?: { resources?: Record<string, string> } }).__bloomApp
    ?.resources;
  return packed?.[src] ?? src;
}

/**
 * `Image(source, alt)`: a picture from an address, a `data:` URI or a path of the page; `alt` names it to
 * assistive technology (an empty one is decorative). `.contentFit` is `cover` (default), `contain`, `fill`,
 * `none` or `scaleDown`; `.onLoad` and `.onError { message in … }` hear the load.
 */
export function Image(source: Value<string>, alt?: Value<string | null | undefined>): BloomElement {
  const e: BloomElement = el('div', 'bl-image');
  const img = doc().createElement('img');
  img.draggable = false;
  e.appendChild(img);
  bind(source, (src) => {
    img.src = pictureURL(src);
  });
  bind(alt as Value<string | null | undefined>, (a) => {
    img.alt = a ?? '';
    if (a) e.setAttribute('role', 'img');
    else e.removeAttribute('role');
    if (a) e.setAttribute('aria-label', a);
    else e.removeAttribute('aria-label');
  });
  return own(e, {
    contentFit: (v: Value<string>) =>
      bind(v, (fit) => {
        img.style.objectFit = fit === 'scaleDown' ? 'scale-down' : (fit ?? 'cover');
      }),
    crossFade: () => {},
    tint: (v: Value<string>) =>
      bind(v, (t) => e.style.setProperty('--bl-image-tint', t ? `var(--${t})` : '')),
    onLoad: (action: () => unknown) => img.addEventListener('load', () => void action()),
    onError: (action: (message: string) => unknown) =>
      img.addEventListener('error', () => void action('The image could not be loaded.')),
  });
}

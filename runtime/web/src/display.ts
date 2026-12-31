// The display nodes on the DOM (ADR 0004): `Skeleton`, `SkeletonGroup`, `Badge`, `Chip`, `EmptyState` and
// `Avatar`, then `StatBar`, `SplitBar`, `Sparkline` and `CappedChipRow` (a profile's bars, trend lines and link pills), each drawn as the Kotlin runtime draws it (`ui/Display.kt`, `Views.kt`) and as Bloom's web
// components do, from the theme's variables (`--primary`, `--muted`…), so the page and the Android app
// are one design from one `.bloom`. Their rules are `nodes.css`'s (`/*needs:bl-…*/`, kept by a page that
// draws the node).

import { appAddress } from './app-address';
import { followMediaFailure, setMediaFailed } from './media-failure';
import { loadPicture } from './media-first-paint';
import { bind, bindClass, type Child, doc, el, insert, variant } from './core';
import { pinFrame } from './card-frame';
import { AVATAR_SIZES } from './agent-avatar';
import { GlyphMetaFbCross, GlyphMetaVerified, GlyphPerson } from './glyphs';
import { Button, Icon, own, type BloomElement } from './nodes';
import { color, m$onPress, m$shape, m$size, m$style, m$tint } from './modifiers';
import { bloomWord, nameWithWord } from './bloom-words';
import { $v, type Value, callback, effect, onCleanup, untrack } from './reactive';
import { applyShapeMask, SHAPE_VIEW_BOX, shapeOutline } from './shapes';
import * as tokens from './tokens.generated';
import {
  chartNearestIndex,
  PLOT_TONES,
  monotoneTangents,
  PlotMotion,
  plotScrub,
  plotSeries,
  plotSliderState,
  seriesAt,
} from './plot-motion';

/** The namespace of an SVG element (a `Sparkline`'s curve). */
const SVG_NS = 'http://www.w3.org/2000/svg';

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
 * frame (a `text` line by its font's line: `.font(…)` names it, `.leading(…)` the line itself; its bar is 70% of that line).
 * Decorative: a `SkeletonGroup` announces what loads. Every skeleton starts its pulse at the same
 * point of the clock, so the shapes of a group pulse together. It fades in as it first appears, on the `fade` motion (`nodes.css`'s
 * `bl-skeleton-in`, its fill from none to its colour, so the pulse's opacity stays its own): its box is whole from its first frame,
 * and with reduced motion it is there at once.
 */
export function Skeleton(shape: Value<string>): BloomElement {
  const e: BloomElement = el('div', 'bl-skeleton');
  e.setAttribute('aria-hidden', 'true');
  bindClass(e, 'bl-skeleton-', shape);
  // A `text` line is the old kit's `Skeleton.Text`: the box is the line, the bar in it 70% of the line (15% above and below), 8 round.
  bind(shape, (s) => {
    const line = s === 'text';
    e.style.paddingBlock = line ? '0.15lh' : '';
    e.style.backgroundClip = line ? 'content-box' : '';
    e.style.borderRadius = line ? '8px' : '';
  });
  // The entrance (`fade`) from now, then the pulse at the clock's phase.
  const fade = tokens.motion.fade!;
  e.style.animationDuration = `${fade.duration}ms, ${SHIMMER / 2}ms`;
  e.style.animationTimingFunction = `${fade.easing}, linear`;
  e.style.animationDelay = `0ms, -${Math.round(performance.now() % SHIMMER)}ms`;
  return e;
}

/** `SkeletonGroup { … }`: the shapes of what is loading, announced once (`.label`, "Loading" by default). */
export function SkeletonGroup(...children: Child[]): BloomElement {
  const e: BloomElement = el('div', 'bl-skeleton-group');
  e.setAttribute('role', 'status');
  e.setAttribute('aria-busy', 'true');
  nameWithWord(e, 'loading');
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
    // A colour of its own is a host's; the page draws none.
    color: () => {},
    // Where it sits on the view it is attached to (`.badge(…)`, `m$badge`'s cell reads it in CSS); alone it changes nothing.
    placement: (v: Value<string | null | undefined>) =>
      bind(v, (p) => {
        if (p) e.dataset.placement = p;
        else delete e.dataset.placement;
      }),
  });
}

// ---- Chip -----------------------------------------------------------------------------------------

/**
 * `Chip("Swift")`, `Chip(Text("Swift")).toggle($on)`: Bloom's Button as a chip (ADR 0015), a compact pill, `.subtle` unless it says; chosen
 * (`.selected`, or on through `.toggle`'s binding) it is the solid pill of its tint. `.onClose` adds a second Button, a compact circle that
 * removes it. `.onPress` is its Button's press. The chip draws nothing of its own: its sizes, palettes and states are the Button's.
 */
export function Chip(...children: Child[]): BloomElement {
  const e: BloomElement = el('span', 'bl-chip');
  const main = Button(...children);
  m$shape(m$size(main, 'compact'), 'pill');
  e.appendChild(main);
  let style = 'subtle';
  let on = false;
  let toggle: readonly [Value<boolean>, (on: boolean) => unknown] | null = null;
  const paint = () => {
    m$style(main, on ? 'solid' : style);
    e.classList.toggle('bl-chip-on', on);
    if (toggle) main.setAttribute('aria-checked', on ? 'true' : 'false');
    else if (on) main.setAttribute('aria-pressed', 'true');
    else main.removeAttribute('aria-pressed');
  };
  paint();
  // The kit's rungs are the Button's: `sm` the small chip, the Button's `xs` (24 tall, 12 on a 16 line) with its label at medium
  // (`bl-chip-sm`, `nodes.css`); xs, md to xl a compact chip; 2xl a regular one.
  const sizeOf = (size: string | null | undefined) =>
    size === '2xl' ? 'regular' : size === 'sm' ? 'xs' : 'compact';
  return own(e, {
    style: (v: Value<string | null | undefined>) =>
      bind(v, (value) => {
        // `inverted` (a hairline at rest, the reading pair turned over once on) is an outlined Button.
        style = value == null ? 'subtle' : value === 'inverted' ? 'outline' : value;
        paint();
      }),
    tint: (v: Value<string>) => m$tint(main, v),
    size: (v: Value<string | null | undefined>) =>
      bind(v, (value) => {
        m$size(main, sizeOf(value));
        e.classList.toggle('bl-chip-sm', value === 'sm');
      }),
    // A chip's own hue is a host's palette; the DOM's tones are the page's.
    hue: () => {},
    selected: (v: Value<boolean> = true) =>
      bind(v, (s) => {
        on = !!s;
        paint();
      }),
    toggle: (binding: readonly [Value<boolean>, (on: boolean) => unknown]) => {
      toggle = binding;
      main.setAttribute('role', 'checkbox');
      bind(binding[0], (v) => {
        on = !!v;
        paint();
      });
      main.addEventListener('click', () => {
        if (!(main as HTMLButtonElement).disabled) void binding[1](!on);
      });
    },
    // The chip's press is its Button's: the Button is the control a click lands in, and the nested-press rule (`inner-press.ts`) gives
    // a click inside a control to that control, so a press on the pill around it never ran (a profile's link pills opened nothing).
    onPress: (action: (() => unknown) | null | undefined) => {
      m$onPress(main, action);
    },
    onClose: (given: () => unknown) => {
      const action = callback(given) ?? (() => undefined);
      const close = m$shape(
        m$size(m$style(Button(glyph(GlyphMetaFbCross, 'xs')), 'plain'), 'compact'),
        'circle',
      );
      close.classList.add('bl-chip-close', 'bl-button-icon-only');
      nameWithWord(close, 'remove');
      close.addEventListener('click', (event) => {
        event.stopPropagation();
        void action();
      });
      e.appendChild(close);
    },
    disabled: (v: Value<boolean> = true) =>
      bind(v, (d) => {
        for (const b of e.querySelectorAll<HTMLButtonElement>(':scope > .bl-button'))
          b.disabled = !!d;
      }),
  });
}

// ---- EmptyState -----------------------------------------------------------------------------------

/**
 * `EmptyState("No messages").icon(.chat3).description("Say hello").action(Button("New"))`: a titled
 * explanation with a glyph, its content between the explanation and the actions. `.illustration` is a
 * view above the title in place of the glyph, `.caption` a view under the actions. The legacy kit's
 * geometry (`EMPTY_STATE_GEOMETRY`): centred in the room it is given, the mark, the text (the title
 * and the line under it as one block, closer together and capped in width), the content, the actions
 * and the caption one gap apart.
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
  const body = el('div', 'bl-empty-description');
  body.hidden = true;
  // The title and its line, one block (`gap: textGap`, `maxWidth`), hidden while both are.
  const text = el('div', 'bl-empty-text');
  text.hidden = true;
  const showText = () => {
    text.hidden = heading.hidden && body.hidden;
  };
  // `EmptyState("Title", Text("…"))`; a view first (`EmptyState(Text("…"))`) is content, not a title.
  if (title instanceof globalThis.Node || Array.isArray(title)) children.unshift(title as Child);
  else {
    bind(title as Value<string | null | undefined>, (t) => {
      heading.textContent = t ?? '';
      heading.hidden = t == null || t === '';
      showText();
    });
  }
  text.append(heading, body);
  const content = el('div', 'bl-empty-content');
  insert(content, children);
  const actions = el('div', 'bl-empty-actions');
  actions.hidden = true;
  const caption = el('div', 'bl-empty-caption');
  caption.hidden = true;
  e.append(media, text, content, actions, caption);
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
        showText();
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
 * `Avatar(source, { name: n, initials: i })`: a picture (an `https:`, `data:` or `blob:` address, a path or an app resource;
 * an id of an Oxy file needs the app's resolver, which the page has none), or with none the initials disc
 * of the name (tinted by it unless `.tint` says), else Bloom's person glyph in the muted disc: one rule on the web, Android and iOS. `.size` is a rung or a diameter,
 * `.shape` one of Bloom's silhouettes (`shapes.ts`, the circle by default), `.verified()` Bloom's tick at the corner and `.presence(…)` its dot.
 */
export function Avatar(
  source?: Value<string | null | undefined>,
  options?: Value<AvatarOptions | null | undefined>,
): BloomElement {
  const e: BloomElement = el('span', 'bl-avatar');
  e.setAttribute('role', 'img');
  const disc = el('span', 'bl-avatar-disc');
  e.appendChild(disc);
  // `.shape(name)`: the disc (its picture, its initials or its fill) cut to Bloom's silhouette (`shapes.ts`); the circle is its round corner.
  const setShape = (v: Value<string>) =>
    bind(v, (name) => {
      const outline = shapeOutline(name);
      e.classList.toggle('bl-avatar-shaped', outline !== null);
      applyShapeMask(disc, name);
    });
  let tint: string | null = null;
  // With no `.size`, the spec's default (Android's and iOS's rung).
  let diameter = tokens.avatarDefaultSize;
  // `.live()` and `.liveBadge(…)`: the live ring, and its LIVE pill unless the badge is off.
  let live = false;
  let liveBadge = true;
  let pill: HTMLElement | null = null;
  /**
   * Live-streaming, as Android's `AvatarLive` and SwiftUI's `Avatar` draw it: a ring in the error colour inside the disc's edge (`nodes.css`'s
   * `.bl-avatar-live`), 2 wide (1 on a disc of 16 or less), cut to its silhouette; past 16 across, the LIVE pill on the disc's foot, hanging
   * 5 below it, its word 10 (7 on a disc of 32 or less).
   */
  const showLive = () => {
    e.classList.toggle('bl-avatar-live', live);
    e.style.setProperty('--bl-avatar-ring', diameter > 16 ? '2px' : '1px');
    const badge = live && liveBadge && diameter > 16;
    if (!badge) {
      pill?.remove();
      pill = null;
      return;
    }
    if (!pill) {
      pill = el('span', 'bl-avatar-live-pill');
      const word = pill;
      // Its word follows the language, for as long as the binding that made it lives: when that binding runs again, the pill goes
      // and the run draws it anew.
      effect(() => {
        word.textContent = bloomWord('live');
      });
      onCleanup(() => {
        word.remove();
        if (pill === word) pill = null;
      });
      e.appendChild(pill);
    }
    pill.style.fontSize = diameter > 32 ? '10px' : '7px';
  };
  const draw = () => {
    const src = source === undefined ? '' : ($v(source) ?? '');
    const given = (options === undefined ? undefined : $v(options)) ?? {};
    const name = (given.name ?? '').trim();
    const initials = (given.initials ?? '').trim();
    const label = name || initials;
    if (label) e.setAttribute('aria-label', label);
    else e.removeAttribute('aria-label');
    const url = /^(https?:|data:|blob:|\/)/.test(src) ? src : packedPictureURL(src);
    if (url) {
      // A label, tint or size change must keep a decoded picture on screen.
      if (disc.firstElementChild?.getAttribute('src') === url) return;
      const img = doc().createElement('img');
      img.alt = '';
      // As `Image`'s: decoded off the main thread, loaded once it is near the viewport.
      img.decoding = 'async';
      img.loading = 'lazy';
      img.src = url;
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
    // Neither a picture nor a name: Bloom's person glyph in the muted disc, the same on Android and iOS. Its side is the disc's
    // (`nodes.css`'s `.bl-avatar-empty`), so `.size` needs no redraw for it.
    if (disc.classList.contains('bl-avatar-empty')) return;
    disc.className = 'bl-avatar-disc bl-avatar-empty';
    disc.style.fontSize = '';
    disc.replaceChildren(Icon(GlyphPerson));
  };
  // Read the source and label together, once per change. Size and tint
  // bindings must not subscribe their parent view to the photo.
  effect(draw);
  const size = (v: Value<string | number>) =>
    bind(v, (s) => {
      diameter =
        typeof s === 'number' ? s : (AVATAR_SIZES[s] ?? (Number(s) || tokens.avatarDefaultSize));
      e.style.setProperty('--bl-avatar', `${diameter}px`);
      if (disc.classList.contains('bl-avatar-initials'))
        disc.style.fontSize = initialsSize(diameter);
      if (live) showLive();
    });
  size(40);
  return own(e, {
    size,
    tint: (v: Value<string>) =>
      bind(v, (t) => {
        tint = t ?? null;
        if (disc.classList.contains('bl-avatar-initials')) untrack(draw);
      }),
    shape: setShape,
    cornerRadius: (v: Value<number>) =>
      bind(v, (r) => e.style.setProperty('--bl-avatar-radius', `${r}px`)),
    verified: (v: Value<boolean> = true) =>
      bind(v, (on) => {
        e.querySelector(':scope > .bl-avatar-verified')?.remove();
        if (!on) return;
        const badge = el('span', 'bl-avatar-verified');
        badge.appendChild(glyph(GlyphMetaVerified, 'xs'));
        e.appendChild(badge);
      }),
    presence: (v: Value<string | null | undefined>) =>
      bind(v, (state) => {
        e.querySelector(':scope > .bl-avatar-presence')?.remove();
        if (!state) return;
        const dot = el('span', `bl-avatar-presence bl-avatar-presence-${state}`);
        e.appendChild(dot);
      }),
    // A character's motion belongs to the agent's avatar; the page draws the still one.
    motion: () => {},
    live: (v: Value<boolean | null | undefined> = true) =>
      bind(v, (on) => {
        live = on === true;
        showLive();
      }),
    liveBadge: (v: Value<boolean> = true) =>
      bind(v, (on) => {
        liveBadge = on !== false;
        showLive();
      }),
  });
}

// ---- Shape ----------------------------------------------------------------------------------------

const SHAPE_SVG = 'http://www.w3.org/2000/svg';
/** The circle as a path in the named shapes' square, for the views that draw an outline (`Shape`). */
const CIRCLE_OUTLINE = {
  d: 'M50 0A50 50 0 1 1 50 100A50 50 0 1 1 50 0Z',
  viewBox: SHAPE_VIEW_BOX,
} as const;
let shapes = 0;

/**
 * `Shape(.heart)`: one of Bloom's silhouettes (`shapes.ts`), `.size` square (a space rung or a number,
 * 40 by default). `.fill(color)` paints it (the text's colour when nothing else is drawn), `.stroke(color,
 * width)` draws a border inside its outline (the outline's stroke at twice the width, clipped by the
 * outline), `.image(source, alt)` fills it with a picture cut to it. An inline `<svg>`: it is a picture,
 * never a box its content is clipped to.
 */
export function Shape(name: Value<string>): BloomElement {
  const e: BloomElement = el('span', 'bl-shape');
  const d = doc();
  const id = `bl-shape${++shapes}`;
  const svg = d.createElementNS(SHAPE_SVG, 'svg');
  svg.setAttribute('preserveAspectRatio', 'none');
  svg.setAttribute('aria-hidden', 'true');
  const clip = d.createElementNS(SHAPE_SVG, 'clipPath');
  clip.id = `${id}-clip`;
  const clipPath = d.createElementNS(SHAPE_SVG, 'path');
  clip.appendChild(clipPath);
  const fill = d.createElementNS(SHAPE_SVG, 'path');
  fill.setAttribute('fill', 'currentColor');
  const picture = d.createElementNS(SHAPE_SVG, 'image');
  picture.setAttribute('preserveAspectRatio', 'xMidYMid slice');
  picture.setAttribute('clip-path', `url(#${clip.id})`);
  const border = d.createElementNS(SHAPE_SVG, 'path');
  border.setAttribute('fill', 'none');
  border.setAttribute('clip-path', `url(#${clip.id})`);
  svg.append(clip, fill);
  e.appendChild(svg);
  let side = 40;
  let outline: { d: string; viewBox: number } = CIRCLE_OUTLINE;
  let strokeWidth = 0;
  let filled = false;
  const draw = () => {
    const vb = outline.viewBox;
    svg.setAttribute('viewBox', `0 0 ${vb} ${vb}`);
    svg.setAttribute('width', String(side));
    svg.setAttribute('height', String(side));
    for (const p of [clipPath, fill, border]) p.setAttribute('d', outline.d);
    picture.setAttribute('width', String(vb));
    picture.setAttribute('height', String(vb));
    border.setAttribute('stroke-width', String((2 * strokeWidth * vb) / side));
    // A picture or a border alone leaves the rest of the shape bare; a fill or nothing at all paints it.
    fill.style.display =
      filled || (picture.parentNode !== svg && border.parentNode !== svg) ? '' : 'none';
  };
  bind(name, (n) => {
    outline = shapeOutline(n) ?? CIRCLE_OUTLINE;
    draw();
  });
  return own(e, {
    size: (v: Value<string | number>) =>
      bind(v, (s) => {
        const px = typeof s === 'number' ? s : Number(tokens.space[s] ?? s);
        side = Number.isFinite(px) && px > 0 ? px : 40;
        draw();
      }),
    fill: (v: Value<string>) =>
      bind(v, (c) => {
        filled = !!c;
        fill.setAttribute('fill', c ? (color(c) ?? c) : 'currentColor');
        draw();
      }),
    stroke: (v: Value<string>, width?: Value<string | number>) => {
      bind(v, (c) => {
        border.setAttribute('stroke', c ? (color(c) ?? c) : 'currentColor');
        if (border.parentNode !== svg) svg.appendChild(border);
        if (strokeWidth === 0) strokeWidth = 1;
        draw();
      });
      if (width !== undefined)
        bind(width, (w) => {
          const px = typeof w === 'number' ? w : Number(tokens.borderWidth[w] ?? w);
          strokeWidth = Number.isFinite(px) && px >= 0 ? px : 1;
          draw();
        });
    },
    image: (source: Value<string | null | undefined>, alt?: Value<string | null | undefined>) => {
      bind(source, (src) => {
        if (src) {
          picture.setAttribute('href', src);
          if (picture.parentNode !== svg)
            svg.insertBefore(picture, border.parentNode === svg ? border : null);
        } else picture.remove();
        draw();
      });
      if (alt !== undefined)
        bind(alt, (a) => {
          if (a) {
            e.setAttribute('role', 'img');
            e.setAttribute('aria-label', a);
          } else {
            e.removeAttribute('role');
            e.removeAttribute('aria-label');
          }
        });
    },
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

export { AgentAvatar } from './agent-avatar';

// ---- Card -----------------------------------------------------------------------------------------

/**
 * `Card { … }`: a raised surface, its content a column (or a row with `.axis(.horizontal)`) stretched as a
 * React Native view's children are. `.style` is `solid` (raised), `outline` (a hairline), `subtle` or
 * `plain` (no fill); `.radius`, `.elevation`, `.outline` and `.clipped` override the style's defaults.
 */
export function Card(...children: Child[]): BloomElement {
  const e: BloomElement = el('div', 'bl-card bl-surface');
  insert(e, children);
  const setStyle = variant(e, 'bl-card-', 'solid');
  return own(e, {
    style: (v: Value<string>) =>
      bind(v, (style) => {
        setStyle(style);
        e.classList.toggle(
          'bl-surface',
          style !== 'plain' || e.classList.contains('bl-card-panel'),
        );
      }),
    radius: (v: Value<string | number>) =>
      bind(v, (r) => {
        const px = typeof r === 'number' ? r : (CARD_RADII[r] ?? (Number(r) || 20));
        e.style.setProperty('--bl-card-radius', `${px}px`);
      }),
    elevation: (v: Value<string>) => bind(v, (x) => (e.dataset.elevation = x ?? '')),
    outline: (v: Value<string>) => bind(v, (x) => (e.dataset.outline = x ?? '')),
    clipped: (v: Value<boolean> = true) =>
      bind(v, (c) => e.classList.toggle('bl-card-clipped', !!c)),
    // `.pinned()`: the card is a panel (the page's fill, 24 round, a gap to the window's edge: `nodes.css`'s `.bl-card-panel`, the one
    // frame Gemies' shell draws too) whose frame stays put behind its content while the page scrolls over it. `.pinned(false)` is the
    // same panel as a plain box (a bounded panel, which holds its own scroller).
    pinned: (v: Value<boolean> = true) =>
      bind(v, (on) => {
        e.classList.add('bl-card-panel', 'bl-surface');
        pinFrame(e, !!on);
      }),
    // `.sticky()`: held at its scroll container's edge. A panel (`.pinned()`) is held its gap from the window's edge, as its frame is (the sticky
    // offset is the border box's, which the card's margin does not move); any other card is held at the edge itself, as every view is.
    sticky: (v: Value<string | null | undefined> = 'top') =>
      bind(v, (edge) => {
        e.style.position = 'sticky';
        e.style.setProperty(
          edge ?? 'top',
          e.classList.contains('bl-card-panel') ? 'var(--bl-panel-gap)' : '0',
        );
      }),
    axis: (v: Value<string>) =>
      bind(v, (a) => e.classList.toggle('bl-card-row', a === 'horizontal')),
    // A card's tone is neutral; the others are not drawn (Kotlin reports them too).
    tint: () => {},
  });
}

/**
 * A card's parts (the kit's `CardHeader`, `CardBody`, `CardFooter`): columns inset 16 from the card's sides, the header 16 from its
 * top and 8 above what follows, the body 8 above and below, the footer 8 under what precedes and 16 from the bottom, its actions in
 * a row at the trailing end, 8 apart. Each stretches across the card as its content does.
 */
export function CardHeader(...children: Child[]): BloomElement {
  const e: BloomElement = el('div', 'bl-card-header');
  insert(e, children);
  return e;
}

export function CardBody(...children: Child[]): BloomElement {
  const e: BloomElement = el('div', 'bl-card-body');
  insert(e, children);
  return e;
}

export function CardFooter(...children: Child[]): BloomElement {
  const e: BloomElement = el('div', 'bl-card-footer');
  insert(e, children);
  return e;
}

/** A card's title (17 on 22, semibold, the card's ink) and its description (14 on 20, the muted ink); `.lines(n)` caps either. */
export function CardTitle(text: Child): BloomElement {
  const e: BloomElement = el('span', 'bl-card-title');
  insert(e, text);
  return e;
}

export function CardDescription(text: Child): BloomElement {
  const e: BloomElement = el('span', 'bl-card-description');
  insert(e, text);
  return e;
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
  return /[/:.]/.test(src) ? appAddress(src) : (packedPictureURL(src) ?? src);
}

// Only names in the bundle are pictures. An unresolved avatar ID stays an
// initials disc instead of turning into a request relative to the current URL.
function packedPictureURL(src: string): string | undefined {
  const packed = (globalThis as { __bloomApp?: { resources?: Record<string, string> } }).__bloomApp
    ?.resources;
  const file = packed?.[src];
  return typeof file === 'string' && file !== '' ? appAddress(file) : undefined;
}

/**
 * `Image(source, alt)`: a picture from an address, a `data:` URI or a path of the page; `alt` names it to
 * assistive technology (an empty one is decorative). `.contentFit` is `cover` (default), `contain`, `fill`,
 * `none` or `scaleDown`; `.onLoad { size in … }` hears the load with the picture's own size in pixels
 * (`{ width, height }`, the `<img>`'s `naturalWidth` and `naturalHeight`, again for each source it loads),
 * so a picture with no size of its own can be laid out at its own proportions (`.aspectRatio`); `.onError
 * { message in … }` hears that it did not. A picture that does not load shows Bloom's failed-media state in its box (`media-failure.ts`).
 */
export function Image(source: Value<string>, alt?: Value<string | null | undefined>): BloomElement {
  const e: BloomElement = el('div', 'bl-image');
  const img = doc().createElement('img');
  img.draggable = false;
  // Off the main thread, and only once it is near the viewport (before `src`, which starts the load): a feed's pictures below the
  // fold wait for the scroll instead of competing with the first screen's.
  img.decoding = 'async';
  img.loading = 'lazy';
  e.appendChild(img);
  // A picture that does not load is Bloom's failed-media state, never a blank box (`media-failure.ts`).
  followMediaFailure(e, img);
  bind(source, (src) => {
    const url = pictureURL(src);
    // Another address: the last one's failure is not this one's.
    setMediaFailed(e, false);
    // The picture the page preloads (the server's LCP hint) loads at once and first (`media-first-paint.ts`).
    loadPicture(img, url);
    img.src = url;
  });
  let loaded: ((size: { readonly width: number; readonly height: number }) => unknown) | undefined;
  img.addEventListener('load', () => {
    // A vector picture with no size of its own is 0 by 0: nothing to report.
    if (img.naturalWidth > 0 && img.naturalHeight > 0) {
      void loaded?.({ width: img.naturalWidth, height: img.naturalHeight });
    }
  });
  // Its name: the `<img>`'s alt, and the box an image role with that label, so a screen reader reads the picture once by its name.
  const name = (a: string | null | undefined) => {
    img.alt = a ?? '';
    if (a) e.setAttribute('role', 'img');
    else e.removeAttribute('role');
    if (a) e.setAttribute('aria-label', a);
    else e.removeAttribute('aria-label');
  };
  bind(alt as Value<string | null | undefined>, name);
  return own(e, {
    // `.label(text)` names it as `alt` does: an aria-label on its box alone, with no role, is not read (a generic element takes no
    // name), and its `<img>` stayed `alt=""`, decorative — a film's title logo, the page's heading, was a heading with no name.
    label: (v: Value<string | null | undefined>) => bind(v, name),
    contentFit: (v: Value<string>) =>
      bind(v, (fit) => {
        img.style.objectFit = fit === 'scaleDown' ? 'scale-down' : (fit ?? 'cover');
      }),
    crossFade: () => {},
    tint: (v: Value<string>) =>
      bind(v, (t) => e.style.setProperty('--bl-image-tint', t ? `var(--${t})` : '')),
    onLoad: (action: typeof loaded) => {
      loaded = callback(action);
    },
    onError: (given: (message: string) => unknown) => {
      const action = callback(given);
      img.addEventListener('error', () => void action?.('The image could not be loaded.'));
    },
  });
}

// ---- StatBar --------------------------------------------------------------------------------------

/** The share of `max` that `value` fills, 0 to 1: a non-finite value or a non-positive `max` is empty. */
function meterFraction(value: number, max: number): number {
  if (!Number.isFinite(value) || !Number.isFinite(max) || max <= 0) return 0;
  return Math.min(max, Math.max(0, value)) / max;
}

/** A role, a role at an opacity (`white/25`), or what CSS takes as written: the colours a bar's `.tint` and `.trackTint` take, as `.background`'s. */
const paint = color;

/** A thickness: a space token (`sm`), points (`6`, `"6"`), or a CSS length. */
function length(v: string | number | null | undefined): string | undefined {
  if (v == null) return undefined;
  if (typeof v === 'number') return `${v}px`;
  const rung = tokens.space[v];
  if (rung !== undefined) return typeof rung === 'number' ? `${rung}px` : rung;
  return /^\d+(\.\d+)?$/.test(v) ? `${v}px` : v;
}

/** The bar itself, Bloom's `Meter`: a capsule track with the fill over its leading share. */
function meter(): { track: HTMLElement; set: (fraction: number, label: string) => void } {
  const track = el('div', 'bl-meter');
  track.setAttribute('role', 'progressbar');
  track.setAttribute('aria-valuemin', '0');
  track.setAttribute('aria-valuemax', '100');
  const fill = el('div', 'bl-meter-fill');
  track.appendChild(fill);
  return {
    track,
    set(fraction, label) {
      const percent = Math.round(fraction * 100);
      fill.style.width = `${fraction * 100}%`;
      track.setAttribute('aria-valuenow', String(percent));
      track.setAttribute('aria-valuetext', `${percent}%`);
      track.setAttribute('aria-label', label);
    },
  };
}

/** The two values under a bar's ends: a `1fr 1fr` grid (a weight each), the second aligned to the end. */
function footer(): { row: HTMLElement; start: HTMLElement; end: HTMLElement } {
  const row = el('div', 'bl-statbar-foot');
  const start = el('span');
  const end = el('span');
  row.append(start, end);
  return { row, start, end };
}

/** What `StatBar`, `SplitBar`, `Meter` and `ProgressBar` share: their colours and thickness. */
function barOwn(e: BloomElement): Record<string, (...args: never[]) => void> {
  return {
    tint: (v: Value<string>) =>
      bind(v, (t) => e.style.setProperty('--bl-meter-fill', paint(t) ?? '')),
    trackTint: (v: Value<string>) =>
      bind(v, (t) => e.style.setProperty('--bl-meter-track', paint(t) ?? '')),
    thickness: (v: Value<string | number>) =>
      bind(v, (t) => e.style.setProperty('--bl-meter-h', length(t) ?? '')),
  };
}

/**
 * `StatBar("Storage", used, 100)`: a labelled bar, `label` over a capsule filled `value` of `max` (the accent
 * over a neutral rail: `.tint`, `.trackTint`), `.thickness` high. `.trailing` sits at the end of the label
 * row, `.rangeLabels(min, max)` under the ends of the range. A progressbar, named by its label.
 */
export function StatBar(
  label: Value<string>,
  value: Value<number>,
  max: Value<number>,
): BloomElement {
  const e: BloomElement = el('div', 'bl-statbar');
  const row = el('div', 'bl-statbar-row');
  const name = el('span', 'bl-statbar-label');
  const trailing = el('span', 'bl-statbar-trailing');
  trailing.hidden = true;
  row.append(name, trailing);
  const bar = meter();
  e.append(row, bar.track);
  let text = '';
  let now = 0;
  let top = 1;
  const draw = () => bar.set(meterFraction(now, top), text);
  bind(label, (l) => {
    text = String(l ?? '');
    name.textContent = text;
    draw();
  });
  bind(value, (v) => {
    now = v;
    draw();
  });
  bind(max, (m) => {
    top = m;
    draw();
  });
  return own(e, {
    ...barOwn(e),
    trailing: (...children: Child[]) => {
      trailing.hidden = false;
      insert(trailing, children);
    },
    rangeLabels: (min?: Value<string | undefined>, high?: Value<string | undefined>) => {
      const foot = footer();
      e.appendChild(foot.row);
      bind(min as Value<string | undefined>, (v) => {
        foot.start.textContent = v ?? '';
      });
      bind(high as Value<string | undefined>, (v) => {
        foot.end.textContent = v ?? '';
      });
    },
  });
}

/**
 * `SplitBar("Flow", 62, "In 620", "Out 380")`: a capsule split at `percent` (0 to 100), the leading side
 * `.tint`, the rest `.trackTint`, the whole percentage bold at the end of the label row, and the two values
 * under the ends.
 */
export function SplitBar(
  label: Value<string>,
  percent: Value<number>,
  leftValue: Value<string>,
  rightValue: Value<string>,
): BloomElement {
  const e: BloomElement = el('div', 'bl-statbar bl-splitbar');
  const row = el('div', 'bl-statbar-row');
  const name = el('span', 'bl-statbar-label');
  const share = el('span', 'bl-statbar-percent');
  row.append(name, share);
  const bar = meter();
  const foot = footer();
  const left = foot.start;
  const right = foot.end;
  e.append(row, bar.track, foot.row);
  let text = '';
  let now = 0;
  const draw = () => {
    const fraction = meterFraction(now, 100);
    share.textContent = `${Math.round(fraction * 100)}%`;
    bar.set(fraction, text);
  };
  bind(label, (l) => {
    text = String(l ?? '');
    name.textContent = text;
    draw();
  });
  bind(percent, (p) => {
    now = p;
    draw();
  });
  bind(leftValue, (v) => {
    left.textContent = String(v ?? '');
  });
  bind(rightValue, (v) => {
    right.textContent = String(v ?? '');
  });
  return own(e, barOwn(e));
}

/**
 * `Meter(value, total)`, `ProgressBar(value, total)`: the bar alone, `value` of `total` (1 by default), as wide as its room: the accent over
 * a neutral rail (`.tint`, `.trackTint`), `.thickness` high, a capsule unless `.barCorner` says. A progressbar a screen reader reads as a share
 * (`.valueText` says it otherwise); `.decorative()` takes the role away, for a bar inside a control that names itself (a video's progress).
 * `.segments(values, tints)` draws the fill as several shares of `total`, one after another from the leading end, each in its tint (a storage
 * bar's categories): flow, a row of boxes as wide as their shares, the track's corner rounding the whole bar.
 */
export function Meter(value: Value<number>, total?: Value<number>): BloomElement {
  const bar = meter();
  const e: BloomElement = bar.track;
  let now = 0;
  let top = 1;
  let reading: string | undefined;
  let silent = false;
  // `.onScrub`: the value a finger or a key previews while it moves the bar (null when none does), drawn instead of the bound one.
  let preview: number | null = null;
  let scrub: ((value: number) => unknown) | undefined;
  // `.segments(values, tints)`: the shares the fill is drawn as, each of `total` in its tint, one after another (none: one fill).
  let shares: readonly number[] | null = null;
  let roles: readonly (string | null | undefined)[] = [];
  const drawSegments = () => {
    for (const old of Array.from(e.querySelectorAll(':scope > .bl-meter-segment'))) old.remove();
    e.classList.toggle('bl-meter-segmented', shares !== null);
    if (shares === null) return;
    let reached = 0;
    shares.forEach((share, i) => {
      // Each share starts where the one before it ends, and none runs past the track's end.
      const start = Math.min(top, reached);
      reached += Number.isFinite(share) ? Math.max(0, share) : 0;
      const width = top > 0 && Number.isFinite(top) ? (Math.min(top, reached) - start) / top : 0;
      if (!(width > 0)) return;
      const part = el('div', 'bl-meter-segment');
      part.style.width = `${width * 100}%`;
      const tint = roles[i];
      if (tint) part.style.background = paint(tint) ?? '';
      e.appendChild(part);
    });
  };
  const draw = () => {
    bar.set(meterFraction(preview ?? now, top), '');
    drawSegments();
    e.removeAttribute('aria-label');
    if (reading !== undefined) e.setAttribute('aria-valuetext', reading);
    if (scrub) {
      e.setAttribute('role', 'slider');
      e.setAttribute('aria-valuemin', '0');
      e.setAttribute('aria-valuemax', String(top));
      e.setAttribute('aria-valuenow', String(Math.round(preview ?? now)));
      e.style.setProperty('--bl-scrub', String(meterFraction(preview ?? now, top)));
    } else if (silent) {
      for (const name of [
        'role',
        'aria-valuemin',
        'aria-valuemax',
        'aria-valuenow',
        'aria-valuetext',
      ])
        e.removeAttribute(name);
      e.setAttribute('aria-hidden', 'true');
    }
  };
  bind(value, (v) => {
    now = v;
    draw();
  });
  if (total !== undefined)
    bind(total, (t) => {
      top = t ?? 1;
      draw();
    });
  else draw();
  // `.timer(ms)`: the bar fills from empty to full over `ms` milliseconds at an even pace, a compositor animation of the fill's
  // scale (its value is not read); `.paused(true)` holds it where it is, and `.onComplete { }` runs once it is full. A length of 0
  // or less keeps it empty, waiting (a video whose length is not known yet). A new bar (a new `.id`) starts again from empty.
  const fill = e.firstElementChild as HTMLElement;
  let timed = 0;
  let held = false;
  let complete: (() => unknown) | undefined;
  let timing = false;
  const drawTimer = () => {
    if (!timing) {
      timing = true;
      e.classList.add('bl-meter-timed');
      fill.addEventListener('animationend', (event) => {
        if (event.animationName === 'bl-meter-timer') void complete?.();
      });
    }
    e.classList.toggle('bl-meter-waiting', timed <= 0);
    fill.style.animationDuration = timed > 0 ? `${timed}ms` : '';
    fill.style.animationPlayState = held || timed <= 0 ? 'paused' : 'running';
  };
  /**
   * `.onScrub { value in … }`: the bar is a control (Clips' progress, TikTok's): a touch or a press anywhere on it (or a little above or
   * below, its hit area) grows it and shows its knob, a drag moves the value under the finger, and on release `action` is given the value
   * where it came to rest; the arrow keys move it a twentieth of its length (five units at most). It grows on the compositor, so nothing
   * around it moves, and a press on it never reaches what is under it (the reel's tap).
   */
  const scrubbable = () => {
    e.classList.add('bl-meter-scrub');
    e.tabIndex = 0;
    e.removeAttribute('aria-hidden');
    const knob = el('div', 'bl-meter-knob');
    knob.setAttribute('aria-hidden', 'true');
    e.appendChild(knob);
    const at = (x: number) => {
      const r = e.getBoundingClientRect();
      const f = r.width > 0 ? Math.min(1, Math.max(0, (x - r.left) / r.width)) : 0;
      return (getComputedStyle(e).direction === 'rtl' ? 1 - f : f) * top;
    };
    const commit = (value: number) => {
      preview = null;
      e.removeAttribute('data-scrubbing');
      now = value;
      draw();
      void scrub?.(value);
    };
    e.addEventListener('pointerdown', (event) => {
      if (!(top > 0)) return;
      event.stopPropagation();
      event.preventDefault();
      e.setPointerCapture?.(event.pointerId);
      e.setAttribute('data-scrubbing', '');
      preview = at(event.clientX);
      draw();
    });
    e.addEventListener('pointermove', (event) => {
      if (preview === null) return;
      preview = at(event.clientX);
      draw();
    });
    e.addEventListener('pointerup', (event) => {
      if (preview === null) return;
      event.stopPropagation();
      commit(preview);
    });
    e.addEventListener('pointercancel', () => {
      preview = null;
      e.removeAttribute('data-scrubbing');
      draw();
    });
    e.addEventListener('click', (event) => event.stopPropagation());
    e.addEventListener('keydown', (event) => {
      const step = Math.min(5, top / 20);
      const forward = event.key === 'ArrowRight' || event.key === 'ArrowUp';
      const back = event.key === 'ArrowLeft' || event.key === 'ArrowDown';
      if ((!forward && !back) || !(top > 0)) return;
      event.preventDefault();
      commit(Math.min(top, Math.max(0, now + (forward ? step : -step))));
    });
  };
  return own(e, {
    ...barOwn(e),
    onScrub: (action: ((value: number) => unknown) | null | undefined) => {
      const first = !scrub && !!action;
      scrub = action ?? undefined;
      if (first) scrubbable();
      draw();
    },
    timer: (v: Value<number>) =>
      bind(v, (ms) => {
        timed = typeof ms === 'number' && Number.isFinite(ms) ? ms : 0;
        drawTimer();
      }),
    paused: (v: Value<boolean>) =>
      bind(v, (on) => {
        held = !!on;
        if (timing) drawTimer();
      }),
    onComplete: (action: () => unknown) => {
      complete = action;
    },
    valueText: (v: Value<string>) =>
      bind(v, (t) => {
        reading = t;
        draw();
      }),
    decorative: () => {
      silent = true;
      draw();
    },
    barCorner: (v: Value<string>) =>
      bind(v, (corner) => {
        const radius = tokens.corner[corner];
        e.style.borderRadius =
          radius === undefined ? '' : typeof radius === 'number' ? `${radius}px` : String(radius);
      }),
    fillDuration: (v: Value<string>) =>
      bind(v, (name) => {
        const fill = e.firstElementChild as HTMLElement | null;
        const ms = name ? tokens.duration[name] : undefined;
        if (fill) fill.style.transition = ms === undefined ? '' : `width ${ms}ms linear`;
      }),
    indeterminate: () => {},
    reveal: () => {},
    revealMotion: () => {},
    segments: (
      values: Value<readonly number[] | null | undefined>,
      tints: Value<readonly (string | null | undefined)[] | null | undefined>,
    ) => {
      bind(values, (v) => {
        shares = v ?? null;
        draw();
      });
      bind(tints, (t) => {
        roles = t ?? [];
        draw();
      });
    },
  });
}

export const ProgressBar = Meter;

/**
 * `MeterRing(value, max)`, `ProgressRing(value, max)`: Bloom's `MeterRing`, the share as an arc of a circle (`stat-bar/MeterRing.tsx`):
 * `.size` across (56 by default), `.thickness` its stroke (5), the accent's arc from the top, clockwise, round capped (`.cap(.butt)`
 * square), over the neutral ring (`.tint`, `.trackTint`), on `.backdrop` when it has one. A progressbar a screen reader reads as a share
 * (`.valueText` says it otherwise, `.label` names it); `.decorative()` takes the role away.
 */
export function MeterRing(value: Value<number>, total?: Value<number>): BloomElement {
  const e: BloomElement = el('div', 'bl-meter-ring');
  e.setAttribute('role', 'progressbar');
  e.setAttribute('aria-valuemin', '0');
  e.setAttribute('aria-valuemax', '100');
  const svg = doc().createElementNS(SVG_NS, 'svg');
  svg.setAttribute('aria-hidden', 'true');
  const track = doc().createElementNS(SVG_NS, 'circle');
  track.setAttribute('class', 'bl-meter-ring-track');
  const arc = doc().createElementNS(SVG_NS, 'circle');
  arc.setAttribute('class', 'bl-meter-ring-arc');
  svg.append(track, arc);
  e.appendChild(svg);
  let now = 0;
  let top = 1;
  let size = 56;
  let stroke = 5;
  let reading: string | undefined;
  let silent = false;
  const draw = () => {
    const radius = Math.max(0, (size - stroke) / 2);
    const circumference = 2 * Math.PI * radius;
    const fraction = meterFraction(now, top);
    e.style.width = `${size}px`;
    e.style.height = `${size}px`;
    svg.setAttribute('width', String(size));
    svg.setAttribute('height', String(size));
    svg.setAttribute('viewBox', `0 0 ${size} ${size}`);
    for (const c of [track, arc]) {
      c.setAttribute('cx', String(size / 2));
      c.setAttribute('cy', String(size / 2));
      c.setAttribute('r', String(radius));
      c.setAttribute('stroke-width', String(stroke));
    }
    arc.setAttribute('stroke-dasharray', `${circumference} ${circumference}`);
    arc.setAttribute('stroke-dashoffset', String(circumference * (1 - fraction)));
    const percent = Math.round(fraction * 100);
    if (silent) {
      for (const name of [
        'role',
        'aria-valuemin',
        'aria-valuemax',
        'aria-valuenow',
        'aria-valuetext',
      ])
        e.removeAttribute(name);
      e.setAttribute('aria-hidden', 'true');
      return;
    }
    e.setAttribute('aria-valuenow', String(percent));
    e.setAttribute('aria-valuetext', reading ?? `${percent}%`);
  };
  const measure = (v: string | number | null | undefined, fallback: number): number => {
    const css = length(v);
    const n = css === undefined ? NaN : Number.parseFloat(css);
    return Number.isFinite(n) ? n : fallback;
  };
  bind(value, (v) => {
    now = v;
    draw();
  });
  if (total !== undefined)
    bind(total, (t) => {
      top = t ?? 1;
      draw();
    });
  else draw();
  return own(e, {
    size: (v: Value<string | number>) =>
      bind(v, (t) => {
        size = measure(t, 56);
        draw();
      }),
    thickness: (v: Value<string | number>) =>
      bind(v, (t) => {
        stroke = measure(t, 5);
        draw();
      }),
    tint: (v: Value<string>) =>
      bind(v, (t) => e.style.setProperty('--bl-meter-fill', paint(t) ?? '')),
    trackTint: (v: Value<string>) =>
      bind(v, (t) => e.style.setProperty('--bl-meter-track', paint(t) ?? '')),
    backdrop: (v: Value<string>) =>
      bind(v, (t) => {
        e.style.backgroundColor = paint(t) ?? '';
        e.style.borderRadius = t ? '50%' : '';
      }),
    cap: (v: Value<string>) =>
      bind(v, (t) => arc.setAttribute('stroke-linecap', t === 'butt' ? 'butt' : 'round')),
    valueText: (v: Value<string>) =>
      bind(v, (t) => {
        reading = t;
        draw();
      }),
    decorative: () => {
      silent = true;
      draw();
    },
    fillDuration: (v: Value<string>) =>
      bind(v, (name) => {
        const ms = name ? tokens.duration[name] : undefined;
        arc.style.transition = ms === undefined ? '' : `stroke-dashoffset ${ms}ms linear`;
      }),
    indeterminate: () => {},
    progress: () => {},
    onStop: () => {},
    content: () => {},
  });
}

export const ProgressRing = MeterRing;

// ---- ProgressOutline ------------------------------------------------------------------------------

/**
 * The outline `ProgressOutline` strokes in a `width` × `height` box: a rounded rectangle `inset` in from its edges, its corners
 * `radius` round, from the top centre clockwise (the kit's drop zone's progress outline). Pure, for the DOM and its tests.
 */
export function progressOutlinePath(
  width: number,
  height: number,
  inset: number,
  radius: number,
): string {
  const x0 = inset;
  const y0 = inset;
  const x1 = Math.max(x0, width - inset);
  const y1 = Math.max(y0, height - inset);
  const r = Math.max(0, Math.min(radius, (x1 - x0) / 2, (y1 - y0) / 2));
  const arc = (x: number, y: number) => `A ${r} ${r} 0 0 1 ${x} ${y}`;
  return [
    `M ${width / 2} ${y0}`,
    `H ${x1 - r}`,
    arc(x1, y0 + r),
    `V ${y1 - r}`,
    arc(x1 - r, y1),
    `H ${x0 + r}`,
    arc(x0, y1 - r),
    `V ${y0 + r}`,
    arc(x0 + r, y0),
    'Z',
  ].join(' ');
}

/**
 * `ProgressOutline(value, total)`: a task's progress as a stroke round the outline of the box it covers (the kit's drop zone's upload
 * outline), drawn over the box with `.overlay(ProgressOutline(progress, 100))`. As big as its room: the line runs `.thickness` wide (2 by
 * default) inside its edges, its corners `.cornerRadius` round (16, the box's; the line's own is that less half its width), from the top
 * centre clockwise, round capped, in `.tint` (the primary); at the whole total it closes. Its growth eases over 200 ms, linear. Decorative:
 * the box it outlines says the value in words.
 */
export function ProgressOutline(value: Value<number>, total?: Value<number>): BloomElement {
  const e: BloomElement = el('div', 'bl-progress-outline');
  e.setAttribute('aria-hidden', 'true');
  const svg = doc().createElementNS(SVG_NS, 'svg');
  const line = doc().createElementNS(SVG_NS, 'path');
  line.setAttribute('class', 'bl-progress-outline-line');
  // The outline's length is 100 whatever its size, so the share is the dash's length.
  line.setAttribute('pathLength', '100');
  svg.appendChild(line);
  e.appendChild(svg);
  let now = 0;
  let top = 1;
  let stroke = 2;
  let corner = 16;
  let width = 0;
  let height = 0;
  const trace = () => {
    svg.setAttribute('viewBox', `0 0 ${width} ${height}`);
    line.setAttribute('d', progressOutlinePath(width, height, stroke / 2, corner - stroke / 2));
  };
  const draw = () => {
    const fraction = meterFraction(now, top);
    line.setAttribute('stroke-width', String(stroke));
    // The whole total a little more than the outline, so the round caps meet; nothing at none.
    line.setAttribute('stroke-dasharray', `${fraction >= 1 ? 102 : fraction * 100} 200`);
    line.style.visibility = fraction > 0 ? '' : 'hidden';
    trace();
  };
  // Its size is read before it is painted (a resize observation runs between layout and paint), so its first frame is drawn round it.
  if (typeof ResizeObserver === 'function')
    new ResizeObserver(([entry]) => {
      const box = entry?.contentRect;
      if (!box || (box.width === width && box.height === height)) return;
      width = box.width;
      height = box.height;
      trace();
    }).observe(e);
  bind(value, (v) => {
    now = v;
    draw();
  });
  if (total !== undefined)
    bind(total, (t) => {
      top = t ?? 1;
      draw();
    });
  else draw();
  return own(e, {
    tint: (v: Value<string>) =>
      bind(v, (t) => e.style.setProperty('--bl-progress-outline', paint(t) ?? '')),
    thickness: (v: Value<string | number>) =>
      bind(v, (t) => {
        const n = Number.parseFloat(length(t) ?? '');
        stroke = Number.isFinite(n) ? n : 2;
        draw();
      }),
    cornerRadius: (v: Value<string | number>) =>
      bind(v, (t) => {
        // `infinite` is the scale's `full`, a capsule.
        const rung = typeof t === 'number' ? t : tokens.corner[t === 'infinite' ? 'full' : t];
        corner = typeof rung === 'number' ? rung : Number.parseFloat(String(t)) || 16;
        draw();
      }),
  });
}

// ---- Sparkline ------------------------------------------------------------------------------------

type Pt = { x: number; y: number };

/** A sparkline's values as fractions of their own span (0 the lowest, 1 the highest; a flat series on the middle line). */
export function sparklineFractions(data: readonly number[]): number[] {
  if (data.length < 2) return [];
  const min = Math.min(...data);
  const span = Math.max(...data) - min;
  return data.map((v) => (span === 0 ? 0.5 : (v - min) / span));
}

const r3 = (n: number): number => Math.round(n * 1000) / 1000;

/** The SVG path of a monotone cubic through `points` (Fritsch-Carlson), or straight segments: a sparkline's, and a chart plot's lines. */
export function linePath(points: readonly Pt[], curved: boolean): string {
  const n = points.length;
  if (n === 0) return '';
  const first = points[0]!;
  let d = `M${r3(first.x)},${r3(first.y)}`;
  if (!curved || n === 2) {
    for (let i = 1; i < n; i++) d += `L${r3(points[i]!.x)},${r3(points[i]!.y)}`;
    return d;
  }
  const t = monotoneTangents(
    points.map((p) => p.x),
    points.map((p) => p.y),
  );
  for (let i = 1; i < n; i++) {
    const a = points[i - 1]!;
    const b = points[i]!;
    const dx = (b.x - a.x) / 3;
    d += `C${r3(a.x + dx)},${r3(a.y + dx * t[i - 1]!)},${r3(b.x - dx)},${r3(b.y - dx * t[i]!)},${r3(b.x)},${r3(b.y)}`;
  }
  return d;
}

let sparklines = 0;

type SparklineOptions = {
  width?: string | number;
  height?: string | number;
  accessibilityLabel?: string;
};

/**
 * `Sparkline(series, { width: 50, height: 24 })`: a tiny axis-less trend line scaled to its own minimum and
 * maximum (72 by 28 by default), `.tint` its tone (`accent`, `positive`, `negative` or `neutral`), `.shape`
 * `curved` or `sharp`, `.filled(false)` without the soft fill under it. Decorative unless
 * `accessibilityLabel` names it as an image. It moves as a chart plot does (`plot-motion.ts`): drawn in from its leading edge
 * the first time it has data, morphed from the line it shows when the data changes, neither under reduced motion; each frame
 * sets its paths' `d`. The SVG is built once; a change of data, size or shape is drawn once per turn (coalesced), and a tone
 * is a CSS colour. `.activeIndex($index)` makes it scrub (opt in): the point under the pointer, a finger's while it is drawn
 * across, the arrow keys when it is focused.
 */
export function Sparkline(
  data: Value<readonly number[]>,
  options?: Value<SparklineOptions | undefined>,
): BloomElement {
  const e: BloomElement = el('span', 'bl-sparkline');
  const id = `bl-spark${sparklines++}`;
  let series: readonly number[] = [];
  let width = 72;
  let height = 28;
  let curved = true;
  let filled = true;
  let scheduled = false;
  const strokeWidth = 1.5;
  const inset = strokeWidth + 1;
  const px = (v: string | number | undefined, fallback: number): number => {
    const css = length(v);
    return css !== undefined && css.endsWith('px') ? Number.parseFloat(css) || fallback : fallback;
  };
  const svg = doc().createElementNS(SVG_NS, 'svg');
  svg.setAttribute('aria-hidden', 'true');
  const area = doc().createElementNS(SVG_NS, 'path');
  area.setAttribute('fill', `url(#${id}-fill)`);
  area.setAttribute('stroke', 'none');
  const path = doc().createElementNS(SVG_NS, 'path');
  path.setAttribute('fill', 'none');
  path.setAttribute('stroke', 'currentColor');
  path.setAttribute('stroke-width', String(strokeWidth));
  path.setAttribute('stroke-linecap', 'round');
  path.setAttribute('stroke-linejoin', 'round');
  const defs = doc().createElementNS(SVG_NS, 'defs');
  const gradient = doc().createElementNS(SVG_NS, 'linearGradient');
  gradient.setAttribute('id', `${id}-fill`);
  gradient.setAttribute('x1', '0');
  gradient.setAttribute('y1', '0');
  gradient.setAttribute('x2', '0');
  gradient.setAttribute('y2', '1');
  for (const [offset, opacity] of [
    ['0', '0.24'],
    ['1', '0'],
  ] as const) {
    const stop = doc().createElementNS(SVG_NS, 'stop');
    stop.setAttribute('offset', offset);
    stop.setAttribute('stop-color', 'currentColor');
    stop.setAttribute('stop-opacity', opacity);
    gradient.appendChild(stop);
  }
  // The draw-in: the line and its fill shown up to `reveal` of the width.
  const clip = doc().createElementNS(SVG_NS, 'clipPath');
  clip.setAttribute('id', `${id}-reveal`);
  const reveal = doc().createElementNS(SVG_NS, 'rect');
  clip.appendChild(reveal);
  defs.append(gradient, clip);
  const line = doc().createElementNS(SVG_NS, 'g');
  line.append(area, path);
  // `.activeIndex($index)`: the point the pointer is over (a finger's while it scrubs), a hairline down to the floor and a dot on it.
  const cursor = doc().createElementNS(SVG_NS, 'line');
  cursor.setAttribute('stroke', 'currentColor');
  cursor.setAttribute('stroke-opacity', '0.35');
  cursor.setAttribute('stroke-width', '1');
  const dot = doc().createElementNS(SVG_NS, 'circle');
  dot.setAttribute('r', '3.5');
  dot.setAttribute('fill', 'currentColor');
  dot.setAttribute('stroke', 'var(--background)');
  dot.setAttribute('stroke-width', '1.5');
  svg.append(defs, line, cursor, dot);
  let count = 0;
  let active: number | null = null;
  const motion = new PlotMotion(() => paint());
  const xAt = (f: number) => inset + Math.max(0, width - inset * 2) * f;
  const yAt = (f: number) => inset + Math.max(0, height - inset * 2) * (1 - f);
  const mark = () => {
    const shown = motion.shown[0];
    const at =
      active !== null && shown && active >= 0 && active < count
        ? (() => {
            const x = count <= 1 ? 0.5 : active / (count - 1);
            return { x: xAt(x), y: yAt(seriesAt(shown, x, curved)) };
          })()
        : undefined;
    for (const part of [cursor, dot]) (part as SVGElement).style.display = at ? '' : 'none';
    if (!at) return;
    cursor.setAttribute('x1', String(r3(at.x)));
    cursor.setAttribute('x2', String(r3(at.x)));
    cursor.setAttribute('y1', '0');
    cursor.setAttribute('y2', String(height));
    dot.setAttribute('cx', String(r3(at.x)));
    dot.setAttribute('cy', String(r3(at.y)));
  };
  /** One frame: the line where the motion has it, revealed as far as it has. */
  const paint = () => {
    const shown = motion.shown[0];
    if (!shown || shown.xs.length < 2) return;
    const points = shown.xs.map((x, i) => ({ x: xAt(x), y: yAt(shown.ys[i]!) }));
    const d = linePath(points, curved);
    path.setAttribute('d', d);
    const last = points[points.length - 1]!;
    area.setAttribute('d', `${d}L${r3(last.x)},${height}L${r3(points[0]!.x)},${height}Z`);
    area.style.display = filled ? '' : 'none';
    if (motion.reveal < 1) {
      reveal.setAttribute('x', '-2');
      reveal.setAttribute('y', '-2');
      reveal.setAttribute('width', String(r3(2 + motion.reveal * width)));
      reveal.setAttribute('height', String(height + 4));
      line.setAttribute('clip-path', `url(#${id}-reveal)`);
    } else {
      line.removeAttribute('clip-path');
    }
    mark();
  };
  const draw = () => {
    scheduled = false;
    e.style.width = `${width}px`;
    e.style.height = `${height}px`;
    const fractions = sparklineFractions(series);
    count = fractions.length;
    motion.set(count < 2 ? [] : [plotSeries(fractions)], curved);
    if (count < 2) {
      svg.remove();
      mark();
      return;
    }
    svg.setAttribute('width', String(width));
    svg.setAttribute('height', String(height));
    svg.setAttribute('viewBox', `0 0 ${width} ${height}`);
    paint();
    if (svg.parentNode !== e) e.appendChild(svg);
  };
  // Data, options, shape and fill are bound one by one at build time: one draw for all of them.
  const schedule = () => {
    if (scheduled) return;
    scheduled = true;
    queueMicrotask(draw);
  };
  e.setAttribute('aria-hidden', 'true');
  bind(data, (d) => {
    series = d ?? [];
    schedule();
  });
  bind(options as Value<SparklineOptions | undefined>, (o) => {
    width = px(o?.width, 72);
    height = px(o?.height, 28);
    if (o?.accessibilityLabel) {
      if (e.getAttribute('role') !== 'slider') e.setAttribute('role', 'img');
      e.setAttribute('aria-label', o.accessibilityLabel);
      e.removeAttribute('aria-hidden');
    }
    schedule();
  });
  return own(e, {
    // The tone is a variable the stylesheet's colour reads; `.foreground(…)` is the colour itself, inline, so it wins
    // over any tone whatever the order of the chain.
    tint: (v: Value<string>) =>
      bind(v, (t) => {
        e.style.setProperty('--bl-spark-tone', PLOT_TONES[t ?? 'accent'] ?? PLOT_TONES.accent!);
      }),
    shape: (v: Value<string>) =>
      bind(v, (s) => {
        curved = s !== 'sharp';
        schedule();
      }),
    filled: (v: Value<boolean> = true) =>
      bind(v, (f) => {
        filled = !!f;
        schedule();
      }),
    activeIndex: (
      binding: readonly [Value<number | null | undefined>, (index: number | null) => unknown],
    ) => {
      // A scrubbed sparkline is a slider to assistive tech, focusable, its point the value.
      e.removeAttribute('aria-hidden');
      const announce = () => plotSliderState(e, count, active, undefined);
      bind(binding[0], (v) => {
        active = typeof v === 'number' && Number.isInteger(v) ? v : null;
        mark();
        announce();
      });
      const choose = (index: number | null) => {
        if (index !== active) void binding[1](index);
      };
      plotScrub(e, {
        count: () => count,
        current: () => active,
        choose,
        // The point nearest the pointer across, in the line's own box (the SVG may be drawn at another size than its view box).
        pick: (event) => {
          if (count < 2) return null;
          const box = svg.getBoundingClientRect();
          if (box.width <= 0) return null;
          const x = ((event.clientX - box.left) * width) / box.width;
          return chartNearestIndex(x, count, inset, width - inset);
        },
      });
    },
  });
}

// ---- CappedChipRow --------------------------------------------------------------------------------

/** True when `widths`, wrapped greedily, stay within `maxLines` (`wrap-layout.ts`). */
function fitsWithinLines(
  widths: readonly number[],
  available: number,
  gap: number,
  maxLines: number,
): boolean {
  let lines = 1;
  let cursor = 0;
  for (const width of widths) {
    if (cursor === 0) {
      cursor = width;
    } else if (cursor + gap + width <= available) {
      cursor += gap + width;
    } else {
      lines += 1;
      if (lines > maxLines) return false;
      cursor = width;
    }
  }
  return true;
}

/** How many leading pills to show: all when they fit, else the most that fit with the "+N" pill after them. */
function visibleChipCount(
  widths: readonly number[],
  moreWidth: number,
  available: number,
  gap: number,
  maxLines: number,
): number {
  if (fitsWithinLines(widths, available, gap, maxLines)) return widths.length;
  for (let count = widths.length - 1; count >= 0; count -= 1) {
    if (fitsWithinLines([...widths.slice(0, count), moreWidth], available, gap, maxLines))
      return count;
  }
  return 0;
}

/**
 * `CappedChipRow { Chip(…) … }`: a wrapping row of pills that holds to `.lines` (two by default), a trailing "+N"
 * pill for what does not fit; pressing it shows the rest, for good. `.spacing` is the gap across and down. The
 * row measures its pills as the browser lays them out and hides the ones past the fit (`hidden`: no room, no
 * reading), the same arithmetic as React's `CappedChipRow`; it runs again when the row resizes or its pills change.
 */
export function CappedChipRow(...chips: Child[]): BloomElement {
  const e: BloomElement = el('div', 'bl-capped');
  e.setAttribute('role', 'group');
  // The "+N" pill is a compact subtle Button, as the chips are.
  const moreText = el('span', 'bl-text');
  const more = m$shape(m$size(m$style(Button(moreText), 'subtle'), 'compact'), 'pill');
  more.classList.add('bl-capped-more');
  more.hidden = true;
  e.appendChild(more);
  insert(e, chips, more);
  let maxLines = 2;
  let expanded = false;
  let scheduled = false;
  let fitWidth = -1;
  let fitCount = -1;
  let fitLines = -1;
  const pills = () =>
    Array.from(e.children).filter((c): c is HTMLElement => c !== more && c instanceof HTMLElement);
  /** One fit for one width, one set of pills and one cap: it reads each width once and writes `hidden`. */
  const fit = () => {
    scheduled = false;
    const items = pills();
    const available = e.clientWidth;
    if (available === fitWidth && items.length === fitCount && maxLines === fitLines) return;
    fitWidth = available;
    fitCount = items.length;
    fitLines = maxLines;
    for (const item of items) item.hidden = false;
    more.hidden = true;
    if (expanded || items.length === 0 || available <= 0) return;
    const gap = Number.parseFloat(getComputedStyle(e).columnGap) || 8;
    moreText.textContent = `+${items.length}`;
    more.hidden = false;
    const moreWidth = more.getBoundingClientRect().width;
    const widths = items.map((item) => item.getBoundingClientRect().width);
    const visible = visibleChipCount(widths, moreWidth, available, gap, maxLines);
    const hidden = items.length - visible;
    items.forEach((item, i) => {
      item.hidden = i >= visible;
    });
    more.hidden = hidden <= 0;
    moreText.textContent = `+${hidden}`;
    more.setAttribute('aria-label', bloomWord('showCountMore', { count: hidden }));
  };
  const schedule = () => {
    if (scheduled) return;
    scheduled = true;
    queueMicrotask(fit);
  };
  more.addEventListener('click', () => {
    expanded = true;
    fitCount = -1;
    fit();
  });
  const watch = globalThis.ResizeObserver;
  if (watch) new watch(schedule).observe(e);
  const mutations = globalThis.MutationObserver;
  if (mutations) new mutations(schedule).observe(e, { childList: true });
  schedule();
  return own(e, {
    lines: (v: Value<number>) =>
      bind(v, (n) => {
        maxLines = Math.max(1, Number(n) || 2);
        schedule();
      }),
  });
}

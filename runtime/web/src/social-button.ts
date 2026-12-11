// `SocialButton("oxy")`: a provider's sign-in button (Bloom's `SocialButton`): the provider's mark and "Continue with Oxy", a button
// of the app's `Button` underneath, so it presses, focuses, disables and sizes as every button does.
//
//   style     `colorful` (the default): filled with the provider's colour, its mark in white on it; a provider with none
//             (Google, Oxy) is the theme's accent button. `black`: the same in near-black. `white`: the outlined neutral
//             button with the provider's full-colour mark (a one-colour mark in the provider's colour where it has none).
//   size      `md` 300 wide, the mark 18, 12 at each side; `sm` 250, 16 and 10. The button's height is its size's (44 under a finger).
//   intent    the label's verb: "Continue with X" (the default), "Sign in with X", "Sign up with X"; a title of its own replaces it.
//   iconOnly  a circle with the mark alone, the label its name. fullWidth: as wide as its container.
//   link      every view's `.link(href)`: an anchor around it (an OAuth start is a navigation).
//
// Oxy's mark is two-tone: the mark in the glyph's colour, its letters in the button's fill (white on the outlined one). It ships with the
// button; every other provider's mark is `social-marks.ts`, loaded the first time a button draws one, its square held empty until then.

import { bind, el } from './core';
import { Button, own, type BloomElement } from './nodes';
import type { Value } from './reactive';
import { oxyMark, socialProviders } from './social-brands';
import type { SocialColorLogo } from './social-marks';

type Marks = typeof import('./social-marks');

/** The other providers' marks, once loaded: one load for every button of the page. */
let marks: Marks | undefined;
let loading: Promise<Marks> | undefined;
const loadMarks = (): Promise<Marks> =>
  (loading ??= import('./social-marks').then((module) => (marks = module)));

const SVG = 'http://www.w3.org/2000/svg';

/** Each size's width, height (an icon-only button's width too), side padding and mark (`md` and `sm`). */
const GEOMETRY = {
  md: { width: 300, height: 36, padding: 12, glyph: 18 },
  sm: { width: 250, height: 32, padding: 10, glyph: 16 },
} as const;

/** The marks drawn in the text colour on a dark page (black marks that would vanish on it). */
const INVERTED_ON_DARK = new Set(['apple', 'github', 'x']);

/** The label's phrase for each intent, given the provider's name. */
const continueWith = (b: string) => `Continue with ${b}`;
const PHRASES: Record<string, (brand: string) => string> = {
  continue: continueWith,
  signIn: (b) => `Sign in with ${b}`,
  signUp: (b) => `Sign up with ${b}`,
};

let ids = 0;

function svg(viewBox: string, size: number): SVGSVGElement {
  const out = document.createElementNS(SVG, 'svg');
  out.setAttribute('viewBox', viewBox);
  out.setAttribute('width', String(size));
  out.setAttribute('height', String(size));
  out.setAttribute('aria-hidden', 'true');
  return out;
}

function path(d: string, fill: string): SVGPathElement {
  const out = document.createElementNS(SVG, 'path');
  out.setAttribute('d', d);
  out.setAttribute('fill', fill);
  return out;
}

/** Oxy's two-tone mark: the mark in `color`, its letters in `letters`. */
function oxy(size: number, color: string, letters: string): SVGSVGElement {
  const out = svg(oxyMark.viewBox, size);
  const clip = `bl-oxy-mark-${++ids}`;
  const defs = document.createElementNS(SVG, 'defs');
  const clipPath = document.createElementNS(SVG, 'clipPath');
  clipPath.id = clip;
  clipPath.appendChild(path('M0 0h1427v1151H0z', '#000'));
  defs.appendChild(clipPath);
  out.appendChild(defs);
  out.appendChild(path(oxyMark.outer, color));
  const group = document.createElementNS(SVG, 'g');
  group.setAttribute('clip-path', `url(#${clip})`);
  group.setAttribute('transform', 'translate(465 188)');
  group.appendChild(path(oxyMark.inner, color));
  group.appendChild(path(oxyMark.letters, letters));
  out.appendChild(group);
  return out;
}

/** A provider's full-colour mark; its gradients' ids made the instance's own, so two buttons never read each other's. */
function colorLogo(logo: SocialColorLogo, size: number, inverted: boolean): SVGSVGElement {
  const out = svg(logo.viewBox, size);
  const prefix = `bl-social-${++ids}-`;
  const fill = (value: string) =>
    value.startsWith('url(#') ? `url(#${prefix}${value.slice(5)}` : value;
  if (logo.gradients.length > 0) {
    const defs = document.createElementNS(SVG, 'defs');
    for (const g of logo.gradients) {
      const gradient = document.createElementNS(SVG, 'linearGradient');
      gradient.id = `${prefix}${g.id}`;
      for (const [key, value] of [
        ['x1', g.x1],
        ['y1', g.y1],
        ['x2', g.x2],
        ['y2', g.y2],
      ] as const)
        gradient.setAttribute(key, value);
      for (const s of g.stops) {
        const stop = document.createElementNS(SVG, 'stop');
        stop.setAttribute('offset', s.offset);
        stop.setAttribute('stop-color', s.color);
        gradient.appendChild(stop);
      }
      defs.appendChild(gradient);
    }
    out.appendChild(defs);
  }
  for (const node of logo.nodes) {
    if ('d' in node) {
      const shape = path(node.d, fill(node.fill));
      // A black mark is white on a dark page (the page's `color-scheme` answers `light-dark()`).
      if (inverted) shape.style.fill = `light-dark(${fill(node.fill)}, #FFFFFF)`;
      out.appendChild(shape);
      continue;
    }
    const circle = document.createElementNS(SVG, 'circle');
    const [cx, cy, r] = node.circle;
    circle.setAttribute('cx', String(cx));
    circle.setAttribute('cy', String(cy));
    circle.setAttribute('r', String(r));
    circle.setAttribute('fill', fill(node.fill));
    out.appendChild(circle);
  }
  return out;
}

/**
 * `SocialButton(brand, title?)`: `brand` a provider (`"oxy"`, `"google"`, `"apple"`, `"github"`…), `title` the label in place of
 * the intent's phrase. Its own modifiers: `.style(.colorful | .black | .white)`, `.size(.md | .sm)`, `.intent(…)`, `.iconOnly()`,
 * `.fullWidth()`; `.onPress`, `.disabled` and `.link(href)` (the anchor around it) are every view's.
 */
export function SocialButton(
  brand: Value<string>,
  title?: Value<string | null | undefined>,
): BloomElement {
  const glyph = el('span', 'bl-social-glyph');
  glyph.setAttribute('aria-hidden', 'true');
  const label = el('span', 'bl-social-label bl-text');
  const e = Button(glyph, label);
  e.classList.add('bl-social-button');
  const base = { ...e.$own };
  let style = 'colorful';
  let size: 'md' | 'sm' = 'md';
  let intent = 'continue';
  let iconOnly = false;
  let fullWidth = false;
  let name = 'oxy';
  let text: string | null | undefined;

  const draw = () => {
    const provider = socialProviders[name];
    const brandLabel = provider?.label ?? name;
    const fill = provider?.brand ?? null;
    const geometry = GEOMETRY[size];
    // The button underneath: outlined and neutral for `white`, else filled (the brand's colour, near-black, or the accent).
    base.style?.((style === 'white' ? 'outline' : 'solid') as never);
    base.tint?.((style === 'white' ? 'neutral' : 'accent') as never);
    const filled = style === 'black' ? '#0a0a0a' : style === 'colorful' ? fill : null;
    if (filled) {
      e.classList.add('bl-colors');
      e.style.setProperty('--bl-btn-bg', filled);
      e.style.setProperty('--bl-btn-fg', '#FFFFFF');
    } else {
      e.classList.remove('bl-colors');
      e.style.removeProperty('--bl-btn-bg');
      e.style.removeProperty('--bl-btn-fg');
    }
    base.size?.(size as never);
    // The mark: on the outlined button the provider's colour (the accent for Oxy and Google), else the label's.
    const ink = style === 'white' ? (fill ?? 'var(--primary)') : 'currentColor';
    let mark: SVGSVGElement | null = null;
    if (name === 'oxy')
      mark = oxy(geometry.glyph, ink, style === 'white' ? '#FFFFFF' : 'var(--bl-btn-bg)');
    else if (!marks) {
      // Drawn again once the marks are there; the glyph's square keeps its size meanwhile.
      if (provider) void loadMarks().then(draw);
    } else {
      const logo = style === 'white' ? marks.socialColorLogos[name] : undefined;
      const glyph = marks.socialGlyphs[name];
      if (logo) mark = colorLogo(logo, geometry.glyph, INVERTED_ON_DARK.has(name));
      else if (glyph) {
        mark = svg(glyph.viewBox, geometry.glyph);
        mark.appendChild(path(glyph.path, ink));
      }
    }
    glyph.replaceChildren(...(mark ? [mark] : []));
    glyph.style.width = glyph.style.height = `${geometry.glyph}px`;
    const phrase = (PHRASES[intent] ?? continueWith)(brandLabel);
    label.textContent = iconOnly ? '' : (text ?? phrase);
    label.hidden = iconOnly;
    if (iconOnly) e.setAttribute('aria-label', text ?? phrase);
    else e.removeAttribute('aria-label');
    e.classList.toggle('bl-button-icon-only', iconOnly);
    e.classList.toggle('bl-social-full', fullWidth && !iconOnly);
    e.style.setProperty('--bl-social-width', `${iconOnly ? geometry.height : geometry.width}px`);
    e.style.setProperty('--bl-social-pad', iconOnly ? '0px' : `${geometry.padding}px`);
  };

  bind(brand, (b) => {
    name = String(b ?? 'oxy');
    draw();
  });
  if (title !== undefined)
    bind(title, (t) => {
      text = t;
      draw();
    });
  draw();
  return own(e, {
    style: (v: Value<string>) =>
      bind(v, (s) => {
        style = s;
        draw();
      }),
    size: (v: Value<string>) =>
      bind(v, (s) => {
        size = s === 'sm' || s === 'xs' ? 'sm' : 'md';
        draw();
      }),
    intent: (v: Value<string>) =>
      bind(v, (i) => {
        intent = i;
        draw();
      }),
    iconOnly: (v: Value<boolean> = true) =>
      bind(v, (on) => {
        iconOnly = !!on;
        draw();
      }),
    fullWidth: (v: Value<boolean> = true) =>
      bind(v, (on) => {
        fullWidth = !!on;
        draw();
      }),
  });
}

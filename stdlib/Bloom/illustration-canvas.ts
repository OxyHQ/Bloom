// The standard library's illustrations (`Illustration.bloom`) on the DOM, with no React: an
// `Illustration` tree drawn as an inline `<svg>` in the theme of the place it is drawn in. A colour with a role is the theme's
// variable mixed in (`color-mix` in sRGB, `hex * (1 - w) + role * w` per channel, as the other renderers blend it): `surface` is
// `--surface` (the theme's `primaryLight`), `vivid` is `--vivid`, `secondary` is `--secondary`, so a colour preset or a mode
// change repaints it with nothing drawn again. Its own file, imported only by the module of an illustration a view draws.

/** `IllustrationRole`, as the compiler emits a plain enum. */
export type IllustrationRole = 'surface' | 'vivid' | 'secondary' | 'primary';

/** The emitted shape of `Illustration.bloom`'s types (an optional field is absent or undefined). */
export type IllustrationColor = {
  readonly hex: string;
  readonly role?: IllustrationRole | null;
  readonly strength: number;
};
export type IllustrationStop = { readonly offset: number; readonly color: IllustrationColor };
export type IllustrationPaint =
  | { readonly kind: 'solid'; readonly _0: IllustrationColor }
  | {
      readonly kind: 'linear';
      readonly x1: number;
      readonly y1: number;
      readonly x2: number;
      readonly y2: number;
      readonly stops: readonly IllustrationStop[];
    };
export type IllustrationStroke = { readonly paint: IllustrationPaint; readonly width: number };
export type IllustrationTransform = {
  readonly a: number;
  readonly b: number;
  readonly c: number;
  readonly d: number;
  readonly e: number;
  readonly f: number;
};
export type IllustrationPath = {
  readonly d: string;
  readonly fill?: IllustrationPaint | null;
  readonly stroke?: IllustrationStroke | null;
  readonly transform?: IllustrationTransform | null;
};
export type IllustrationGroup = {
  readonly transform?: IllustrationTransform | null;
  readonly clip: readonly string[];
  readonly children: readonly IllustrationNode[];
};
export type IllustrationNode =
  | { readonly kind: 'path'; readonly _0: IllustrationPath }
  | { readonly kind: 'group'; readonly _0: IllustrationGroup };
export type Illustration = {
  readonly width: number;
  readonly height: number;
  readonly nodes: readonly IllustrationNode[];
};

const SVG_NS = 'http://www.w3.org/2000/svg';

/** The theme variable each role blends towards. */
const ROLE_VARIABLE: Readonly<Record<IllustrationRole, string>> = {
  surface: '--surface',
  vivid: '--vivid',
  secondary: '--secondary',
  primary: '--primary',
};

/** Ids of one page: two illustrations (or two of one) never share a gradient or a clip. */
let drawn = 0;

/**
 * A colour as CSS: its hex, or `strength` percent of its role's theme variable mixed into it in sRGB. A strength outside 0 to
 * 100 is clamped, as the blend's weight is.
 */
export function paintColor(color: IllustrationColor): string {
  const role = color.role;
  if (role == null) return color.hex;
  const w = Math.min(100, Math.max(0, color.strength));
  return `color-mix(in srgb, ${color.hex} ${100 - w}%, var(${ROLE_VARIABLE[role]}) ${w}%)`;
}

function matrix(t: IllustrationTransform | null | undefined): string | null {
  return t ? `matrix(${t.a} ${t.b} ${t.c} ${t.d} ${t.e} ${t.f})` : null;
}

function svg<K extends keyof SVGElementTagNameMap>(
  tag: K,
  attributes: Record<string, string | number | null | undefined>,
): SVGElementTagNameMap[K] {
  const e = document.createElementNS(SVG_NS, tag);
  for (const [name, value] of Object.entries(attributes)) {
    if (value != null) e.setAttribute(name, String(value));
  }
  return e;
}

/**
 * `art` as an `<svg>` in a `width` × `height` box, fitted whole and centred (`xMidYMid meet`), its gradients and clips (in one
 * `<defs>`) named `<prefix>-g<n>` and `<prefix>-c<n>`. Paints go in `style`, where a `var()` resolves (an attribute's does not).
 */
export function illustrationSvg(
  art: Illustration,
  width: number,
  height: number,
  prefix: string,
): SVGSVGElement {
  const root = svg('svg', {
    width,
    height,
    viewBox: `0 0 ${art.width} ${art.height}`,
    preserveAspectRatio: 'xMidYMid meet',
    'aria-hidden': 'true',
    focusable: 'false',
    class: 'bl-illustration',
  });
  const defs = svg('defs', {});
  let gradients = 0;
  let clips = 0;

  function resolve(p: IllustrationPaint): string {
    if (p.kind === 'solid') return paintColor(p._0);
    const id = `${prefix}-g${gradients++}`;
    const gradient = svg('linearGradient', {
      id,
      gradientUnits: 'userSpaceOnUse',
      x1: p.x1,
      y1: p.y1,
      x2: p.x2,
      y2: p.y2,
    });
    for (const stop of p.stops) {
      const s = svg('stop', { offset: stop.offset });
      s.style.setProperty('stop-color', paintColor(stop.color));
      gradient.appendChild(s);
    }
    defs.appendChild(gradient);
    return `url(#${id})`;
  }

  function node(n: IllustrationNode): SVGElement {
    if (n.kind === 'path') {
      const p = n._0;
      const path = svg('path', { d: p.d, transform: matrix(p.transform) });
      // No fill is drawn unfilled (the generator writes SVG's default, black, as a colour).
      path.style.setProperty('fill', p.fill ? resolve(p.fill) : 'none');
      if (p.stroke) {
        path.style.setProperty('stroke', resolve(p.stroke.paint));
        path.style.setProperty('stroke-width', String(p.stroke.width));
        path.style.setProperty('stroke-linejoin', 'round');
      }
      return path;
    }
    const g = n._0;
    const group = svg('g', { transform: matrix(g.transform) });
    if (g.clip.length > 0) {
      const id = `${prefix}-c${clips++}`;
      const clip = svg('clipPath', { id });
      for (const d of g.clip) clip.appendChild(svg('path', { d }));
      defs.appendChild(clip);
      // SVG's: the clip is in the group's own coordinates (after its `transform`).
      group.setAttribute('clip-path', `url(#${id})`);
    }
    for (const child of g.children) group.appendChild(node(child));
    return group;
  }

  const body = art.nodes.map(node);
  if (defs.childNodes.length > 0) root.appendChild(defs);
  for (const part of body) root.appendChild(part);
  return root;
}

/** `IllustrationView(art, size:height:)`: decoration, hidden from assistive technology; a box that never shrinks. */
export function illustrationCanvas(
  art: Illustration,
  width: number,
  height: number,
): SVGSVGElement {
  const root = illustrationSvg(art, width, height, `bloom-illustration-${drawn++}`);
  root.style.flex = 'none';
  root.style.display = 'block';
  return root;
}

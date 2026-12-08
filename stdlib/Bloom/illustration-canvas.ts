// The standard library's illustrations (`Illustration.bloom`): an `Illustration` tree drawn with
// react-native-svg in the app's theme. Its own file, imported only by the module of a view that
// draws one (each a module of its own, `bloom gen illustrations`), so a web build loads none of
// it, nor react-native-svg, before an illustration is drawn.

import { type Child, Embed } from '@oxy.so/bloom-language';
import { parseRgb, useTheme } from '@oxy.so/bloom/theme';
import { createElement, type ReactElement, useId, useMemo } from 'react';
import { ClipPath, Defs, G, LinearGradient, Path, Stop, Svg } from 'react-native-svg';

/** `IllustrationRole`, as the compiler emits a plain enum. */
export type IllustrationRole = 'surface' | 'vivid' | 'secondary';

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

/** The theme colours an illustration's roles blend towards, as `#rrggbb` or `rgb(…)` strings. */
export type IllustrationPalette = Readonly<Record<IllustrationRole, string>>;

type Rgb = { r: number; g: number; b: number };

/**
 * A colour as drawn: its hex, or blended `strength` percent towards its role's theme colour per
 * RGB channel (rounded), as `rgb(r,g,b)`. A colour that does not parse is drawn as written.
 */
export function paintColor(
  color: IllustrationColor,
  palette: Readonly<Record<IllustrationRole, Rgb | null>>,
): string {
  const role = color.role;
  if (role == null) return color.hex;
  const base = parseRgb(color.hex);
  const tint = palette[role];
  if (!base || !tint) return color.hex;
  const w = color.strength / 100;
  const r = Math.round(base.r * (1 - w) + tint.r * w);
  const g = Math.round(base.g * (1 - w) + tint.g * w);
  const b = Math.round(base.b * (1 - w) + tint.b * w);
  return `rgb(${r},${g},${b})`;
}

function matrix(t: IllustrationTransform | null | undefined): string | undefined {
  return t ? `matrix(${t.a} ${t.b} ${t.c} ${t.d} ${t.e} ${t.f})` : undefined;
}

/**
 * What an illustration's `<Svg>` holds, `art` painted with `palette`: react-native-svg's
 * elements, its gradients and clips (in one `<Defs>`) named `<prefix>-g<n>` and `<prefix>-c<n>`.
 */
export function illustrationElements(
  art: Illustration,
  paint: IllustrationPalette,
  prefix: string,
): ReactElement[] {
  const palette = {
    surface: parseRgb(paint.surface),
    vivid: parseRgb(paint.vivid),
    secondary: parseRgb(paint.secondary),
  };
  const defs: ReactElement[] = [];
  let gradients = 0;
  let clips = 0;

  function resolve(p: IllustrationPaint): string {
    if (p.kind === 'solid') return paintColor(p._0, palette);
    const id = `${prefix}-g${gradients++}`;
    defs.push(
      createElement(
        LinearGradient,
        { key: id, id, gradientUnits: 'userSpaceOnUse', x1: p.x1, y1: p.y1, x2: p.x2, y2: p.y2 },
        p.stops.map((stop, i) =>
          createElement(Stop, {
            key: i,
            offset: stop.offset,
            stopColor: paintColor(stop.color, palette),
          }),
        ),
      ),
    );
    return `url(#${id})`;
  }

  function node(n: IllustrationNode, key: number): ReactElement {
    if (n.kind === 'path') {
      const p = n._0;
      return createElement(Path, {
        key,
        d: p.d,
        // No fill is drawn unfilled (the generator writes SVG's default, black, as a colour).
        fill: p.fill ? resolve(p.fill) : 'none',
        stroke: p.stroke ? resolve(p.stroke.paint) : undefined,
        strokeWidth: p.stroke ? p.stroke.width : undefined,
        strokeLinejoin: p.stroke ? 'round' : undefined,
        transform: matrix(p.transform),
      });
    }
    const g = n._0;
    let clipPath: string | undefined;
    if (g.clip.length > 0) {
      const id = `${prefix}-c${clips++}`;
      defs.push(
        createElement(
          ClipPath,
          { key: id, id },
          g.clip.map((d, i) => createElement(Path, { key: i, d })),
        ),
      );
      clipPath = `url(#${id})`;
    }
    // SVG's: the clip is in the group's own coordinates (after its `transform`).
    return createElement(
      G,
      { key, clipPath, transform: matrix(g.transform) },
      g.children.map(node),
    );
  }

  const body = art.nodes.map(node);
  return defs.length > 0 ? [createElement(Defs, { key: 'defs' }, defs), ...body] : body;
}

/** The drawn illustration: the tree painted once per theme (and per art), in a square box. */
function IllustrationCanvas({ art, size }: { art: Illustration; size: number }): ReactElement {
  const { colors } = useTheme();
  const surface = colors.primaryLight;
  // Older themes name the brand role `tint` only.
  const vivid = typeof colors.vivid === 'string' ? colors.vivid : colors.tint;
  const secondary = colors.secondary;
  // Unique per instance (two of one illustration on a screen must not share gradient ids); `:`
  // is not valid in a `url(#…)` reference.
  const prefix = `bloom-illustration-${useId().replace(/[^A-Za-z0-9_-]/g, '')}`;
  const tree = useMemo(
    () => illustrationElements(art, { surface, vivid, secondary }, prefix),
    [art, surface, vivid, secondary, prefix],
  );
  return createElement(
    Svg,
    {
      width: size,
      height: size,
      viewBox: `0 0 ${art.width} ${art.height}`,
      preserveAspectRatio: 'xMidYMid meet',
      'aria-hidden': true,
    },
    ...tree,
  );
}

/** `IllustrationView(art, size:)`. */
export function illustrationCanvas(art: Illustration, size: number): Child {
  return Embed(createElement(IllustrationCanvas, { art, size }));
}

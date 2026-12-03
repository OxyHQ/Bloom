import type * as Paint from '@oxy.so/bloom/dom-paints';
import type {
  Theme,
  SurfaceLevel,
  BloomTone,
  AccentTone,
  ButtonResolvedSize,
} from '@oxy.so/bloom/dom-paints';

type Mode = 'light' | 'dark';
type Style = Parameters<typeof Paint.resolveButtonPalette>[0] | 'glass' | 'glassProminent';
export interface DomPaintSpec {
  readonly buttonStyle: readonly Style[];
  readonly tone: readonly BloomTone[];
  readonly controlSize: readonly ButtonResolvedSize[];
}
interface Options {
  readonly spec: DomPaintSpec;
  readonly theme: (mode: Mode) => Theme;
  readonly asset?: (name: string) => string;
  /** One mounted theme's paints. The host loads the shared structure separately. */
  readonly active?: {
    readonly mode: Mode | 'system';
    readonly root: string;
    /** The React surface this embedded view sits on; standalone pages start at level zero. */
    readonly surface?: { readonly fill: string; readonly level: SurfaceLevel };
    readonly button?: { style: string; tone: string };
  };
  /** Emit the shared structural classes without baked paints. */
  readonly structureOnly?: boolean;
}

export const ROOT = '%BLOOM_ROOT%';
export const AUTO_DARK_ROOT = '%BLOOM_AUTO_DARK_ROOT%';
export const DARK_ROOT = '%BLOOM_DARK_ROOT%';
const COLOR = /rgba?\([^)]*\)|#[0-9a-fA-F]{3,8}\b|var\(--[\w-]+\)|\btransparent\b/g;

/**
 * One value for both modes: the same text, or the light and the dark colour in `light-dark()`
 * (a shadow's colours each in their own). `undefined` when they differ in more than colours.
 */
export function bothModes(light: string, dark: string): string | undefined {
  if (light === dark) return light;
  if (light.replace(COLOR, '#') !== dark.replace(COLOR, '#')) return undefined;
  const darks = dark.match(COLOR) ?? [];
  let i = 0;
  return light.replace(COLOR, (c) => {
    const d = darks[i++];
    return c === d ? c : `light-dark(${c},${d})`;
  });
}

/** Declarations from a record. */
export const declare = (record: Record<string, string>) =>
  Object.entries(record)
    .map(([k, v]) => `${k}:${v}`)
    .join(';');

const MODES = ['light', 'dark'] as const;

/** The same surface and control paints for standalone pages and views mounted in a themed app. */
export const LIGHT = '[data-theme=light],[data-bloom-theme-mode=light]';
export const DARK = '[data-theme=dark],[data-bloom-theme-mode=dark]';
export function scopedModes(css: string, root: string): string {
  const within = (mode: string) => (root === ':root' ? `:root${mode}` : `:root${mode} ${root}`);
  return css
    .split(ROOT)
    .join(root)
    .split(AUTO_DARK_ROOT)
    .join(within(`:not(${LIGHT})`))
    .split(DARK_ROOT)
    .join(within(`:is(${DARK},.dark)`));
}

export function modeRules(
  selector: (root: string) => string,
  body: (mode: 'light' | 'dark') => Record<string, string>,
): string {
  const light = body('light');
  const dark = body('dark');
  const shared: Record<string, string> = {};
  const darkOnly: Record<string, string> = {};
  for (const key of Object.keys(light)) {
    const merged = bothModes(light[key]!, dark[key] ?? light[key]!);
    if (merged === undefined) {
      shared[key] = light[key]!;
      darkOnly[key] = dark[key]!;
    } else {
      shared[key] = merged;
    }
  }
  const rules = Object.keys(shared).length ? [`${selector(ROOT)}{${declare(shared)}}`] : [];
  if (Object.keys(darkOnly).length) {
    rules.push(
      `@media (prefers-color-scheme:dark){${selector(AUTO_DARK_ROOT)}{${declare(darkOnly)}}}`,
    );
    rules.push(`${selector(DARK_ROOT)}{${declare(darkOnly)}}`);
  }
  return rules.join('\n');
}

type PaintEngine = Pick<
  typeof Paint,
  | 'resolveSurfaceLayer'
  | 'resolveSurfaceMaterial'
  | 'compositeOnto'
  | 'resolveSurfaceOptics'
  | 'surfaceOpticsVars'
  | 'translucentTint'
  | 'resolveButtonPalette'
  | 'resolveButtonGeometry'
  | 'resolveButtonRamps'
  | 'BUTTON_SHADOW'
  | 'resolveBloomColors'
  | 'resolveSwitchOffPaint'
  | 'filterColor'
  | 'parseLook'
  | 'resolveAccentColors'
  | 'resolveMenuPalette'
  | 'fontFamilies'
  | 'parseRgba'
  | 'paintDeclarations'
>;

export function domStyleParts(options: Options, engine: PaintEngine): string[] {
  const {
    resolveSurfaceLayer,
    resolveSurfaceMaterial,
    compositeOnto,
    resolveSurfaceOptics,
    surfaceOpticsVars,
    translucentTint,
    resolveButtonPalette,
    resolveButtonGeometry,
    resolveButtonRamps,
    BUTTON_SHADOW,
    resolveBloomColors,
    resolveSwitchOffPaint,
    filterColor,
    parseLook,
    resolveAccentColors,
    resolveMenuPalette,
    fontFamilies,
    parseRgba,
    paintDeclarations,
  } = engine;
  const livePaints: string[] = [];
  let buttonRules = false;
  function moded(selector: (root: string) => string, body: (mode: Mode) => Record<string, string>) {
    if (options.structureOnly) return '';
    const active = options.active;
    if (!active) return modeRules(selector, body);
    if (Boolean(active.button) !== buttonRules) return '';
    if (active.mode === 'system') {
      livePaints.push(scopedModes(modeRules(selector, body), active.root));
    } else {
      livePaints.push(`${selector(active.root)}{${paintDeclarations(body(active.mode))}}`);
    }
    return '';
  }
  /**
   * `selector` at surface depth `depth`: the page, then each `.bl-surface` inside another. No
   * specificity (`:where`), so a node's own rule wins over its depth's, and the deeper depth,
   * written later, over the shallower.
   */
  const atDepth = (depth: number) => (root: string) =>
    depth === 0 ? root : `:where(${root} ${Array(depth).fill('.bl-surface').join(' ')})`;
  /**
   * `selector` at depth `depth` inside a dialog: the panel itself, then each `.bl-surface` inside it.
   * Written after the page's depths, so inside a dialog its own win.
   */
  const inDialog = (depth: number) => (root: string) =>
    `:where(${root} ${['.bl-dialog', ...Array(depth).fill('.bl-surface')].join(' ')})`;

  const BUTTON_STYLES = options.spec.buttonStyle;
  const TONES = options.spec.tone;
  const DEPTHS = [0, 1, 2, 3];

  type RGB = readonly [number, number, number];
  const rgba = (color: string) => {
    const c = parseRgba(color);
    if (!c) throw new TypeError(`Invalid surface colour: ${color}`);
    return { rgb: [c.r / 255, c.g / 255, c.b / 255] as RGB, a: c.a as number };
  };
  const rgb = (color: string): RGB => rgba(color).rgb;
  const over = (front: { rgb: RGB; a: number }, back: RGB): RGB =>
    [0, 1, 2].map((i) => front.rgb[i]! * front.a + back[i]! * (1 - front.a)) as unknown as RGB;
  const cssRgb = ([r, g, b]: RGB) =>
    `rgb(${Math.round(r * 255)}, ${Math.round(g * 255)}, ${Math.round(b * 255)})`;
  const looks = {
    light: parseLook(resolveSurfaceOptics(false).filter) ?? [],
    dark: parseLook(resolveSurfaceOptics(true).filter) ?? [],
  };

  /** A rung of a surface ladder: what a surface there paints, publishes and sits on. */
  interface Step {
    theme: Theme;
    surface: string;
    level: SurfaceLevel;
    fill: string;
    paint: string;
    solid: string;
    body: RGB;
  }

  /**
   * Bloom's ladder, as its components walk it, from `first`: each `.bl-surface` inside the one
   * before is a layer over what it publishes (`resolveSurfaceLayer`, `resolveSurfaceMaterial`).
   */
  function climb(mode: 'light' | 'dark', first: Step, depths: readonly number[]): Step[] {
    const look = parseLook(resolveSurfaceOptics(mode === 'dark').filter) ?? [];
    const steps: Step[] = [first];
    let { surface, level } = first;
    for (const depth of depths.slice(1)) {
      const layer = resolveSurfaceLayer(first.theme, surface, level);
      const material = resolveSurfaceMaterial({
        fill: layer.fill,
        parentFill: surface,
        parentLevel: level,
      });
      surface = material.publishedFill;
      level = layer.level;
      // Its body as Bloom bakes it in the flow (`baked-material.ts`): the tint over the backdrop
      // filtered, the backdrop being the body of what it sits on.
      const body = over(rgba(material.paintFill), filterColor(steps[depth - 1]!.body, look));
      steps.push({
        theme: first.theme,
        surface,
        level,
        fill: layer.fill,
        paint: material.paintFill,
        solid: material.solidFill,
        body,
      });
    }
    return steps;
  }

  /** What each depth of the page paints and sits on, per mode. */
  const ladder = Object.fromEntries(
    MODES.map((mode) => {
      const theme = options.theme(mode);
      const host = options.active?.surface;
      const surface = host && parseRgba(host.fill) ? host.fill : theme.colors.background;
      const page: Step = {
        theme,
        surface,
        level: host?.level ?? 0,
        fill: surface,
        paint: surface,
        solid: surface,
        body: rgb(surface),
      };
      return [mode, climb(mode, page, DEPTHS)];
    }),
  ) as Record<'light' | 'dark', Step[]>;

  /** A dialog's depths: the panel, then the surfaces inside it. */
  const DIALOG_DEPTHS = [0, 1];

  /**
   * What a dialog's panel publishes to what it holds (`CenteredCard`, `Dialog.web.tsx`): the page's
   * fill as a material over the page, so its controls read the page's fill at level 1, not the
   * page's own level 0 nor a raised surface's. The panel is a live material, and so is what is on it.
   */
  const dialogLadder = Object.fromEntries(
    MODES.map((mode) => {
      const theme = options.theme(mode);
      const background = theme.colors.background as string;
      const material = resolveSurfaceMaterial({
        fill: background,
        parentFill: background,
        level: 0,
      });
      const look = parseLook(resolveSurfaceOptics(mode === 'dark').filter) ?? [];
      const panel: Step = {
        theme,
        surface: material.publishedFill,
        level: material.level,
        fill: background,
        paint: material.paintFill,
        solid: material.solidFill,
        body: over(rgba(material.paintFill), filterColor(rgb(background), look)),
      };
      return [mode, climb(mode, panel, DIALOG_DEPTHS)];
    }),
  ) as Record<'light' | 'dark', Step[]>;

  /**
   * Every rung a control can sit on: the page's depths, then a dialog's. `needs` is what a page must
   * draw for the rung's rules to be in its stylesheet.
   */
  const RUNGS = [
    ...DEPTHS.map((depth) => ({ at: atDepth(depth), steps: ladder, depth, needs: [] as string[] })),
    ...DIALOG_DEPTHS.map((depth) => ({
      at: inDialog(depth),
      steps: dialogLadder,
      depth,
      needs: ['bl-dialog'],
    })),
  ];

  const parts: string[] = [];
  const needs = (names: string[], css: string) =>
    parts.push(`/*needs:${names.join(',')}*/${css}/*end*/`);

  // The page and each surface depth: what a surface there paints (`--bl-fill`, its material's
  // tint; `--bloom-surface-solid`, its opaque body) and what its children sit on (`--bl-surface`).
  for (const rung of RUNGS) {
    const { depth } = rung;
    const rules = moded(rung.at, (mode) => {
      const step = rung.steps[mode][depth]!;
      const optics = resolveSurfaceOptics(mode === 'dark');
      const off = resolveSwitchOffPaint({
        surface: step.surface,
        text: step.theme.colors.text,
        isDark: step.theme.isDark,
      });
      return {
        ...(depth === 0 && rung.steps === ladder ? surfaceOpticsVars(optics) : {}),
        '--bl-fill': step.paint,
        '--bloom-surface-solid': step.solid,
        '--bl-surface': step.surface,
        // The material in the flow is baked (`baked-material.ts`): what is behind it is flat, so
        // its backdrop filtered is a colour. A surface's own (its parent's body) and its
        // children's (its own body), each through the material's filter.
        '--bl-backdrop': cssRgb(filterColor(step.body, looks[mode])),
        '--bl-own-backdrop': cssRgb(
          filterColor(rung.steps[mode][Math.max(depth - 1, 0)]!.body, looks[mode]),
        ),
        // What the surface sits on: the gap between a grouped section's rows shows it.
        '--bl-under': depth === 0 ? step.surface : rung.steps[mode][depth - 1]!.surface,
        // The track is the material (`SurfacePaint`): its fill at the material's tint.
        '--bl-switch-off': translucentTint(off.track),
        '--bl-switch-off-thumb': off.thumb,
      };
    });
    if (rung.needs.length === 0) parts.push(rules);
    else needs(rung.needs, rules);
  }
  // The switch's ON paint, per tone (it does not depend on the surface).
  for (const tone of TONES) {
    needs(
      ['bl-switch', tone],
      moded(atDepth(0), (mode) => {
        const paint = resolveBloomColors(options.theme(mode).colors, tone, 'solid');
        return {
          [`--bl-switch-${tone}`]: translucentTint(paint.background),
          [`--bl-switch-${tone}-thumb`]: paint.foreground,
        };
      }) +
        `.bl-switch.bl-tone-${tone}{--bl-switch-on:var(--bl-switch-${tone});--bl-switch-on-thumb:var(--bl-switch-${tone}-thumb)}`,
    );
  }
  // Buttons: each style and tone, on each surface depth (a button's palette reads what it sits on).
  buttonRules = true;
  for (const style of BUTTON_STYLES) {
    if (options.active && style !== options.active.button?.style) continue;
    for (const tone of TONES) {
      if (options.active && tone !== options.active.button?.tone) continue;
      const key = `${style}-${tone}`;
      const paints = (rungs: typeof RUNGS) =>
        rungs
          .map(({ at, steps, depth }) =>
            moded(at, (mode) => {
              const step = steps[mode][depth]!;
              // The glass styles are a button on glass (`render.tsx`'s `GLASS_STYLES`): `glass` the
              // `subtle` ink over the glass's own fill, `glassProminent` a `solid` fill tinting it.
              const appearance =
                style === 'glass' ? 'subtle' : style === 'glassProminent' ? 'solid' : style;
              // A button is a surface one step up (`Button.web.tsx`'s `resolveSurfaceLayer`): its palette
              // reads that layer's fill.
              const layer = resolveSurfaceLayer(step.theme, step.surface, step.level);
              const palette = resolveButtonPalette(
                appearance,
                step.theme,
                tone,
                undefined,
                layer.fill,
                'surface',
              );
              // On glass the glass casts no button shadow of its own.
              if (style === 'glass') palette.shadow = false;
              return {
                [`--bl-b-${key}`]: palette.rest.background,
                [`--bl-b-${key}-fg`]: palette.rest.foreground,
                [`--bl-b-${key}-bd`]: palette.rest.border,
                [`--bl-b-${key}-bw`]: `${palette.borderWidth}px`,
                [`--bl-b-${key}-h`]: palette.hover.background,
                [`--bl-b-${key}-a`]: palette.active.background,
                [`--bl-b-${key}-d`]: palette.disabled.background,
                [`--bl-b-${key}-dfg`]: palette.disabled.foreground,
                [`--bl-b-${key}-sh`]: palette.shadow ? BUTTON_SHADOW[mode] : 'none',
              };
            }),
          )
          .join('\n');
      const rules = paints(RUNGS.filter((rung) => rung.needs.length === 0));
      const cls = `.bl-button.bl-button-${style}.bl-tone-${tone}`;
      needs(
        ['bl-button', style, tone],
        `${rules}\n${cls}{--bl-btn-bg:var(--bl-b-${key});--bl-btn-fg:var(--bl-b-${key}-fg);--bl-btn-bd:var(--bl-b-${key}-bd);--bl-btn-bw:var(--bl-b-${key}-bw);--bl-btn-h:var(--bl-b-${key}-h);--bl-btn-a:var(--bl-b-${key}-a);--bl-btn-d:var(--bl-b-${key}-d);--bl-btn-dfg:var(--bl-b-${key}-dfg);--bl-btn-sh:var(--bl-b-${key}-sh)}`,
      );
      // On a dialog's panel: its rungs, after the page's.
      needs(
        ['bl-dialog', 'bl-button', style, tone],
        paints(RUNGS.filter((rung) => rung.needs.length > 0)),
      );
    }
  }
  buttonRules = false;
  // Button sizes: Bloom's geometry (a pointer's; the touch target is the hit area, not the paint).
  for (const size of options.spec.controlSize) {
    const g = resolveButtonGeometry(size);
    needs(
      ['bl-button', size],
      `.bl-button-${size}{height:${g.height}px;padding:0 ${g.paddingHorizontal}px;gap:${g.gap}px;font-size:${g.fontSize}px;line-height:${g.lineHeight}px;font-weight:${g.fontWeight};letter-spacing:${g.letterSpacing ? `${g.letterSpacing}px` : 'normal'};--bl-btn-label-pad:${g.labelPaddingHorizontal}px}`,
    );
  }

  // Admonition (`admonition/Admonition.tsx`): its tone's subtle fill on the material, the solid
  // border at 30%, the icon in the subtle ink. The fill is a wash designed to read over the surface
  // it sits on (`SurfacePaint composite`): on the web it is composited onto that surface first, then
  // tinted as an opaque fill is (`translucentTint`), so the material shows the colour the token
  // reads as, not the filtered backdrop through its transparency. Per depth, as the surface differs.
  const ADMONITION_TONES: Record<string, AccentTone> = {
    info: 'info',
    tip: 'success',
    warning: 'warning',
    error: 'error',
    apology: 'default',
  };
  for (const [type, tone] of Object.entries(ADMONITION_TONES)) {
    needs(
      ['bl-admonition', type],
      moded(atDepth(0), (mode) => {
        const colors = options.theme(mode).colors;
        const subtle = resolveAccentColors(colors, tone, 'subtle');
        return {
          [`--bl-adm-${type}-fg`]: subtle.foreground,
          [`--bl-adm-${type}-bd`]: resolveAccentColors(colors, tone, 'solid').border,
        };
      }) +
        `\n${RUNGS.filter((rung) => rung.needs.length === 0)
          .map(({ at, steps, depth }) =>
            moded(at, (mode) => {
              const step = steps[mode][depth]!;
              const subtle = resolveAccentColors(options.theme(mode).colors, tone, 'subtle');
              return {
                [`--bl-adm-${type}`]: translucentTint(
                  compositeOnto(subtle.background, step.surface),
                ),
              };
            }),
          )
          .join('\n')}` +
        `\n.bl-admonition-${type}{--bl-fill:var(--bl-adm-${type});--bl-adm-bd:var(--bl-adm-${type}-bd);color:var(--bl-adm-${type}-fg)}`,
    );
    needs(
      ['bl-dialog', 'bl-admonition', type],
      RUNGS.filter((rung) => rung.needs.length > 0)
        .map(({ at, steps, depth }) =>
          moded(at, (mode) => {
            const step = steps[mode][depth]!;
            const subtle = resolveAccentColors(options.theme(mode).colors, tone, 'subtle');
            return {
              [`--bl-adm-${type}`]: translucentTint(compositeOnto(subtle.background, step.surface)),
            };
          }),
        )
        .join('\n'),
    );
  }
  // Dialog (`dialog/Dialog.web.tsx`): its rules (`dialog.css`), and Bloom's display face
  // (`fonts/tokens.ts`) for its titles, only on a page that draws one.
  needs(
    ['bl-dialog'],
    [
      `${ROOT}{--bl-font-display:${fontFamilies.display}}`,
      moded(atDepth(0), (mode) => {
        const page = ladder[mode][0]!;
        return {
          // The panel: the floating material over the page's own fill.
          '--bl-dialog-fill': translucentTint(page.surface),
          // Its header's actions (`HeaderActions`' group): a surface a level up from the page.
          '--bl-dialog-action-fill': translucentTint(
            resolveSurfaceLayer(page.theme, page.surface, 1).fill,
          ),
        };
      }),
      options.asset?.('dialog.css') ?? '',
    ].join('\n'),
  );
  // Checkbox (`checkbox/shared.tsx`): the empty box on the material, the marked one the accent's
  // gradient with its inset highlight, the tick in the mark colour.
  needs(
    ['bl-checkbox'],
    moded(atDepth(0), (mode) => {
      const theme = options.theme(mode);
      // `resolveCheckboxPaint` (checkbox/shared.tsx, which loads the haptics module): its fields.
      const { accent } = resolveButtonRamps(theme);
      const p = {
        surface: theme.colors.card,
        border: theme.colors.border,
        shadow: BUTTON_SHADOW[mode],
        gradient: [accent[500], accent[600]],
        gradientHover: [accent[400], accent[500]],
        markedShadow: `inset 0 2px 0 0 rgba(255, 255, 255, 0.25), inset 0 0 0 1px ${accent[500]}`,
        mark: theme.colors.primaryForeground,
        ring: accent[500],
        text: theme.colors.text,
        description: theme.colors.textSecondary,
      };
      return {
        '--bl-cb-surface': translucentTint(p.surface),
        '--bl-cb-border': p.border,
        '--bl-cb-shadow': p.shadow,
        '--bl-cb-marked': `linear-gradient(180deg, ${p.gradient[0]} 0%, ${p.gradient[1]} 100%)`,
        '--bl-cb-marked-hover': `linear-gradient(180deg, ${p.gradientHover[0]} 0%, ${p.gradientHover[1]} 100%)`,
        '--bl-cb-marked-shadow': p.markedShadow,
        '--bl-cb-mark': p.mark,
        '--bl-cb-ring': p.ring,
        '--bl-cb-text': p.text,
        '--bl-cb-description': p.description,
      };
    }),
  );
  // A select's trigger (`select/Select.web.tsx`): Bloom's menu palette, its fill on the material.
  needs(
    ['bl-select'],
    moded(atDepth(0), (mode) => {
      const t = resolveMenuPalette(options.theme(mode)).trigger;
      const palette = resolveMenuPalette(options.theme(mode));
      return {
        '--bl-select-bg': translucentTint(t.background),
        '--bl-select-bg-hover': translucentTint(t.hoverBackground),
        '--bl-select-border': t.border,
        '--bl-select-border-hover': t.hoverBorder,
        '--bl-select-shadow': t.shadow,
        '--bl-select-text': palette.text,
        '--bl-select-chevron': palette.textSecondary ?? palette.text,
        '--bl-select-ring': t.ring,
        '--bl-select-ring-offset': t.ringOffset,
      };
    }),
  );

  // An anchored surface (`FloatingPanel`), a select's list and a menu open in: the menu palette's
  // surface, edge shadow, row highlight and inks, and its rules (`floating.css`), only on a
  // page that opens one.
  needs(
    ['bl-floating'],
    [
      moded(atDepth(0), (mode) => {
        const palette = resolveMenuPalette(options.theme(mode));
        return {
          '--bl-menu-surface': translucentTint(palette.surface),
          '--bl-menu-shadow': palette.shadow,
          '--bl-menu-row': palette.rowHighlight,
          '--bl-menu-text': palette.text,
          '--bl-menu-text2': palette.textSecondary,
        };
      }),
      options.asset?.('floating.css') ?? '',
    ].join('\n'),
  );
  // A select's list (`SelectContent`): its rules (`listbox.css`), only on a page that opens one.
  needs(['bl-listbox'], options.asset?.('listbox.css') ?? '');
  // A menu (`DropdownMenu`): the menu palette's line and its disabled and negative inks, a radio
  // row's dot, and its rows' rules (`menu.css`), only on a page that draws one.
  needs(
    ['bl-menu'],
    [
      moded(atDepth(0), (mode) => {
        const theme = options.theme(mode);
        const palette = resolveMenuPalette(theme);
        return {
          '--bl-menu-border': palette.border,
          '--bl-menu-disabled': palette.textDisabled,
          '--bl-menu-destructive': palette.destructive,
          // A radio row's dot (`useRadioDotStyles`: the theme's foreground).
          '--bl-menu-dot': theme.colors.text,
        };
      }),
      options.asset?.('menu.css') ?? '',
    ].join('\n'),
  );
  return options.active ? livePaints : parts;
}

import type * as Paint from './paint-engine';
import type {
  Theme,
  SurfaceLevel,
  BloomTone,
  AccentTone,
  ButtonResolvedSize,
} from './paint-engine';

type Mode = 'light' | 'dark';
type Style = Parameters<typeof Paint.resolveButtonPalette>[0] | 'glass' | 'glassProminent';
export interface DomPaintSpec {
  readonly buttonStyle: readonly Style[];
  readonly tone: readonly BloomTone[];
  /** The control scale: Bloom's four rungs and the language's `xl` (56), which Bloom's React components do not have. */
  readonly controlSize: readonly (ButtonResolvedSize | 'xl')[];
  /** A Button's scale (ADR 0015): `compact`, `regular`, `large`, then the older rungs it still draws. */
  readonly buttonSize: readonly string[];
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
    /** A colour scope of a page that carries the material's optics already (`theme.ts`): they are the scheme's, so it does not make them again. */
    readonly scope?: boolean;
    /** All controls of a live scope, in one pass through its two surface ladders. */
    readonly complete?: boolean;
  };
  /** Emit the shared structural classes without baked paints. */
  readonly structureOnly?: boolean;
}

export const ROOT = '%BLOOM_ROOT%';
export const AUTO_DARK_ROOT = '%BLOOM_AUTO_DARK_ROOT%';
export const DARK_ROOT = '%BLOOM_DARK_ROOT%';
const XL_CONTROL_HEIGHT = 56;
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
  // A scope on `<html>` itself is the `:root`: the dark forms match it as well as a scope inside the page.
  const within = (mode: string) =>
    root === ':root' ? `:root${mode}` : `:is(:root${mode}${root},:root${mode} ${root})`;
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
  schemes = false,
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
    // What differs in more than colours cannot be a `light-dark()`: the scheme a view is drawn in (`.colorScope`, `data-bloom-scheme`) sets it for what is inside, the
    // nearest one winning by inheritance, as `color-scheme` does for the colours.
    if (schemes && selector(ROOT) === ROOT) {
      const lightOnly = Object.fromEntries(Object.keys(darkOnly).map((k) => [k, shared[k]!]));
      rules.push(`[data-bloom-scheme=light]{${declare(lightOnly)}}`);
      rules.push(`[data-bloom-scheme=dark]{${declare(darkOnly)}}`);
    }
  }
  return rules.join('\n');
}

type PaintEngine = Pick<
  typeof Paint,
  | 'resolveSurfaceLayer'
  | 'surfaceInk'
  | 'resolveSurfaceMaterial'
  | 'compositeOnto'
  | 'resolveSurfaceOptics'
  | 'translucentTint'
  | 'resolveButtonPalette'
  | 'resolveButtonGeometry'
  | 'resolveButtonRamps'
  | 'resolveBloomColors'
  | 'resolveSwitchOffPaint'
  | 'filterColor'
  | 'parseLook'
  | 'resolveAccentColors'
  | 'resolveMenuPalette'
  | 'buttonMenuTint'
  | 'tintedMenuSurface'
  | 'fontFamilies'
  | 'parseRgba'
  | 'paintDeclarations'
  | 'textField'
>;

export function domStyleParts(options: Options, engine: PaintEngine): string[] {
  const {
    resolveSurfaceLayer,
    surfaceInk,
    resolveSurfaceMaterial,
    compositeOnto,
    resolveSurfaceOptics,
    translucentTint,
    resolveButtonPalette,
    resolveButtonGeometry,
    resolveButtonRamps,
    resolveBloomColors,
    resolveSwitchOffPaint,
    filterColor,
    parseLook,
    resolveAccentColors,
    resolveMenuPalette,
    buttonMenuTint,
    tintedMenuSurface,
    fontFamilies,
    parseRgba,
    paintDeclarations,
    textField,
  } = engine;
  const livePaints: string[] = [];
  // A live palette used to repeat the same selector for every control at a depth.
  // Merge declarations before serialising. Keep the compiler's independently
  // tree-shaken parts and the embedded host's on-demand button path unchanged.
  type Group = {
    selector: (root: string) => string;
    light: Record<string, string>;
    dark: Record<string, string>;
  };
  const scopePaints = new Map<string, Group>();
  let buttonRules = false;
  function moded(selector: (root: string) => string, body: (mode: Mode) => Record<string, string>) {
    if (options.structureOnly) return '';
    const active = options.active;
    if (!active) return modeRules(selector, body, true);
    if (active.complete && active.mode === 'system') {
      const key = selector(ROOT);
      let group = scopePaints.get(key);
      if (!group) {
        group = { selector, light: {}, dark: {} };
        scopePaints.set(key, group);
      }
      // Some paints also prepare the menu tint for this rung.
      Object.assign(group.light, body('light'));
      Object.assign(group.dark, body('dark'));
      return '';
    }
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
  // A palette boundary changes the colours of the surfaces inside it. It is not a page.
  // Count every painted ancestor, even when the screen scopes its colours *inside* a panel.
  // The final node still has to be inside that scope. :where keeps all depths tied.
  const onSurface = (parts: string[]) => (root: string) =>
    parts.length === 1 || !options.active?.scope
      ? `:where(${root} ${parts.join(' ')})`
      : `:where(${parts.join(' ')}:is(${root} *))`;
  const atDepth = (depth: number) =>
    depth === 0 ? (root: string) => root : onSurface(Array(depth).fill('.bl-surface'));
  const inDialog = (depth: number) =>
    onSurface(['.bl-dialog', ...Array(depth).fill('.bl-surface')]);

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

  /** A rung of a surface ladder: what a surface there paints, publishes and sits on. */
  interface Step {
    theme: Theme;
    surface: string;
    level: SurfaceLevel;
    fill: string;
    paint: string;
    solid: string;
    /** The tint over the unfiltered page, for hosts that provide a live material. */
    tint?: string;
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
      level = layer.level;
      // Framed panels bake the material once over the page. Cards and groups above them
      // are solid. The next group and its separator must both start at the visible body.
      const body =
        depth === 1 && depths === DEPTHS
          ? over(rgba(material.paintFill), filterColor(first.body, look))
          : rgb(layer.fill);
      surface = cssRgb(body);
      steps.push({
        tint: material.publishedFill,
        theme: first.theme,
        surface,
        level,
        fill: layer.fill,
        paint: material.paintFill,
        solid: surface,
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
  const DIALOG_DEPTHS = [0, 1, 2];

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
  // tint; `--glass-solid`, glass's opaque body) and what its children sit on (`--bl-surface`).
  for (const rung of RUNGS) {
    const { depth } = rung;
    const rules = moded(rung.at, (mode) => {
      const step = rung.steps[mode][depth]!;
      const off = resolveSwitchOffPaint({
        surface: step.surface,
        text: step.theme.colors.text,
        isDark: step.theme.isDark,
      });
      return {
        '--bl-fill': step.paint,
        // Glass's opaque body, where the reader asks for less transparency or more contrast.
        '--glass-solid': step.solid,
        '--bl-surface': step.surface,
        ...(depth > 0 || rung.steps === dialogLadder
          ? {
              '--bloom-surface': step.surface,
              '--bloom-surface-raised': resolveSurfaceLayer(step.theme, step.surface, step.level)
                .fill,
              ...surfaceInk(step.theme, step.surface),
            }
          : {}),
        // What the surface sits on: the gap between a grouped section's rows shows it.
        '--bl-under': depth === 0 ? step.surface : rung.steps[mode][depth - 1]!.surface,
        // The page's panel (a `Card(…).pinned()` panel, the chat shell's page): the first surface over the page, a material of the card's colour
        // as Bloom's framed content panel paints it. The panel, its sticky chrome, and the gaps in its groups share the same visible body.
        ...(depth === 0 && rung.steps === ladder
          ? {
              '--bl-panel-fill': rung.steps[mode][1]!.tint!,
              '--bl-panel-body': rung.steps[mode][1]!.surface,
            }
          : {}),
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
    if (options.active && !options.active.complete && style !== options.active.button?.style)
      continue;
    for (const tone of TONES) {
      if (options.active && !options.active.complete && tone !== options.active.button?.tone)
        continue;
      const key = `${style}-${tone}`;
      const appearance =
        style === 'glass' || style === 'outline'
          ? 'subtle'
          : style === 'glassProminent'
            ? 'solid'
            : style;
      const menuFills = new Map<Step, string>();
      const paints = (rungs: typeof RUNGS) =>
        rungs
          .map(({ at, steps, depth }) =>
            moded(at, (mode) => {
              const step = steps[mode][depth]!;
              // Every Button but a plain one is the one glass base (ADR 0015, `nodes.css`): its palette is only its tint and its
              // ink. `glass` and `outline` are the neutral glass in the `subtle` ink, `subtle` the glass tinted with the tone's
              // soft fill, `solid` and `glassProminent` the glass tinted with the tone's fill.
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
              const tint = buttonMenuTint(appearance, tone, palette.rest.background);
              if (tint)
                menuFills.set(
                  step,
                  translucentTint(tintedMenuSurface(resolveMenuPalette(step.theme).surface, tint)),
                );
              return {
                [`--bl-b-${key}`]: palette.rest.background,
                [`--bl-b-${key}-fg`]: palette.rest.foreground,
                [`--bl-b-${key}-bd`]: palette.rest.border,
                [`--bl-b-${key}-bw`]: `${palette.borderWidth}px`,
                [`--bl-b-${key}-h`]: palette.hover.background,
                [`--bl-b-${key}-a`]: palette.active.background,
                [`--bl-b-${key}-d`]: palette.disabled.background,
                [`--bl-b-${key}-dfg`]: palette.disabled.foreground,
              };
            }),
          )
          .join('\n');
      const rules = paints(RUNGS.filter((rung) => rung.needs.length === 0));
      const cls = `.bl-button.bl-button-${style}.bl-tone-${tone}`;
      // A solid button can keep its tone at full contrast under the glass. This is the same
      // colour that supplies the palette's ink, before the translucent material is applied.
      const solid = style === 'solid' && tone !== 'neutral';
      // Adaptive controls belong to a complete palette. Embedded hosts asking
      // for a single button keep their existing declarations and fill.
      const solidPaint =
        solid && (!options.active || options.active.complete)
          ? moded(atDepth(0), (mode) => ({
              [`--bl-b-${key}-tone`]: resolveBloomColors(options.theme(mode).colors, tone, 'solid')
                .background,
            }))
          : '';
      const solidTone = solid ? `;--bl-btn-solid:var(--bl-b-${key}-tone,var(--bl-b-${key}))` : '';
      needs(
        ['bl-button', style, tone],
        `${rules}${solidPaint}\n${cls}{--bl-btn-bg:var(--bl-b-${key});--bl-btn-fg:var(--bl-b-${key}-fg);--bl-btn-bd:var(--bl-b-${key}-bd);--bl-btn-bw:var(--bl-b-${key}-bw);--bl-btn-h:var(--bl-b-${key}-h);--bl-btn-a:var(--bl-b-${key}-a);--bl-btn-d:var(--bl-b-${key}-d);--bl-btn-dfg:var(--bl-b-${key}-dfg)${solidTone}}`,
      );
      // On a dialog's panel: its rungs, after the page's.
      needs(
        ['bl-dialog', 'bl-button', style, tone],
        paints(RUNGS.filter((rung) => rung.needs.length > 0)),
      );
      // A menu is portalled out of the button's surface. Publish the paint of its actual
      // trigger. Most palettes are identical at every depth; only emit a depth override
      // when it differs, preserving scoped themes without multiplying page CSS.
      if (buttonMenuTint(appearance, tone, 'currentColor')) {
        const variable = `--bl-b-${key}-menu`;
        const sameAtEveryDepth = RUNGS.every(({ steps, depth }) =>
          MODES.every(
            (mode) => menuFills.get(steps[mode][depth]!) === menuFills.get(ladder[mode][0]!),
          ),
        );
        const rules = (sameAtEveryDepth ? RUNGS.slice(0, 1) : RUNGS).map(({ at, steps, depth }) =>
          moded(at, (mode) => ({ [variable]: menuFills.get(steps[mode][depth]!)! })),
        );
        needs(
          ['bl-menu', 'bl-button', style, tone],
          [...rules, `${cls}{--bl-trigger-menu-surface:var(${variable})}`].join('\n'),
        );
      }
    }
  }
  buttonRules = false;
  // Button sizes (ADR 0015): `compact` (28, its glyph 16), `regular` (36, 44 under touch: `--bl-control-regular`) and `large` (44, 52 under
  // touch), each its rung's type and room, then the older rungs. `--bl-btn-height` is the height a shape's corners are measured from
  // (`--bl-btn-h` is the palette's hover fill).
  const BUTTON_RUNGS: Record<
    string,
    { readonly from: ButtonResolvedSize; readonly height: string }
  > = {
    compact: { from: 'sm', height: 'var(--bl-control-compact)' },
    regular: { from: 'md', height: 'var(--bl-control-regular)' },
    large: { from: 'lg', height: 'var(--bl-control-large)' },
  };
  // A row's preset is the very same geometry as an individual button's, including type, glyph and
  // label insets. Keep the selectors light so the button's shape (e.g. a circle's zero padding)
  // still wins. Resolve in order: the button, its group, finally the toolbar that owns the group.
  const groups: string[] = [];
  let toolbar = '';
  for (const size of options.spec.buttonSize) {
    const rung = BUTTON_RUNGS[size];
    // `xl` (56) is the language's rung above `lg`: the large button's type on a taller button with more side room.
    const g = rung
      ? resolveButtonGeometry(rung.from)
      : size === 'xl'
        ? { ...resolveButtonGeometry('lg'), height: XL_CONTROL_HEIGHT, paddingHorizontal: 16 }
        : resolveButtonGeometry(size as ButtonResolvedSize);
    const height = rung
      ? rung.height
      : size === 'xs' || size === 'sm' || size === 'md'
        ? `var(--bl-control-${size})`
        : `${g.height}px`;
    const geometry = `--bl-btn-height:${height};height:${height};padding:0 ${g.paddingHorizontal}px;gap:${g.gap}px;font-size:${g.fontSize}px;line-height:${g.lineHeight}px;font-weight:${g.fontWeight};letter-spacing:${g.letterSpacing ? `${g.letterSpacing}px` : 'normal'};--bl-btn-label-pad:${g.labelPaddingHorizontal}px`;
    needs(['bl-button', size], `.bl-button-${size}{${geometry}}`);
    const glyph =
      size === 'large' || size === 'xl'
        ? 24
        : size === 'compact' || size === 'sm'
          ? 16
          : g.iconSize;
    const preset = (owner: string) =>
      `:where(${owner}) .bl-button:where(:not(.bl-fab,.bl-tf-action)){${geometry}}` +
      `${owner} .bl-button:not(.bl-fab,.bl-tf-action)>.bl-button-label .bl-icon{--bl-icon:var(--bl-button-glyph,var(--bl-control-glyph,${glyph}px))}`;
    groups.push(
      preset(
        size === 'regular'
          ? '.bl-button-group:is(.bl-group-regular,.bl-group-floating)'
          : `.bl-button-group.bl-group-${size}`,
      ),
    );
    if (size === 'regular') {
      toolbar = preset(
        ':is(.bl-top-toolbar:not([data-presentation="content"])>.bl-top-toolbar-row>:is(.bl-top-toolbar-leading,.bl-top-toolbar-trailing),.bl-bottom-toolbar[data-presentation="floating"])',
      );
    }
  }
  needs(['bl-button-group'], groups.join('\n'));
  needs(['bl-button'], toolbar);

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
        gradient: [accent[500], accent[600]],
        gradientHover: [accent[400], accent[500]],
        // Its edge in the accent: a hairline, no shadow (ADR 0015).
        markedEdge: `inset 0 0 0 1px ${accent[500]}`,
        mark: theme.colors.primaryForeground,
        ring: accent[500],
        text: theme.colors.text,
        description: theme.colors.textSecondary,
      };
      return {
        '--bl-cb-surface': translucentTint(p.surface),
        '--bl-cb-border': p.border,
        '--bl-cb-marked': `linear-gradient(180deg, ${p.gradient[0]} 0%, ${p.gradient[1]} 100%)`,
        '--bl-cb-marked-hover': `linear-gradient(180deg, ${p.gradientHover[0]} 0%, ${p.gradientHover[1]} 100%)`,
        '--bl-cb-marked-edge': p.markedEdge,
        '--bl-cb-mark': p.mark,
        '--bl-cb-ring': p.ring,
        '--bl-cb-text': p.text,
        '--bl-cb-description': p.description,
      };
    }),
  );
  // A radio mark (`radio-indicator/RadioIndicator.tsx`): the checkbox's recipe, round: the surface on the material in the border hairline
  // and no shadow, the accent's gradient (500 to 600) with its inset accent edge, the dot in the preset's readable ink; and its
  // rules (`radio-indicator.css`), only on a page that draws one.
  needs(
    ['bl-radio'],
    [
      moded(atDepth(0), (mode) => {
        const theme = options.theme(mode);
        const { accent } = resolveButtonRamps(theme);
        return {
          '--bl-rd-surface': translucentTint(theme.colors.card),
          '--bl-rd-flat': theme.colors.card,
          '--bl-rd-border': theme.colors.border,
          '--bl-rd-marked': `linear-gradient(180deg, ${accent[500]} 0%, ${accent[600]} 100%)`,
          '--bl-rd-edge': accent[500]!,
          '--bl-rd-mark': theme.colors.primaryForeground,
        };
      }),
      options.asset?.('radio-indicator.css') ?? '',
    ].join('\n'),
  );
  // A settings row's value (`SettingsValueField`): the field on the popover's fill, its text the foreground's (muted: the muted one); 202
  // wide, 180 in the narrow layout (`valueCompact`).
  needs(
    ['bl-settings-value'],
    '.bl-settings-value{box-sizing:border-box;display:flex;align-items:center;gap:2px;height:32px;flex:0 1 202px;width:202px;min-width:0;' +
      'border-radius:10px;padding:0 6px;background:var(--popover)}' +
      '.bl-settings-value-text{flex-shrink:1;min-width:0;padding-inline-start:4px;overflow:hidden;white-space:nowrap;text-overflow:ellipsis;' +
      'font-size:14px;line-height:20px;font-weight:400;color:var(--foreground)}' +
      '.bl-settings-value-muted>.bl-settings-value-text{color:var(--muted-foreground)}' +
      '.bl-settings-value-icon{flex:none;width:20px;height:20px;color:var(--muted-foreground)}' +
      // The narrow layout's (a phone's settings): the field takes 180 and the row's title the rest.
      '@media (max-width:599px){.bl-settings-value{flex:0 0 180px;width:180px}}',
  );
  // A slider (`slider/Slider.tsx`'s `resolveSliderPaint`): the accent's fill and dot (500 to 600, left to right and top to bottom) and the
  // dragged thumb's accent edge, no shadow anywhere; and its rules (`slider.css`), only on a page that draws one.
  needs(
    ['bl-slider'],
    [
      moded(atDepth(0), (mode) => {
        const theme = options.theme(mode);
        const { accent } = resolveButtonRamps(theme);
        return {
          '--bl-slider-gradient': `linear-gradient(90deg, ${accent[500]} 0%, ${accent[600]} 100%)`,
          '--bl-slider-dot-gradient': `linear-gradient(180deg, ${accent[500]} 0%, ${accent[600]} 100%)`,
          '--bl-slider-accent': accent[500]!,
        };
      }),
      options.asset?.('slider.css') ?? '',
    ].join('\n'),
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
        '--bl-select-text': palette.text,
        '--bl-select-chevron': palette.textSecondary ?? palette.text,
        '--bl-select-ring': t.ring,
        '--bl-select-ring-offset': t.ringOffset,
      };
    }),
  );

  // An anchored surface (`FloatingPanel`), a select's list and a menu open in: the menu palette's
  // surface and inks (its row highlight is a state layer of the ink, `floating.css`; glass casts no shadow), and its rules (`floating.css`), only on a
  // page that opens one.
  needs(
    ['bl-floating'],
    [
      moded(atDepth(0), (mode) => {
        const palette = resolveMenuPalette(options.theme(mode));
        return {
          '--bl-menu-surface': translucentTint(palette.surface),
          '--bl-menu-text': palette.text,
          '--bl-menu-text2': palette.textSecondary,
        };
      }),
      options.asset?.('floating.css') ?? '',
    ].join('\n'),
  );
  // A video and its controls (`video.ts`, `video-controls.ts`): their rules (`video.css`), only on a page that draws one.
  needs(['bl-video'], options.asset?.('video.css') ?? '');
  // A select's list (`SelectContent`): its rules (`listbox.css`), only on a page that opens one.
  needs(['bl-listbox'], options.asset?.('listbox.css') ?? '');
  // A form's field, label, picker and radio group (`forms.ts`), a table (`table.ts`) and a breadcrumb (`breadcrumb.ts`): their rules
  // (`forms.css`, `table.css`, `breadcrumb.css`), each only on a page that draws one.
  // Every form node's root carries `bl-forms`, the one word its rules need.
  needs(['bl-forms'], options.asset?.('forms.css') ?? '');
  needs(['bl-table'], options.asset?.('table.css') ?? '');
  needs(['bl-breadcrumb'], options.asset?.('breadcrumb.css') ?? '');
  // `Fill` (`fill.ts`): a one-cell grid across the view it is in, every child in that cell.
  needs(
    ['bl-fill'],
    '.bl-fill{display:grid;grid-template:minmax(0,1fr)/minmax(0,1fr);align-self:stretch;justify-self:stretch;flex:1 1 auto;' +
      'min-width:0;min-height:0;box-sizing:border-box}.bl-fill>*{grid-area:1/1;min-width:0;min-height:0}',
  );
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
  // A text field and a search (`text-field/TextField.tsx`, `search/Search.tsx`): the input palette
  // for the surface the field is on (`resolveTextFieldPalette`), on each rung. Its fill is the
  // material composited onto that surface (`SurfacePaint composite`), as an admonition's; its quiet
  // placeholder reads the material's body at the size's own inset; its plain buttons (the reveal
  // eye, the clear ✕) are a neutral plain button's palette a surface up (`Button.web.tsx`).
  const fieldPaintSizes = options.spec.controlSize.filter(
    (size): size is ButtonResolvedSize => size !== 'xl',
  );
  const textFieldPaint = (step: Step): Record<string, string> => {
    const geometry = textField.TEXT_FIELD_GEOMETRY;
    const insetOf = (size: keyof typeof geometry) =>
      Math.max(0, (geometry[size].height - textField.textFieldText(size).lineHeight) / 2);
    const p = textField.resolveTextFieldPalette(step.theme, step.surface, false, insetOf('md'));
    const vars: Record<string, string> = {
      '--bl-tf-bg': translucentTint(compositeOnto(p.background, step.surface)),
      '--bl-tf-bg-invalid': translucentTint(compositeOnto(p.backgroundInvalid, step.surface)),
      '--bl-tf-rest': p.restBorder,
      '--bl-tf-ring-hover': p.ringHover,
      '--bl-tf-ring-focus': p.ringFocus,
      '--bl-tf-text': p.text,
      '--bl-tf-text-disabled': p.textDisabled,
      '--bl-tf-ph-invalid': p.placeholderInvalid,
      '--bl-tf-icon': p.icon,
      '--bl-tf-icon-disabled': p.iconDisabled,
      '--bl-tf-icon-invalid': p.iconInvalid,
      '--bl-tf-hint': p.hint,
    };
    for (const size of fieldPaintSizes) {
      vars[`--bl-tf-ph-${size}`] = textField.resolveTextFieldPalette(
        step.theme,
        step.surface,
        false,
        insetOf(size),
      ).placeholder;
    }
    return vars;
  };
  // Each size's geometry (`TEXT_FIELD_GEOMETRY`, `textFieldText`) and its reveal button's box and
  // glyph (`revealGeometry`: 4 inside the shell's height, the icon size less where it crowds). The words typed take the field's
  // `.font` size where it has one (`--bl-tf-text-size`, `--bl-tf-text-leading`: modifiers.ts `m$font`), the size's own else.
  const textFieldSizes = options.spec.controlSize.map((size) => {
    // xl is the language's extra height above lg. It shares lg's paint,
    // type and horizontal inset, just as Android's field does.
    const base = size === 'xl' ? 'lg' : size;
    const geometry = textField.TEXT_FIELD_GEOMETRY[base];
    const height = size === 'xl' ? XL_CONTROL_HEIGHT : geometry.height;
    const type = textField.textFieldText(base);
    const box = height - 8;
    const glyph = Math.min(textField.TEXT_FIELD_ICON_SIZE, box - 6);
    const inset = (box - glyph) / 2;
    return `.bl-tf-${size}{padding:0 ${geometry.paddingHorizontal}px;--bl-tf-ph:var(--bl-tf-ph-${base})}.bl-tf-${size}>.bl-tf-input{height:${height}px;font-size:var(--bl-tf-text-size,${type.fontSize}px);line-height:var(--bl-tf-text-leading,${type.lineHeight}px);font-weight:${type.fontWeight}}.bl-tf-${size}>.bl-tf-reveal{margin-inline:${textField.TEXT_FIELD_TRAILING_GAP - inset}px ${-inset}px}.bl-tf-${size}>.bl-tf-reveal>.bl-tf-action{width:${box}px;height:${box}px;--bl-tf-glyph:${glyph}px}`;
  });
  needs(
    ['bl-tf'],
    [
      ...RUNGS.filter((rung) => rung.needs.length === 0).map(({ at, steps, depth }) =>
        moded(at, (mode) => textFieldPaint(steps[mode][depth]!)),
      ),
      `${ROOT}{--bl-tf-radius:${textField.TEXT_FIELD_RADIUS}px;--bl-tf-ring-w:${textField.TEXT_FIELD_RING_WIDTH}px;--bl-tf-rest-w:${textField.TEXT_FIELD_REST_BORDER_WIDTH}px;--bl-tf-inset:${textField.TEXT_FIELD_INPUT_INSET}px;--bl-tf-lead:${textField.TEXT_FIELD_LEADING_GAP}px;--bl-tf-trail:${textField.TEXT_FIELD_TRAILING_GAP}px;--bl-tf-icon-size:${textField.TEXT_FIELD_ICON_SIZE}px;--bl-tf-ms:${textField.TEXT_FIELD_TRANSITION_MS}ms}`,
      ...textFieldSizes,
      `.bl-tf>textarea.bl-tf-input{height:auto;min-height:${textField.TEXT_FIELD_MULTILINE_MIN_HEIGHT}px;padding-block:${textField.TEXT_FIELD_MULTILINE_PADDING}px;font-size:var(--bl-tf-text-size,${textField.TEXT_FIELD_TEXT.fontSize}px);font-weight:${textField.TEXT_FIELD_TEXT.fontWeight};line-height:var(--bl-tf-text-leading,${textField.TEXT_FIELD_TEXT.lineHeight}px)}`,
    ].join('\n'),
  );
  needs(
    ['bl-dialog', 'bl-tf'],
    RUNGS.filter((rung) => rung.needs.length > 0)
      .map(({ at, steps, depth }) => moded(at, (mode) => textFieldPaint(steps[mode][depth]!)))
      .join('\n'),
  );

  if (options.active && scopePaints.size) {
    for (const group of scopePaints.values()) {
      livePaints.push(
        scopedModes(
          modeRules(group.selector, (mode) => group[mode]),
          options.active.root,
        ),
      );
    }
  }
  return options.active ? livePaints : parts;
}

import { isDeepStrictEqual as equal } from 'node:util';

/** Exact before/after host shapes from the Bloom 22 pin and the current native owner. */
const SCROLL = '22a9933b9 ScreenScrollView native indicators';
const HEADER = 'f4a0d874 TopToolbar native edge scrim';
const PAINT = '6a461f0c SurfacePaint native compatibility layer';
const SHEET = '75e5ce8b3 BottomSheet material corners';
const HANDLE = '75e5ce8b3 BottomSheet contrast handle';
const TITLE = '033b64f2 TopToolbar title measures itself and hugs its text';
const TARGET = 'f4a0d874 Screen content is the blur target of the toolbar';
const TINT = 'e2773925 Android backdrop tint without a blur view';
export const nativeOwnerLabels = [SCROLL, HEADER, PAINT, SHEET, HANDLE, TITLE, TARGET, TINT];

type Tree = Record<string, unknown>;
const absolute = { position: 'absolute', left: 0, right: 0, top: 0 } as const;

function legacyScrim(rgb: string) {
  const stops = [
    [0, 1],
    [64.51612903225806, 1],
    [79.41935483870968, 0.86],
    [90.06451612903226, 0.38],
    [100, 0],
  ].map(([percent, alpha]) => `rgba(${rgb}, ${alpha}) ${percent}%`);
  return {
    type: 'Animated.View',
    props: { pointerEvents: 'none', style: { ...absolute, height: 86.8, opacity: 0 } },
    children: [
      {
        type: 'View',
        props: {
          style: {
            ...absolute,
            bottom: 0,
            experimental_backgroundImage: `linear-gradient(to bottom, ${stops.join(', ')})`,
          },
        },
        children: [],
      },
    ],
  };
}

const oldHeaderScrims = ['247, 235, 240', '31, 3, 29'].map(legacyScrim);

/**
 * The toolbar's own scrim: the edge effect is an SVG ramp (`EdgeScrim`), a host the parity renderer
 * draws as a child with no paint of its own, in a box that is the chrome plus the tail of the fade
 * (104 for the 56 of the parity row and its inset), fully visible at rest. Bloom 22's was a CSS
 * gradient in 86.8, hidden at rest.
 */
const newHeaderScrim = {
  type: 'Animated.View',
  props: { pointerEvents: 'none', style: { ...absolute, height: 104, opacity: 1 } },
  children: [
    {
      type: 'View',
      props: { pointerEvents: 'none', style: { ...absolute, bottom: 0 } },
      children: [],
    },
  ],
};
const headerProps = {
  onLayout: '[function]',
  pointerEvents: 'box-none',
  style: { paddingTop: 0, width: '100%' },
};

// These are the four normalized inset shadows of Bloom 22's native glass. The white
// edge was 70% in light and 40% in dark. The 14% sheen was the same in both.
function oldGlass(edge: number, sheenOffset: number) {
  function shadow(offsetY: number, blurRadius: number, color: number) {
    return {
      offsetX: 0,
      offsetY,
      blurRadius,
      spreadDistance: blurRadius === 0 ? 0 : -blurRadius,
      color,
      inset: true,
    };
  }
  return [
    shadow(1, 0, edge),
    shadow(-1, 0, edge),
    shadow(sheenOffset, 5.18, 0xffffff24),
    shadow(-sheenOffset, 5.18, 0xffffff24),
  ];
}
const oldGlassShadows = [oldGlass(0xffffffb3, 8), oldGlass(0xffffff66, 7)];
const handle = {
  borderRadius: 3,
  height: 5,
  left: '50%',
  marginLeft: -18,
  position: 'absolute',
  top: 10,
  width: 36,
  zIndex: 100,
};
const handleFills = [
  ['#c7c7cc', 'rgb(150 131 150)'],
  ['#444444', 'rgb(113 86 112)'],
] as const;

/** The title row of a plain-text title: Bloom 22's, and the toolbar's, which measures itself and hugs its text. */
const titleRow = {
  alignItems: 'center',
  flexDirection: 'row',
  flexShrink: 1,
  gap: 8,
  maxWidth: '100%',
  minWidth: 0,
} as const;

/** The tint expo-blur draws on Android for `tint="dark" intensity={80}`, as the parity tree writes it. */
const darkTint80 = 'rgba(25, 25, 25, 140/255)';

/**
 * A host the owner draws as another type with the same props: the screen's content is the blur
 * target of the toolbar's backdrop, and a modal backdrop is the tint itself where it was a blur
 * view of that tint. Only these exact shapes are folded.
 */
function withRetypedHost(before: Tree, after: Tree, met: Set<string>) {
  const props = before.props as Tree;
  const next = after.props as Tree;
  if (!props || !next) return;
  if (before.type === 'View' && after.type === 'BlurTargetView' && equal(props, next)) {
    before.type = 'BlurTargetView';
    met.add(TARGET);
    return;
  }
  if (
    before.type === 'BlurView' &&
    after.type === 'Animated.View' &&
    props.intensity === 80 &&
    props.tint === 'dark' &&
    props.pointerEvents === 'none' &&
    equal(next, {
      pointerEvents: 'none',
      style: { ...(props.style as Tree), backgroundColor: darkTint80 },
    })
  ) {
    before.type = 'Animated.View';
    before.props = next;
    met.add(TINT);
  }
}

export function withNativeOwnerChanges(before: Tree, after: Tree, met: Set<string>) {
  if (before.type !== after.type) {
    withRetypedHost(before, after, met);
    return;
  }
  const props = before.props as Tree;
  const next = after.props as Tree;
  if (!props || !next) return;

  if (before.type === 'Animated.ScrollView' || before.type === 'KeyboardAwareScrollView') {
    // ScreenScrollView sets both defaults before spreading caller props. Preserve
    // other props for the regular tree comparison, including the scroll events.
    if (
      props.contentInsetAdjustmentBehavior === 'never' &&
      props.keyboardShouldPersistTaps === 'handled' &&
      !('showsVerticalScrollIndicator' in props) &&
      !('showsHorizontalScrollIndicator' in props) &&
      next.showsVerticalScrollIndicator === false &&
      next.showsHorizontalScrollIndicator === false
    ) {
      before.props = {
        ...props,
        showsVerticalScrollIndicator: false,
        showsHorizontalScrollIndicator: false,
      };
      met.add(SCROLL);
    }
    return;
  }

  if (before.type !== 'View') return;
  if (
    equal(props.style, titleRow) &&
    equal(next, {
      ...props,
      onLayout: '[function]',
      style: { ...titleRow, alignSelf: 'flex-start' },
    })
  ) {
    before.props = next;
    met.add(TITLE);
    return;
  }
  const children = before.children;
  if (!Array.isArray(children) || !Array.isArray(after.children)) return;
  if (
    children.length === 2 &&
    after.children.length === 2 &&
    equal(props, headerProps) &&
    equal(next, headerProps) &&
    oldHeaderScrims.some((scrim) => equal(scrim, children[0])) &&
    equal(newHeaderScrim, after.children[0])
  ) {
    // Replace only the known paint node by the toolbar's own. The interactive row and its
    // descendants still run through the entire comparison.
    before.children = [after.children[0], children[1]];
    met.add(HEADER);
    return;
  }

  if (children.length !== 0 || after.children.length !== 0) return;
  if (next.testID === 'bloom-sheet-handle') {
    for (const [oldFill, newFill] of handleFills) {
      if (
        equal(props, { style: { ...handle, backgroundColor: oldFill } }) &&
        equal(next, {
          testID: 'bloom-sheet-handle',
          style: { ...handle, backgroundColor: newFill },
        })
      ) {
        before.props = next;
        met.add(HANDLE);
      }
    }
    return;
  }

  if (props.renderToHardwareTextureAndroid !== true || props.pointerEvents !== 'none') return;
  const style = props.style as Tree;
  const radius = style?.borderRadius;
  if (
    typeof radius !== 'number' ||
    typeof style.backgroundColor !== 'string' ||
    !oldGlassShadows.some((shadows) => equal(shadows, style.boxShadow))
  )
    return;
  const geometry = {
    ...absolute,
    bottom: 0,
    overflow: 'hidden',
    borderRadius: radius,
    backgroundColor: style.backgroundColor,
  };
  if (
    !equal(props, {
      pointerEvents: 'none',
      renderToHardwareTextureAndroid: true,
      style: { ...geometry, boxShadow: style.boxShadow },
    })
  )
    return;

  const sheet = next.testID === 'bloom-sheet-material';
  if (sheet && radius !== 28) return;
  const corners = sheet
    ? {
        borderTopLeftRadius: radius,
        borderTopRightRadius: radius,
        borderBottomLeftRadius: radius,
        borderBottomRightRadius: radius,
      }
    : {};
  if (
    equal(next, {
      accessible: false,
      pointerEvents: 'none',
      style: { ...geometry, ...corners },
      ...(sheet ? { testID: 'bloom-sheet-material' } : {}),
    })
  ) {
    before.props = next;
    met.add(PAINT);
    if (sheet) met.add(SHEET);
  }
}

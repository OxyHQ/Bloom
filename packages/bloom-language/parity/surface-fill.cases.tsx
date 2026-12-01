import * as RN from 'react-native';
import { RiHeart3Line as Heart } from '@oxy.so/bloom/icons';
import { SurfaceLevelProvider, useSurfaceFill } from '@oxy.so/bloom/styles';
import { Text } from '@oxy.so/bloom/typography';
import type { ReactElement, ReactNode } from 'react';

import * as L from '../src/__tests__/support/language.generated';
import { toElement } from '../src/render';
import type { ParityCase } from './support/cases';

/** Bloom JSX that reads the surface fill as an app does (`useSurfaceFill()`). */
function Surfaced({ children }: { children: (fill: string) => ReactElement }): ReactElement {
  return children(useSurfaceFill());
}

/**
 * Bloom's own decision for a card's fill (`useSurfaceLayer`, which Card's `useCardFill` reads): the
 * reference. Bloom does not export it, so the suite reads its source, as Jest resolves it; `require`
 * keeps the language's typecheck out of Bloom's sources (their font assets).
 */
const { useSurfaceLayer } = require('../../../src/surface/use-surface-layer') as {
  useSurfaceLayer: () => { fill: string };
};

/** Bloom JSX that reads the fill a Card takes where it is drawn (`useSurfaceLayer().fill`). */
function Raised({ children }: { children: (fill: string) => ReactElement }): ReactElement {
  return children(useSurfaceLayer().fill);
}

/** The surfaces a view may sit on: the page, a level with no fill of its own, a container's exact fill. */
const SURFACES: readonly [string, (children: ReactElement) => ReactElement][] = [
  ['on the page', (children) => children],
  [
    'on a raised level',
    (children) => <SurfaceLevelProvider level={1}>{children}</SurfaceLevelProvider>,
  ],
  [
    'on a container’s own fill',
    (children) => (
      <SurfaceLevelProvider level={2} fill="#123456">
        {children}
      </SurfaceLevelProvider>
    ),
  ],
];

/** The `surfaceFill` role: the fill of the surface a view sits on (Bloom's `useSurfaceFill()`). */
export const SURFACE_FILL_CASES: readonly ParityCase[] = SURFACES.flatMap(([where, on]) => [
  {
    name: `a box filled and edged with the surface ${where}`,
    language: () =>
      on(
        toElement(
          L.VStack()
            .frame({ width: '48', height: '48' })
            .background('surfaceFill')
            .border('surfaceFill', 'thick'),
        ),
      ),
    bloom: () =>
      on(
        <Surfaced>
          {(fill) => (
            <RN.View
              style={{
                width: 48,
                height: 48,
                backgroundColor: fill,
                borderWidth: 2,
                borderColor: fill,
              }}
            />
          )}
        </Surfaced>,
      ),
  },
  {
    name: `a text and an icon in the surface’s colour ${where}`,
    language: () =>
      on(
        toElement(
          L.VStack(
            L.Text('Ink').foreground('surfaceFill'),
            L.Icon(Heart).foreground('surfaceFill'),
          ),
        ),
      ),
    bloom: () =>
      on(
        <Surfaced>
          {(fill) => (
            <RN.View>
              <Text style={{ color: fill }}>Ink</Text>
              <Heart size="md" fill={fill} />
            </RN.View>
          )}
        </Surfaced>,
      ),
  },
]);

/**
 * The `raisedFill` role: the level above the surface a view sits on, as Bloom's Card fills itself
 * there (`resolveSurfaceLayer`): the page's card on the page, else `surfaceFillOn` the surface's
 * fill.
 */
export const RAISED_FILL_CASES: readonly ParityCase[] = SURFACES.flatMap(([where, on]) => [
  {
    name: `a box filled with the level above the surface ${where}`,
    language: () =>
      on(toElement(L.VStack().frame({ width: '48', height: '48' }).background('raisedFill'))),
    bloom: () =>
      on(
        <Raised>
          {(fill) => <RN.View style={{ width: 48, height: 48, backgroundColor: fill }} />}
        </Raised>,
      ),
  },
  {
    name: `a text in the colour of the level above the surface ${where}`,
    language: () => on(toElement(L.Text('Ink').foreground('raisedFill'))),
    bloom: () => on(<Raised>{(fill) => <Text style={{ color: fill }}>Ink</Text>}</Raised>),
  },
]);

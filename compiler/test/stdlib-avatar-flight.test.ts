/**
 * @jest-environment jsdom
 */
// `AvatarFlight` (stdlib/Bloom/AvatarFlight.bloom) on the web: `launch` copies the source anchor as it is into the layer, hides the
// anchors it leaves and lands on while it is in the air, flies once the target is on screen and shows them again as it arrives; the
// curve is the old kit's (`avatarFlightPoint`), and a merge fades over its last stretch. jsdom has no layout and no Web Animations, so
// each anchor's box is given and the flight arrives at once.

import {
  avatarAnchorSurface,
  avatarFlightPoint,
  avatarFlightSurface,
  avatarFlightsCancel,
  avatarFlightsLaunch,
  avatarFlightsSession,
  easeOut,
  flightKeyframes,
  landingBox,
  mergeOpacity,
  parseFlights,
} from '../../stdlib/Bloom/avatar-flight';

const box = (element: HTMLElement, x: number, y: number, width: number, height: number) => {
  element.getBoundingClientRect = () =>
    ({
      left: x,
      top: y,
      width,
      height,
      right: x + width,
      bottom: y + height,
      x,
      y,
      toJSON: () => ({}),
    }) as DOMRect;
};

const anchor = (session: ReturnType<typeof avatarFlightsSession>, key: string, label: string) => {
  const content = document.createElement('div');
  content.textContent = label;
  const element = avatarAnchorSurface(session, key, content) as HTMLElement;
  document.body.append(element);
  return element;
};

// `AvatarFlightSpec.fields`: key, from, to, path, ease, duration, delay, merge, landing size.
const spec = (
  key: string,
  from: string,
  to: string,
  more: string[] = ['arc', 'linear', '800', '0', '0', ''],
) => [key, from, to, ...more];

beforeEach(() => {
  document.body.innerHTML = '';
});

it('reads the nine fields of each flight', () => {
  expect(
    parseFlights([
      ...spec('lead', 'a', 'b'),
      ...spec('join:x', 'c', 'd', ['straight', 'out', '950', '120', '1', '14']),
    ]),
  ).toEqual([
    {
      key: 'lead',
      from: 'a',
      to: 'b',
      arc: true,
      easeOut: false,
      duration: 800,
      delay: 0,
      merge: false,
      landingSize: null,
    },
    {
      key: 'join:x',
      from: 'c',
      to: 'd',
      arc: false,
      easeOut: true,
      duration: 950,
      delay: 120,
      merge: true,
      landingSize: 14,
    },
  ]);
});

it('flies on the old kit’s arc, bowing above the straight line', () => {
  const from = { x: 0, y: 300, width: 96, height: 96 };
  const to = { x: 200, y: 20, width: 32, height: 32 };
  expect(avatarFlightPoint(from, to, 0, true)).toEqual(from);
  expect(avatarFlightPoint(from, to, 1, true)).toEqual(to);
  const middle = avatarFlightPoint(from, to, 0.5, true);
  // Above the straight line's middle (160): the control point is 110 above the higher end.
  expect(middle.y).toBeLessThan(160);
  expect(avatarFlightPoint(from, to, 0.5, false)).toEqual({
    x: 100,
    y: 160,
    width: 64,
    height: 64,
  });
  expect(easeOut(0)).toBeCloseTo(0);
  expect(easeOut(1)).toBeCloseTo(1);
  expect(easeOut(0.3)).toBeGreaterThan(0.3);
});

it('lands in the centre of the target and fades a merge over its last stretch', () => {
  expect(landingBox({ x: 10, y: 10, width: 40, height: 40 }, 14)).toEqual({
    x: 23,
    y: 23,
    width: 14,
    height: 14,
  });
  expect(landingBox({ x: 10, y: 10, width: 40, height: 40 }, null)).toEqual({
    x: 10,
    y: 10,
    width: 40,
    height: 40,
  });
  expect(mergeOpacity(0.5)).toBe(1);
  expect(mergeOpacity(1)).toBe(0);
  const frames = flightKeyframes(
    { x: 0, y: 0, width: 40, height: 40 },
    { x: 100, y: 0, width: 20, height: 20 },
    parseFlights(spec('k', 'a', 'b', ['straight', 'linear', '800', '0', '1', '']))[0],
  );
  expect(frames[0]).toMatchObject({
    offset: 0,
    transform: 'translate(0px, 0px) scale(1, 1)',
    opacity: 1,
  });
  expect(frames[frames.length - 1]).toMatchObject({
    offset: 1,
    transform: 'translate(100px, 0px) scale(0.5, 0.5)',
    opacity: 0,
  });
});

it('copies the source into the layer, hides both anchors while in the air and shows them as it arrives', async () => {
  const session = avatarFlightsSession();
  const layer = avatarFlightSurface(session) as HTMLElement;
  document.body.append(layer);
  const source = anchor(session, 'lead:welcome', 'Lumi');
  const target = anchor(session, 'participants', 'P');
  box(source, 20, 400, 96, 96);
  box(target, 300, 10, 32, 32);

  const launched = avatarFlightsLaunch(session, spec('lead', 'lead:welcome', 'participants'));
  await expect(launched).resolves.toBe(true);
  // Without Web Animations the flight lands at once: let its frame loop run.
  await new Promise((resolve) => setTimeout(resolve, 50));
  expect(layer.children).toHaveLength(0);
  expect(source.hasAttribute('data-avatar-flying')).toBe(false);
  expect(target.hasAttribute('data-avatar-flying')).toBe(false);
});

it('hides the anchors while the flight waits for its target, and gives the flight up when it never comes', async () => {
  const session = avatarFlightsSession();
  const layer = avatarFlightSurface(session) as HTMLElement;
  document.body.append(layer);
  const source = anchor(session, 'from', 'A');
  box(source, 0, 0, 40, 40);
  await expect(avatarFlightsLaunch(session, spec('k', 'from', 'nowhere'))).resolves.toBe(true);
  // The picture is the source's own element, copied.
  expect(layer.children).toHaveLength(1);
  expect(layer.children[0].textContent).toBe('A');
  expect(source.hasAttribute('data-avatar-flying')).toBe(true);
  // The target comes later: an anchor registered meanwhile is hidden from its first frame.
  const late = anchor(session, 'nowhere', 'B');
  expect(late.hasAttribute('data-avatar-flying')).toBe(true);
  avatarFlightsCancel(session);
  expect(layer.children).toHaveLength(0);
  expect(source.hasAttribute('data-avatar-flying')).toBe(false);
  expect(late.hasAttribute('data-avatar-flying')).toBe(false);
});

it('flies nothing from a source that is not on screen, or with reduced motion', async () => {
  const session = avatarFlightsSession();
  document.body.append(avatarFlightSurface(session) as HTMLElement);
  await expect(avatarFlightsLaunch(session, spec('k', 'missing', 'b'))).resolves.toBe(false);
  await expect(avatarFlightsLaunch(session, [])).resolves.toBe(false);
  const source = anchor(session, 'a', 'A');
  box(source, 0, 0, 40, 40);
  const matchMedia = window.matchMedia;
  window.matchMedia = ((query: string) => ({
    matches: query.includes('reduce'),
  })) as unknown as typeof window.matchMedia;
  try {
    await expect(avatarFlightsLaunch(session, spec('k', 'a', 'b'))).resolves.toBe(false);
    expect(source.hasAttribute('data-avatar-flying')).toBe(false);
  } finally {
    window.matchMedia = matchMedia;
  }
});

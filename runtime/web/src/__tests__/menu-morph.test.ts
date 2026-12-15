/** @jest-environment jsdom */
// A menu opens as one surface from its trigger's rectangle and corner to its own (`surfaceMorph` on Android): one animation of the panel's box
// that starts as the trigger's, the rows entering over 0.45..0.85, the trigger fading under it; closing runs back and the trigger returns.

import {
  Button,
  ButtonGroup,
  Item,
  Menu,
  mount,
  Text,
  m$separated,
  ToolbarGroup,
  installRoutes,
  m$onPress,
  VStack,
} from '../index';
import { navigationAddress, navigationPush, navigationReplace, navigationRoot } from '../navigator';

type Recorded = {
  target: Element;
  frames: Keyframe[];
  options: KeyframeAnimationOptions;
  cancel: jest.Mock;
};
const recorded: Recorded[] = [];
let returning: Promise<void> | undefined;
let inFlight = false;

beforeEach(() => {
  recorded.length = 0;
  returning = undefined;
  inFlight = false;
  document.body.innerHTML = '';
  (Element.prototype as unknown as { animate: unknown }).animate = function (
    this: Element,
    frames: Keyframe[],
    options: KeyframeAnimationOptions,
  ) {
    const cancel = jest.fn();
    recorded.push({ target: this, frames, options, cancel });
    const exit = this.classList.contains('bl-floating-out') && returning;
    return {
      finished: exit || Promise.resolve(),
      cancel,
      playState: exit || inFlight ? 'running' : 'finished',
    };
  };
  Object.defineProperty(Element.prototype, 'getBoundingClientRect', {
    configurable: true,
    value() {
      return {
        left: 100,
        top: 200,
        width: 36,
        height: 36,
        right: 136,
        bottom: 236,
        x: 100,
        y: 200,
        toJSON() {},
      };
    },
  });
});

function holdReturn() {
  let finish!: () => void;
  returning = new Promise((resolve) => {
    finish = resolve;
  });
  return finish;
}

function profile(action: () => void) {
  installRoutes(
    { root: 'profile', routes: { profile: [], about: [], settings: [] }, tabs: [] },
    {},
  );
  history.replaceState(null, '', '/');
  const dispose = mount(
    () =>
      navigationRoot([], [], undefined, (route: string) =>
        route === 'profile'
          ? VStack(Text('Profile'), Menu(Button(Text('More')), m$onPress(Item('About'), action)))
          : Text(route),
      ),
    document.body,
  );
  const trigger = document.querySelector('.bl-menu-trigger button') as HTMLButtonElement;
  trigger.click();
  const panel = document.querySelector('.bl-floating.bl-menu') as HTMLElement;
  const row = panel.querySelector('[role="menuitem"]') as HTMLElement;
  return { dispose, trigger, panel, row };
}

it.each([
  ['push address', () => navigationAddress('/about')],
  ['push route', () => navigationPush({ kind: 'about' })],
  ['replace route', () => navigationReplace({ kind: 'about' })],
] as const)(
  'finishes the menu morph before changing the stack and URL with %s',
  async (_, move) => {
    const finish = holdReturn();
    const { dispose, trigger, panel, row } = profile(move);
    try {
      row.click();
      expect(trigger.getAttribute('aria-expanded')).toBe('false');
      expect(panel.classList.contains('bl-floating-out')).toBe(true);
      expect(location.pathname).toBe('/');
      expect(document.querySelector('.bl-navigation-stack')?.textContent).toContain('Profile');
      finish();
      await returning;
      expect(panel.isConnected).toBe(false);
      expect(location.pathname).toBe('/about');
    } finally {
      dispose();
    }
  },
);

it('does not override a later navigation when the menu returns to its trigger', async () => {
  const finish = holdReturn();
  const { dispose, row } = profile(() => navigationAddress('/about'));
  try {
    row.click();
    navigationAddress('/settings');
    finish();
    await returning;
    expect(location.pathname).toBe('/settings');
  } finally {
    dispose();
  }
});

it('discards the old choice when the menu reopens mid-morph', async () => {
  const finish = holdReturn();
  const { dispose, trigger, panel, row } = profile(() => navigationAddress('/about'));
  try {
    row.click();
    trigger.click();
    finish();
    await returning;
    expect(panel.isConnected).toBe(true);
    expect(trigger.getAttribute('aria-expanded')).toBe('true');
    expect(location.pathname).toBe('/');
  } finally {
    dispose();
  }
});

it('keeps non-navigation actions in the original click', () => {
  holdReturn();
  const share = jest.fn();
  const { dispose, row } = profile(share);
  try {
    row.click();
    expect(share).toHaveBeenCalledTimes(1);
  } finally {
    dispose();
  }
});

it('removes the menu and moves immediately under reduced motion', () => {
  const media = globalThis.matchMedia;
  globalThis.matchMedia = (query) =>
    ({ matches: query.includes('reduced-motion') }) as MediaQueryList;
  const { dispose, trigger, row, panel } = profile(() => navigationAddress('/about'));
  try {
    pressOutside();
    expect(panel.isConnected).toBe(false);
    trigger.click();
    row.click();
    expect(panel.isConnected).toBe(false);
    expect(location.pathname).toBe('/about');
    expect(recorded.some((r) => r.target === panel)).toBe(false);
  } finally {
    globalThis.matchMedia = media;
    dispose();
  }
});

it('opens as one surface from the trigger, with the rows late and the trigger fading', async () => {
  const dispose = mount(
    () => Menu(Button(Text('Add')), Item('One'), Item('Two')) as never,
    document.body,
  );
  try {
    (document.querySelector('.bl-menu-trigger button') as HTMLElement).click();
    await Promise.resolve();
    const panel = document.querySelector('.bl-floating.bl-menu') as HTMLElement;
    expect(panel.classList.contains('bl-floating-morph')).toBe(true);
    const box = recorded.find((r) => r.target === panel)!;
    // The first rectangle is the trigger's, and it may be as narrow as it: the panel's floor goes with the box.
    expect(box.frames[0]).toMatchObject({
      left: '100px',
      top: '200px',
      width: '36px',
      height: '36px',
      minWidth: '0px',
    });
    expect(box.options.duration).toBe(340);
    const rows = recorded.find((r) =>
      (r.target as HTMLElement).classList.contains('bl-menu-list'),
    )!;
    expect(rows.frames.map((f) => [f.offset, f.opacity])).toEqual([
      [0, 0],
      [0.45, 0],
      [0.85, 1],
      [1, 1],
    ]);
    const trigger = recorded.find(
      (r) => r.target === document.querySelector('.bl-menu-trigger button'),
    )!;
    expect(trigger.frames).toEqual([{ opacity: 1 }, { opacity: 0 }]);
    expect(trigger.options.duration).toBeCloseTo(340 / 3);
  } finally {
    dispose();
  }
});

it('closes back to the trigger in 300ms and the trigger returns over the last third', async () => {
  const dispose = mount(() => Menu(Button(Text('Add')), Item('One')) as never, document.body);
  try {
    const button = document.querySelector('.bl-menu-trigger button') as HTMLElement;
    button.click();
    await Promise.resolve();
    const panel = document.querySelector('.bl-floating.bl-menu') as HTMLElement;
    recorded.length = 0;
    button.click();
    await Promise.resolve();
    const box = recorded.find((r) => r.target === panel)!;
    expect(box.options.duration).toBe(300);
    // Reversed: it ends on the trigger's rectangle.
    expect(box.frames[1]).toMatchObject({ width: '36px', height: '36px', minWidth: '0px' });
    const back = recorded.find((r) => r.target === button)!;
    expect(back.frames).toEqual([{ opacity: 0 }, { opacity: 1 }]);
    expect(back.options.delay).toBe(200);
  } finally {
    dispose();
  }
});

function pressOutside() {
  document.body.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true }));
  document.body.click();
}

it('reveals the group through the two glass layers without making the panel a backdrop root', () => {
  const keyframes = Object.getOwnPropertyDescriptor(globalThis, 'KeyframeEffect');
  Object.defineProperty(globalThis, 'KeyframeEffect', {
    configurable: true,
    value: { prototype: { pseudoElement: null } },
  });
  const group = ButtonGroup(Button(Text('Notify')), Menu(Button(Text('More')), Item('One')));
  const dispose = mount(() => group as never, document.body);
  try {
    group.querySelector<HTMLButtonElement>('.bl-menu-trigger button')!.click();
    const panel = document.querySelector('.bl-floating.bl-menu');
    recorded.length = 0;
    pressOutside();
    const back = recorded.find((r) => r.target === group)!;
    const layers = recorded.filter((r) => r.target === panel && r.options.pseudoElement);
    expect(layers.map((r) => r.options.pseudoElement)).toEqual(['::before', '::after']);
    for (const layer of layers) {
      expect(layer.frames).toEqual([{ opacity: 1 }, { opacity: 0 }]);
      expect(layer.options.delay).toBe(back.options.delay);
      expect(layer.options.duration).toBe(back.options.duration);
    }
    const box = recorded.find((r) => r.target === panel && !r.options.pseudoElement)!;
    expect(box.frames.every((frame) => frame.opacity === undefined)).toBe(true);
  } finally {
    if (keyframes) Object.defineProperty(globalThis, 'KeyframeEffect', keyframes);
    else Reflect.deleteProperty(globalThis, 'KeyframeEffect');
    dispose();
  }
});

it('holds the collapsed box and hidden rows until the browser finishes each outside dismissal', async () => {
  jest.useFakeTimers();
  const { dispose, trigger, panel } = profile(jest.fn());
  try {
    const rows = panel.querySelector('.bl-menu-list');
    for (let n = 0; n < 5; n++) {
      if (n) trigger.click();
      await Promise.resolve();
      const finish = holdReturn();
      recorded.length = 0;
      pressOutside();
      jest.advanceTimersByTime(500);
      expect(panel.isConnected).toBe(true);
      expect(recorded.find((r) => r.target === panel)?.options.fill).toBe('forwards');
      expect(recorded.find((r) => r.target === rows)?.options.fill).toBe('forwards');
      finish();
      await returning;
      expect(panel.isConnected).toBe(false);
      expect(recorded.every((r) => r.cancel.mock.calls.length === 1)).toBe(true);
    }
  } finally {
    jest.useRealTimers();
    dispose();
  }
});

it('reverses from the visible box and ink on rapid outside presses and reopenings', async () => {
  inFlight = true;
  const { dispose, trigger, panel } = profile(jest.fn());
  try {
    const rows = panel.querySelector<HTMLElement>('.bl-menu-list')!;
    const rect = { ...panel.getBoundingClientRect(), left: 70, width: 120, height: 95 };
    Object.defineProperty(panel, 'getBoundingClientRect', { value: () => rect });
    rows.style.opacity = '0.35';
    trigger.style.opacity = '0';
    const opening = recorded.splice(0);
    const finish = holdReturn();
    pressOutside();
    expect(recorded.find((r) => r.target === panel)?.frames[0]).toMatchObject({
      left: '70px',
      width: '120px',
      height: '95px',
    });
    expect(recorded.find((r) => r.target === rows)?.frames[0]?.opacity).toBe(0.35);
    expect(opening.every((r) => r.cancel.mock.calls.length === 1)).toBe(true);
    rect.left = 92;
    rect.width = 68;
    rect.height = 50;
    trigger.style.opacity = '0.4';
    rows.style.opacity = '0';
    const closing = recorded.splice(0);
    trigger.click();
    expect(recorded.find((r) => r.target === panel)?.frames[0]).toMatchObject({
      left: '92px',
      width: '68px',
      height: '50px',
    });
    expect(recorded.find((r) => r.target === trigger)?.frames[0]?.opacity).toBe(0.4);
    expect(closing.every((r) => r.cancel.mock.calls.length === 1)).toBe(true);
    finish();
    await returning;
    expect(panel.isConnected).toBe(true);
    expect(trigger.getAttribute('aria-expanded')).toBe('true');
  } finally {
    dispose();
  }
});

it.each(['joined', 'toolbar', 'separated'])(
  'morphs the painted surface of a %s group and restores focus to the control',
  async (kind) => {
    const items = [Button(Text('Save')), Menu(Button(Text('More')), Item('One'))];
    const group = kind === 'toolbar' ? ToolbarGroup(...items) : ButtonGroup(...items);
    if (kind === 'separated') m$separated(group);
    const dispose = mount(() => group as never, document.body);
    try {
      const button = group.querySelector<HTMLButtonElement>('.bl-menu-trigger button')!;
      const source = kind === 'separated' ? button : group;
      // The group's body extends to the left of the pressed segment.
      const segment = button.getBoundingClientRect();
      const body = { ...segment, left: 28, width: 108 };
      Object.defineProperty(group, 'getBoundingClientRect', { value: () => body });
      group.style.borderTopLeftRadius = '9999px';
      button.click();
      await Promise.resolve();
      const panel = document.querySelector<HTMLElement>('.bl-floating.bl-menu')!;
      const frame = recorded.find((r) => r.target === panel)!.frames[0]!;
      expect(frame.width).toBe(kind === 'separated' ? '36px' : '108px');
      expect(frame.left).toBe(kind === 'separated' ? '100px' : '28px');
      if (kind !== 'separated') expect(frame.borderRadius).toBe('18px');
      expect(recorded.find((r) => r.target === source)?.frames[1]?.opacity).toBe(0);
      expect(
        recorded.find((r) => r.target === (source === group ? button : group)),
      ).toBeUndefined();
      recorded.length = 0;
      // During the presentation the source can move. It is measured again when closing.
      body.left = 20;
      const row = panel.querySelector<HTMLElement>('[role="menuitem"]')!;
      row.focus();
      row.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      await Promise.resolve();
      expect(document.activeElement).toBe(button);
      const to = recorded.find((r) => r.target === panel)!.frames[1]!;
      expect(to.left).toBe(kind === 'separated' ? '100px' : '20px');
      expect(to.width).toBe(frame.width);
      expect(recorded.find((r) => r.target === source)?.frames[1]?.opacity).toBe(1);
    } finally {
      dispose();
    }
  },
);

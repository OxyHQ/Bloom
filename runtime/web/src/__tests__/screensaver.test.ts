/** @jest-environment jsdom */
// The app's screensaver on the DOM (`screensaver.ts`, docs/screensaver.mdx): the in-app host shows the app's `Screensaver` in a layer of
// its own after the idle with no input while the page is in front, with `\.screensaver` set; the input that wakes it is swallowed (a key's
// down and up, a press's up and click) and the page keeps its focus; a keep-awake hold pauses the idle and counts it again from its end;
// `.burnInDrift()` moves the view along the spec's path.

import { element, type Node } from '../core';
import { $env, environmentValues } from '../environment';
import { root } from '../reactive';
import { m$focusable, m$onMoveCommand } from '../focus';
import {
  keepAwakeHold,
  m$burnInDrift,
  m$keepAwake,
  onScreensaverEnabledChange,
  screensaverEnabled,
  setScreensaverEnabled,
  startScreensaver,
} from '../screensaver';
import { screensaver as spec } from '../tokens.generated';

const IDLE = 60;
const stops: (() => void)[] = [];
let seenHost: unknown;

/** The app's `Screensaver`: a text that says which host draws it. */
function Screensaver(): Node {
  const context = $env(environmentValues.screensaver);
  seenHost = context()?.host;
  const e = document.createElement('div');
  e.textContent = 'screensaver';
  return e as unknown as Node;
}

/** The host started with the view at hand, and the promise its load resolves. */
async function start(options: { system?: boolean; dev?: boolean } = {}): Promise<void> {
  stops.push(startScreensaver(() => Promise.resolve(Screensaver), { idle: IDLE, ...options }));
}

/** The time run on, and the view's load settled. */
async function wait(seconds: number): Promise<void> {
  jest.advanceTimersByTime(seconds * 1000);
  await Promise.resolve();
  await Promise.resolve();
}

function layer(): HTMLElement | null {
  return document.querySelector('[data-bloom-screensaver]');
}

function key(
  type: 'keydown' | 'keyup',
  code: string,
  target: EventTarget = document.body,
  repeat = false,
): KeyboardEvent {
  const event = new KeyboardEvent(type, {
    code,
    key: code,
    repeat,
    bubbles: true,
    cancelable: true,
  });
  target.dispatchEvent(event);
  return event;
}

function press(type: string, target: EventTarget = document.body): Event {
  const event = new MouseEvent(type, { bubbles: true, cancelable: true });
  target.dispatchEvent(event);
  return event;
}

beforeEach(() => {
  jest.useFakeTimers({ doNotFake: ['queueMicrotask', 'nextTick'] });
  seenHost = undefined;
});

afterEach(() => {
  for (const stop of stops.splice(0)) stop();
  jest.useRealTimers();
  document.body.innerHTML = '';
});

test('it shows over the page after the idle, with the app host in the environment', async () => {
  await start();
  await wait(IDLE - 1);
  expect(layer()).toBeNull();
  await wait(1);
  expect(layer()).not.toBeNull();
  expect(layer()!.textContent).toBe('screensaver');
  expect(layer()!.parentElement).toBe(document.body);
  expect(seenHost).toBe('app');
});

test('input counts: the idle starts again from the last one', async () => {
  await start();
  await wait(IDLE - 10);
  key('keydown', 'KeyA');
  key('keyup', 'KeyA');
  await wait(IDLE - 1);
  expect(layer()).toBeNull();
  await wait(1);
  expect(layer()).not.toBeNull();
});

test('the key that wakes it is swallowed, down and up, and the next reaches the page', async () => {
  const heard: string[] = [];
  const listen = (event: Event) => heard.push(`${event.type}:${(event as KeyboardEvent).code}`);
  document.body.addEventListener('keydown', listen);
  document.body.addEventListener('keyup', listen);
  await start();
  await wait(IDLE);
  expect(layer()).not.toBeNull();
  const down = key('keydown', 'Enter');
  expect(down.defaultPrevented).toBe(true);
  expect(layer()).toBeNull();
  // Held: its repeats are the waking key's too.
  key('keydown', 'Enter', document.body, true);
  key('keyup', 'Enter');
  expect(heard).toEqual([]);
  key('keydown', 'Enter');
  key('keyup', 'Enter');
  expect(heard).toEqual(['keydown:Enter', 'keyup:Enter']);
});

test("a new press of the waking key is the page's, though its up never came", async () => {
  const heard: string[] = [];
  document.body.addEventListener('keydown', (event) => heard.push(event.key));
  await start();
  await wait(IDLE);
  key('keydown', 'Enter');
  expect(layer()).toBeNull();
  // No up: the next press of Enter reaches the page.
  key('keydown', 'Enter');
  expect(heard).toEqual(['Enter']);
});

test('the press that wakes it is swallowed to its click, and the page keeps its focus', async () => {
  const field = document.createElement('input');
  document.body.appendChild(field);
  field.focus();
  const clicks: string[] = [];
  document.body.addEventListener('click', () => clicks.push('click'));
  await start();
  await wait(IDLE);
  expect(layer()).not.toBeNull();
  press('pointerdown', layer()!);
  expect(layer()).toBeNull();
  press('pointerup');
  press('mousedown');
  press('mouseup');
  press('click');
  expect(clicks).toEqual([]);
  expect(document.activeElement).toBe(field);
  // The next press is the page's.
  press('pointerdown');
  press('click');
  expect(clicks).toEqual(['click']);
});

test('a directional key goes to its own screen first: one it takes is its own, any other key wakes it', async () => {
  const moves: string[] = [];
  const heard: string[] = [];
  document.body.addEventListener('keydown', (event) => heard.push(event.key));
  const field = document.createElement('input');
  document.body.appendChild(field);
  field.focus();
  /** A screensaver that browses its items with left and right. */
  const Browser = (): Node => {
    const item = m$focusable(element(document.createElement('div') as unknown as Node));
    return m$onMoveCommand(item as unknown as Node, (direction) => {
      moves.push(direction);
    }) as unknown as Node;
  };
  stops.push(startScreensaver(() => Promise.resolve(Browser), { idle: IDLE }));
  await wait(IDLE);
  expect(layer()).not.toBeNull();
  // Its focus is inside it.
  expect(layer()!.contains(document.activeElement)).toBe(true);
  const at = document.activeElement!;
  key('keydown', 'ArrowRight', at);
  key('keyup', 'ArrowRight', at);
  key('keydown', 'ArrowLeft', at);
  key('keyup', 'ArrowLeft', at);
  // Up too (its clock and progress): every arrow is offered to it.
  key('keydown', 'ArrowUp', at);
  key('keyup', 'ArrowUp', at);
  expect(moves).toEqual(['right', 'left', 'up']);
  expect(layer()).not.toBeNull();
  // The centre is never its: it wakes it, swallowed down and up, and the page's focus is back.
  key('keydown', 'Enter', at);
  expect(layer()).toBeNull();
  key('keyup', 'Enter');
  expect(document.activeElement).toBe(field);
  expect(heard).toEqual([]);
});

test('a left key the screensaver does not take wakes it, swallowed', async () => {
  const heard: string[] = [];
  document.body.addEventListener('keyup', (event) => heard.push(event.key));
  await start();
  await wait(IDLE);
  const down = key('keydown', 'ArrowLeft', document.activeElement ?? document.body);
  expect(down.defaultPrevented).toBe(true);
  expect(layer()).toBeNull();
  key('keyup', 'ArrowLeft');
  expect(heard).toEqual([]);
});

test('the person turns it off: it never shows, off takes it away, the choice is kept, and on counts from then', async () => {
  const told: boolean[] = [];
  const stop = onScreensaverEnabledChange(() => told.push(screensaverEnabled()));
  await start();
  await wait(IDLE);
  expect(layer()).not.toBeNull();
  setScreensaverEnabled(false);
  expect(layer()).toBeNull();
  expect(localStorage.getItem('bloom.screensaver.enabled')).toBe('false');
  await wait(IDLE * 3);
  expect(layer()).toBeNull();
  setScreensaverEnabled(true);
  await wait(IDLE - 1);
  expect(layer()).toBeNull();
  await wait(1);
  expect(layer()).not.toBeNull();
  expect(told).toEqual([false, true]);
  stop();
});

test('a keep-awake hold pauses the idle, which counts again from its end', async () => {
  await start();
  const hold = keepAwakeHold();
  hold.set(true);
  await wait(IDLE * 3);
  expect(layer()).toBeNull();
  hold.release();
  await wait(IDLE - 1);
  expect(layer()).toBeNull();
  await wait(1);
  expect(layer()).not.toBeNull();
});

test('.keepAwake() holds while it is drawn and true', async () => {
  await start();
  const stop = root((dispose) => {
    m$keepAwake(element(document.createElement('div') as unknown as Node));
    return dispose;
  });
  await wait(IDLE * 2);
  expect(layer()).toBeNull();
  stop();
  await wait(IDLE);
  expect(layer()).not.toBeNull();
});

test('a hidden page shows nothing, and counts again from its return', async () => {
  let state: DocumentVisibilityState = 'hidden';
  const visibility = jest.spyOn(document, 'visibilityState', 'get').mockImplementation(() => state);
  await start();
  document.dispatchEvent(new Event('visibilitychange'));
  await wait(IDLE * 2);
  expect(layer()).toBeNull();
  state = 'visible';
  document.dispatchEvent(new Event('visibilitychange'));
  await wait(IDLE - 1);
  expect(layer()).toBeNull();
  await wait(1);
  expect(layer()).not.toBeNull();
  visibility.mockRestore();
});

test('a development build shows it at once', async () => {
  await start({ dev: true });
  const debug = (globalThis as { __bloomScreensaver?: { show(): void; wake(): void } })
    .__bloomScreensaver;
  debug!.show();
  await wait(0);
  expect(layer()).not.toBeNull();
  debug!.wake();
  expect(layer()).toBeNull();
});

test('.burnInDrift() moves the view along the spec path, on the compositor', () => {
  const e = m$burnInDrift(element(document.createElement('div') as unknown as Node));
  expect(e.classList.contains('bl-burn-in-drift')).toBe(true);
  expect(e.style.getPropertyValue('--bl-drift')).toBe(`${spec.driftAmplitude}px`);
  expect(e.style.getPropertyValue('--bl-drift-period')).toBe(`${spec.driftPeriod}s`);
});

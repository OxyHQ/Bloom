/** @jest-environment jsdom */
// `BottomAccessory.show(id) { view }`: a view the app's bottom toolbar keeps above its island on every screen (a call minimised),
// written from anywhere and drawn by whatever bar the app has, in place of the bar's own `.accessory` while it is up.
import {
  BottomBar,
  barTab,
  bottomAccessoryHide,
  bottomAccessoryShow,
  m$accessory,
  m$inPanel,
  Text,
} from '../index';
import { resetShellAccessories } from '../bottom-accessory';

/** Signals flush in a microtask. */
const flush = () => Promise.resolve();
const accessoryOf = (bar: HTMLElement) => bar.querySelector('.bl-bottom-accessory') as HTMLElement;

afterEach(() => resetShellAccessories());

test('a view shown from anywhere rides above the island on its own glass, and goes when it is hidden', async () => {
  const bar = BottomBar(barTab('Home', 'home', 'M0 0'), barTab('Chats', 'chats', 'M0 1'));
  document.body.appendChild(bar);
  expect(accessoryOf(bar).childNodes).toHaveLength(0);
  expect(accessoryOf(bar).classList.contains('bl-glass')).toBe(false);
  bottomAccessoryShow('call', () => Text('Alia · 0:42'));
  await flush();
  expect(accessoryOf(bar).textContent).toBe('Alia · 0:42');
  expect(accessoryOf(bar).classList.contains('bl-glass')).toBe(true);
  expect(accessoryOf(bar).hasAttribute('data-shell')).toBe(true);
  bottomAccessoryHide('call');
  await flush();
  expect(accessoryOf(bar).childNodes).toHaveLength(0);
  expect(accessoryOf(bar).classList.contains('bl-glass')).toBe(false);
  bar.remove();
});

test("it takes the bar's own accessory's place while it is up, and gives it back", async () => {
  const bar = BottomBar(barTab('Home', 'home', 'M0 0'));
  m$accessory(bar, Text('Now playing'));
  document.body.appendChild(bar);
  expect(accessoryOf(bar).textContent).toBe('Now playing');
  bottomAccessoryShow('call', () => Text('On a call'));
  await flush();
  expect(accessoryOf(bar).textContent).toBe('On a call');
  bottomAccessoryHide('call');
  await flush();
  expect(accessoryOf(bar).textContent).toBe('Now playing');
  bar.remove();
});

test('the one shown last is in front; hiding it gives the one before it back; shown again under its id, it is replaced in its place', async () => {
  const bar = BottomBar(barTab('Home', 'home', 'M0 0'));
  document.body.appendChild(bar);
  bottomAccessoryShow('music', () => Text('Song'));
  await flush();
  bottomAccessoryShow('call', () => Text('Call'));
  await flush();
  expect(accessoryOf(bar).textContent).toBe('Call');
  bottomAccessoryShow('music', () => Text('Next song'));
  await flush();
  expect(accessoryOf(bar).textContent).toBe('Call');
  bottomAccessoryHide('call');
  await flush();
  expect(accessoryOf(bar).textContent).toBe('Next song');
  bottomAccessoryHide('nothing');
  await flush();
  expect(accessoryOf(bar).textContent).toBe('Next song');
  bar.remove();
});

test("each bar builds the view itself, and a panel's bar draws none", async () => {
  const stack = BottomBar(barTab('Home', 'home', 'M0 0'));
  const other = BottomBar(barTab('Home', 'home', 'M0 0'));
  const panel = m$inPanel(BottomBar());
  document.body.append(stack, other, panel);
  bottomAccessoryShow('call', () => Text('Call'));
  await flush();
  expect(accessoryOf(stack).textContent).toBe('Call');
  expect(accessoryOf(other).textContent).toBe('Call');
  expect(accessoryOf(stack).firstChild).not.toBe(accessoryOf(other).firstChild);
  expect(accessoryOf(panel).childNodes).toHaveLength(0);
  for (const bar of [stack, other, panel]) bar.remove();
});

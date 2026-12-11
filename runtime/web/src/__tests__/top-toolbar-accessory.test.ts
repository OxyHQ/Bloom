/** @jest-environment jsdom */
import { $signal, $switch, m$accessory, m$topToolbar, Text, TopToolbar, VStack } from '../index';

const flush = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

test(".accessory { … } draws its row under the bar's row, in the toolbar's own box", () => {
  const bar = m$accessory(TopToolbar('Clarity'), Text('Jobs'), Text('Reports'));
  const children = [...bar.children];
  const row = bar.querySelector(':scope > .bl-top-toolbar-row');
  const accessory = bar.querySelector(':scope > .bl-top-toolbar-accessory') as HTMLElement;
  expect(accessory).not.toBeNull();
  // After the row, in the flow: the bar's edge, veil and border cover it, and the content starts under it.
  expect(children.indexOf(accessory)).toBeGreaterThan(children.indexOf(row as Element));
  expect(accessory.textContent).toBe('JobsReports');
});

test('a toolbar whose only content is its accessory is not empty: the screen keeps it', async () => {
  const bar = m$accessory(TopToolbar(), Text('Tabs'));
  const screen = m$topToolbar(VStack(Text('Body')), bar) as HTMLElement;
  document.body.appendChild(screen);
  try {
    await flush();
    expect(bar.hasAttribute('data-empty')).toBe(false);
    expect(screen.getAttribute('data-toolbar')).toBe('content');
  } finally {
    screen.remove();
  }
});

test('a toolbar without an accessory draws none', async () => {
  const bar = TopToolbar('Usage');
  const screen = m$topToolbar(VStack(Text('Body')), bar) as HTMLElement;
  document.body.appendChild(screen);
  try {
    await flush();
    expect(bar.querySelector('.bl-top-toolbar-accessory')).toBeNull();
  } finally {
    screen.remove();
  }
});

test('a toolbar with no title, no control and no accessory is still empty', async () => {
  const bar = TopToolbar();
  const screen = m$topToolbar(VStack(Text('Body')), bar) as HTMLElement;
  document.body.appendChild(screen);
  try {
    await flush();
    expect(bar.hasAttribute('data-empty')).toBe(true);
  } finally {
    screen.remove();
  }
});

test('an accessory that draws nothing leaves the bar as it is without one', async () => {
  const [shown, setShown] = $signal(false);
  const bar = m$accessory(
    TopToolbar(),
    $switch(() => (shown() ? 0 : 1), [() => Text('Filtered'), () => null]),
  );
  const screen = m$topToolbar(VStack(Text('Body')), bar) as HTMLElement;
  document.body.appendChild(screen);
  try {
    await flush();
    expect(bar.hasAttribute('data-empty')).toBe(true);
    setShown(true);
    await flush();
    expect(bar.hasAttribute('data-empty')).toBe(false);
    expect(bar.querySelector('.bl-top-toolbar-accessory')!.textContent).toBe('Filtered');
  } finally {
    screen.remove();
  }
});

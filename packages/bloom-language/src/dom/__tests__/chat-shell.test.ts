/** @jest-environment jsdom */
jest.mock('../../../../../src/fonts/font-urls.web', () => ({}));

import { $signal, AiChatShell, m$navOpen, mount } from '../index';
import { onCleanup } from '../reactive';

it('constructs only the active layout and keeps an opened mobile sidebar stable on reveal', async () => {
  const media = new EventTarget();
  let width = 390;
  const query = Object.defineProperty(media, 'matches', { get: () => width >= 1024 });
  const original = window.matchMedia;
  window.matchMedia = () => query as MediaQueryList;
  const [open, setOpen] = $signal(false);
  const mounted: string[] = [];
  const removed: string[] = [];
  const sidebar = (kind: string) => {
    mounted.push(kind);
    onCleanup(() => removed.push(kind));
    const field = document.createElement('input');
    field.setAttribute('aria-label', kind);
    return field;
  };
  const options = {
    get sidebar() {
      return sidebar('desktop');
    },
    get mobileSidebar() {
      return sidebar('mobile');
    },
  };
  const dispose = mount(
    () => m$navOpen(AiChatShell('Conversation', options), [open, setOpen]),
    document.body,
  );
  try {
    const input = () => document.querySelector('nav input') as HTMLInputElement | null;
    expect(input()).toBeNull();
    expect(mounted).toEqual([]);
    width = 1180;
    media.dispatchEvent(new Event('change'));
    expect(input()?.getAttribute('aria-label')).toBe('desktop');
    width = 390;
    media.dispatchEvent(new Event('change'));
    expect(input()).toBeNull();
    expect(removed).toEqual(['desktop']);
    setOpen(true);
    await Promise.resolve();
    const field = input()!;
    expect(field.getAttribute('aria-label')).toBe('mobile');
    field.value = 'History';
    setOpen(false);
    await Promise.resolve();
    expect(document.querySelector('nav')?.inert).toBe(true);
    setOpen(true);
    await Promise.resolve();
    expect(input()).toBe(field);
    expect(input()?.value).toBe('History');
    expect(mounted).toEqual(['desktop', 'mobile']);
  } finally {
    dispose();
    window.matchMedia = original;
  }
  expect(removed).toEqual(['desktop', 'mobile']);
});

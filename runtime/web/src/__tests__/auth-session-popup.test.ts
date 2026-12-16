/** @jest-environment jsdom */
// A `Browser.openAuthSession` popup on the web (`stdlib/Bloom/browser-window.ts`): back at the address its opener waits for, the
// popup's own app hands that address to the opener as it starts and draws nothing, so it never finishes the sign-in itself. Any
// other page, or an opener that waits for another address, draws as always.

import { mount } from '../core';

const view = () => {
  const drawn = document.createElement('p');
  drawn.textContent = 'drawn';
  return drawn;
};

afterEach(() => {
  (window as { opener: unknown }).opener = null;
  document.body.innerHTML = '';
});

test('hands the address to the opener that waits for it, and draws nothing', () => {
  const taken: unknown[] = [];
  (window as { opener: unknown }).opener = {
    __bloomAuthSession: (href: unknown) => {
      taken.push(href);
      return true;
    },
  };
  const root = document.createElement('div');
  document.body.appendChild(root);
  mount(view, root);
  expect(taken).toEqual([window.location.href]);
  expect(root.textContent).toBe('');
});

test('draws when the opener waits for another address, or none', () => {
  (window as { opener: unknown }).opener = { __bloomAuthSession: () => false };
  const root = document.createElement('div');
  document.body.appendChild(root);
  mount(view, root);
  expect(root.textContent).toBe('drawn');
  (window as { opener: unknown }).opener = {};
  const other = document.createElement('div');
  document.body.appendChild(other);
  mount(view, other);
  expect(other.textContent).toBe('drawn');
});

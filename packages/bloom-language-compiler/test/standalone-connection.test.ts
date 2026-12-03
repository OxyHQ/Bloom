/** @jest-environment jsdom */
import { observeConnection } from '../crates/bloomc/src/dom/connection-status';
import messages from '../crates/native/runtime/connection-messages.json';

beforeEach(() => {
  jest.useFakeTimers();
  document.body.innerHTML = '<div role="status"></div><main><input></main>';
});
afterEach(() => {
  jest.restoreAllMocks();
  jest.useRealTimers();
  document.body.replaceChildren();
});
it('handles offline boot, interrupted recovery and disposal without disturbing the focused draft', () => {
  const online = jest.spyOn(window.navigator, 'onLine', 'get').mockReturnValue(false);
  jest.spyOn(window.navigator, 'languages', 'get').mockReturnValue(['es-MX']);
  const notice = document.querySelector<HTMLElement>('[role=status]')!;
  const draft = document.querySelector('input')!;
  draft.value = 'borrador';
  draft.focus();
  draft.setSelectionRange(1, 4);
  const stop = observeConnection(notice, messages);
  expect(notice.textContent).toBe(messages.es.offline);
  expect(notice.lang).toBe('es');
  online.mockReturnValue(true);
  window.dispatchEvent(new Event('online'));
  expect(notice.textContent).toBe(messages.es.restored);
  jest.advanceTimersByTime(2499);
  window.dispatchEvent(new Event('online'));
  jest.advanceTimersByTime(1);
  expect(notice.textContent).toBe('');
  online.mockReturnValue(false);
  window.dispatchEvent(new Event('pageshow'));
  online.mockReturnValue(true);
  window.dispatchEvent(new Event('online'));
  online.mockReturnValue(false);
  window.dispatchEvent(new Event('offline'));
  jest.advanceTimersByTime(2500);
  expect(notice.textContent).toBe(messages.es.offline);
  expect(document.activeElement).toBe(draft);
  expect([draft.value, draft.selectionStart, draft.selectionEnd]).toEqual(['borrador', 1, 4]);
  stop();
  online.mockReturnValue(true);
  window.dispatchEvent(new Event('online'));
  expect(notice.textContent).toBe(messages.es.offline);
});
it('mounts silently online and resolves the next supported language without creating a second region', () => {
  const notice = document.querySelector<HTMLElement>('[role=status]')!;
  const online = jest.spyOn(window.navigator, 'onLine', 'get').mockReturnValue(true);
  const languages = jest
    .spyOn(window.navigator, 'languages', 'get')
    .mockReturnValue(['xx', 'fr-CA']);
  const stop = observeConnection(notice, messages);
  expect(notice.textContent).toBe('');
  online.mockReturnValue(false);
  window.dispatchEvent(new Event('offline'));
  expect(notice.textContent).toBe(messages.fr.offline);
  languages.mockReturnValue(['xx']);
  window.dispatchEvent(new Event('languagechange'));
  expect(notice.textContent).toBe(messages.en.offline);
  expect(document.querySelectorAll('[role=status]')).toHaveLength(1);
  stop();
});

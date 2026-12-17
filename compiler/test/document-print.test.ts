/**
 * @jest-environment jsdom
 *
 * `printDocument(html:title:)` on the web (stdlib/Bloom/document-picker.web.ts): the document is printed from a hidden frame that may not
 * run script (`sandbox` without `allow-scripts`), never written into a window that shares the app's origin; the frame goes afterwards.
 */
import { documentPrint } from '../../stdlib/Bloom/document-picker.web';

afterEach(() => {
  jest.useRealTimers();
  document.body.innerHTML = '';
});

it('prints from a sandboxed frame that runs nothing, then removes it', async () => {
  jest.useFakeTimers();
  const html =
    '<!DOCTYPE html><html><body><img src=x onerror="parent.hacked = 1"><p>Hello</p></body></html>';
  const printing = documentPrint(html, 'Hello');
  const frame = document.body.querySelector('iframe');
  expect(frame).not.toBeNull();
  const sandbox = frame?.getAttribute('sandbox')?.split(/\s+/) ?? [];
  expect(sandbox).toContain('allow-same-origin');
  expect(sandbox).not.toContain('allow-scripts');
  expect(frame?.getAttribute('srcdoc')).toBe(html);
  expect(frame?.getAttribute('aria-hidden')).toBe('true');
  const print = jest.fn();
  Object.defineProperty(frame, 'contentWindow', { value: { focus: jest.fn(), print } });
  frame?.onload?.(new Event('load'));
  await printing;
  expect(print).toHaveBeenCalledTimes(1);
  expect((window as { hacked?: number }).hacked).toBeUndefined();
  jest.advanceTimersByTime(1000);
  expect(document.body.querySelector('iframe')).toBeNull();
});

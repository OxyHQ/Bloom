/**
 * @jest-environment jsdom
 */
// `FileDrop(onDrop:onPaste:)` (stdlib/Bloom/FileDrop.bloom) on the web: a paste into the content that carries files hands every file
// over as a drop does (its `blob:` URL, name, size and MIME type) and keeps the browser from writing it into the field; a paste of
// words alone is the field's. jsdom has no `DataTransfer`, so each paste carries a clipboard of its own.

import { fileDropSurface, filePasteSurface } from '../../stdlib/Bloom/file-drop';

type Item = { kind: 'file' | 'string'; type: string; file?: File };

/** A paste fired at `target` (it bubbles, as the focused field's does), carrying `items`; whether its default was kept. */
function paste(target: HTMLElement, items: readonly Item[]): boolean {
  const event = new Event('paste', { bubbles: true, cancelable: true });
  Object.defineProperty(event, 'clipboardData', {
    value: {
      items: items.map((item) => ({
        kind: item.kind,
        type: item.type,
        getAsFile: () => item.file ?? null,
      })),
    },
  });
  return target.dispatchEvent(event);
}

let made = 0;
beforeAll(() => {
  (URL as unknown as { createObjectURL: (file: File) => string }).createObjectURL = (file: File) =>
    `blob:test/${++made}-${file.name}`;
});

function composer(): { box: HTMLElement; field: HTMLTextAreaElement } {
  const box = document.createElement('div');
  const field = document.createElement('textarea');
  box.appendChild(field);
  document.body.appendChild(box);
  return { box, field };
}

it('hands over every file pasted into a field of the content, a picture or any other, and keeps it out of the field', () => {
  const { box, field } = composer();
  const pasted: string[][] = [];
  expect(filePasteSurface((flat) => pasted.push(flat), box)).toBe(box);
  const picture = new File(['png'], 'shot.png', { type: 'image/png' });
  const sheet = new File(['%PDF-1.7'], 'plan.pdf', { type: 'application/pdf' });
  const kept = paste(field, [
    { kind: 'string', type: 'text/html' },
    { kind: 'file', type: 'image/png', file: picture },
    { kind: 'file', type: 'application/pdf', file: sheet },
  ]);
  expect(kept).toBe(false);
  expect(pasted).toEqual([
    [
      expect.stringMatching(/^blob:test\/\d+-shot\.png$/),
      'shot.png',
      '3',
      'image/png',
      expect.stringMatching(/^blob:test\/\d+-plan\.pdf$/),
      'plan.pdf',
      '8',
      'application/pdf',
    ],
  ]);
});

it('leaves a paste of words to the field', () => {
  const { box, field } = composer();
  const pasted: string[][] = [];
  filePasteSurface((flat) => pasted.push(flat), box);
  expect(paste(field, [{ kind: 'string', type: 'text/plain' }])).toBe(true);
  expect(paste(field, [])).toBe(true);
  expect(pasted).toEqual([]);
});

it('is the same element as the drop takes, so one composer takes both', () => {
  const { box, field } = composer();
  const pasted: string[][] = [];
  const surface = fileDropSurface(
    () => {},
    filePasteSurface(
      (flat) => pasted.push(flat),
      () => box,
    ),
  );
  expect(surface).toBe(box);
  paste(field, [
    { kind: 'file', type: 'image/gif', file: new File(['g'], 'a.gif', { type: 'image/gif' }) },
  ]);
  expect(pasted.map((flat) => flat[1])).toEqual(['a.gif']);
});

/** @jest-environment jsdom */
// A media's toolbar (`TopToolbar(view).presentation(.media)`): the head of a piece of media drawn over it where it is written (a story's
// author, time, sound and menu over its picture), in the flow as a section's toolbar is. It speaks for no screen (no Back, no grabber, no
// header of the sheet), its title is the app's view as it is, and it ends with the close of the sheet the media is shown in, drawn as the
// media's own controls are: the glyph alone, plain, white over the picture. jsdom lays nothing out; the row is measured in a browser.
import {
  $r,
  $signal,
  BottomSheet,
  Button,
  HStack,
  Icon,
  m$iconOnly,
  m$label,
  m$presentation,
  m$style,
  m$toolbar,
  mount,
  Text,
  TopToolbar,
  VStack,
} from '../index';
import { GlyphMoreVert } from '../glyphs';
import { m$sheet } from '../sheet';
import { STYLESHEET } from '../styles.generated';

const flush = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

const more = () => m$label(m$style(m$iconOnly(Button(Icon(GlyphMoreVert))), 'plain'), 'More');
const head = () =>
  m$toolbar(m$presentation(TopToolbar(HStack(Text('Lena'), Text('5h'))), 'media'), more());

test("in a sheet, a media's toolbar ends with the sheet's close, plain and white, and is not the sheet's header", async () => {
  const [open, setOpen] = $signal(true);
  const app = document.body.appendChild(document.createElement('div'));
  const dispose = mount(
    () =>
      m$sheet(
        Button(Text('Open')),
        open,
        (() => BottomSheet(VStack(head(), Text('Picture')))) as never,
        $r(() => ({ onDismiss: () => setOpen(false) })),
      ),
    app,
  );
  try {
    await flush();
    const bar = document.querySelector<HTMLElement>('.bl-media-toolbar')!;
    expect(bar.classList.contains('bl-top-toolbar')).toBe(false);
    expect(bar.dataset.presentation).toBe('media');
    expect(bar.hasAttribute('data-sheet-header')).toBe(false);
    expect(bar.querySelector('.bl-top-toolbar-back, .bl-top-toolbar-grabber')).toBeNull();
    // The title is the app's view, no heading of its own.
    const title = bar.querySelector('.bl-top-toolbar-title')!;
    expect(title.hasAttribute('role')).toBe(false);
    expect(title.textContent).toBe('Lena5h');
    // Its items as written, then the close: the glyph alone, plain, neutral, white.
    const buttons = [...bar.querySelectorAll<HTMLElement>('.bl-top-toolbar-trailing > button')];
    expect(buttons.map((b) => b.getAttribute('aria-label'))).toEqual(['More', 'Close']);
    const close = buttons[1]!;
    for (const look of ['bl-button-plain', 'bl-tone-neutral', 'bl-button-icon-only'])
      expect(close.classList.contains(look)).toBe(true);
    expect(close.classList.contains('bl-button-glass')).toBe(false);
    expect(
      close.querySelector<HTMLElement>('.bl-icon, svg')?.closest('[style*="color"]'),
    ).not.toBeNull();
    expect(buttons[0]!.classList.contains('bl-button-glass')).toBe(false);
    // The close closes the sheet.
    close.click();
    expect(open()).toBe(false);
  } finally {
    dispose();
    app.remove();
  }
});

test("outside a sheet a media's toolbar has no close, and it speaks for no screen", async () => {
  const column = VStack(head(), Text('Picture'));
  document.body.appendChild(column);
  try {
    await flush();
    const bar = column.firstElementChild as HTMLElement;
    expect(bar.classList.contains('bl-media-toolbar')).toBe(true);
    expect(bar.querySelector('.bl-top-toolbar-close')).toBeNull();
    expect(column.hasAttribute('data-toolbar')).toBe(false);
  } finally {
    column.remove();
  }
});

test("the media's toolbar is in the flow, its title the app's view across the title's room", () => {
  expect(STYLESHEET).toContain(
    '.bl-media-toolbar{display:flex;flex-direction:column;align-self:stretch;min-width:0}',
  );
  expect(STYLESHEET).toContain(
    '.bl-media-toolbar>.bl-top-toolbar-row{min-height:0;padding-inline:0}',
  );
  expect(STYLESHEET).toContain(
    '.bl-media-toolbar .bl-top-toolbar-title{display:block;overflow:visible;font:inherit;white-space:normal;text-overflow:clip}',
  );
  expect(STYLESHEET).toContain(
    '.bl-media-toolbar :is(.bl-top-toolbar-title-text,.bl-top-toolbar-title-name){display:contents}',
  );
});

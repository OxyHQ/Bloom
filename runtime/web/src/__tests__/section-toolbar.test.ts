/** @jest-environment jsdom */
// A section's toolbar (`TopToolbar(title).presentation(.section)`): a section's title and its trailing actions in the flow of the content (a feed band's
// "Who to follow" and its "See more"). It speaks for no screen, sheet or dialog: they never take it for theirs, so it gets no Back, no close and no
// grabber, and the screen it is drawn in keeps its own toolbar's state. jsdom lays nothing out; the row is measured on the Pixel.
import {
  $r,
  $signal,
  BottomSheet,
  Button,
  m$presentation,
  m$style,
  m$toolbar,
  m$topToolbar,
  mount,
  Text,
  TopToolbar,
  VStack,
} from '../index';
import { m$sheet } from '../sheet';
import { STYLESHEET } from '../styles.generated';

const flush = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

const section = (title: string, action: string) =>
  m$toolbar(m$presentation(TopToolbar(title), 'section'), m$style(Button(Text(action)), 'subtle'));

test('a section toolbar is a section heading with its actions as written, not a screen toolbar', async () => {
  const column = VStack(section('Who to follow', 'See more'), Text('Cards'));
  document.body.appendChild(column);
  try {
    await flush();
    const bar = column.firstElementChild as HTMLElement;
    expect(bar.classList.contains('bl-section-toolbar')).toBe(true);
    expect(bar.classList.contains('bl-top-toolbar')).toBe(false);
    expect(bar.dataset.presentation).toBe('section');
    const heading = bar.querySelector('.bl-top-toolbar-title')!;
    expect(heading.getAttribute('role')).toBe('heading');
    expect(heading.getAttribute('aria-level')).toBe('2');
    expect(heading.textContent).toBe('Who to follow');
    // Its Button keeps the look it was given: a section's items are not the floating toolbar's glass islands.
    const button = bar.querySelector<HTMLElement>('.bl-top-toolbar-trailing > .bl-button')!;
    expect(button.classList.contains('bl-button-subtle')).toBe(true);
    expect(button.classList.contains('bl-button-glass')).toBe(false);
    // The column it is drawn in is no screen whose toolbar it would describe.
    expect(column.hasAttribute('data-toolbar')).toBe(false);
  } finally {
    column.remove();
  }
});

test("in a sheet, the screen's toolbar keeps the close and the header; a section toolbar in its content gets neither", async () => {
  const [open, setOpen] = $signal(true);
  const app = document.body.appendChild(document.createElement('div'));
  const dispose = mount(
    () =>
      m$sheet(
        Button(Text('Open')),
        open,
        (() =>
          BottomSheet(
            m$topToolbar(
              VStack(section('Suggested', 'See all'), Text('Rows')),
              m$toolbar(TopToolbar('Replies'), Button(Text('Sort'))),
            ),
          )) as never,
        $r(() => ({ onDismiss: () => setOpen(false) })),
      ),
    app,
  );
  try {
    await flush();
    const panel = document.querySelector<HTMLElement>('.bl-bottom-sheet-root > .bl-dialog')!;
    const screenBar = panel.querySelector<HTMLElement>(
      '.bl-sheet-content .bl-top-toolbar-screen > .bl-top-toolbar',
    )!;
    expect(screenBar.hasAttribute('data-sheet-header')).toBe(true);
    expect(
      [...screenBar.querySelectorAll('.bl-top-toolbar-trailing > button')].map(
        (b) => b.getAttribute('aria-label') ?? b.textContent,
      ),
    ).toEqual(['Sort', 'Close']);
    const sectionBar = panel.querySelector<HTMLElement>('.bl-section-toolbar')!;
    expect(sectionBar.hasAttribute('data-sheet-header')).toBe(false);
    expect(
      sectionBar.querySelector(
        '.bl-top-toolbar-close, .bl-top-toolbar-back, .bl-top-toolbar-grabber',
      ),
    ).toBeNull();
    expect(
      [...sectionBar.querySelectorAll('.bl-top-toolbar-trailing > button')].map(
        (b) => b.textContent,
      ),
    ).toEqual(['See all']);
  } finally {
    dispose();
    app.remove();
  }
});

test('the section toolbar is in the flow: no inset, no row height, no safe area and no edge of its own', () => {
  expect(STYLESHEET).toContain(
    '.bl-section-toolbar{display:flex;flex-direction:column;align-self:stretch;min-width:0}',
  );
  expect(STYLESHEET).toContain(
    '.bl-section-toolbar>.bl-top-toolbar-row{min-height:0;padding-inline:0}',
  );
  expect(STYLESHEET).toContain(
    '.bl-section-toolbar .bl-top-toolbar-title{font-family:var(--bloom-font-sans);font-weight:700;line-height:24px}',
  );
});

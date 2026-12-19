/** @jest-environment jsdom */
// `.rootToolbarTrailing { view }` (`environmentValues.rootToolbarTrailing`, `top-toolbar.ts`): a shell gives every screen's top toolbar inside a control
// at its end, after the screen's own actions (Gemies' notification bell, on every page and in the conversation). Each toolbar builds its own, a pushed
// screen's too; a sheet, a dialog, a section and a media toolbar draw none, and `none` on a screen takes it away there.
import {
  $provide,
  $signal,
  BottomSheet,
  Button,
  environmentValues,
  Icon,
  m$presentation,
  m$sheet,
  m$toolbar,
  m$topToolbar,
  mount,
  ScrollView,
  Text,
  TopToolbar,
} from '../index';
import { GlyphMetaFbArrowleft } from '../glyphs';
import { STYLESHEET } from '../styles.generated';

const flush = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

function host(): HTMLElement {
  const app = document.createElement('div');
  document.body.append(app);
  return app;
}

/** The shell's control: a button named Notifications, as a bell is. */
const bell = () => {
  const button = Button(Icon(GlyphMetaFbArrowleft));
  button.setAttribute('aria-label', 'Notifications');
  return button;
};

const trailingOf = (toolbar: Element) =>
  toolbar.querySelector<HTMLElement>('.bl-top-toolbar-trailing')!;

test("a screen's toolbar ends with the shell's control, after its own actions; a toolbar outside the shell has none", () => {
  const app = host();
  const dispose = mount(
    () => [
      $provide([[environmentValues.rootToolbarTrailing, bell]], () =>
        m$topToolbar(
          ScrollView(Text('Inbox')),
          m$toolbar(TopToolbar('Inbox'), Button(Text('New'))),
        ),
      ),
      m$topToolbar(ScrollView(Text('Other')), TopToolbar('Other')),
    ],
    app,
  );
  try {
    const [inside, outside] = [...app.querySelectorAll('.bl-top-toolbar')];
    const last = trailingOf(inside!).lastElementChild!;
    expect(last.classList.contains('bl-top-toolbar-root-trailing')).toBe(true);
    expect(last.querySelector('[aria-label="Notifications"]')).not.toBeNull();
    // The screen's own action comes first.
    expect(trailingOf(inside!).firstElementChild?.textContent).toBe('New');
    expect(outside!.querySelector('.bl-top-toolbar-root-trailing')).toBeNull();
    expect(STYLESHEET).toContain('.bl-top-toolbar-root-trailing{display:contents}');
  } finally {
    dispose();
    app.remove();
  }
});

test("a pushed screen's toolbar ends with it too, and `none` on a screen inside takes it away there", () => {
  const app = host();
  const dispose = mount(
    () =>
      $provide([[environmentValues.rootToolbarTrailing, bell]], () => [
        $provide([[environmentValues.navigationBack, () => {}]], () =>
          m$topToolbar(ScrollView(Text('Post')), TopToolbar('Post')),
        ),
        $provide([[environmentValues.rootToolbarTrailing, undefined]], () =>
          m$topToolbar(ScrollView(Text('Player')), TopToolbar('Player')),
        ),
      ]),
    app,
  );
  try {
    const [pushed, bare] = [...app.querySelectorAll('.bl-top-toolbar')];
    expect(pushed!.querySelector('.bl-top-toolbar-back')).not.toBeNull();
    expect(trailingOf(pushed!).querySelector('[aria-label="Notifications"]')).not.toBeNull();
    expect(bare!.querySelector('.bl-top-toolbar-root-trailing')).toBeNull();
  } finally {
    dispose();
    app.remove();
  }
});

test("the shell's control is the host's: a toolbar that holds only it gives way to one with content", async () => {
  const app = host();
  const dispose = mount(
    () =>
      $provide([[environmentValues.rootToolbarTrailing, bell]], () =>
        m$topToolbar(ScrollView(Text('Body')), TopToolbar()),
      ),
    app,
  );
  try {
    await flush();
    expect(app.querySelector('.bl-top-toolbar-screen')?.getAttribute('data-toolbar')).toBe('back');
  } finally {
    dispose();
    app.remove();
  }
});

test("a section's, a media's and a sheet's toolbar draw none, though the shell is around them", async () => {
  const [open, setOpen] = $signal(false);
  const app = host();
  const dispose = mount(
    () =>
      $provide([[environmentValues.rootToolbarTrailing, bell]], () => [
        m$presentation(TopToolbar('Who to follow'), 'section'),
        m$presentation(TopToolbar('Story'), 'media'),
        m$sheet(Button(Text('Ask')), open, () =>
          BottomSheet(m$topToolbar(ScrollView(Text('Alia')), TopToolbar('Alia'))),
        ),
      ]),
    app,
  );
  try {
    setOpen(true);
    await flush();
    expect(app.querySelector('.bl-top-toolbar-root-trailing')).toBeNull();
    const sheetBar = document.querySelector('.bl-sheet-content .bl-top-toolbar');
    expect(sheetBar?.querySelector('.bl-top-toolbar-close')).not.toBeNull();
    expect(sheetBar?.querySelector('.bl-top-toolbar-root-trailing')).toBeNull();
  } finally {
    dispose();
    app.remove();
  }
});

/** @jest-environment jsdom */
// `.rootToolbarLeading { view }` (`environmentValues.rootToolbarLeading`, `top-toolbar.ts`): a shell gives its root screens' top toolbars a control in
// Back's place (BloomUI's `AppShell(menuButton: true)`: the sidebar's menu button). Each toolbar builds its own; a pushed screen's Back hides it, a hidden
// Back shows it, and a sheet, a dialog, a section and a media toolbar draw none.
import {
  $env,
  $provide,
  $r,
  $signal,
  BottomSheet,
  Button,
  Dialog,
  environmentValues,
  Icon,
  m$presented,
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

/** The shell's control: a button named Menu, as `SidebarMenuButton` is. */
const menu = () => {
  const button = Button(Icon(GlyphMetaFbArrowleft));
  button.setAttribute('aria-label', 'Menu');
  return button;
};

const leadingOf = (toolbar: Element) =>
  toolbar.querySelector<HTMLElement>('.bl-top-toolbar-leading')!;

test("a root screen's toolbar leads with the shell's control, and a toolbar outside the shell has none", () => {
  const app = host();
  const dispose = mount(
    () => [
      $provide([[environmentValues.rootToolbarLeading, menu]], () =>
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
    const slot = leadingOf(inside!).firstElementChild!;
    expect(slot.classList.contains('bl-top-toolbar-root-leading')).toBe(true);
    expect(slot.querySelector('[aria-label="Menu"]')).not.toBeNull();
    expect(outside!.querySelector('.bl-top-toolbar-root-leading')).toBeNull();
  } finally {
    dispose();
    app.remove();
  }
});

test('each toolbar builds its own control, and `none` on a screen inside takes it away there', () => {
  const app = host();
  const dispose = mount(
    () =>
      $provide([[environmentValues.rootToolbarLeading, menu]], () => [
        m$topToolbar(ScrollView(Text('One')), TopToolbar('One')),
        m$topToolbar(ScrollView(Text('Two')), TopToolbar('Two')),
        $provide([[environmentValues.rootToolbarLeading, undefined]], () =>
          m$topToolbar(ScrollView(Text('Player')), TopToolbar('Player')),
        ),
      ]),
    app,
  );
  try {
    const bars = [...app.querySelectorAll('.bl-top-toolbar')];
    const menus = bars.map((bar) => bar.querySelector('[aria-label="Menu"]'));
    expect(menus[0]).not.toBeNull();
    expect(menus[1]).not.toBeNull();
    expect(menus[0]).not.toBe(menus[1]);
    expect(menus[2]).toBeNull();
  } finally {
    dispose();
    app.remove();
  }
});

test("a pushed screen's toolbar holds it with its Back, and the stylesheet draws only one of them", () => {
  const app = host();
  const dispose = mount(
    () =>
      $provide(
        [
          [environmentValues.rootToolbarLeading, menu],
          [environmentValues.navigationBack, () => {}],
        ],
        () => m$topToolbar(ScrollView(Text('Post')), TopToolbar('Post')),
      ),
    app,
  );
  try {
    const leading = leadingOf(app.querySelector('.bl-top-toolbar')!);
    expect(leading.querySelector(':scope > .bl-top-toolbar-back')).not.toBeNull();
    expect(leading.querySelector(':scope > .bl-top-toolbar-root-leading')).not.toBeNull();
    // Decided by CSS from the first frame: a Back drawn hides the shell's control; a Back hidden (`[data-no-back]`, a root of its own) shows it.
    expect(STYLESHEET).toContain(
      '.bl-top-toolbar-leading:has(>.bl-top-toolbar-back)>.bl-top-toolbar-root-leading{display:none}',
    );
    expect(STYLESHEET).toContain(
      '[data-no-back] .bl-top-toolbar-leading>.bl-top-toolbar-root-leading{display:contents}',
    );
  } finally {
    dispose();
    app.remove();
  }
});

test("the shell's control is the host's, as Back is: a toolbar that holds only it gives way to one with content", async () => {
  const app = host();
  const dispose = mount(
    () =>
      $provide([[environmentValues.rootToolbarLeading, menu]], () =>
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

test("a section's and a media's toolbar draw none", () => {
  const app = host();
  const dispose = mount(
    () =>
      $provide([[environmentValues.rootToolbarLeading, menu]], () => [
        m$presentation(TopToolbar('Who to follow'), 'section'),
        m$presentation(TopToolbar('Story'), 'media'),
      ]),
    app,
  );
  try {
    expect(app.querySelector('.bl-top-toolbar-root-leading')).toBeNull();
  } finally {
    dispose();
    app.remove();
  }
});

test("a sheet's toolbar and a dialog's draw none, though the shell is around them", async () => {
  const [sheetOpen, setSheetOpen] = $signal(false);
  const app = host();
  const dispose = mount(
    () =>
      $provide([[environmentValues.rootToolbarLeading, menu]], () =>
        m$sheet(Button(Text('Ask')), sheetOpen, () =>
          BottomSheet(m$topToolbar(ScrollView(Text('Alia')), TopToolbar('Alia'))),
        ),
      ),
    app,
  );
  // A dialog's content is built where it is written, inside the shell: the dialog takes the control away when it gives its close.
  const [dialogOpen, setDialogOpen] = $signal(false);
  const holder = ScrollView();
  holder.appendChild(
    $provide([[environmentValues.rootToolbarLeading, menu]], () =>
      m$topToolbar(ScrollView(Text('Settings')), TopToolbar('Settings')),
    ),
  );
  expect(holder.querySelector('.bl-top-toolbar-root-leading')).not.toBeNull();
  const dialog = m$presented(Dialog(holder), [dialogOpen, setDialogOpen] as const);
  document.body.append(dialog);
  try {
    setSheetOpen(true);
    setDialogOpen(true);
    await flush();
    const sheetBar = document.querySelector('.bl-sheet-content .bl-top-toolbar');
    expect(sheetBar?.querySelector('.bl-top-toolbar-close')).not.toBeNull();
    expect(sheetBar?.querySelector('.bl-top-toolbar-root-leading')).toBeNull();
    const dialogBar = holder.querySelector('.bl-top-toolbar');
    expect(dialogBar?.querySelector('.bl-top-toolbar-close')).not.toBeNull();
    expect(dialogBar?.querySelector('.bl-top-toolbar-root-leading')).toBeNull();
  } finally {
    dialog.remove();
    dispose();
    app.remove();
  }
});

test("a state of the screen's own takes the shell's place while it lasts, in the same slot, and gives it back", async () => {
  // What `.replacesRootToolbarLeading(selecting) { Close }` provides (`emit/dom.rs`): the screen's control while the state holds, else the
  // shell's, read where the value is made.
  const [selecting, setSelecting] = $signal(false);
  const close = () => {
    const button = Button(Icon(GlyphMetaFbArrowleft));
    button.setAttribute('aria-label', 'Close');
    return button;
  };
  const app = host();
  const dispose = mount(
    () =>
      $provide([[environmentValues.rootToolbarLeading, menu]], () =>
        ((outer) =>
          $provide(
            [[environmentValues.rootToolbarLeading, $r(() => (selecting() ? close : outer()))]],
            () =>
              m$topToolbar(
                ScrollView(Text('Chats')),
                m$toolbar(TopToolbar('Chats'), Button(Text('New'))),
              ),
          ))($env(environmentValues.rootToolbarLeading)),
      ),
    app,
  );
  try {
    const toolbar = app.querySelector('.bl-top-toolbar')!;
    const named = () =>
      [...leadingOf(toolbar).querySelectorAll('[aria-label]')].map((e) =>
        e.getAttribute('aria-label'),
      );
    expect(named()).toEqual(['Menu']);
    setSelecting(true);
    await flush();
    // Never both: the screen's control is where the shell's was, first in the row.
    expect(named()).toEqual(['Close']);
    expect(
      leadingOf(toolbar).firstElementChild!.classList.contains('bl-top-toolbar-root-leading'),
    ).toBe(true);
    setSelecting(false);
    await flush();
    expect(named()).toEqual(['Menu']);
    expect(toolbar.querySelectorAll('.bl-top-toolbar-root-leading')).toHaveLength(1);
  } finally {
    dispose();
    app.remove();
  }
});

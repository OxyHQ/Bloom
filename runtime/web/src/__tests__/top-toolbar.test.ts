/** @jest-environment jsdom */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { STYLESHEET } from '../styles.generated';
import {
  $r,
  $signal,
  Button,
  ButtonGroup,
  Group,
  Item,
  Menu,
  m$size,
  Icon,
  m$shape,
  m$style,
  m$tint,
  m$subtitle,
  m$title,
  Search,
  m$search,
  m$collapsible,
  m$toolbarLeading,
  Dialog,
  TopToolbar,
  m$backLabel,
  m$bottomToolbar,
  m$glass,
  m$topToolbar,
  m$topToolbarPlacement,
  m$headingLevel,
  m$titleAlign,
  m$titleAction,
  m$titleDisplay,
  m$underlay,
  m$onBack,
  m$presentation,
  m$scrollEdge,
  m$toolbar,
  m$titleReveal,
  m$onPress,
  m$role,
  HStack,
  ScrollView,
  Text,
} from '../index';

test('the floating top toolbar and action share one viewport, keeping focus and reactive labels', async () => {
  const back = jest.fn();
  const [name, rename] = $signal('Back');
  const scroller = ScrollView(Text('First message'));
  const topToolbar = m$toolbar(
    m$headingLevel(m$onBack(m$backLabel(TopToolbar('Conversation'), name), back), 2),
    Button('More'),
  );
  const panel = m$topToolbarPlacement(m$topToolbar(scroller, topToolbar), 'overlay');
  document.body.append(panel);
  expect(panel.querySelectorAll('.bl-scroll')).toHaveLength(1);
  expect(panel.querySelector('header [role=heading]')?.getAttribute('aria-level')).toBe('2');
  const control = panel.querySelector('button')!;
  control.focus();
  rename('Return');
  await Promise.resolve();
  expect(control.getAttribute('aria-label')).toBe('Return');
  expect(document.activeElement).toBe(control);
  control.click();
  expect(back).toHaveBeenCalledTimes(1);
  expect(panel.querySelector('header')?.contains(scroller)).toBe(false);
  expect(panel.querySelector('.bl-top-toolbar-trailing')?.textContent).toBe('More');
  panel.remove();
});

test('conventional bars, explicit edge modes, disabled chrome and sheet headers stay distinct', () => {
  const s = ScrollView();
  const h = m$scrollEdge(m$presentation(TopToolbar('Bar'), 'bar'), 'none');
  const host = m$topToolbar(m$topToolbarPlacement(s, 'overlay'), h);
  expect(host.dataset.topToolbarPlacement).toBe('overlay');
  expect(h.dataset.presentation).toBe('bar');
  expect(h.dataset.scrollEdge).toBe('none');
  expect(m$topToolbar(ScrollView(), false).querySelector('header')).toBeNull();
  const dialog = Dialog();
  expect(m$topToolbar(dialog, { title: 'Actions' })).toBe(dialog);
});

test('a transparent overlay bottom toolbar retains its mounted scroller and glass action', async () => {
  const [options, change] = $signal({ placement: 'overlay', scrollEdge: 'auto' });
  const scroller = ScrollView(Text('Reading'));
  const reply = m$glass(Button('Reply'));
  const host = m$bottomToolbar(scroller, reply, options);
  document.body.append(host);
  reply.focus();
  scroller.scrollTop = 80;
  change({ placement: 'overlay', scrollEdge: 'none' });
  await Promise.resolve();
  expect(host.dataset.bottomToolbarScrollEdge).toBe('none');
  expect(host.dataset.bottomToolbarPlacement).toBe('overlay');
  expect(host.querySelector('.bl-scroll')).toBe(scroller);
  expect(scroller.scrollTop).toBe(80);
  expect(reply.classList.contains('bl-glass')).toBe(true);
  expect(document.activeElement).toBe(reply);
  host.remove();
});

test('search replaces the top toolbar title for editing and returns focus and its draft on Escape', async () => {
  const draft = $signal('Existing');
  const search = m$collapsible(Search(draft));
  const menu = Button('Menu');
  const topToolbar = m$search(m$toolbarLeading(TopToolbar('Agents'), menu), search);
  document.body.append(topToolbar);
  await Promise.resolve();
  const trigger = search.querySelector<HTMLButtonElement>('.bl-search-toggle')!;
  const input = search.querySelector('input')!;
  expect(trigger.getAttribute('aria-expanded')).toBe('false');
  trigger.click();
  await Promise.resolve();
  expect(document.activeElement).toBe(input);
  expect(topToolbar.querySelector('.bl-top-toolbar-search [data-search-open]')).toBe(search);
  input.value = 'Alia';
  input.dispatchEvent(new Event('input', { bubbles: true }));
  input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  await Promise.resolve();
  expect(document.activeElement).toBe(trigger);
  expect(draft[0]()).toBe('Alia');
  expect(topToolbar.querySelector('.bl-top-toolbar-leading button')).toBe(menu);
  trigger.click();
  await Promise.resolve();
  expect(input.value).toBe('Alia');
  topToolbar.remove();
});

test("a collapsed search's toggle glyph has a size where no action sets one", () => {
  // The toggle sits on the field's own box: `--bl-tf-glyph` is set only under a text field's own actions (the clear and reveal
  // buttons), so the action icon falls back to the field's icon size, or the magnifier is 0 by 0.
  const css = require('node:fs').readFileSync(
    require('node:path').join(__dirname, '../nodes.css'),
    'utf8',
  ) as string;
  const rule = css.match(/\.bl-tf-action-icon > svg \{([^}]*)\}/)?.[1] ?? '';
  expect(rule).toContain('width: var(--bl-tf-glyph, var(--bl-tf-icon-size))');
  expect(rule).toContain('height: var(--bl-tf-glyph, var(--bl-tf-icon-size))');
});

test('no scroll edge masks the content: on a touch window as on a desktop, the bars draw it', () => {
  const css = require('node:fs').readFileSync(
    require('node:path').join(__dirname, '../nodes.css'),
    'utf8',
  ) as string;
  expect(css).not.toContain('--bl-foreground-top-mask');
  expect(css).not.toContain('--bl-foreground-bottom-mask');
});

test('a content top toolbar is the app view across the row, with no heading role, and the stylesheet draws it without islands or veil', async () => {
  const header = document.createElement('div');
  header.className = 'drawer-header';
  header.append(Button('Search'), Button('Catalog'), Button('New'));
  const bar = m$presentation(TopToolbar(header as never), 'content');
  const panel = m$topToolbarPlacement(
    m$topToolbar(ScrollView(Text('Chat 0')), m$scrollEdge(bar, 'softToolbar')),
    'overlay',
  );
  document.body.append(panel);
  await Promise.resolve();
  const toolbar = panel.querySelector<HTMLElement>('header')!;
  expect(toolbar.dataset.presentation).toBe('content');
  // The view is in the bar as it is: its three buttons in one place, under a title element that is not a heading.
  const title = toolbar.querySelector<HTMLElement>('.bl-top-toolbar-title')!;
  expect(title.contains(header)).toBe(true);
  expect(title.hasAttribute('role')).toBe(false);
  expect(toolbar.querySelector('[role=heading]')).toBeNull();
  expect(header.querySelectorAll('button')).toHaveLength(3);
  expect(toolbar.dataset.scrollEdge).toBe('softToolbar');
  // Turning it back into a floating bar gives the heading back.
  m$presentation(bar, 'floating');
  expect(title.getAttribute('role')).toBe('heading');
  panel.remove();
  const css = (await import('../styles.generated')).STYLESHEET;
  // (The stylesheet is minified: the quotes of an attribute value may be gone.)
  expect(css).toMatch(
    /\.bl-top-toolbar\[data-presentation=\\?"?content\\?"?\] \.bl-top-toolbar-title\{/,
  );
  expect(css).toMatch(
    /\.bl-top-toolbar\[data-presentation=\\?"?content\\?"?\]::before\{display:none/,
  );
});

test('a centred title reserves each side’s intrinsic control width in one grid', () => {
  const bar = m$titleAlign(TopToolbar('Muse'), 'center');
  expect(bar.dataset.titleAlign).toBe('center');
  expect(m$titleAlign(TopToolbar('Muse'), 'start').dataset.titleAlign).toBe('start');
  const css = require('node:fs').readFileSync(
    require('node:path').join(__dirname, '../nodes.css'),
    'utf8',
  ) as string;
  const grid =
    css.match(
      /\[data-title-align="center"\] \.bl-top-toolbar-row:not\(:has\(> \.bl-top-toolbar-search\)\) \{([^}]*)\}/,
    )?.[1] ?? '';
  expect(grid).toContain('display: grid');
  expect(grid).toContain(
    'grid-template-columns: minmax(max-content, 1fr) minmax(0, auto) minmax(max-content, 1fr)',
  );
  // Nothing is measured to do it.
  expect(css).not.toContain('--bl-toolbar-side');
  // Symmetric padding: the middle is the panel's middle.
  expect(grid).toContain('padding-inline: 12px');
  // The controls hang from the top line, so a stacked title does not move them.
  expect(grid).toContain('align-items: start');
});

test('an overlay placement set on the content holds when `.underlay` wrapped the content before the toolbar was attached', () => {
  const list = m$topToolbarPlacement(ScrollView(Text('First message')), 'overlay');
  const screen = m$topToolbar(m$underlay(list, Text('Ambient')), TopToolbar('Muse'));
  expect(screen.classList.contains('bl-top-toolbar-screen')).toBe(true);
  expect(screen.dataset.topToolbarPlacement).toBe('overlay');
});

test("`.scrollEdge(.softToolbar)` is the bar's own layer, for any pointer: the content is not masked or padded for it", () => {
  const css = require('node:fs').readFileSync(
    require('node:path').join(__dirname, '../nodes.css'),
    'utf8',
  ) as string;
  // A gradient of the surface over what passes under the bar, fixed to the bar; the bottom bar's is the top's mirrored. No blur.
  expect(css).toMatch(
    /\.bl-top-toolbar\[data-scroll-edge="softToolbar"\]:not\(\[data-presentation="content"\]\)::before,[^{]*\{[^}]*background-image: var\(--bl-edge-fade\);/,
  );
  // Not under a media query: a docked sidebar on a desktop has it too. No mask on the content, no room kept for the bars.
  expect(css).not.toContain('--bl-soft-from');
  expect(css).not.toContain('padding-block-start: var(--bl-reading-top, 0px)');
  expect(css).not.toContain('padding-block-end: var(--bl-reading-bottom, 0px)');
});

test('a title that is a button takes the pointer back from the toolbar strip that lets it through', () => {
  const css = require('node:fs').readFileSync(
    require('node:path').join(__dirname, '../nodes.css'),
    'utf8',
  ) as string;
  expect(css).toMatch(/\.bl-top-toolbar \{[^}]*pointer-events: none/);
  expect(css).toMatch(/\.bl-top-toolbar-title-action \{\s*pointer-events: auto;/);
});

test("a control in the title's place takes its own press: the strip lets the pointer through, the title's pressables take it back", () => {
  const css = require('node:fs').readFileSync(
    require('node:path').join(__dirname, '../nodes.css'),
    'utf8',
  ) as string;
  // The rule that gives the pointer back to the title's controls, and only to them.
  const rule = /\n(\.bl-top-toolbar-title\s+:is\([^)]*\))\s*\{\s*pointer-events: auto;/.exec(css);
  expect(rule).not.toBeNull();
  const selector = rule![1]!.replace(/\s+/g, ' ');
  // A reel's toolbar: "For You" and "Following" in the title's place, each a tab with its own press (Mention's Clips).
  const forYou = m$onPress(m$role(Text('For You'), 'tab'), () => {});
  const following = m$onPress(m$role(Text('Following'), 'tab'), () => {});
  const label = Text('Clips');
  const tabs = m$role(HStack(forYou, following, label), 'tablist');
  const bar = m$titleAlign(TopToolbar(tabs as never), 'center');
  document.body.append(bar);
  expect(bar.querySelector('.bl-top-toolbar-title')?.contains(forYou)).toBe(true);
  expect(forYou.matches(selector)).toBe(true);
  expect(following.matches(selector)).toBe(true);
  // A Button in the title's place is a control too; the title's plain text and its box stay see-through.
  const button = Button('Edit');
  const titled = TopToolbar(button as never);
  document.body.append(titled);
  expect(button.matches(selector)).toBe(true);
  expect(label.matches(selector)).toBe(false);
  expect(tabs.matches(selector)).toBe(false);
  expect(TopToolbar('Muse').querySelector('.bl-top-toolbar-title-name')!.matches(selector)).toBe(
    false,
  );
  bar.remove();
  titled.remove();
});

test('a title that opens a chat stays a button regardless of the order of the toolbar modifiers', () => {
  const toolbar = TopToolbar('Mira');
  const press = jest.fn();
  m$titleAction(toolbar, 'Open Mira', press);
  m$presentation(toolbar, 'floating');
  m$titleDisplay(toolbar, 'large');
  m$headingLevel(toolbar, 3);
  const title = toolbar.querySelector<HTMLElement>('.bl-top-toolbar-title');
  if (!title) throw new Error('Missing title');
  expect(title.getAttribute('role')).toBe('button');
  expect(title.hasAttribute('aria-level')).toBe(false);
  expect(title.getAttribute('aria-label')).toBe('Open Mira');
  title.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
  expect(press).toHaveBeenCalledTimes(1);

  m$titleAction(toolbar, undefined);
  expect(title.getAttribute('role')).toBe('heading');
  expect(title.getAttribute('aria-level')).toBe('3');
  expect(title.hasAttribute('tabindex')).toBe(false);
  expect(title.hasAttribute('aria-label')).toBe(false);
  title.click();
  expect(press).toHaveBeenCalledTimes(1);
});

test('a leading title aligns both lines without moving a centred identity', () => {
  const toolbar = m$subtitle(m$titleAlign(TopToolbar('Inbox'), 'start'), '108 messages');
  const text = toolbar.querySelector<HTMLElement>('.bl-top-toolbar-title-text');
  if (!text) throw new Error('Missing title text');
  const selector = '.bl-top-toolbar[data-title-align="start"] .bl-top-toolbar-title-text';
  const css = readFileSync(join(__dirname, '../nodes.css'), 'utf8');
  expect(text.matches(selector)).toBe(true);
  expect(css.split(selector + ' {')[1]?.split('}')[0]).toContain('align-items: flex-start');
  m$titleAlign(toolbar, 'center');
  expect(text.matches(selector)).toBe(false);
  expect(text.querySelector('.bl-top-toolbar-title-subtitle')?.textContent).toBe('108 messages');
});

test('a floating status keeps contrast behind its text without covering controls or capsules', () => {
  const toolbar = m$presentation(m$subtitle(TopToolbar('Inbox'), '108 messages'), 'floating');
  const css = readFileSync(join(__dirname, '../nodes.css'), 'utf8');
  const selector = css.match(/([^{}]+)\{[^{}]*--bl-title-veil:\s*"";/)?.[1]?.trim();
  if (!selector) throw new Error('Missing contrast rule for toolbar status');
  const heading = toolbar.querySelector<HTMLElement>('.bl-top-toolbar-title');
  if (!heading) throw new Error('Missing toolbar heading');
  expect(heading.matches(selector)).toBe(true);
  expect(toolbar.querySelector('.bl-top-toolbar-trailing')?.matches(selector)).toBe(false);
  toolbar.dataset.titleAppearance = 'capsule';
  expect(heading.matches(selector)).toBe(false);
  delete toolbar.dataset.titleAppearance;
  m$scrollEdge(toolbar, 'none');
  expect(heading.matches(selector)).toBe(false);
  m$scrollEdge(toolbar, 'auto');
  m$subtitle(toolbar, undefined);
  expect(heading.matches(selector)).toBe(false);
});

test('the floating status mask cannot replace the glass layer of a stacked title', () => {
  const toolbar = m$presentation(m$subtitle(TopToolbar('Paris'), 'People'), 'floating');
  const css = readFileSync(join(__dirname, '../nodes.css'), 'utf8');
  const mask = css.match(/([^{}]+)::before\s*\{\s*content:\s*var\(--bl-title-veil/)?.[1]?.trim();
  const text = toolbar.querySelector('.bl-top-toolbar-title-text');
  if (!mask || !text) throw new Error('Missing title mask');
  expect(text.matches(mask)).toBe(true);
  toolbar.dataset.titleAppearance = 'capsule';
  toolbar.dataset.titleLayout = 'stacked';
  text.classList.add('bl-glass');
  expect(text.matches(mask)).toBe(false);
  m$subtitle(toolbar, undefined);
  expect(text.matches(mask)).toBe(false);
});

test("a subtitle is the title's second line, in the same capsule, and the title keeps its line", async () => {
  const [handle, setHandle] = $signal<string | undefined>('@pepe');
  const bar = m$subtitle(
    TopToolbar('Pepe'),
    $r(() => handle()),
  );
  const text = bar.querySelector('.bl-top-toolbar-title-text')!;
  expect(text.querySelector('.bl-top-toolbar-title-name')?.textContent).toBe('Pepe');
  const sub = text.querySelector<HTMLElement>('.bl-top-toolbar-title-subtitle')!;
  expect(sub.textContent).toBe('@pepe');
  expect(sub.hasAttribute('data-open')).toBe(true);
  (m$title as never as (...a: unknown[]) => HTMLElement)(bar, 'Mira');
  expect(text.querySelector('.bl-top-toolbar-title-name')?.textContent).toBe('Mira');
  expect(sub.textContent).toBe('@pepe');
  setHandle(undefined);
  await Promise.resolve();
  expect(sub.hasAttribute('data-open')).toBe(false);
});

test("a title's second line opens with a status, changes its text alone, closes keeping the text, and is polite", async () => {
  const [status, setStatus] = $signal<string | undefined>(undefined);
  const toolbar = m$titleReveal(
    m$subtitle(m$titleAlign(TopToolbar('Pepe'), 'center'), status),
    'always',
  );
  document.body.append(toolbar);
  const name = toolbar.querySelector('.bl-top-toolbar-title-name')!;
  const line = toolbar.querySelector('.bl-top-toolbar-title-subtitle')!;
  const text = toolbar.querySelector('.bl-top-toolbar-title-subtitle-line')!;
  const capsule = toolbar.querySelector('.bl-top-toolbar-title-text')!;
  // The second line lives in the capsule, under the name, and is a polite live region that is out of the tree while it is closed.
  expect(capsule.children[0]).toBe(name);
  expect(capsule.children[1]).toBe(line);
  expect(line.getAttribute('aria-live')).toBe('polite');
  expect(line.hasAttribute('data-open')).toBe(false);
  expect(line.getAttribute('aria-hidden')).toBe('true');
  const nameNode = name.firstChild;
  setStatus('Thinking…');
  await Promise.resolve();
  expect(text.textContent).toBe('Thinking…');
  expect(line.hasAttribute('data-open')).toBe(true);
  expect(line.hasAttribute('aria-hidden')).toBe(false);
  setStatus('Typing…');
  await Promise.resolve();
  expect(text.textContent).toBe('Typing…');
  // Only the line's text changed: the bar, the capsule and the name are the same nodes.
  expect(toolbar.querySelector('.bl-top-toolbar-title-name')).toBe(name);
  expect(name.firstChild).toBe(nameNode);
  expect(toolbar.dataset.titleReveal).toBe('always');
  setStatus(undefined);
  await Promise.resolve();
  expect(line.hasAttribute('data-open')).toBe(false);
  expect(text.textContent).toBe('Typing…');
  toolbar.remove();
});

describe('a text title', () => {
  it('marks the toolbar titled (a floating one is then the control-high row), and a visual alone does not', async () => {
    const titled = TopToolbar('Explore');
    const untitled = TopToolbar('');
    await Promise.resolve();
    expect(titled.hasAttribute('data-titled')).toBe(true);
    expect(untitled.hasAttribute('data-titled')).toBe(false);
  });
});

test('an item an `if` brings into the toolbar grows and fades in, one it takes shrinks and fades out in its place, and the first build plays nothing', async () => {
  const { $switch, mount } = require('../index') as typeof import('../index');
  const played: { node: Element; frames: Keyframe[]; options: KeyframeAnimationOptions }[] = [];
  let finish: () => void = () => {};
  const animate = jest.fn(function (
    this: Element,
    frames: Keyframe[],
    options: KeyframeAnimationOptions,
  ) {
    played.push({ node: this, frames, options });
    return { finished: new Promise<void>((resolve) => (finish = resolve)) } as unknown as Animation;
  });
  (Element.prototype as unknown as { animate: typeof animate }).animate = animate;
  const [signedIn, setSignedIn] = $signal(true);
  const host = document.createElement('div');
  document.body.append(host);
  const dispose = mount(
    () =>
      m$toolbar(
        TopToolbar('Profile'),
        $switch(() => (signedIn() ? 0 : 1), [() => Button('Message'), () => null]),
        Button('More'),
      ),
    host,
  );
  try {
    const trailing = host.querySelector('.bl-top-toolbar-trailing')!;
    const names = () => [...trailing.querySelectorAll('button')].map((b) => b.textContent);
    expect(names()).toEqual(['Message', 'More']);
    expect(played).toHaveLength(0);
    // Taken: the item stays where it was, out of reach, shrinking and fading over 300 ms, then it is gone.
    setSignedIn(false);
    await Promise.resolve();
    const leaving = trailing.querySelector('button')!;
    expect(leaving.textContent).toBe('Message');
    expect((leaving as HTMLElement).inert).toBe(true);
    expect(played[0]?.node).toBe(leaving);
    expect(played[0]?.frames).toEqual([
      { opacity: 1, scale: '1' },
      { opacity: 0, scale: '0.7' },
    ]);
    expect(played[0]?.options).toMatchObject({
      duration: 300,
      easing: 'cubic-bezier(0.455, 0.03, 0.515, 0.955)',
      fill: 'forwards',
    });
    finish();
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(names()).toEqual(['More']);
    // Brought: it grows from 0.7 and fades in.
    setSignedIn(true);
    await Promise.resolve();
    expect(names()).toEqual(['Message', 'More']);
    expect(played[1]?.node.textContent).toBe('Message');
    expect(played[1]?.frames).toEqual([
      { opacity: 0, scale: '0.7' },
      { opacity: 1, scale: '1' },
    ]);
  } finally {
    dispose();
    host.remove();
    delete (Element.prototype as unknown as { animate?: unknown }).animate;
  }
});

test("a title's second line is the kit's body-2 in the secondary text (TopToolbarBase's subtitle: 13 on 18)", () => {
  const css = require('node:fs').readFileSync(
    require('node:path').join(__dirname, '../nodes.css'),
    'utf8',
  ) as string;
  const line = css.match(/\.bl-top-toolbar-title-subtitle-line \{([^}]*)\}/)?.[1] ?? '';
  expect(line).toContain('font-size: 13px');
  expect(line).toContain('line-height: 18px');
  expect(line).toContain('color: var(--muted-foreground)');
});

test('a quiet Button standing alone in a floating toolbar is one of its neutral glass islands, as Back is; a prominent one and a bar’s keep their style', async () => {
  const subtle = m$tint(m$style(m$shape(Button(Icon('search')), 'circle'), 'subtle'), 'neutral');
  const solid = m$style(Button(Text('Upload')), 'solid');
  const floating = m$toolbar(TopToolbar('Explore'), subtle, solid);
  document.body.append(floating);
  await Promise.resolve();
  await Promise.resolve();
  expect(subtle.classList.contains('bl-glass')).toBe(true);
  expect(subtle.classList.contains('bl-button-glass')).toBe(true);
  // A prominent one keeps its style and tint: the same glass base, veiled in its tone.
  expect(solid.classList.contains('bl-button-solid')).toBe(true);
  expect(solid.classList.contains('bl-glass')).toBe(true);
  const quiet = m$style(Button(Icon('gear')), 'subtle');
  const bar = m$toolbar(m$presentation(TopToolbar('Settings'), 'bar'), quiet);
  document.body.append(bar);
  await Promise.resolve();
  await Promise.resolve();
  // A bar's Button is not turned into an island: it keeps its own style (on the same glass base as every Button).
  expect(quiet.classList.contains('bl-button-subtle')).toBe(true);
  expect(quiet.classList.contains('bl-button-glass')).toBe(false);
});

test('floating actions inherit one material through stacks and menu triggers, even on a later render', async () => {
  const opening = Button(Icon('menu'));
  const persistent = Button(Icon('sparkling'));
  const more = Button(Icon('more'));
  const groupAction = Button(Icon('folder'));
  const confirm = m$style(Button(Text('Save')), 'solid');
  const destructive = m$tint(m$style(Button(Icon('deleteBin')), 'glassProminent'), 'danger');
  const standalone = Button(Icon('more'));
  const actions = HStack(
    HStack(persistent),
    ButtonGroup(groupAction),
    Menu(more, Item('Archive')),
    confirm,
    destructive,
  );
  const toolbar = m$toolbar(m$toolbarLeading(TopToolbar('Mail'), opening), actions);
  document.body.append(toolbar, standalone);
  await Promise.resolve();
  const late = Button(Icon('star'));
  actions.append(late);
  await Promise.resolve();
  for (const action of [opening, persistent, more, late]) {
    expect(action.classList).toContain('bl-button-glass');
    expect(action.classList).toContain('bl-tone-neutral');
  }
  expect(groupAction.classList).not.toContain('bl-button-glass');
  expect(standalone.classList).toContain('bl-button-solid');
  expect(confirm.classList).toContain('bl-button-solid');
  expect(destructive.classList).toContain('bl-button-glassProminent');
  expect(destructive.classList).toContain('bl-tone-danger');
  m$presentation(toolbar, 'bar');
  expect(more.classList).toContain('bl-button-solid');
  m$presentation(toolbar, 'floating');
  expect(more.classList).toContain('bl-button-glass');
  m$presentation(toolbar, 'section');
  expect(more.classList).toContain('bl-button-solid');
  toolbar.remove();
  standalone.remove();
});

test('a row owns one complete preset through groups, conditionals and menu triggers', () => {
  const create = m$size(Button('Create'), 'sm');
  const upload = m$size(Button('Upload'), 'compact');
  const more = m$size(Button('More'), 'xl');
  const group = m$size(ButtonGroup(Menu(more, Item('One'))), 'lg');
  const bar = m$toolbar(
    m$onBack(TopToolbar('Actions'), jest.fn()),
    Group(create),
    HStack(upload, group),
  );
  const trailing = bar.querySelector('.bl-top-toolbar-trailing')!;
  expect([...trailing.querySelectorAll('.bl-button')]).toEqual([create, upload, more]);
  expect(bar.querySelector('.bl-top-toolbar-leading .bl-top-toolbar-back')).not.toBeNull();

  // jsdom has no layout. Verify the generated row preset is the actual regular button preset,
  // including type, gap and insets, emitted after every individual button and group size.
  const geometry = /\.bl-button-regular\{([^}]+)\}/.exec(STYLESHEET)![1]!;
  const selector =
    ':where(:is(.bl-top-toolbar:not([data-presentation="content"])>.bl-top-toolbar-row>:is(.bl-top-toolbar-leading,.bl-top-toolbar-trailing),.bl-bottom-toolbar[data-presentation="floating"])) .bl-button:where(:not(.bl-fab,.bl-tf-action))';
  const index = STYLESHEET.indexOf(`${selector}{${geometry}}`);
  expect(index).toBeGreaterThan(STYLESHEET.indexOf('.bl-button-xl{'));
  const groupSelector =
    ':where(.bl-button-group.bl-group-lg) .bl-button:where(:not(.bl-fab,.bl-tf-action))';
  expect(STYLESHEET.indexOf(groupSelector)).toBeGreaterThan(0);
  expect(index).toBeGreaterThan(STYLESHEET.indexOf(groupSelector));
  const css = readFileSync(join(__dirname, '..', 'nodes.css'), 'utf8').replace(/\s+/g, ' ');
  expect(css).toContain(
    '.bl-top-toolbar-leading, .bl-top-toolbar-trailing { display: flex; align-items: center; gap: var(--bl-toolbar-gap)',
  );
  expect(css).toContain('.bl-top-toolbar-leading:has(> .bl-text) { min-inline-size: 0; }');
  expect(css).toContain(
    '.bl-h:not(.bl-toolbar-group):has(> :is(.bl-button, .bl-button-group, .bl-menu-trigger)) { column-gap: var(--bl-toolbar-gap)',
  );
});

test('persistent search stays between the leading and trailing controls in reading order', () => {
  const bar = m$toolbarLeading(TopToolbar(), Button('Account'));
  m$search(bar, Search($signal('')));
  m$toolbar(bar, Button('Cards'));
  const search = bar.querySelector('.bl-top-toolbar-search')!;
  expect(search.previousElementSibling?.classList.contains('bl-top-toolbar-title')).toBe(true);
  expect(search.nextElementSibling?.classList.contains('bl-top-toolbar-trailing')).toBe(true);
});

test('a persistent search without a title owns its row and never borrows Back from another toolbar', async () => {
  const search = Search($signal(''));
  const header = m$search(m$onBack(TopToolbar(), null), search);
  const side = m$topToolbar(ScrollView(Text('Widgets')), header);
  const primary = m$topToolbar(ScrollView(), m$onBack(TopToolbar('Activity'), jest.fn()));
  document.body.append(primary, side);
  try {
    await Promise.resolve();
    expect(header.querySelector('.bl-top-toolbar-row > .bl-top-toolbar-search > .bl-tf')).toBe(
      search,
    );
    expect(side.querySelector('.bl-top-toolbar-back')).toBeNull();
    expect(primary.querySelector('.bl-top-toolbar-back')).not.toBeNull();
    expect(header.hasAttribute('data-titled')).toBe(false);
    expect(header.hasAttribute('data-empty')).toBe(false);
    const css = readFileSync(join(__dirname, '..', 'nodes.css'), 'utf8').replace(/\s+/g, ' ');
    expect(css).toContain(':is(.bl-button:not(.bl-top-toolbar-back), .bl-top-toolbar-search)');
    expect(css).toContain(
      '--bl-top-toolbar-row: max(56px, calc(var(--bl-control-regular) + 24px))',
    );
    expect(css).toContain('.bl-top-toolbar-search .bl-tf { height: var(--bl-control-regular)');
  } finally {
    side.remove();
    primary.remove();
  }
});

/** @jest-environment jsdom */
// The display and chat nodes on the DOM: what each draws (a golden of its markup, so a change to a node's
// structure is a change to a file a reviewer reads), and how it answers its own modifiers and its state.

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { inflateRawSync } from 'node:zlib';
import { setBavInflater } from '../agent-avatar-bav';

import {
  $r,
  $signal,
  AgentAvatar,
  Avatar,
  Badge,
  Card,
  CappedChipRow,
  Chip,
  EmptyState,
  Image,
  InlineMarkdown,
  m$axis,
  m$label,
  m$live,
  m$liveBadge,
  m$dot,
  m$frame,
  m$groupPosition,
  m$icon,
  m$max,
  m$onLoad,
  m$onClose,
  m$onLongPress,
  m$onPress,
  m$onLinkPress,
  m$presence,
  m$size,
  m$streaming,
  m$style,
  m$tint,
  m$toggle,
  m$verified,
  Markdown,
  MessageBubble,
  mount,
  Skeleton,
  SkeletonGroup,
  Text,
  TypingBubble,
  VStack,
} from '../index';
import { avatarInitial, avatarTintForName } from '../display';
import { GlyphMetaCommentprism, GlyphPerson } from '../glyphs';
import { motion } from '../tokens.generated';

/** The markup of a view mounted alone, its inline sizes of the clock (a skeleton's phase) left out. */
function drawn(build: () => unknown): string {
  const host = document.createElement('div');
  document.body.appendChild(host);
  const dispose = mount(build as never, host);
  const html = host.innerHTML
    .replace(/ style="animation-delay: [^"]*"/g, '')
    .replace(/ bl-ap\d+-/g, ' ');
  dispose();
  host.remove();
  return html;
}

describe('Skeleton', () => {
  it('draws its shape, decorative, inside a group announced once', () => {
    // The pulse's phase is read from the clock: held at 0 so the drawing is the same on every run.
    const now = jest.spyOn(performance, 'now').mockReturnValue(0);
    expect(drawn(() => SkeletonGroup(Skeleton('circle'), Skeleton('text')))).toMatchSnapshot();
    now.mockRestore();
  });

  it('fades in on the fade motion as it first appears, its fill only, and is there at once with reduced motion', () => {
    const now = jest.spyOn(performance, 'now').mockReturnValue(400);
    const host = document.createElement('div');
    document.body.appendChild(host);
    const dispose = mount((() => Skeleton('box')) as never, host);
    const shape = host.querySelector<HTMLElement>('.bl-skeleton')!;
    // The entrance from now on the `fade` motion's length and curve, then the pulse at the clock's phase.
    expect(shape.style.animationDuration).toBe(`${motion.fade!.duration}ms, 750ms`);
    expect(shape.style.animationTimingFunction).toBe(`${motion.fade!.easing}, linear`);
    expect(shape.style.animationDelay).toBe('0ms, -400ms');
    dispose();
    host.remove();
    now.mockRestore();
    // Its fill comes in from none, so the pulse keeps the opacity; its box is whole from the first frame (no size, no transform).
    const css = readFileSync(join(__dirname, '..', 'nodes.css'), 'utf8').replace(/\s+/g, ' ');
    expect(css).toContain('@keyframes bl-skeleton-in { from { background-color: transparent; } }');
    expect(css).toMatch(
      /\.bl-skeleton \{[^}]*animation: bl-skeleton-in [^;]*\), bl-skeleton-pulse /,
    );
    expect(css).toContain(
      '@media (prefers-reduced-motion: reduce) { .bl-skeleton { animation: none;',
    );
  });
});

describe('Badge', () => {
  it('draws a count, a tone and a style, and swaps them without keeping the old ones', () => {
    const host = drawn(() => m$style(m$tint(m$size(Badge('3'), 'lg'), 'success'), 'outlined'));
    expect(host).toMatchSnapshot();
    expect(host).not.toContain('bl-badge-solid');
    expect(host).not.toContain('bl-tone-accent');
  });

  it('caps a count at its max and draws a dot with no content', () => {
    expect(drawn(() => m$max(Badge(120), 99))).toContain('99+');
    expect(drawn(() => m$max(Badge(9), 99))).toContain('>9<');
    expect(drawn(() => Badge())).toContain('bl-badge-dot');
    expect(drawn(() => m$dot(Badge('1')))).toContain('bl-badge-dot');
  });

  it('follows a signal', async () => {
    const [count, setCount] = $signal<number>(1);
    const host = document.createElement('div');
    document.body.appendChild(host);
    const dispose = mount((() => Badge(count)) as never, host);
    expect(host.textContent).toBe('1');
    setCount(7);
    await Promise.resolve();
    expect(host.textContent).toBe('7');
    dispose();
    host.remove();
  });
});

describe('Chip', () => {
  it('is Bloom’s Button, a compact pill, solid once on; its close is a second Button; a toggle through its binding', async () => {
    const [on, setOn] = $signal(false);
    const closed = jest.fn();
    const host = document.createElement('div');
    document.body.appendChild(host);
    const dispose = mount(
      (() => m$onClose(m$toggle(Chip('Swift'), [on, setOn]), closed)) as never,
      host,
    );
    const chip = host.querySelector('.bl-chip') as HTMLElement;
    const button = chip.querySelector(':scope > .bl-button') as HTMLButtonElement;
    expect(button.classList.contains('bl-button-compact')).toBe(true);
    expect(button.classList.contains('bl-shape-pill')).toBe(true);
    expect(button.classList.contains('bl-button-subtle')).toBe(true);
    expect(button.getAttribute('role')).toBe('checkbox');
    expect(button.getAttribute('aria-checked')).toBe('false');
    button.click();
    await Promise.resolve();
    expect(on()).toBe(true);
    expect(button.getAttribute('aria-checked')).toBe('true');
    expect(button.classList.contains('bl-button-solid')).toBe(true);
    const close = host.querySelector('.bl-chip-close') as HTMLElement;
    expect(close.classList.contains('bl-button')).toBe(true);
    close.click();
    expect(closed).toHaveBeenCalledTimes(1);
    expect(on()).toBe(true);
    dispose();
    host.remove();
  });
});

describe('Chip press', () => {
  it('runs its .onPress when its pill is pressed, in a capped row and beside a hold, by pointer and by keyboard', () => {
    // A profile's link pills (`Chip { … }.onPress { open(url) }.onLongPress { … }` in a `CappedChipRow`) opened nothing: the press sat
    // on the box around the Button, and the nested-press rule gave the click inside the Button to the Button.
    const pressed = jest.fn();
    const held = jest.fn();
    const host = document.createElement('div');
    document.body.appendChild(host);
    const dispose = mount(
      (() =>
        CappedChipRow(
          m$onLongPress(m$onPress(Chip(Text('x.com/monicagprieto')), pressed), held),
        )) as never,
      host,
    );
    const button = host.querySelector('.bl-chip > .bl-button') as HTMLButtonElement;
    (button.querySelector('.bl-text') as HTMLElement).click();
    expect(pressed).toHaveBeenCalledTimes(1);
    button.click();
    expect(pressed).toHaveBeenCalledTimes(2);
    expect(held).not.toHaveBeenCalled();
    dispose();
    host.remove();
  });
});

describe('EmptyState', () => {
  it('draws the glyph, title, description, content and actions in order', () => {
    expect(
      drawn(() =>
        m$icon(
          m$icon(EmptyState('No messages', Text('Between')), GlyphMetaCommentprism),
          GlyphMetaCommentprism,
        ),
      ),
    ).toMatchSnapshot();
  });

  it('takes a view first as content, not a title', () => {
    const html = drawn(() => EmptyState(Text('Only content')));
    expect(html).toContain('Only content');
    expect(html).toContain('class="bl-empty-title" hidden');
  });
});

describe('Avatar', () => {
  it('draws the initials disc of a name, tinted by the name unless initials were given', () => {
    expect(drawn(() => Avatar('', { name: 'Nate' }))).toMatchSnapshot();
    expect(drawn(() => Avatar('', { name: 'Nate', initials: 'NX' }))).toContain(
      'bl-avatar-neutral',
    );
    expect(drawn(() => Avatar('', { name: 'Nate', initials: 'NX' }))).toContain('>NX<');
  });

  // One rule on the web, Android and iOS: the picture, else the name's disc, else Bloom's person glyph (never an empty disc).
  it('draws a picture when it has an address, the name’s letter without one, and the person glyph with neither', () => {
    const picture = drawn(() => Avatar('https://example.com/a.png', { name: 'Ana' }));
    expect(picture).toContain('<img');
    expect(picture).not.toContain('bl-avatar-initials');
    const named = drawn(() => Avatar('', { name: 'ana' }));
    expect(named).toContain('bl-avatar-initials');
    expect(named).toContain('>A<');
    expect(named).not.toContain('<svg');
    for (const nothing of [
      () => Avatar(''),
      () => Avatar(null),
      () => Avatar(undefined, { name: '  ' }),
    ]) {
      const html = drawn(nothing);
      expect(html).toContain('bl-avatar-empty');
      expect(html).toContain(`d="${GlyphPerson}"`);
      expect(html).not.toContain('bl-avatar-initials');
    }
  });

  it('loads bundled names under the app base and keeps unresolved file IDs local', () => {
    const runtime = globalThis as { __bloomApp?: unknown };
    const previous = runtime.__bloomApp;
    try {
      runtime.__bloomApp = { base: '/chat', resources: { speaker: 'resources/alba.webp' } };
      expect(drawn(() => Avatar('speaker', { name: 'Alba' }))).toContain(
        'src="/chat/resources/alba.webp"',
      );
      for (const id of ['opaque-file-id', 'constructor']) {
        const html = drawn(() => Avatar(id, { name: 'Alba' }));
        expect(html).toContain('>A<');
        expect(html).not.toContain('<img');
      }
    } finally {
      if (previous === undefined) delete runtime.__bloomApp;
      else runtime.__bloomApp = previous;
    }
  });

  it('keeps the decoded image across relabelling, sizing and tint changes', async () => {
    const [name, rename] = $signal('Alba');
    const face = Avatar(
      '/alba.jpg',
      $r(() => ({ name: name() })),
    );
    const image = face.querySelector('img');
    expect(image).toBeTruthy();
    rename('Alba Ríos');
    await Promise.resolve();
    expect(face.getAttribute('aria-label')).toBe('Alba Ríos');
    expect(face.querySelector('img')).toBe(image);
    m$size(face, 32);
    m$tint(face, 'accent');
    expect(face.querySelector('img')).toBe(image);
  });

  it('draws the person glyph again once a picture goes, and the picture once it comes', async () => {
    const [src, setSrc] = $signal<string>('https://example.com/a.png');
    const host = document.createElement('div');
    document.body.appendChild(host);
    const dispose = mount((() => Avatar(src)) as never, host);
    expect(host.querySelector('img')).not.toBeNull();
    setSrc('');
    await Promise.resolve();
    expect(host.querySelector('img')).toBeNull();
    expect(host.querySelector('.bl-avatar-empty path')?.getAttribute('d')).toBe(GlyphPerson);
    setSrc('https://example.com/b.png');
    await Promise.resolve();
    expect(host.querySelector('.bl-avatar-empty')).toBeNull();
    expect(host.querySelector('img')?.getAttribute('src')).toBe('https://example.com/b.png');
    dispose();
    host.remove();
  });

  it('sizes the person glyph from the disc, 0.6 of it, in the disc’s muted ink', () => {
    const css = readFileSync(join(__dirname, '../nodes.css'), 'utf8');
    expect(css).toMatch(
      /\.bl-avatar-empty > \.bl-icon \{\s*--bl-icon: calc\(var\(--bl-avatar\) \* 0\.6\);/,
    );
    expect(css).toMatch(/\.bl-avatar-disc \{[^}]*color: var\(--muted-foreground\);/);
  });

  it('takes a rung or a diameter, the tick and a presence dot', () => {
    const html = drawn(() =>
      m$presence(m$verified(m$size(Avatar('', { name: 'A' }), 'xl')), 'online'),
    );
    expect(html).toContain('--bl-avatar: 40px');
    expect(html).toContain('bl-avatar-verified');
    expect(html).toContain('bl-avatar-presence-online');
  });

  it('draws the live ring and the LIVE pill, the pill smaller on a small disc and gone on 16 or less or with the badge off', () => {
    const big = drawn(() => m$live(m$size(Avatar('', { name: 'A' }), 'xl')));
    expect(big).toContain('bl-avatar-live');
    expect(big).toContain('--bl-avatar-ring: 2px');
    expect(big).toMatch(/<span class="bl-avatar-live-pill" style="font-size: 10px;">LIVE<\/span>/);
    expect(drawn(() => m$live(m$size(Avatar('', { name: 'A' }), 24)))).toContain(
      'font-size: 7px;">LIVE<',
    );
    const tiny = drawn(() => m$live(m$size(Avatar('', { name: 'A' }), 16)));
    expect(tiny).toContain('--bl-avatar-ring: 1px');
    expect(tiny).not.toContain('bl-avatar-live-pill');
    const ringOnly = drawn(() => m$liveBadge(m$live(Avatar('', { name: 'A' })), false));
    expect(ringOnly).toContain('bl-avatar-live');
    expect(ringOnly).not.toContain('bl-avatar-live-pill');
    expect(drawn(() => Avatar('', { name: 'A' }))).not.toContain('bl-avatar-live');
    const css = readFileSync(join(__dirname, '../nodes.css'), 'utf8');
    expect(css).toMatch(
      /\.bl-avatar-live > \.bl-avatar-disc \{\s*outline: var\(--bl-avatar-ring, 2px\) solid var\(--error\);/,
    );
  });

  it('takes the ring and the pill away when it is no longer live', async () => {
    const [live, setLive] = $signal(true);
    const host = document.createElement('div');
    document.body.appendChild(host);
    const dispose = mount(
      (() => m$live(Avatar('', { name: 'A' }), $r(() => live()) as never)) as never,
      host,
    );
    expect(host.querySelector('.bl-avatar-live-pill')?.textContent).toBe('LIVE');
    setLive(false);
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(host.querySelector('.bl-avatar-live')).toBeNull();
    expect(host.querySelector('.bl-avatar-live-pill')).toBeNull();
    setLive(true);
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(host.querySelectorAll('.bl-avatar-live-pill')).toHaveLength(1);
    dispose();
    host.remove();
  });

  it("is the spec's default with no size (xl, 40, as on Android and iOS)", () => {
    const spec = JSON.parse(
      readFileSync(join(__dirname, '../../../../compiler/spec/language.json'), 'utf8'),
    );
    const rung = spec.nodes.avatar.defaults.size as string;
    expect(rung).toBe('xl');
    expect(drawn(() => Avatar('', { name: 'A' }))).toContain(
      `--bl-avatar: ${spec.scales.avatarSize[rung]}px`,
    );
  });

  it('takes a diameter past the rungs, its letter 0.45 of the disc (the kit’s, an application’s 64 logo)', () => {
    const html = drawn(() => m$size(Avatar('', { name: 'Console' }), 64));
    expect(html).toContain('--bl-avatar: 64px');
    expect(html).toContain('font-size: 29px');
  });

  it('hashes a name to a tint as the React avatar does', () => {
    expect(['blue', 'lime', 'pink', 'neutral']).toContain(avatarTintForName('Nate'));
    expect(avatarTintForName('')).toBe('blue');
    expect(avatarInitial('  zed')).toBe('Z');
    expect(avatarInitial('   ')).toBe('?');
  });
});

describe('AgentAvatar', () => {
  beforeAll(() => setBavInflater((bytes) => new Uint8Array(inflateRawSync(bytes))));
  // The portrait arrives from the preset's baked file (a lazy chunk), so it is drawn a moment after the node.
  // Its looks, motion and halo are `agent-avatar.test.ts`'s.
  it('draws the portrait of its preset as clipped, filled paths', async () => {
    const host = document.createElement('div');
    document.body.appendChild(host);
    const dispose = mount((() => AgentAvatar({ preset: 'blue_beret' })) as never, host);
    for (let i = 0; i < 6; i++) await new Promise((r) => setTimeout(r, 0));
    const html = host.innerHTML;
    dispose();
    host.remove();
    expect(html).toContain('<svg');
    expect(html).toContain('clip-path="url(#');
    expect(html.length).toBeGreaterThan(5000);
  });

  it('draws an empty box for a preset it has no portrait for', () => {
    const html = drawn(() => AgentAvatar({ preset: 'nobody' }));
    expect(html).toContain('class="bl-agent-avatar" role="img"');
    expect(html).not.toContain('<path');
  });
});

describe('Card and Image', () => {
  it('draws a card as a column and lays a row out along the other axis', () => {
    expect(drawn(() => Card(Text('x')))).toMatchSnapshot();
    expect(drawn(() => m$axis(Card(Text('x')), 'horizontal'))).toContain('bl-card-row');
    expect(drawn(() => m$axis(VStack(Text('x')), 'horizontal'))).toContain('class="bl-h"');
  });

  it('draws an image named for assistive technology only when it has an alt', () => {
    expect(drawn(() => Image('data:image/png;base64,AAAA', 'Mark'))).toMatchSnapshot();
    expect(drawn(() => Image('data:image/png;base64,AAAA', ''))).not.toContain('role="img"');
  });

  it('names an image by `.label` as by its alt: an image role on its box, the label its name', () => {
    const labelled = drawn(() => m$label(Image('data:image/png;base64,AAAA'), 'Mark'));
    expect(labelled).toContain('role="img"');
    expect(labelled).toContain('aria-label="Mark"');
    expect(labelled).toContain('alt="Mark"');
  });

  describe('onLoad', () => {
    /** Mounts an image, lets it "load" at `natural` pixels and returns what its handler heard. */
    function loadedAt(natural: [number, number], source = 'data:image/png;base64,AAAA') {
      const heard: unknown[] = [];
      const host = document.createElement('div');
      document.body.appendChild(host);
      const dispose = mount(
        (() => m$onLoad(Image(source, 'Photo'), (size: unknown) => heard.push(size))) as never,
        host,
      );
      const img = host.querySelector('img') as HTMLImageElement;
      Object.defineProperty(img, 'naturalWidth', { value: natural[0], configurable: true });
      Object.defineProperty(img, 'naturalHeight', { value: natural[1], configurable: true });
      img.dispatchEvent(new Event('load'));
      return { heard, img, dispose: () => (dispose(), host.remove()) };
    }

    it("delivers the picture's natural size from the load event", () => {
      const { heard, dispose } = loadedAt([1600, 900]);
      expect(heard).toEqual([{ width: 1600, height: 900 }]);
      dispose();
    });

    it('delivers again for the next picture the source loads', () => {
      const { heard, img, dispose } = loadedAt([400, 300]);
      Object.defineProperty(img, 'naturalWidth', { value: 300, configurable: true });
      Object.defineProperty(img, 'naturalHeight', { value: 600, configurable: true });
      img.dispatchEvent(new Event('load'));
      expect(heard).toEqual([
        { width: 400, height: 300 },
        { width: 300, height: 600 },
      ]);
      dispose();
    });

    it('reports nothing for a picture that has no size of its own, and takes no handler', () => {
      const { heard, img, dispose } = loadedAt([0, 0]);
      expect(heard).toEqual([]);
      expect(() => m$onLoad(Image('x'), undefined)).not.toThrow();
      expect(img.dispatchEvent(new Event('load'))).toBe(true);
      dispose();
    });
  });

  describe('failed-media state', () => {
    it("shows Bloom's failed-media state, never a blank box, for a picture that does not load, until one does", async () => {
      const host = document.createElement('div');
      document.body.appendChild(host);
      const [source, setSource] = $signal('https://media.example/missing.jpg');
      const dispose = mount((() => Image(source, 'Photo')) as never, host);
      const box = host.querySelector('.bl-image') as HTMLElement;
      const img = box.querySelector('img') as HTMLImageElement;
      expect(box.classList.contains('bl-media-failed')).toBe(false);
      expect(box.querySelector('.bl-media-failed-glyph')).toBeNull();

      img.dispatchEvent(new Event('error'));
      expect(box.classList.contains('bl-media-failed')).toBe(true);
      // The picture glyph, decorative: the box keeps the picture's name.
      const glyph = box.querySelector(':scope > .bl-media-failed-glyph') as HTMLElement;
      expect(glyph.getAttribute('aria-hidden')).toBe('true');
      expect(glyph.querySelector('svg')).not.toBeNull();
      expect(box.getAttribute('aria-label')).toBe('Photo');

      // Another address starts clean, and a second failure adds no second glyph.
      setSource('https://media.example/also-missing.jpg');
      await Promise.resolve();
      expect(box.classList.contains('bl-media-failed')).toBe(false);
      img.dispatchEvent(new Event('error'));
      expect(box.querySelectorAll('.bl-media-failed-glyph')).toHaveLength(1);

      img.dispatchEvent(new Event('load'));
      expect(box.classList.contains('bl-media-failed')).toBe(false);
      dispose();
      host.remove();
    });

    it('shows no failed state for an image given no address', () => {
      const host = document.createElement('div');
      document.body.appendChild(host);
      const dispose = mount((() => Image('')) as never, host);
      const box = host.querySelector('.bl-image') as HTMLElement;
      (box.querySelector('img') as HTMLImageElement).dispatchEvent(new Event('error'));
      expect(box.classList.contains('bl-media-failed')).toBe(false);
      dispose();
      host.remove();
    });
  });
});

describe('MessageBubble and TypingBubble', () => {
  it('draws a text with its web address a link, on the side of its direction and its place in a run', () => {
    expect(
      drawn(() => m$groupPosition(MessageBubble('incoming', 'See https://gemies.ai now.'), 'last')),
    ).toMatchSnapshot();
    const html = drawn(() => m$groupPosition(MessageBubble('outgoing', 'Hi'), 'first'));
    expect(html).toContain('bl-msg-outgoing');
    expect(html).toContain('bl-msg-first');
    expect(html).not.toContain('bl-msg-single');
  });

  it('draws a view as the bubble content', () => {
    expect(drawn(() => MessageBubble('incoming', Text('view')))).toContain('class="bl-text"');
  });

  it('draws three dots, announced as typing', () => {
    expect(drawn(() => TypingBubble('Escribiendo'))).toMatchSnapshot();
  });
});

describe('Markdown', () => {
  const source =
    '# Title\n\nA **strong** word, `code` and [a link](https://gemies.ai).\n\n- one\n- two\n\n1. first\n\n> quoted\n\n---\n\n```swift\nlet x = 1\n```\n\n| a | b |\n| - | - |\n| 1 | 2 |\n\n- [x] done\n- [ ] todo';

  it('draws every block of a document', () => {
    expect(drawn(() => Markdown(source))).toMatchSnapshot();
  });

  it('hands a link press to the app', () => {
    const open = jest.fn();
    const host = document.createElement('div');
    document.body.appendChild(host);
    const dispose = mount(
      (() => m$onLinkPress(Markdown('[a](https://gemies.ai)'), open)) as never,
      host,
    );
    (host.querySelector('a') as HTMLElement).click();
    expect(open).toHaveBeenCalledWith('https://gemies.ai');
    dispose();
    host.remove();
  });

  it("copies a code block's code, says so for a moment and offers the copy again", async () => {
    jest.useFakeTimers();
    const writeText = jest.fn(() => Promise.resolve());
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
    const host = document.createElement('div');
    document.body.appendChild(host);
    const dispose = mount(
      (() => Markdown('```swift\nlet x = 1\n```\n\n```\nplain\n```')) as never,
      host,
    );
    const buttons = host.querySelectorAll<HTMLButtonElement>('.bl-md-copy');
    // One button a block, a block with no language included.
    expect(buttons).toHaveLength(2);
    expect(buttons[0]?.getAttribute('aria-label')).toBe('Copy');
    buttons[0]?.click();
    await Promise.resolve();
    expect(writeText).toHaveBeenCalledWith('let x = 1');
    expect(buttons[0]?.getAttribute('aria-label')).toBe('Copied');
    expect(buttons[0]?.hasAttribute('data-copied')).toBe(true);
    jest.advanceTimersByTime(1500);
    expect(buttons[0]?.getAttribute('aria-label')).toBe('Copy');
    expect(buttons[0]?.hasAttribute('data-copied')).toBe(false);
    dispose();
    host.remove();
    jest.useRealTimers();
  });

  it('closes what a streaming text left open and keeps the blocks that did not change', async () => {
    const [text, setText] = $signal('First paragraph.\n\nSecond **bol');
    const host = document.createElement('div');
    document.body.appendChild(host);
    const dispose = mount((() => m$streaming(Markdown(text))) as never, host);
    expect(host.querySelector('strong')?.textContent).toBe('bol');
    const first = host.querySelector('p');
    setText('First paragraph.\n\nSecond **bold** word');
    await Promise.resolve();
    expect(host.querySelector('strong')?.textContent).toBe('bold');
    expect(host.querySelector('p')).toBe(first);
    dispose();
    host.remove();
  });

  it('never follows an unsafe address', () => {
    expect(drawn(() => Markdown('[x](javascript:alert(1))'))).not.toContain('javascript:');
  });
});

describe('InlineMarkdown', () => {
  it("draws the source's spans as runs of the text it is in", () => {
    const html = drawn(() =>
      Text('Meet ', InlineMarkdown('**Deck**, *a* ~~b~~ `c` [d](https://gemies.ai).')),
    );
    expect(html).toContain('<strong>Deck</strong>');
    expect(html).toContain('<em>a</em>');
    expect(html).toContain('<del>b</del>');
    expect(html).toContain('<code class="bl-md-code">c</code>');
    expect(html).toContain('href="https://gemies.ai"');
    expect(html).not.toContain('**');
  });

  it('hands a link press to the app and closes what a streaming text left open', () => {
    const open = jest.fn();
    const host = document.createElement('div');
    document.body.appendChild(host);
    const dispose = mount(
      (() =>
        Text(
          m$streaming(m$onLinkPress(InlineMarkdown('[a](https://gemies.ai) **bol'), open)),
        )) as never,
      host,
    );
    (host.querySelector('a') as HTMLElement).click();
    expect(open).toHaveBeenCalledWith('https://gemies.ai');
    expect(host.querySelector('strong')?.textContent).toBe('bol');
    dispose();
    host.remove();
  });
});

describe('a flexible frame', () => {
  it('is centred in the column it fills up to its maximum, unless it names a width', () => {
    expect(drawn(() => m$frame(VStack(Text('x')), { maxWidth: '640' }))).toContain('bl-max-w');
    expect(
      drawn(() => m$frame(VStack(Text('x')), { width: '200', maxWidth: '640' })),
    ).not.toContain('bl-max-w');
    expect(drawn(() => m$frame(VStack(Text('x')), { height: '200' }))).not.toContain('bl-max-w');
  });
});

describe('a share of the window', () => {
  it('is its dynamic viewport height, as `.frame(height: .window(0.75))` writes it', () => {
    const html = drawn(() => m$frame(VStack(Text('x')), { height: '75dvh', maxHeight: '100dvh' }));
    expect(html).toContain('height: 75dvh');
    expect(html).toContain('max-height: 100dvh');
    // A height of its own: the stacks around it do not fill past it.
    expect(html).toContain('bl-own-h');
  });
});

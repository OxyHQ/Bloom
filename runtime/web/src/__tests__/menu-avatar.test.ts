/** @jest-environment jsdom */
// A menu row's picture and second line (`menu.ts`): `Item(…).avatar(DestinationAvatar(…), .squircle)` draws Bloom's `Avatar`, 20
// across, in the glyph's place (the skeleton disc while it loads), and `.subtitle(…)` a quiet line under the label in one column.

import {
  $signal,
  Button,
  Item,
  m$avatar,
  m$checked,
  m$destructive,
  m$icon,
  m$leadingView,
  m$subtitle,
  Menu,
  mount,
  Section,
  Text,
} from '../index';
import { GlyphRemixSettings3 } from '../glyphs';

function open(rows: () => Node) {
  for (const old of document.querySelectorAll('.bl-floating')) old.remove();
  const host = document.createElement('div');
  document.body.appendChild(host);
  const dispose = mount((() => Menu(Button(Text('Workspace')), rows())) as never, host);
  (host.querySelector('button') as HTMLElement).click();
  const panel = document.querySelector('.bl-menu') as HTMLElement;
  return {
    panel,
    rows: [...panel.querySelectorAll<HTMLElement>('.bl-menu-item')],
    done: () => {
      dispose();
      host.remove();
    },
  };
}

describe('a menu row with a view of its own', () => {
  it("draws the view in the glyph's place, before the label and its second line, hidden from the reader", () => {
    const face = () => {
      const avatar = document.createElement('span');
      avatar.className = 'probe-agent-avatar';
      return avatar;
    };
    const { rows, done } = open(() =>
      Section(m$subtitle(m$leadingView(Item('Edit Pepe'), face()), 'Gemie'), Item('Search')),
    );
    const row = rows[0]!;
    const leading = row.querySelector(':scope > .bl-menu-leading') as HTMLElement;
    expect(leading).not.toBeNull();
    expect(leading.getAttribute('aria-hidden')).toBe('true');
    expect(leading.querySelector('.probe-agent-avatar')).not.toBeNull();
    expect(row.firstElementChild).toBe(leading);
    expect(leading.nextElementSibling?.classList.contains('bl-menu-copy')).toBe(true);
    expect(row.textContent).toContain('Edit Pepe');
    // A row without one draws none.
    expect(rows[1]!.querySelector('.bl-menu-leading')).toBeNull();
    done();
  });
});

describe('a menu row with a picture', () => {
  it('draws the avatar 20 across in the glyph place, before the label and its second line', () => {
    const { rows, done } = open(() =>
      Section(
        m$checked(
          m$subtitle(
            m$avatar(Item('Oxy'), { url: 'https://cdn.example/oxy.png', name: 'Oxy' }, 'squircle'),
            'Admin',
          ),
          true,
        ),
      ),
    );
    const row = rows[0]!;
    const leading = row.querySelector(':scope > .bl-menu-leading') as HTMLElement;
    expect(leading).not.toBeNull();
    expect(leading.getAttribute('aria-hidden')).toBe('true');
    const avatar = leading.querySelector('.bl-avatar') as HTMLElement;
    expect(avatar.style.getPropertyValue('--bl-avatar')).toBe('20px');
    expect(avatar.classList.contains('bl-avatar-shaped')).toBe(true);
    expect(avatar.querySelector('img')?.getAttribute('src')).toBe('https://cdn.example/oxy.png');
    // The glyph's place, then one column holding the label over its second line.
    const copy = row.querySelector(':scope > .bl-menu-copy') as HTMLElement;
    expect(leading.nextElementSibling).toBe(copy);
    expect(copy.querySelector(':scope > .bl-menu-text')?.textContent).toBe('Oxy');
    expect(copy.querySelector(':scope > .bl-menu-subtitle')?.textContent).toBe('Admin');
    // The row is named by both lines; its check mark is still its own.
    expect(row.textContent).toContain('OxyAdmin');
    expect(row.getAttribute('role')).toBe('menuitemcheckbox');
    expect(row.getAttribute('aria-checked')).toBe('true');
    done();
  });

  it('is round by default, the initial of the name without a picture, and the skeleton disc while it loads', async () => {
    const [person, setPerson] = $signal<{ url?: string; name?: string; loading?: boolean }>({
      loading: true,
    });
    const { rows, done } = open(() => Section(m$avatar(Item('Nate'), person)));
    const leading = rows[0]!.querySelector('.bl-menu-leading') as HTMLElement;
    expect(leading.querySelector('.bl-skeleton')).not.toBeNull();
    setPerson({ name: 'Nate' });
    await Promise.resolve();
    const avatar = leading.querySelector('.bl-avatar') as HTMLElement;
    expect(leading.querySelector('.bl-skeleton')).toBeNull();
    expect(avatar.classList.contains('bl-avatar-shaped')).toBe(false);
    expect(avatar.querySelector('.bl-avatar-initials')?.textContent).toBe('N');
    done();
  });

  it('keeps a glyph and the negative paint of a row with a second line', () => {
    const { rows, done } = open(() =>
      Section(m$destructive(m$icon(m$subtitle(Item('Leave'), 'Acme'), GlyphRemixSettings3))),
    );
    const row = rows[0]!;
    // The glyph goes before the column, whichever modifier came first.
    expect(row.firstElementChild?.classList.contains('bl-menu-leading')).toBe(true);
    expect(row.querySelector(':scope > .bl-menu-copy > .bl-menu-text')?.textContent).toBe('Leave');
    expect(row.classList.contains('bl-menu-destructive')).toBe(true);
    done();
  });

  it('draws no second line for an empty subtitle', () => {
    const { rows, done } = open(() => Section(m$subtitle(Item('Plain'), '')));
    const line = rows[0]!.querySelector('.bl-menu-subtitle') as HTMLElement;
    expect(line.hidden).toBe(true);
    done();
  });
});

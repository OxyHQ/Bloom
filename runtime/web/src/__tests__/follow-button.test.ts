/** @jest-environment jsdom */
// `FollowButton` on the DOM: a switch on the app's own button, its two labels in one cell, the press writing the binding's
// opposite and staying its own, and the busy and disabled states taking no press.

import { $r, $signal, FollowButton, HStack, m$loading, m$onPress, m$size, mount } from '../index';

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));
let dispose: (() => void) | undefined;
let host: HTMLElement;

function draw(build: () => unknown): HTMLButtonElement {
  host = document.createElement('div');
  document.body.appendChild(host);
  dispose = mount(build as never, host);
  return host.querySelector('button.bl-follow-button') as HTMLButtonElement;
}

afterEach(() => {
  dispose?.();
  dispose = undefined;
  host?.remove();
});

describe('FollowButton', () => {
  it('is a solid tertiary (action) switch at sm (the compact Button) whose press writes the opposite and never reaches the row', async () => {
    const [following, setFollowing] = $signal(false);
    let rowPresses = 0;
    const button = draw(() =>
      m$onPress(
        HStack(
          FollowButton([following, setFollowing], { label: 'Follow', followingLabel: 'Following' }),
        ),
        () => {
          rowPresses += 1;
        },
      ),
    );
    expect(button.getAttribute('role')).toBe('switch');
    expect(button.getAttribute('aria-checked')).toBe('false');
    expect(button.classList.contains('bl-button-solid')).toBe(true);
    expect(button.classList.contains('bl-tone-action')).toBe(true);
    expect(button.classList.contains('bl-button-compact')).toBe(true);
    expect([...button.querySelectorAll('.bl-follow-label')].map((l) => l.textContent)).toEqual([
      'Follow',
      'Following',
    ]);
    expect(button.getAttribute('aria-label')).toBe('Follow');
    button.click();
    await settle();
    expect(following()).toBe(true);
    expect(rowPresses).toBe(0);
    expect(button.getAttribute('aria-checked')).toBe('true');
    // Following is the neutral glass, the base every Button stands on; Follow the glass in its tint.
    expect(button.classList.contains('bl-glass')).toBe(true);
    expect(button.classList.contains('bl-button-glass')).toBe(true);
    expect(button.classList.contains('bl-tone-neutral')).toBe(true);
    expect(button.classList.contains('bl-pressed')).toBe(false);
    setFollowing(false);
    await settle();
    expect(button.classList.contains('bl-button-solid')).toBe(true);
    expect(button.classList.contains('bl-tone-action')).toBe(true);
    setFollowing(true);
    await settle();
    expect(button.getAttribute('aria-label')).toBe('Following');
    const [idle, active] = [...button.querySelectorAll<HTMLElement>('.bl-follow-label')];
    expect(idle.style.opacity).toBe('0');
    expect(active.style.opacity).toBe('1');
  });

  it("is the one Button: its labels take the button's type and padding, nothing drawn of their own", () => {
    const [following, setFollowing] = $signal(false);
    const button = draw(() =>
      m$size(
        FollowButton([following, setFollowing], { label: 'Follow', followingLabel: 'Following' }),
        'md',
      ),
    );
    // The button's own label slot holds the words, at the button's padding (no override of `--bl-btn-label-pad`).
    expect(button.querySelector(':scope > .bl-button-label .bl-follow-labels')).not.toBeNull();
    expect(button.style.getPropertyValue('--bl-btn-label-pad')).toBe('');
    // No type of their own: the size's label type (`.bl-button-regular`: md is the Button's regular) reaches them.
    for (const label of button.querySelectorAll<HTMLElement>('.bl-follow-label')) {
      // Not a Bloom text, whose 13 default would stand over the Button's type.
      expect(label.classList.contains('bl-text')).toBe(false);
      expect(label.style.fontSize).toBe('');
      expect(label.style.fontWeight).toBe('');
      expect(label.style.lineHeight).toBe('');
    }
    // Semibold by default, through the Button's own `.weight` (the old kit's `FollowLabel`), which the labels inherit.
    expect(button.dataset.blWeight).toBe('semibold');
    // No surface of its own: no inline paint, height, padding, border or corner on the button.
    for (const prop of [
      'background',
      'background-color',
      'height',
      'padding',
      'border',
      'border-radius',
      'box-shadow',
    ]) {
      expect(button.style.getPropertyValue(prop)).toBe('');
    }
  });

  it('says its name and hint, and takes no press while loading or disabled', () => {
    const [following, setFollowing] = $signal(true);
    const [busy] = $signal(true);
    const button = draw(() =>
      m$size(
        m$loading(
          FollowButton([following, setFollowing], {
            label: 'Join',
            followingLabel: 'Joined',
            accessibilityLabel: 'Joined @fediverse',
            accessibilityHint: 'Leaves @fediverse',
          }),
          busy,
        ),
        'md',
      ),
    );
    expect(button.getAttribute('aria-label')).toBe('Joined @fediverse');
    expect(button.getAttribute('aria-description')).toBe('Leaves @fediverse');
    expect(button.disabled).toBe(true);
    expect(button.classList.contains('bl-button-regular')).toBe(true);
    button.click();
    expect(following()).toBe(true);
    const disabled = draw(() => FollowButton([following, setFollowing], { disabled: true }));
    disabled.click();
    expect(following()).toBe(true);
  });

  it('reads each field through a record the compiler hands as a getter (a label in the app language, a name that reads state)', async () => {
    const [following, setFollowing] = $signal(false);
    const [pack, setPack] = $signal('Writers');
    const button = draw(() =>
      FollowButton(
        [following, setFollowing],
        $r(() => ({
          label: 'Follow all',
          followingLabel: 'Following all',
          accessibilityLabel: `${pack()}, 12 accounts`,
        })),
      ),
    );
    expect([...button.querySelectorAll('.bl-follow-label')].map((l) => l.textContent)).toEqual([
      'Follow all',
      'Following all',
    ]);
    expect(button.getAttribute('aria-label')).toBe('Writers, 12 accounts');
    setPack('Artists');
    await settle();
    expect(button.getAttribute('aria-label')).toBe('Artists, 12 accounts');
  });
});

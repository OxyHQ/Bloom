/** @jest-environment jsdom */
// `SocialButton` on the DOM: the provider's mark and "Continue with …" on a button of the app's own, its style, size, intent,
// icon-only and full-width forms.

import {
  $signal,
  m$fullWidth,
  m$iconOnly,
  m$intent,
  m$size,
  m$style,
  mount,
  SocialButton,
} from '../index';

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));
let dispose: (() => void) | undefined;
let host: HTMLElement;

function draw(build: () => unknown): HTMLButtonElement {
  host = document.createElement('div');
  document.body.appendChild(host);
  dispose = mount(build as never, host);
  return host.querySelector('button.bl-social-button') as HTMLButtonElement;
}

afterEach(() => {
  dispose?.();
  dispose = undefined;
  host?.remove();
});

describe('SocialButton', () => {
  it('says the intent with the provider, on the accent button with the Oxy mark', () => {
    const button = draw(() => m$intent(SocialButton('oxy'), 'signIn'));
    expect(button.textContent).toBe('Sign in with Oxy');
    expect(button.classList.contains('bl-button-solid')).toBe(true);
    expect(button.classList.contains('bl-colors')).toBe(false);
    // Two-tone: the mark and its ring, then the letters in the button's fill.
    const fills = [...button.querySelectorAll('.bl-social-glyph path')].map((p) =>
      p.getAttribute('fill'),
    );
    expect(fills.slice(1)).toEqual(['currentColor', 'currentColor', 'var(--bl-btn-bg)']);
    expect(button.style.getPropertyValue('--bl-social-width')).toBe('300px');
    expect(button.style.getPropertyValue('--bl-social-pad')).toBe('12px');
  });

  it('draws another provider’s mark once the marks have loaded, its square held meanwhile', async () => {
    const github = draw(() => SocialButton('github'));
    const glyph = github.querySelector('.bl-social-glyph') as HTMLElement;
    expect(glyph.childElementCount).toBe(0);
    expect(glyph.style.width).toBe('18px');
    expect(glyph.style.height).toBe('18px');
    await import('../social-marks');
    await settle();
    expect(glyph.querySelectorAll('svg path')).toHaveLength(1);
    expect(glyph.querySelector('path')?.getAttribute('fill')).toBe('currentColor');
  });

  it('fills with the provider’s colour, or near-black, and outlines with the full-colour mark', () => {
    const github = draw(() => SocialButton('github'));
    expect(github.style.getPropertyValue('--bl-btn-bg')).toBe('#181717');
    expect(github.textContent).toBe('Continue with GitHub');
    dispose?.();
    host.remove();
    const apple = draw(() => m$style(SocialButton('apple'), 'black'));
    expect(apple.style.getPropertyValue('--bl-btn-bg')).toBe('#0a0a0a');
    dispose?.();
    host.remove();
    const google = draw(() => m$size(m$style(SocialButton('google', 'Use Google'), 'white'), 'sm'));
    expect(google.classList.contains('bl-button-outline')).toBe(true);
    expect(google.textContent).toBe('Use Google');
    expect(google.querySelectorAll('.bl-social-glyph path')).toHaveLength(4);
    expect(google.style.getPropertyValue('--bl-social-width')).toBe('250px');
  });

  it('is a circle named by its phrase when icon-only, and its container’s width when full', async () => {
    const [brand, setBrand] = $signal('oxy');
    const only = draw(() => m$iconOnly(SocialButton(brand)));
    expect(only.getAttribute('aria-label')).toBe('Continue with Oxy');
    expect(only.querySelector('.bl-social-label')?.textContent).toBe('');
    expect(only.style.getPropertyValue('--bl-social-width')).toBe('36px');
    setBrand('discord');
    await settle();
    expect(only.getAttribute('aria-label')).toBe('Continue with Discord');
    dispose?.();
    host.remove();
    const full = draw(() => m$fullWidth(SocialButton('x')));
    expect(full.classList.contains('bl-social-full')).toBe(true);
  });
});

/**
 * @jest-environment jsdom
 */
// The DOM's ActionBar and Action against Bloom's (`engagement-bar/EngagementBar.tsx`,
// `EngagementAction.tsx`): a pressable per action, its glyph, its count as the bar formats it, its
// state, and its press, which is its own.
import { $switch } from '../core';
import { LikeIcon, RiShareLine } from '../glyphs.generated';
import {
  Action,
  ActionBar,
  m$active,
  m$count,
  m$countFormat,
  m$onPress,
  m$showZeroCounts,
  m$size,
  m$tint,
  m$trailing,
} from '../index';
import { $signal } from '../reactive';

const flush = () => new Promise<void>((resolve) => setTimeout(resolve, 0));
const countOf = (e: Element) => e.querySelector('.bl-act-count')?.textContent ?? null;

describe("ActionBar and Action: Bloom's EngagementBar on the DOM", () => {
  test('an action is a named button holding its glyph as Bloom draws it', () => {
    const like = Action(LikeIcon, 'Like');
    expect(like.tagName).toBe('BUTTON');
    expect(like.getAttribute('type')).toBe('button');
    expect(like.getAttribute('role')).toBe('button');
    expect(like.getAttribute('aria-label')).toBe('Like');
    expect(like.hasAttribute('data-bloom-engagement-action')).toBe(true);
    // A social glyph in its own box, an outline in the current colour.
    const svg = like.querySelector('svg') as SVGSVGElement;
    expect(svg.getAttribute('viewBox')).toBe('0 0 18 18');
    const path = svg.querySelector('path') as SVGPathElement;
    expect(path.getAttribute('fill')).toBe('none');
    expect(path.getAttribute('stroke')).toBe('currentColor');
    expect(path.getAttribute('stroke-width')).toBe('1.8');
    // A remix glyph, filled in a 24 box.
    const share = Action(RiShareLine, 'Share').querySelector('svg') as SVGSVGElement;
    expect(share.getAttribute('viewBox')).toBe('0 0 24 24');
    expect(share.querySelector('path')?.getAttribute('fill')).toBe('currentColor');
  });

  test("a count is compact by default, the bar's format else; 0 is hidden unless the bar shows it", async () => {
    const reply = m$count(Action(LikeIcon, 'Reply'), 1200);
    const zero = m$count(Action(LikeIcon, 'Like'), 0);
    const none = Action(LikeIcon, 'Share');
    const bar = ActionBar(reply, zero, none);
    await flush();
    expect(countOf(reply)).toBe('1.2K');
    expect(countOf(zero)).toBeNull();
    expect(countOf(none)).toBeNull();
    m$countFormat(bar, (n: number) => `${n}!`);
    m$showZeroCounts(bar);
    await flush();
    expect(countOf(reply)).toBe('1200!');
    expect(countOf(zero)).toBe('0!');
    expect(countOf(none)).toBeNull();
  });

  test('an action a branch draws later, and one in the trailing group, take the bar', async () => {
    const [shown, setShown] = $signal(false);
    const bar = ActionBar(
      $switch(() => (shown() ? 0 : 1), [() => m$count(Action(LikeIcon, 'Late'), 7), () => null]),
    );
    m$trailing(bar, m$count(Action(LikeIcon, 'Save'), 3));
    m$countFormat(bar, (n: number) => `#${n}`);
    document.body.appendChild(bar);
    setShown(true);
    await flush();
    expect(countOf(bar.querySelector('[aria-label=Late]') as Element)).toBe('#7');
    const trailing = bar.querySelector('.bl-ab-trailing') as Element;
    expect(bar.lastElementChild).toBe(trailing);
    expect(countOf(trailing.querySelector('[aria-label=Save]') as Element)).toBe('#3');
    bar.remove();
  });

  test('.active says it is pressed only when named, in its tone', async () => {
    const [on, setOn] = $signal<boolean>(false);
    const like = m$tint(m$active(Action(LikeIcon, 'Like'), on), 'error');
    expect(like.getAttribute('aria-pressed')).toBe('false');
    expect(like.dataset.tone).toBe('error');
    setOn(true);
    await flush();
    expect(like.getAttribute('aria-pressed')).toBe('true');
    expect(Action(LikeIcon, 'Reply').hasAttribute('aria-pressed')).toBe(false);
  });

  test('its press is its own, pressed or not, and a click with Alt does nothing', () => {
    let pressed = 0;
    let row = 0;
    const parent = document.createElement('div');
    parent.addEventListener('click', () => {
      row += 1;
    });
    const like = m$onPress(Action(LikeIcon, 'Like'), () => {
      pressed += 1;
    });
    const share = Action(RiShareLine, 'Share');
    parent.append(like, share);
    like.click();
    share.click();
    like.dispatchEvent(new MouseEvent('click', { bubbles: true, altKey: true }));
    expect(pressed).toBe(1);
    expect(row).toBe(0);
  });

  test("a bar's size is its own, md by default", async () => {
    const bar = ActionBar(Action(LikeIcon, 'Like'));
    expect(bar.classList.contains('bl-ab-md')).toBe(true);
    m$size(bar, 'lg');
    await flush();
    expect(bar.classList.contains('bl-ab-lg')).toBe(true);
    expect(bar.classList.contains('bl-ab-md')).toBe(false);
  });
});

/** @jest-environment jsdom */
// A change of screen moves the controls the bars share (`morph.ts`): the controls are named by what they are for the length of the
// change, scoped to their stack, and let go of after it; without the browser's View Transitions the change is applied at once.
import { morph } from '../morph';

type Doc = { startViewTransition?: (update: () => Promise<void>) => unknown };

function page(): HTMLElement {
  document.body.innerHTML = `
    <div class="bl-navigation-stack" data-navigation="s1">
      <header class="bl-top-toolbar">
        <div class="bl-top-toolbar-leading"><button aria-label="Back"></button></div>
        <div class="bl-top-toolbar-trailing"><button data-bl-id="share">Share</button><button><svg><path d="M0 0h24v24H0z"/></svg></button><button></button></div>
      </header>
      <div class="bl-screen-bottom-toolbar"><button aria-label="Send"></button></div>
    </div>
    <div class="bl-navigation-stack" data-navigation="s2">
      <header class="bl-top-toolbar"><div class="bl-top-toolbar-trailing"><button data-bl-id="share">Share</button></div></header>
    </div>
    <header class="bl-top-toolbar"><div class="bl-top-toolbar-trailing"><button aria-label="Loose"></button></div></header>`;
  return document.body;
}

afterEach(() => {
  delete (document as Doc).startViewTransition;
  document.body.innerHTML = '';
});

describe('morph', () => {
  it('applies the change at once where the browser has no view transitions', () => {
    const update = jest.fn();
    morph(update);
    expect(update).toHaveBeenCalledTimes(1);
  });

  it('names each control by its identity, scoped to its stack, while the browser holds the change, and lets go after', async () => {
    const body = page();
    const seen: string[][] = [];
    const names = () =>
      [...body.querySelectorAll<HTMLElement>('*')]
        .map((e) => e.style.viewTransitionName)
        .filter(Boolean);
    let finish!: () => void;
    (document as Doc).startViewTransition = (update) => {
      seen.push(names());
      const done = update().then(() => {
        seen.push(names());
      });
      return {
        updateCallbackDone: done,
        ready: done,
        finished: new Promise<void>((resolve) => {
          finish = () => done.then(resolve);
        }),
      };
    };
    const update = jest.fn();
    morph(update);
    expect(update).toHaveBeenCalledTimes(1);
    finish();
    await new Promise((resolve) => setTimeout(resolve, 0));
    // Back, Share (by its id), the glyph button and Send; Share of the other stack is another name; a bar outside a stack and a control with nothing to be known by have none.
    expect(seen[0]).toEqual([
      'bl-s1_Back',
      'bl-s1_share',
      expect.stringMatching(/^bl-s1_glyph-/),
      'bl-s1_Send',
      'bl-s2_share',
    ]);
    expect(seen[1]).toEqual(seen[0]);
    expect(names()).toEqual([]);
    expect(document.documentElement.hasAttribute('data-bl-morphing')).toBe(false);
  });

  it('is not held back by a failing update: the browser is told, the page is not left named', async () => {
    page();
    let transition!: { updateCallbackDone: Promise<void> };
    (document as Doc).startViewTransition = (update) => {
      const done = update();
      transition = { updateCallbackDone: done };
      return { updateCallbackDone: done, ready: done, finished: done };
    };
    morph(() => {
      throw new Error('boom');
    });
    await expect(transition.updateCallbackDone).rejects.toThrow('boom');
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(
      [...document.querySelectorAll<HTMLElement>('*')].filter((e) => e.style.viewTransitionName),
    ).toEqual([]);
  });
});

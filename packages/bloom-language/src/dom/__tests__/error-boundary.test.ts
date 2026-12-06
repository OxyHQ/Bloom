/** @jest-environment jsdom */
// `ErrorBoundary` on the DOM: the content, or a fallback in its place when the content fails while it is drawn or when it is drawn again;
// a retry that remounts; a reset key; the app told once per failure; a fallback of its own that sees the error.
jest.mock('../../../../../src/fonts/font-urls.web', () => ({}));

import {
  $r,
  $signal,
  $switch,
  ErrorBoundary,
  m$fallback,
  m$message,
  m$onError,
  m$resetKey,
  m$retryLabel,
  m$title,
  mount,
  Text,
  VStack,
} from '../index';

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));
let dispose: (() => void) | undefined;
let host: HTMLElement;

function draw(build: () => unknown): HTMLElement {
  host = document.createElement('div');
  document.body.appendChild(host);
  dispose = mount(build as never, host);
  return host;
}

afterEach(() => {
  dispose?.();
  dispose = undefined;
  host?.remove();
});

function boom(message = 'boom'): never {
  throw new Error(message);
}

describe('ErrorBoundary', () => {
  it('draws its content as it is when nothing fails, and nothing around it', async () => {
    const page = draw(() => ErrorBoundary(() => [Text('fine')]));
    await settle();
    expect(page.querySelector('.bl-error-boundary')?.textContent).toBe('fine');
    expect(page.querySelector('.bl-error-fallback')).toBeNull();
  });

  it('draws the default fallback when the content fails while it is built, and names the retry', async () => {
    const page = draw(() =>
      m$retryLabel(
        m$message(
          m$title(
            ErrorBoundary(() => [boom()]),
            'The feed broke',
          ),
          'Try later',
        ),
        'Again',
      ),
    );
    await settle();
    const fallback = page.querySelector('.bl-error-fallback')!;
    expect(fallback.getAttribute('role')).toBe('alert');
    expect(fallback.querySelector('.bl-error-title')?.textContent).toBe('The feed broke');
    expect(fallback.querySelector('.bl-error-message')?.textContent).toBe('Try later');
    expect(fallback.querySelector('button')?.textContent).toBe('Again');
  });

  it('says what it has by default', async () => {
    const page = draw(() => ErrorBoundary(() => [boom()]));
    await settle();
    expect(page.querySelector('.bl-error-title')?.textContent).toBe('Something went wrong');
    expect(page.querySelector('.bl-error-message')?.textContent).toBe('An unexpected error occurred');
    expect(page.querySelector('button')?.textContent).toBe('Try Again');
  });

  it('catches an error thrown when a part of the content is drawn again, and tells the app once', async () => {
    const [broken, setBroken] = $signal(false);
    const seen: string[] = [];
    const page = draw(() =>
      m$onError(
        ErrorBoundary(() => [
          VStack(
            $r(() => {
              if (broken()) boom('late');
              return Text('ok');
            }),
          ),
        ]),
        (error: Error, info: { componentStack: string }) => {
          seen.push(`${error.message}|${info.componentStack}`);
        },
      ),
    );
    await settle();
    expect(page.textContent).toBe('ok');
    setBroken(true);
    await settle();
    expect(page.querySelector('.bl-error-fallback')).not.toBeNull();
    expect(page.textContent).not.toContain('ok');
    expect(seen).toEqual(['late|']);
  });

  it('takes the error of a branch that is drawn again', async () => {
    const [on, setOn] = $signal(0);
    const page = draw(() =>
      ErrorBoundary(() => [
        $switch(
          () => on(),
          [() => Text('zero'), () => boom('branch')],
        ),
      ]),
    );
    await settle();
    expect(page.textContent).toBe('zero');
    setOn(1);
    await settle();
    expect(page.querySelector('.bl-error-fallback')).not.toBeNull();
  });

  it('draws the content anew on retry (a remount), and counts the retries', async () => {
    let builds = 0;
    let seenCount = -1;
    let failing = true;
    const page = draw(() =>
      m$fallback(
        ErrorBoundary(() => {
          builds += 1;
          if (failing) boom();
          return [Text(`built ${builds}`)];
        }),
        (context: { retry: () => void; retryCount: number }) => {
          seenCount = context.retryCount;
          const button = Text('retry');
          button.addEventListener('click', context.retry);
          return button;
        },
      ),
    );
    await settle();
    expect(builds).toBe(1);
    expect(seenCount).toBe(0);
    // A retry that fails again is a failure again, one more retry counted.
    page.querySelector<HTMLElement>('.bl-text')!.click();
    expect(builds).toBe(2);
    expect(seenCount).toBe(1);
    failing = false;
    page.querySelector<HTMLElement>('.bl-text')!.click();
    expect(builds).toBe(3);
    expect(page.textContent).toBe('built 3');
  });

  it('disposes what the failed content had drawn: its effects stop', async () => {
    const [value, setValue] = $signal(0);
    let reads = 0;
    const [broken, setBroken] = $signal(false);
    draw(() =>
      ErrorBoundary(() => [
        Text(
          $r(() => {
            reads += 1;
            value();
            if (broken()) boom();
            return 'x';
          }),
        ),
      ]),
    );
    await settle();
    setBroken(true);
    await settle();
    const after = reads;
    setValue(1);
    await settle();
    expect(reads).toBe(after);
  });

  it('retries a failed boundary when its reset key changes, and leaves a healthy one alone', async () => {
    const [key, setKey] = $signal('a');
    let builds = 0;
    let failing = true;
    const page = draw(() =>
      m$resetKey(
        ErrorBoundary(() => {
          builds += 1;
          if (failing) boom();
          return [Text('back')];
        }),
        key,
      ),
    );
    await settle();
    expect(builds).toBe(1);
    failing = false;
    setKey('b');
    await settle();
    expect(builds).toBe(2);
    expect(page.textContent).toBe('back');
    // Healthy now: another key is not a remount.
    setKey('c');
    await settle();
    expect(builds).toBe(2);
  });

  it('takes a static view as the fallback, and lets a failing fallback go to the boundary around', async () => {
    const page = draw(() =>
      m$fallback(
        ErrorBoundary(() => [boom()]),
        Text('static fallback'),
      ),
    );
    await settle();
    expect(page.textContent).toBe('static fallback');

    const seen: string[] = [];
    const nested = draw(() =>
      m$fallback(
        m$onError(
          ErrorBoundary(() => [
            m$fallback(
              ErrorBoundary(() => [boom('inner')]),
              () => boom('in the fallback'),
            ),
          ]),
          (error: Error) => {
            seen.push(error.message);
          },
        ),
        Text('outer fallback'),
      ),
    );
    await settle();
    expect(nested.textContent).toBe('outer fallback');
    expect(seen).toEqual(['in the fallback']);
  });
});
